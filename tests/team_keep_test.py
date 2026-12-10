"""
Selbst eingegebenes Team darf beim Verbinden mit GitHub nie durch das Beispiel-Team
(„Facharzt 1“, „Facharzt 2“ …) oder ohne Nachfrage durch andere Daten ersetzt werden.
"""
import json, base64
from common import *

REAL = {"employees": [{"name": n, "percent": 100, "vacation": 30, "role": r} for n, r in
                      [("Hagen", "FA"), ("Katja", "FA"), ("Constantin", "FA"), ("Milena", "AA")]],
        "wishes": {}, "permanentRules": [], "currentYear": 2027, "currentMonth": 1}
OTHER = {**REAL, "employees": [{"name": n, "percent": 80, "vacation": 30, "role": "FA"} for n in ["Anna", "Bernd"]]}
GH = "ghSettings={owner:'o',repo:'r',path:'daten.json',token:'TESTTOKEN'};ghSaveSettings();"

def names(pg):
    return pg.evaluate("data.employees.map(e=>e.name)")

def remote_file(pg):
    raw = pg.evaluate("JSON.parse(localStorage.getItem('MOCK')).file")
    return json.loads(base64.b64decode(raw).decode("utf-8"))

def remote_names(pg):
    return pg.evaluate("(async()=>{ const {file}=await ghFetchFile(); const r=await ghReadFile(file); return r.employees.map(e=>e.name) })()")

def new_page(b, errs):
    ctx = b.new_context(); ctx.add_init_script(MOCK); offline(ctx)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
    return ctx, pg

def setup_new(pg):
    pg.evaluate(GH + "ghNewStorage=true;openGitHubUnlock()")
    pg.fill("#ghPassword", "geheim123!"); pg.fill("#ghPassword2", "geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(3000)

def open_with(b, errs, server, local):
    """Neuer Browser: eigene Daten im Browser, GitHub-Daten vom Server, noch nie verbunden."""
    ctx, pg = new_page(b, errs); pg.goto(URL); pg.wait_for_timeout(200)
    pg.evaluate(f"localStorage.setItem('MOCK', {json.dumps(server)}); localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(local)})); {GH}")
    pg.reload(); pg.wait_for_timeout(300)
    pg.fill("#ghPassword", "geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(3000)
    return ctx, pg

with sync_playwright() as p:
    b = launch(p); errs = []

    # 1. Erste Einrichtung mit Beispiel-Team: keine Beispiel-Mitarbeiter auf GitHub
    ctx, pg = new_page(b, errs); pg.goto(URL); pg.wait_for_timeout(200)
    setup_new(pg)
    f = remote_file(pg)
    check("Beispiel-Team wird nicht auf GitHub gespeichert", f["data"]["employees"] == [] and pg.evaluate("ghState") == "connected")
    empty_server = pg.evaluate("localStorage.getItem('MOCK')"); ctx.close()

    # 2. Alte GitHub-Datei mit Beispiel-Team (wie bisher gespeichert) + eigenes Team im Browser
    ctx, pg = new_page(b, errs); pg.goto(URL); pg.wait_for_timeout(200)
    pg.evaluate("window.__ex = isExampleTeam; isExampleTeam = () => false;")
    setup_new(pg)
    pg.evaluate("isExampleTeam = window.__ex")
    old_server = pg.evaluate("localStorage.getItem('MOCK')"); ctx.close()
    ctx, pg = open_with(b, errs, old_server, REAL)
    check("GitHub hat Beispiel-Team: eigenes Team bleibt", names(pg) == ["Hagen", "Katja", "Constantin", "Milena"], str(names(pg)))
    check("…und wird auf GitHub gespeichert", remote_names(pg) == ["Hagen", "Katja", "Constantin", "Milena"] and not pg.is_visible("#ghChoiceModal"))
    # Manuelle Änderung bleibt nach Neuladen
    pg.evaluate("document.getElementById('empName').value='Neu dazu'; addEmployee()"); pg.wait_for_timeout(2500)
    pg.reload(); pg.wait_for_timeout(300); pg.fill("#ghPassword", "geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(3000)
    check("Manuelle Änderung bleibt nach Neuladen + Entsperren", "Neu dazu" in names(pg) and "Facharzt 1" not in names(pg), str(names(pg)))
    real_server = pg.evaluate("localStorage.getItem('MOCK')"); ctx.close()

    # 3. GitHub leer (nur Hülle) + eigenes Team im Browser
    ctx, pg = open_with(b, errs, empty_server, REAL)
    check("GitHub leer: eigenes Team bleibt und wird gespeichert", names(pg)[0] == "Hagen" and remote_names(pg)[0] == "Hagen")
    ctx.close()

    # 4. Neuer Browser mit Beispiel-Team: echtes Team von GitHub wird geladen
    ctx, pg = new_page(b, errs); pg.goto(URL); pg.wait_for_timeout(200)
    pg.evaluate(f"localStorage.setItem('MOCK', {json.dumps(real_server)}); {GH}"); pg.reload(); pg.wait_for_timeout(300)
    pg.fill("#ghPassword", "geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(3000)
    check("Browser nur mit Beispiel-Team: Team von GitHub geladen", "Hagen" in names(pg) and "Neu dazu" in names(pg))
    ctx.close()

    # 5. Beide haben echte, unterschiedliche Teams → Frage, nichts überschrieben
    ctx, pg = open_with(b, errs, real_server, OTHER)
    check("Unterschiedliche Teams: Auswahl-Fenster", pg.is_visible("#ghChoiceModal"))
    check("…vor der Entscheidung wird nichts überschrieben", names(pg) == ["Anna", "Bernd"] and "Hagen" in remote_names(pg))
    check("…Fenster zeigt beide Teams", "Anna" in pg.inner_text("#ghChoiceLocal") and "Hagen" in pg.inner_text("#ghChoiceRemote"))
    pg.click("text=⬆️ Daten aus diesem Browser behalten"); pg.wait_for_timeout(2500)
    check("Auswahl 'Browser behalten': GitHub hat jetzt Browser-Team", remote_names(pg) == ["Anna", "Bernd"] and pg.evaluate("ghState") == "connected")
    ctx.close()

    ctx, pg = open_with(b, errs, real_server, OTHER)
    pg.click("text=⬇️ Daten von GitHub laden"); pg.wait_for_timeout(2500)
    copy = pg.evaluate("JSON.parse(localStorage.getItem('dienstplaner_v15_vor_github')).employees.map(e=>e.name)")
    check("Auswahl 'GitHub laden': GitHub-Team geladen, Kopie bleibt", "Hagen" in names(pg) and copy == ["Anna", "Bernd"])
    ctx.close()

    check("Ohne JS-Fehler", not errs, str(errs[:2]))
finish()
