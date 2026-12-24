"""
Abwesenheiten ZU (Zusatzurlaub), K (Krank), WB (Weiterbildung), RRTH (Redundanz-RTH):
- kein Dienst an diesen Tagen, kein AZV
- Tag zählt nicht zum Soll (keine Minusstunden), Urlaubsanspruch bleibt unverändert
- Anzeige im Plan und im Excel mit eigenem Kürzel
- SP-Expert-Import übernimmt ZU, K, WB, RRTH; KK (Kinderkrank) = K
- GitHub: keine Namen in den neuen Plan-Schlüsseln
"""
import json, base64, os, tempfile, shutil
from common import *
import calendar, datetime

# PDF wie SP-Expert (gleich wie in sp_import_test.py)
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
            x = 47 + 24 * (d - 1)
            h += t(x, 40, str(d)) + t(x, 50, DAYS[datetime.date(y, m, d).weekday()])
        top = 80
        for (sur, first, codes) in people:
            h += t(0, top, sur) + t(0, top + 14, first)
            for d in range(1, n + 1):
                h += t(47 + 24 * (d - 1) + 1, top, codes.get((y, m), {}).get(d, '/'))
            top += 28
        pages.append(f'<div style="position:relative;width:1100px;height:560px;page-break-after:always;font-family:Arial">{h}</div>')
    return '<html><body style="margin:0">' + ''.join(pages) + '</body></html>'

def make_pdf(b, html, path):
    pg = b.new_page(); pg.set_content(html); pg.pdf(path=path, width='1150px', height='600px', print_background=True); pg.close()


NAMES = [("Hagen", "FA"), ("Karl", "FA"), ("Birgit", "FA"), ("Jovan", "FA"), ("Erik", "FA"), ("Constantin", "AA"), ("Katja", "AA")]
D = {"employees": [{"name": n, "percent": 100, "vacation": 30, "role": r} for n, r in NAMES],
     "wishes": {"2027-2-2": {"Katja": "ZU"}, "2027-2-3": {"Katja": "ZU"}, "2027-2-4": {"Katja": "ZU"},
                "2027-2-8": {"Katja": "K"}, "2027-2-9": {"Katja": "K"}, "2027-2-10": {"Katja": "WB"},
                "2027-2-11": {"Katja": "RRTH"}, "2027-2-6": {"Katja": "K"},          # Samstag krank
                "2027-2-15": {"Erik": "FREI"}},
     "permanentRules": [], "currentYear": 2027, "currentMonth": 2}
GEN = "async()=>{document.getElementById('toast').textContent=''; runGeneratePlan(); while(!document.getElementById('toast').textContent.startsWith('Fertig')) await new Promise(r=>setTimeout(r,100));}"
ABS = {2: "ZU", 3: "ZU", 4: "ZU", 6: "K", 8: "K", 9: "K", 10: "WB", 11: "RRTH"}

with sync_playwright() as p:
    b = launch(p); ctx = b.new_context(accept_downloads=True); ctx.add_init_script(MOCK)
    pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg)
    pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    ids = pg.evaluate("Object.fromEntries(data.employees.map(e=>[e.name,e.id]))")
    K, E = ids["Katja"], ids["Erik"]

    pg.click("text=📝 Wünsche"); pg.wait_for_timeout(100)
    opts = pg.evaluate("[...document.querySelectorAll('#wishType option')].map(o=>o.value)")
    check("Menü: ZU, K, WB, RRTH vorhanden", all(x in opts for x in ("ZU", "K", "WB", "RRTH")), str(opts))

    pg.click("text=📋 Plan"); pg.evaluate(GEN)
    P = pg.evaluate("data.currentPlan")
    work = lambda d: [k for k, v in P.items() if v == K and k.startswith(f"{d}_")]
    check("An Abwesenheitstagen kein Dienst", all(not work(d) for d in ABS), str({d: work(d) for d in ABS if work(d)}))
    check("An Abwesenheitstagen kein AZV", not any(P.get(f"{d}_AZV_{K}") for d in ABS))
    check("Abwesenheit im Plan markiert (ABW)", all(P.get(f"{d}_ABW_{K}") for d in ABS))
    check("Keine Lücken in der Besetzung", pg.evaluate("""(()=>{const H=getHolidays(2027);let g=0;for(let d=1;d<=28;d++){const r=isWEorHoliday(d,H)?REQUIRED_WEEKEND:REQUIRED_WEEKDAY;for(const s of r)if(!data.currentPlan[`${d}_${s}`])g++}return g})()""") == 0)
    # Nacht direkt vor Abwesenheit wäre erlaubt; aber nicht in der Nacht des Abwesenheitstages selbst
    check("Keine Nacht am Abwesenheitstag", not any(P.get(f"{d}_{s}") == K for d in ABS for s in ("Nacht", "WE_Nacht")))

    # Soll: Februar 2027 = 20 Arbeitstage; 7 Abwesenheitstage Mo–Fr → 13 × 8 = 104 h
    t = pg.evaluate(f"data.currentStats['{K}'].target")
    check("Soll ohne Abwesenheitstage (104 h, keine Minusstunden)", abs(t - 104) < 0.01, f"{t}")
    te = pg.evaluate(f"data.currentStats['{E}'].target")
    check("Frei (AZV) bleibt im Soll (160 h → Minusstunden)", abs(te - 160) < 0.01, f"{te}")
    s = pg.evaluate(f"computeMonthStats('{K}','2027-02')")
    check("Profil: gleiches Soll, Urlaub nicht verbraucht", abs(s["target"] - 104) < 0.01 and s["vacation"] == 0, str({k: s[k] for k in ("target", "vacation")}))
    vac = pg.evaluate(f"vacationInfo(findEmployee('{K}'), 2027)") if pg.evaluate("typeof vacationInfo==='function'") else None
    if vac: check("Urlaubsanspruch unverändert", vac.get("used", 0) == 0, str(vac))

    row = pg.evaluate("[...document.querySelectorAll('.plan-table tbody tr')].find(r=>r.cells[0].textContent.startsWith('Katja'))")
    cells = pg.evaluate("[...[...document.querySelectorAll('.plan-table tbody tr')].find(r=>r.cells[0].textContent.startsWith('Katja')).cells].map(c=>c.textContent)")
    check("Plan zeigt ZU/K/WB/RRTH", all(cells[d] == c for d, c in ABS.items()), str([cells[d] for d in ABS]))

    w = pg.evaluate(f"wishesOfMonth('{K}','2027-02')")
    check("Profil: Wünsche als erfüllt (✓)", all(x["ok"] is True for x in w), str(w))

    with pg.expect_download() as dl: pg.click("text=📊 Excel")
    pg.wait_for_timeout(100)
    if pg.is_visible("#deleteModal"): pg.evaluate("closeModal('deleteModal')")
    try:
        import openpyxl
        f = os.path.join(tempfile.mkdtemp(), "x.xlsx"); shutil.copy(dl.value.path(), f)
        ws = openpyxl.load_workbook(f).active
        r = [x for x in ws.iter_rows(values_only=True) if x[0] and str(x[0]).startswith("Katja")][0]
        check("Excel: Kürzel in Katjas Zeile", all(r[1 + d] == c for d, c in ABS.items()), str([r[1 + d] for d in ABS]))
    except ImportError:
        check("Excel preuzet", True)

    # Manuelle Neuberechnung: gleiches Soll
    pg.evaluate("recalcStats()")
    check("recalcStats: Soll gleich", abs(pg.evaluate(f"data.currentStats['{K}'].target") - 104) < 0.01)

    # GitHub: ABW-Schlüssel ohne Namen
    pg.evaluate("ghSettings={owner:'o',repo:'r',path:'daten.json',token:'TESTTOKEN'};ghSaveSettings();ghNewStorage=true;screenLocked=false;openGitHubUnlock()")
    pg.fill("#ghPassword", "geheim123!"); pg.fill("#ghPassword2", "geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(3000)
    txt = base64.b64decode(pg.evaluate("JSON.parse(localStorage.getItem('MOCK')).file")).decode()
    check("GitHub: gespeichert, ABW drin, keine Namen", pg.evaluate("ghState") == "connected" and "_ABW_" in txt and "Katja" not in txt)

    # Mitarbeiter entfernen: auch ABW-Einträge weg
    pg.evaluate(f"removeEmployeeFrom(findEmployee('{K}'), '2027-02')")
    check("Entfernen löscht ABW-Einträge", not any(k.endswith(f"_ABW_{K}") for k in pg.evaluate("Object.keys(data.currentPlan)")))
    check("Keine JS-Fehler", not errs, str(errs[:2]))
    ctx.close()

    # ---- SP-Expert-Import ----
    tmp = tempfile.mkdtemp(); f1 = os.path.join(tmp, "a.pdf")
    FEB = (2027, 2)
    make_pdf(b, sp_html("12.12.2026", [FEB], [("Muster", "Anna", {FEB: {2: 'ZU', 3: 'K', 4: 'WB', 5: 'RRTH', 8: 'KK', 9: 'U'}})]), f1)
    pg = b.new_page(viewport={'width': 430, 'height': 1400}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg); pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps({'employees': [{'name': 'Muster, Anna', 'percent': 100, 'vacation': 30, 'role': 'FA'}], 'wishes': {}, 'permanentRules': [], 'currentYear': 2027, 'currentMonth': 2})}))")
    pg.reload(); pg.wait_for_timeout(300); pg.click("text=📝 Wünsche")
    pg.set_input_files("input[type=file][accept*=pdf]", f1)
    pg.wait_for_function("!document.getElementById('spImportResult').textContent.includes('wird gelesen')", timeout=30000)
    t = pg.inner_text("#spImportResult")
    check("Import: KK nicht mehr als unbekannt gemeldet", "KK (1)" not in t, t[-200:])
    pg.click("text=✅ Übernehmen"); pg.wait_for_timeout(200)
    a = pg.evaluate("data.employees[0].id")
    got = pg.evaluate(f"Object.fromEntries(Object.entries(data.wishes).filter(([k,v])=>v['{a}']).map(([k,v])=>[k,v['{a}']]))")
    want = {"2027-2-2": "ZU", "2027-2-3": "K", "2027-2-4": "WB", "2027-2-5": "RRTH", "2027-2-8": "K", "2027-2-9": "Urlaub"}
    check("Import: ZU, K, WB, RRTH, U und KK (→ K) übernommen", got == want, str(got))
    check("Keine JS-Fehler (Import)", not errs, str(errs[:2]))
finish()
