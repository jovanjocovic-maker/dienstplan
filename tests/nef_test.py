"""
NEF (Notarzt, 16:00 Vortag bis 16:00, in SP-Expert am End-Tag eingetragen):
- am NEF-Tag kein Dienst und kein AZV
- Vortag Mo–Fr: höchstens Frühdienst; Vortag Wochenende/Feiertag: kein Dienst
- gilt auch über die Monatsgrenze (NEF am 1. → letzter Tag des Vormonats)
- NEF ist keine Arbeitszeit; Tag bleibt im Soll (NEF_MINUS_HOURS)
- Anzeige, Excel, SP-Import
"""
import json, os, tempfile, base64
from common import *
import calendar, datetime

MON = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember']
DAYS = ['Mon','Die','Mit','Don','Fre','Sam','Son']
import calendar, datetime

def sp_html(export_date, months, people):
    """people: [(nachname, vorname, {(y,m): {tag: code}})]"""
    pages = []
    for (y, m) in months:
        n = calendar.monthrange(y, m)[1]
        t = lambda x, top, s, sz=7: f'<div style="position:absolute;left:{x}px;top:{top}px;font-size:{sz}px">{s}</div><div style="position:absolute;left:{x+0.2}px;top:{top}px;font-size:{sz}px">{s}</div>'
        h = t(0, 0, f'Dienstplan TEST {y}-{m:02d} Datum:{export_date}', 9)
        h += t(0, 40, f'{MON[m-1]} {y}', 8)
        for d in range(1, n + 1):
            x = 47 + 32 * (d - 1)
            h += t(x, 40, str(d)) + t(x, 50, DAYS[datetime.date(y, m, d).weekday()])
        top = 80
        for (sur, first, codes) in people:
            h += t(0, top, sur) + t(0, top + 14, first)
            for d in range(1, n + 1):
                h += t(47 + 32 * (d - 1) + 1, top, codes.get((y, m), {}).get(d, '/'))
            top += 28
        pages.append(f'<div style="position:relative;width:1100px;height:560px;page-break-after:always;font-family:Arial">{h}</div>')
    return '<html><body style="margin:0">' + ''.join(pages) + '</body></html>'

def make_pdf(b, html, path):
    pg = b.new_page(); pg.set_content(html); pg.pdf(path=path, width='1150px', height='600px', print_background=True); pg.close()




NAMES = [("Hagen", "FA"), ("Karl", "FA"), ("Birgit", "FA"), ("Jovan", "FA"), ("Erik", "FA"), ("Constantin", "AA"), ("Katja", "AA")]
# Februar 2027: 1.2. = Montag. NEF Jovan: Mi 10. (Vortag Di), Mo 15. (Vortag So), Sa 20. (Vortag Fr), 1.3. (Vortag So 28.2.)
# NEF Birgit: Di 2., Do 4., Di 23. – mehrere, damit der Algorithmus oft an die Grenzen kommt
NEF = {"Jovan": [10, 15, 20], "Birgit": [2, 4, 23]}
wishes = {}
for n, days in NEF.items():
    for d in days: wishes.setdefault(f"2027-2-{d}", {})[n] = "NEF"
wishes["2027-3-1"] = {"Jovan": "NEF"}
D = {"employees": [{"name": n, "percent": 100, "vacation": 30, "role": r} for n, r in NAMES],
     "wishes": wishes, "permanentRules": [], "currentYear": 2027, "currentMonth": 2}
GEN = "async()=>{document.getElementById('toast').textContent=''; runGeneratePlan(); while(!document.getElementById('toast').textContent.startsWith('Fertig')) await new Promise(r=>setTimeout(r,100));}"
WE = lambda d: datetime.date(2027, 2, d).weekday() >= 5

with sync_playwright() as p:
    b = launch(p); ctx = b.new_context(accept_downloads=True); ctx.add_init_script(MOCK)
    pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg); pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    ids = pg.evaluate("Object.fromEntries(data.employees.map(e=>[e.name,e.id]))")
    pg.click("text=📝 Wünsche"); pg.wait_for_timeout(100)
    check("Menü: NEF vorhanden", pg.evaluate("[...document.querySelectorAll('#wishType option')].some(o=>o.value==='NEF')"))
    pg.click("text=📋 Plan")
    bad = []; gaps = 0
    for run in range(6):
        pg.evaluate(GEN)
        P = pg.evaluate("data.currentPlan")
        gaps += pg.evaluate("""(()=>{const H=getHolidays(2027);let g=0;for(let d=1;d<=28;d++){const r=isWEorHoliday(d,H)?REQUIRED_WEEKEND:REQUIRED_WEEKDAY;for(const s of r)if(!data.currentPlan[`${d}_${s}`])g++}return g})()""")
        for n, days in NEF.items():
            e = ids[n]
            sl = lambda d: [k.split("_", 1)[1] for k, v in P.items() if v == e and k.startswith(f"{d}_")]
            for d in days:
                if sl(d) or P.get(f"{d}_AZV_{e}") or not P.get(f"{d}_NEF_{e}"): bad.append((run, n, d, "NEF-Tag", sl(d)))
                prev = d - 1
                if prev >= 1:
                    s = sl(prev)
                    if (WE(prev) and s) or (not WE(prev) and any(x not in ("Frueh", "Frueh2") for x in s)): bad.append((run, n, prev, "Vortag", s))
        s28 = [k for k, v in P.items() if v == ids["Jovan"] and k.startswith("28_")]
        if s28: bad.append((run, "Jovan", 28, "Vortag NEF 1.3.", s28))
    check("6 Läufe: NEF-Tag frei, Vortag nur Früh (Mo–Fr) bzw. frei (WE), auch über Monatsgrenze", not bad, str(bad[:4]))
    check("6 Läufe: trotzdem volle Besetzung", gaps == 0, f"Lücken: {gaps}")

    J = ids["Jovan"]
    t = pg.evaluate(f"data.currentStats['{J}'].target")
    check("Soll: NEF-Tage bleiben im Soll (160 h → Minusstunden)", abs(t - 160) < 0.01, f"{t}")
    s = pg.evaluate(f"computeMonthStats('{J}','2027-02')")
    check("NEF-Tage nicht als AZV gezählt", not any(pg.evaluate(f"!!data.currentPlan['{d}_AZV_{J}']") for d in NEF["Jovan"]))
    cells = pg.evaluate("[...[...document.querySelectorAll('.plan-table tbody tr')].find(r=>r.cells[0].textContent.startsWith('Jovan')).cells].map(c=>c.textContent)")
    check("Plan zeigt NEF", all(cells[d] == "NEF" for d in NEF["Jovan"]), str([cells[d] for d in NEF["Jovan"]]))
    w = pg.evaluate(f"wishesOfMonth('{J}','2027-02')")
    check("Profil: NEF-Wünsche ✓", all(x["ok"] is True for x in w), str(w))
    with pg.expect_download() as dl: pg.click("text=📊 Excel")
    pg.wait_for_timeout(100)
    if pg.is_visible("#deleteModal"): pg.evaluate("closeModal('deleteModal')")
    import openpyxl, shutil
    f = os.path.join(tempfile.mkdtemp(), "x.xlsx"); shutil.copy(dl.value.path(), f)
    r = [x for x in openpyxl.load_workbook(f).active.iter_rows(values_only=True) if x[0] and str(x[0]).startswith("Jovan")][0]
    check("Excel: NEF in Jovans Zeile", all(r[1 + d] == "NEF" for d in NEF["Jovan"]), str([r[1 + d] for d in NEF["Jovan"]]))

    pg.evaluate("ghSettings={owner:'o',repo:'r',path:'daten.json',token:'TESTTOKEN'};ghSaveSettings();ghNewStorage=true;screenLocked=false;openGitHubUnlock()")
    pg.fill("#ghPassword", "geheim123!"); pg.fill("#ghPassword2", "geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(3000)
    txt = base64.b64decode(pg.evaluate("JSON.parse(localStorage.getItem('MOCK')).file")).decode()
    check("GitHub: NEF gespeichert, keine Namen", pg.evaluate("ghState") == "connected" and "_NEF_" in txt and "Jovan" not in txt)
    check("Keine JS-Fehler", not errs, str(errs[:2]))
    ctx.close()

    # ---- SP-Import mit Konfliktwarnung ----
    FEB = (2027, 2)
    f1 = os.path.join(tempfile.mkdtemp(), "n.pdf")
    make_pdf(b, sp_html("12.12.2026", [FEB], [("Muster", "Anna", {FEB: {9: 'NEF', 12: 'ICF'}})]), f1)
    pg = b.new_page(viewport={'width': 430, 'height': 1400}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg); pg.goto(URL); pg.wait_for_timeout(300)
    team = [{"name": "Muster, Anna", "percent": 100, "vacation": 30, "role": "FA"}] + [{"name": f"Person {i}", "percent": 100, "vacation": 30, "role": "FA"} for i in range(6)]
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps({'employees': team, 'wishes': {}, 'permanentRules': [], 'currentYear': 2027, 'currentMonth': 2})}))")
    pg.reload(); pg.wait_for_timeout(300)
    a = pg.evaluate("data.employees[0].id")
    pg.evaluate(GEN)
    pg.evaluate(f"(()=>{{for(const s of Object.keys(SHIFT_TYPES))if(data.currentPlan['9_'+s]==='{a}')delete data.currentPlan['9_'+s]; delete data.currentPlan['9_AZV_{a}']; data.currentPlan['9_Spaet']='{a}'; saveData();}})()")
    pg.click("text=📝 Wünsche")
    pg.set_input_files("input[type=file][accept*=pdf]", f1)
    pg.wait_for_function("!document.getElementById('spImportResult').textContent.includes('wird gelesen')", timeout=30000)
    t = pg.inner_text("#spImportResult")
    um = [l for l in t.split("\n") if "nicht zugeordnete" in l]
    check("Import: NEF nicht mehr unter 'nicht zugeordnet'", not any("NEF" in l for l in um), str(um))
    check("Import: Hinweis NEF-Tag wird aus dem Plan ausgetragen", "aus dem Plan ausgetragen" in t, t[-200:])
    pg.click("text=✅ Übernehmen"); pg.wait_for_timeout(200)
    check("Import: NEF als Wunsch", pg.evaluate(f"data.wishes['2027-2-9']['{a}']") == "NEF")
    check("Import: NEF-Tag aus dem Plan ausgetragen, Spät offen", pg.evaluate("data.currentPlan['9_Spaet']") is None)
    check("Keine JS-Fehler (Import)", not errs, str(errs[:2]))
finish()
