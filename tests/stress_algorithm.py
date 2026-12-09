import json, base64, time, random, shutil
from common import *
import json, random, time, base64
STRESS_JS = open(TESTS / 'stress.js').read()
WISH_TYPES = ['Urlaub','FREI','Frueh','Spaet','Nacht','KEIN_Frueh','KEIN_Spaet','KEIN_Nacht','KEIN_WE','RTH']

def team(rng, n, fa_ratio=0.6, names=None):
    out=[]
    for i in range(n):
        out.append({"name": (names[i] if names else f"Person {i+1}"), "percent": rng.choice([100,100,100,80,80,60,50]), "vacation":30, "role": "FA" if rng.random()<fa_ratio else "AA"})
    return out

def random_wishes(rng, emps, y, months, density):
    w={}
    for (yy,mm) in months:
        import calendar
        for d in range(1, calendar.monthrange(yy,mm)[1]+1):
            for e in emps:
                if rng.random()<density:
                    w.setdefault(f"{yy}-{mm}-{d}",{})[e["name"]] = rng.choice(WISH_TYPES)
    return w

def scenario_runs():
    rng = random.Random(int(sys.argv[1]) if len(sys.argv) > 1 else 2026)
    S=[]
    # random scenarios
    for i in range(14):
        n = rng.choice([5,6,7,7,8,9,10])
        emps = team(rng, n)
        y = rng.choice([2026,2027]); m = rng.randint(1,12)
        months=[(y,m)]
        for k in range(2):
            mm=months[-1][1]+1; yy=months[-1][0]
            if mm>12: mm=1; yy+=1
            months.append((yy,mm))
        rules=[]
        if rng.random()<0.5:
            e=rng.choice(emps); rules.append({"employee":e["name"],"weekdays":rng.sample(range(5),2),"allowedShifts":rng.sample(["Frueh","Spaet","Nacht","FREI"],2)})
        S.append((f"Zufall {i+1}: {n} Pers., ab {m}/{y}", {"employees":emps,"wishes":random_wishes(rng,emps,y,months,rng.choice([0.03,0.08,0.15])),"permanentRules":rules,"currentYear":y,"currentMonth":m}, len(months)))
    # edge cases
    S.append(("Rand: nur 3 Personen", {"employees":team(rng,3,0.7),"wishes":{},"permanentRules":[],"currentYear":2027,"currentMonth":3}, 2))
    S.append(("Rand: kein Facharzt", {"employees":team(rng,7,0.0),"wishes":{},"permanentRules":[],"currentYear":2027,"currentMonth":3}, 1))
    S.append(("Rand: nur Fachärzte", {"employees":team(rng,7,1.0),"wishes":{},"permanentRules":[],"currentYear":2027,"currentMonth":3}, 1))
    t=team(rng,7); t[0]["percent"]=0
    S.append(("Rand: Mitarbeiter mit 0 %", {"employees":t,"wishes":{},"permanentRules":[],"currentYear":2027,"currentMonth":4}, 1))
    t=team(rng,7); S.append(("Rand: alle Urlaub am 10.", {"employees":t,"wishes":{"2027-3-10":{e["name"]:"Urlaub" for e in t}},"permanentRules":[],"currentYear":2027,"currentMonth":3}, 1))
    t=team(rng,7); w={}
    for d in range(1,32): w[f"2027-3-{d}"]={e["name"]:"KEIN_Nacht" for e in t}
    S.append(("Rand: alle KEIN_Nacht ganzer Monat", {"employees":t,"wishes":w,"permanentRules":[],"currentYear":2027,"currentMonth":3}, 1))
    t=team(rng,7); S.append(("Rand: Jahreswechsel Dez→Jan", {"employees":t,"wishes":random_wishes(rng,t,2026,[(2026,12),(2027,1)],0.08),"permanentRules":[],"currentYear":2026,"currentMonth":12}, 2))
    t=team(rng,7); S.append(("Rand: Februar Schaltjahr 2028", {"employees":t,"wishes":{},"permanentRules":[],"currentYear":2028,"currentMonth":1}, 3))
    t=team(rng,15); S.append(("Rand: großes Team 15", {"employees":t,"wishes":random_wishes(rng,t,2027,[(2027,6)],0.05),"permanentRules":[],"currentYear":2027,"currentMonth":6}, 1))
    t=team(rng,7); S.append(("Rand: viele Wünsche (30 %)", {"employees":t,"wishes":random_wishes(rng,t,2027,[(2027,5)],0.30),"permanentRules":[],"currentYear":2027,"currentMonth":5}, 1))
    t=team(rng,7); rules=[{"employee":e["name"],"weekdays":[0,1,2,3,4],"allowedShifts":["Frueh"]} for e in t[:4]]
    S.append(("Rand: harte Dauerregeln (4× nur Früh)", {"employees":t,"wishes":{},"permanentRules":rules,"currentYear":2027,"currentMonth":9}, 1))
    return S

with sync_playwright() as p:
    b=launch(p)
    report=[]
    t0=time.time()
    for name, D, nmonths in scenario_runs():
        ctx=b.new_context(); pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        offline(pg)
        pg.goto(URL); pg.wait_for_timeout(200)
        pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(250)
        pg.evaluate(STRESS_JS)
        res=[]
        for k in range(nmonths):
            if k: pg.evaluate("changeMonth(1)")
            ts=time.time(); ok = pg.evaluate("__generateSync()"); dt=time.time()-ts
            r = pg.evaluate("__checkPlan(monthKey())") if ok else {"error":"kein Ergebnis"}
            r["mk"]=pg.evaluate("monthKey()"); r["sec"]=round(dt,1)
            res.append(r)
        report.append((name,res,errs)); ctx.close()
        check(name, sum(len(r.get('violations',[])) for r in res)==0 and not errs and all('error' not in r for r in res))
        bad=sum(len(r.get('violations',[])) for r in res)
        print(f"{'✅' if bad==0 and not errs else '❌'} {name}: " + " | ".join(f"{r['mk']} Lücken {r.get('gaps')} FA-fehlt {r.get('faMiss')} Nacht-max {r.get('maxNightRun')} Arbeit-max {r.get('maxWorkRun')} Δh {round(r.get('minDiff',0))}…{round(r.get('maxDiff',0))} ({r['sec']}s)" + (f" VERSTÖSSE {len(r['violations'])}: {r['violations'][:3]}" if r.get('violations') else "") + (f" {r.get('error')}" if r.get('error') else "") for r in res) + (f" ERR {errs}" if errs else ""))
    print("Zeit gesamt", round(time.time()-t0), "s")
    pass
finish()
