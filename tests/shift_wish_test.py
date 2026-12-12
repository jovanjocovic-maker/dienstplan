"""
IMC-Schichtkürzel aus SP-Expert als Schichtwünsche:
ICF/ICFH/ICFK → Früh, ICFL/ICFLH/ICFLK → Früh (am WE/Feiertag = Tagdienst), ICS → Spät, ICN → Nacht.
Der Algorithmus erfüllt die Wünsche (sofern Regeln es erlauben).
"""
import json, os, tempfile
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



FEB = (2027, 2)   # 1.2.2027 = Montag
TEAM = [{"name": n, "percent": 100, "vacation": 30, "role": r} for n, r in
        [("Jocovic, Jovan", "FA"), ("Kleczewski, Birgit", "FA"), ("Fischer, Hagen", "FA"), ("Dames, Karl", "FA"),
         ("Muster, Anna", "FA"), ("Beispiel, Bernd", "AA"), ("Probe, Paula", "AA")]]
PEOPLE = [("Jocovic", "Jovan", {FEB: {1: 'ICF', 2: 'ICFH', 3: 'ICFK', 4: 'ICS', 6: 'ICFL', 20: 'ICFLK', 27: 'ICFLH'}}),
          ("Kleczewski", "Birgit", {FEB: {8: 'ICN', 9: 'ICN', 13: 'ICN', 14: 'ICN'}}),
          ("Fischer", "Hagen", {FEB: {10: 'ICS', 11: 'ICS', 15: 'ICF', 22: 'HG'}})]
WANT = {"Jocovic, Jovan": {1: "Frueh", 2: "Frueh", 3: "Frueh", 4: "Spaet", 6: "Frueh", 20: "Frueh", 27: "Frueh"},
        "Kleczewski, Birgit": {8: "Nacht", 9: "Nacht", 13: "Nacht", 14: "Nacht"},
        "Fischer, Hagen": {10: "Spaet", 11: "Spaet", 15: "Frueh"}}
SLOT = {"Frueh": ("Frueh", "Frueh2", "WE_Tag"), "Spaet": ("Spaet",), "Nacht": ("Nacht", "WE_Nacht")}
GEN = "async()=>{document.getElementById('toast').textContent=''; runGeneratePlan(); while(!document.getElementById('toast').textContent.startsWith('Fertig')) await new Promise(r=>setTimeout(r,100));}"

with sync_playwright() as p:
    b = launch(p)
    f1 = os.path.join(tempfile.mkdtemp(), "s.pdf")
    make_pdf(b, sp_html("12.12.2026", [FEB], PEOPLE), f1)
    pg = b.new_page(viewport={'width': 430, 'height': 1400}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg); pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps({'employees': TEAM, 'wishes': {}, 'permanentRules': [], 'currentYear': 2027, 'currentMonth': 2})}))")
    pg.reload(); pg.wait_for_timeout(300); pg.click("text=📝 Wünsche")
    pg.set_input_files("input[type=file][accept*=pdf]", f1)
    pg.wait_for_function("!document.getElementById('spImportResult').textContent.includes('wird gelesen')", timeout=30000)
    t = pg.inner_text("#spImportResult")
    check("HG bleibt nicht zugeordnet", "HG (1)" in t)
    check("Keine IMC-Kürzel unter 'nicht zugeordnet'", not any(c + " (" in t for c in ("ICF", "ICS", "ICN")), t[-150:])
    pg.click("text=✅ Übernehmen"); pg.wait_for_timeout(200)
    ids = pg.evaluate("Object.fromEntries(data.employees.map(e=>[e.name,e.id]))")
    ok = True
    for name, days in WANT.items():
        got = pg.evaluate(f"Object.fromEntries(Object.entries(data.wishes).filter(([k,v])=>v['{ids[name]}']).map(([k,v])=>[+k.split('-')[2],v['{ids[name]}']]))")
        if {int(k): v for k, v in got.items()} != days: ok = False; print("   ", name, got)
    check("Wünsche richtig übernommen (ICF*/ICFL* → Früh, ICS → Spät, ICN → Nacht)", ok)

    pg.click("text=📋 Plan"); pg.evaluate(GEN)
    P = pg.evaluate("data.currentPlan")
    miss = [(n, d, w) for n, days in WANT.items() for d, w in days.items() if not any(P.get(f"{d}_{s}") == ids[n] for s in SLOT[w])]
    check("Algorithmus erfüllt alle Schichtwünsche", not miss, str(miss))
    check("ICFL am Samstag → WE-Tagdienst", P.get("6_WE_Tag") == ids["Jocovic, Jovan"] and P.get("20_WE_Tag") == ids["Jocovic, Jovan"])
    check("ICN am Wochenende → WE-Nachtdienst", P.get("13_WE_Nacht") == ids["Kleczewski, Birgit"] and P.get("14_WE_Nacht") == ids["Kleczewski, Birgit"])
    w = pg.evaluate(f"wishesOfMonth('{ids['Jocovic, Jovan']}','2027-02')")
    check("Profil: alle ✓", all(x["ok"] is True for x in w), str([x for x in w if x["ok"] is not True]))
    check("Keine JS-Fehler", not errs, str(errs[:2]))
finish()
