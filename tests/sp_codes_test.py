"""
SP-Expert-Import: RTH, FZA/AZV/KD (= Frei mit Minusstunden) und Seiten mit nur
einem Teil des Monats (Februar-Ausdruck mit 1. März → März wird nicht übernommen), KK = K. Erfundene Namen.
"""
import json, os, re, tempfile
from common import *
src = (TESTS / "sp_import_test.py").read_text(encoding="utf-8")
exec(src[src.index("MON = ["):src.index("FEB, MAR =")])   # sp_html, make_pdf
FEB, MAR = (2027, 2), (2027, 3)

def part_html(people):
    """Februar vollständig + März-Seite nur mit dem 1."""
    h = sp_html('24.12.2026', [FEB, MAR], people)
    for d in range(2, 32):   # Spalten 2–31 der März-Seite entfernen
        x = 47 + 24 * (d - 1)
        cut = h.index('März 2027')
        page = h[cut:]
        for xx in (x, x + 0.2, x + 6, x + 6 + 0.2):
            page = re.sub(rf'<div style="position:absolute;left:{re.escape(str(xx))}px;[^>]*>[^<]*</div>', '', page)
        h = h[:cut] + page
    return h

P = [("Muster", "Anna", {FEB: {1: 'RTH', 6: 'RTH', 3: 'FZA', 4: 'AZV', 5: 'KD', 13: 'KD'}, MAR: {1: 'FZA'}}),
     ("Beispiel", "Bernd", {FEB: {17: 'TNEF', 10: 'KK'}, MAR: {1: 'U'}})]
TEAM = [{"name": n, "percent": 100, "vacation": 30, "role": "FA"} for n in
        ["Muster, Anna", "Beispiel, Bernd", "C, Cora", "D, Dora", "E, Emil", "F, Fritz", "G, Greta"]]

with sync_playwright() as p:
    b = launch(p); f = os.path.join(tempfile.mkdtemp(), 'x.pdf'); make_pdf(b, part_html(P), f)
    pg = b.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg); pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate("s=>localStorage.setItem('dienstplaner_v15',s)", json.dumps({'employees': TEAM, 'wishes': {}, 'permanentRules': [], 'currentYear': 2027, 'currentMonth': 2}))
    pg.reload(); pg.wait_for_timeout(300)
    A, B = pg.evaluate("data.employees.slice(0,2).map(e=>e.id)")
    # früher aus SP-Expert übernommen: 1.3. (jetzt anders) und 10.3. (nicht im PDF gedruckt); Plan mit Dienst am 1.2.
    pg.evaluate(f"""()=>{{ for (const k of ['2027-3-1','2027-3-10','2027-2-20']) {{ (data.wishes[k] ||= {{}})['{A}']='Urlaub'; ((data.spWishes ||= {{}})[k] ||= {{}})['{A}']='Urlaub'; }}
        data.plans['2027-02'] = {{ ...(data.plans['2027-02']||{{}}), plan: {{ '1_Frueh': '{A}' }} }}; }}""")
    pg.click("text=📝 Wünsche")
    pg.set_input_files("input[type=file][accept*=pdf]", f)
    pg.wait_for_function("document.getElementById('spImportResult').textContent.includes('Export vom') || document.getElementById('spImportResult').textContent.includes('nicht gelesen')", timeout=30000)
    t = pg.inner_text("#spImportResult")
    check("Teilmonat gemeldet: März nicht übernommen", "März 2027 (nur 1.) unvollständig" in t, t[:120].replace("\n", " "))
    check("Unbekanntes Kürzel weiter gemeldet", "TNEF (1)" in t)
    check("RTH/FZA/AZV/KD nicht mehr unbekannt", not any(f"{c} (1)" in t.split("Noch nicht")[-1] for c in ("RTH", "FZA", "AZV", "KD", "KK")))
    check("Keine März-Änderungen in der Vorschau", not pg.evaluate("spImportPreview.changes.some(c => c.mk === '2027-03')"))
    check("Hinweis: RTH, aber im Plan Früh", "RTH/Frei, aber im vorhandenen Plan eingeteilt" in t and "im Plan Früh" in t)
    pg.click("text=✅ Übernehmen"); pg.wait_for_timeout(200)
    w = lambda k, i: pg.evaluate(f"data.wishes['{k}']?.['{i}'] || null")
    check("RTH am 1. und 6.2.", w('2027-2-1', A) == 'RTH' and w('2027-2-6', A) == 'RTH')
    check("FZA, AZV, KD → Frei", all(w(f'2027-2-{d}', A) == 'FREI' for d in (3, 4, 5, 13)))
    check("KK → K", w('2027-2-10', B) == 'K')
    check("1. März nicht übernommen (alt bleibt, nichts neu)", w('2027-3-1', A) == 'Urlaub' and w('2027-3-1', B) is None)
    check("10. März nicht im PDF → bleibt", w('2027-3-10', A) == 'Urlaub')
    check("20. Februar im PDF leer → entfällt", w('2027-2-20', A) is None)
    check("Exportdatum nur für vollständigen Monat gemerkt", pg.evaluate("[data.spImports['2027-02']||null, data.spImports['2027-03']||null]") == ['2026-12-24', None])
    pg.click("text=📋 Plan")
    pg.evaluate("async()=>{document.getElementById('toast').textContent=''; runGeneratePlan(); while(!document.getElementById('toast').textContent.startsWith('Fertig')) await new Promise(r=>setTimeout(r,100));}")
    pl = pg.evaluate("data.currentPlan")
    sl = lambda d: [k for k, v in pl.items() if k.startswith(f"{d}_") and (v == A or k.endswith("_" + A))]
    check("Plan: RTH am 1. und 6.2.", sl(1) == [f"1_RTH_{A}"] and sl(6) == [f"6_RTH_{A}"], str([sl(1), sl(6)]))
    check("Plan: 3.–5.2. AZV, Sa 13.2. frei", all(sl(d) == [f"{d}_AZV_{A}"] for d in (3, 4, 5)) and sl(13) == [], str([sl(d) for d in (3, 4, 5, 13)]))
    check("RTH-Stunden: Mo 8 h, Sa 0 h", pg.evaluate(f"[rthHours(2027,2,1,'{A}'), rthHours(2027,2,6,'{A}')]") == [8, 0])
    check("Keine JS-Fehler", not errs, str(errs[:2]))
finish()
