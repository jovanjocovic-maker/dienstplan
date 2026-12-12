"""
Knapper Tag: Bleibt Mo–Fr Spät oder Nacht offen, gibt der Frühdienst seine 2. Person ab.
Team mit 6 Personen, immer 2 gleichzeitig im Urlaub (Mo–Fr werden 4 Dienste + 1 Erholung gebraucht) → viele knappe Tage.
Erwartet: offene Dienste vor allem in Früh 2, kaum in Spät/Nacht; höchstens 5 Nächte pro Person.
"""
import json
from common import *
STRESS_JS = open(TESTS / 'stress.js').read()
TEAM = [{"name": f"Person {i}", "percent": 100, "vacation": 30, "role": "FA" if i < 4 else "AA"} for i in range(6)]
import datetime
W = {}
# immer 2 Personen gleichzeitig 2 Wochen Urlaub (Feb–Apr 2027) → an diesen Tagen nur 4 verfügbar
for j, pair in enumerate([(0, 4), (1, 5), (2, 3), (0, 5), (1, 4), (2, 4)]):
    mon = datetime.date(2027, 2, 1) + datetime.timedelta(weeks=2 * j)
    for k in range(12):
        d = mon + datetime.timedelta(days=k)
        if d.weekday() < 5:
            for i in pair: W.setdefault(f"{d.year}-{d.month}-{d.day}", {})[f"Person {i}"] = "Urlaub"
D = {"employees": TEAM, "wishes": W, "permanentRules": [], "currentYear": 2027, "currentMonth": 2}
with sync_playwright() as p:
    b = launch(p); pg = b.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg); pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    pg.evaluate(STRESS_JS + "\n;true")
    tot = {"Frueh": 0, "Frueh2": 0, "Spaet": 0, "Nacht": 0, "pull": 0, "viol": [], "nmax": 0}
    for k in range(3):
        if k: pg.evaluate("changeMonth(1)")
        pg.evaluate("__generateSync()")
        mk = pg.evaluate("monthKey()")
        r = pg.evaluate(f"__checkPlan('{mk}')"); tot["viol"] += r["violations"]
        g = pg.evaluate("""(()=>{const P=data.currentPlan,H=getHolidays(data.currentYear),n=getDaysInMonth(data.currentYear,data.currentMonth),o={Frueh:0,Frueh2:0,Spaet:0,Nacht:0,pull:0,nmax:0};
          for(let d=1;d<=n;d++){if(isWEorHoliday(d,H))continue;for(const s of ['Frueh','Frueh2','Spaet','Nacht'])if(!P[`${d}_${s}`])o[s]++;if(P[`${d}_Frueh2`]&&(!P[`${d}_Spaet`]||!P[`${d}_Nacht`]))o.pull++}
          for(const e of data.employees){let c=0;for(const k in P)if((k.endsWith('_Nacht'))&&P[k]===e.id)c++;o.nmax=Math.max(o.nmax,c)}return o})()""")
        for x in ("Frueh", "Frueh2", "Spaet", "Nacht", "pull"): tot[x] += g[x]
        tot["nmax"] = max(tot["nmax"], g["nmax"])
    print("offen:", {x: tot[x] for x in ("Frueh", "Frueh2", "Spaet", "Nacht")}, "Spät/Nacht offen trotz Früh 2:", tot["pull"], "max Nächte:", tot["nmax"])
    check("Keine Regelverstöße", not tot["viol"], str(tot["viol"][:3]))
    check("Offene Dienste vor allem in Früh 2", tot["Frueh2"] > 3 * (tot["Spaet"] + tot["Nacht"]))
    check("Spät/Nacht offen trotz 2 Personen im Früh: höchstens 5 Tage in 3 Monaten (nur wenn Regeln es verhindern)", tot["pull"] <= 5, str(tot["pull"]))
    check("Höchstens 5 Nächte pro Person und Monat", tot["nmax"] <= 5, str(tot["nmax"]))
    check("Keine JS-Fehler", not errs, str(errs[:2]))
finish()
