"""
Wochenende/Feiertage neben Urlaub sind frei (Algorithmus), Arbeitstag davor nur Früh.
Dazu: Hinweise im Reiter Wünsche (knappe Tage, widersprüchliche Wünsche)
und Dauerregel „frei“ + RTH am selben Tag (RTH bleibt, kein AZV).
"""
import json
from common import *

NAMES = [("Hagen", "FA"), ("Karl", "FA"), ("Birgit", "FA"), ("Jovan", "FA"), ("Erik", "FA"), ("Constantin", "AA"), ("Katja", "AA")]
W = {}
def put(n, y, m, d, w): W.setdefault(f"{y}-{m}-{d}", {})[n] = w
# Katja: Urlaub Mo 8.–Fr 12.2.2027 → WE 6./7.2. und 13./14.2. frei, Fr 5.2. nur Früh
for d in range(8, 13): put("Katja", 2027, 2, d, "Urlaub")
# Erik: Urlaub ab Mo 1.3.2027 → Sa/So 27./28.2. frei, Fr 26.2. nur Früh (Monatsgrenze)
for d in range(1, 6): put("Erik", 2027, 3, d, "Urlaub")
# Constantin: Urlaub Di 30.3.2027 (nach Ostern) → Karfreitag 26.3.–Ostermontag 29.3. frei, Do 25.3. nur Früh
put("Constantin", 2027, 3, 30, "Urlaub")
# Birgit: Dauerregel freitags frei, RTH am Fr 19.2.
put("Birgit", 2027, 2, 19, "RTH")
# Widersprüche: Nacht am freien WE neben Urlaub, RTH am Tag vor NEF, Früh am Dauerregel-freien Freitag
put("Katja", 2027, 2, 13, "Nacht")
put("Jovan", 2027, 2, 16, "RTH"); put("Jovan", 2027, 2, 17, "NEF")
put("Birgit", 2027, 2, 26, "Frueh")
# Knapper Tag: Mi 24.2. drei Personen Urlaub
for n in ("Hagen", "Karl", "Constantin"): put(n, 2027, 2, 24, "Urlaub")
D = {"employees": [{"name": n, "percent": 100 if n != "Birgit" else 80, "vacation": 30, "role": r} for n, r in NAMES],
     "wishes": W, "permanentRules": [{"employee": "Birgit", "weekdays": [4], "allowedShifts": ["FREI"]}], "currentYear": 2027, "currentMonth": 2}
GEN = "async()=>{document.getElementById('toast').textContent=''; runGeneratePlan(); while(!document.getElementById('toast').textContent.startsWith('Fertig')) await new Promise(r=>setTimeout(r,100));}"

with sync_playwright() as p:
    b = launch(p); pg = b.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg); pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    ids = pg.evaluate("Object.fromEntries(data.employees.map(e=>[e.name,e.id]))")
    pg.click("text=📝 Wünsche"); pg.wait_for_timeout(200)
    t = pg.inner_text("#wishWarnings")
    check("Hinweis: knapper Tag 24.2.", "24.2.: nur" in t, t[:300].replace("\n", " | "))
    check("Hinweis: RTH am Tag vor NEF", "Jovan 16.2.: RTH (Hubschrauber) am Tag vor NEF" in t)
    check("Hinweis: Nacht am freien WE neben Urlaub", "Katja 13.2.: Nacht am freien Wochenende neben Urlaub" in t)
    check("Hinweis: Früh am Dauerregel-freien Tag", "Birgit 26.2.: Früh an einem Dauerregel-freien Tag" in t)
    pg.click("text=📋 Plan")
    bad = []
    rule = lambda mk, n, d: pg.evaluate(f"(()=>{{const [y,m]='{mk}'.split('-').map(Number);_vwCache=new Map();return vacationWeekendRule('{ids[n]}',{d},y,m)}})()")
    check("Regel: Sa/So vor und nach Urlaub frei", all(rule("2027-02", "Katja", d) == "frei" for d in (6, 7, 13, 14)))
    check("Regel: Fr 5.2. nur Früh; Fr 12.2. (Urlaub) keine Einschränkung", rule("2027-02", "Katja", 5) == "nurFrueh" and rule("2027-02", "Katja", 12) == "")
    check("Regel: Monatsgrenze 27./28.2. frei, 26.2. nur Früh", rule("2027-02", "Erik", 27) == "frei" and rule("2027-02", "Erik", 28) == "frei" and rule("2027-02", "Erik", 26) == "nurFrueh")
    check("Regel: Ostern 26.–29.3. frei, 25.3. nur Früh", all(rule("2027-03", "Constantin", d) == "frei" for d in (26, 27, 28, 29)) and rule("2027-03", "Constantin", 25) == "nurFrueh")
    check("Regel: Kollegin ohne Urlaub nicht betroffen", rule("2027-02", "Hagen", 6) == "")
    for run in range(4):
        pg.evaluate(GEN); P = pg.evaluate("data.currentPlan")
        sl = lambda n, d: [k.split("_", 1)[1] for k, v in P.items() if v == ids[n] and k.startswith(f"{d}_")]
        for n, d in [("Katja", 6), ("Katja", 7), ("Katja", 13), ("Katja", 14), ("Erik", 27), ("Erik", 28)]:
            if sl(n, d): bad.append((run, n, d, sl(n, d)))
        for n, d in [("Katja", 5), ("Erik", 26)]:
            if any(x not in ("Frueh", "Frueh2") for x in sl(n, d)): bad.append((run, n, d, sl(n, d)))
        if not P.get(f"19_RTH_{ids['Birgit']}") or P.get(f"19_AZV_{ids['Birgit']}"): bad.append((run, "RTH/AZV 19.2."))
    check("4 Läufe: freie Wochenenden, Freitag nur Früh, RTH ohne AZV", not bad, str(bad[:4]))
    cells = pg.evaluate("[...[...document.querySelectorAll('.plan-table tbody tr')].find(r=>r.cells[0].textContent.startsWith('Birgit')).cells].map(c=>c.textContent)")
    check("Plan zeigt RTH am Dauerregel-freien Freitag", cells[19] == "RTH", cells[19])
    check("Keine JS-Fehler", not errs, str(errs[:2]))
finish()
