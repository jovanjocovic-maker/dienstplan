import json, base64, time, random, shutil
from common import *
import json, time
D={"employees":[{"name":n,"percent":p,"vacation":30,"role":r} for n,p,r in [("Hagen",100,"FA"),("Karl",100,"FA"),("Birgit",100,"FA"),("Jovan",100,"FA"),("Erik",50,"FA"),("Constantin",100,"AA"),("Katja",100,"AA"),("Mia",100,"AA")]],
   "wishes":{},"permanentRules":[],"currentYear":2027,"currentMonth":1}
GEN = "async()=>{document.getElementById('toast').textContent=''; runGeneratePlan(); while(!document.getElementById('toast').textContent.startsWith('Fertig')) await new Promise(r=>setTimeout(r,100));}"
with sync_playwright() as p:
    b=launch(p); pg=b.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg)
    pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    ids = pg.evaluate("Object.fromEntries(data.employees.map(e=>[e.name,e.id]))")
    # balance: Hagen +30h, Katja -30h carry at start
    pg.evaluate(f"findEmployee('{ids['Hagen']}').overtimeCarry={{'2027-01':30}}; findEmployee('{ids['Katja']}').overtimeCarry={{'2027-01':-30}}; saveData()")
    t=time.time(); pg.evaluate(GEN); dt=time.time()-t
    st = pg.evaluate("data.currentStats")
    H, K, C = st[ids['Hagen']], st[ids['Katja']], st[ids['Constantin']]
    print(f"   Hagen (+30): Ist {H['actual']} Soll {H['target']:.0f} | Katja (−30): Ist {K['actual']} Soll {K['target']:.0f} | Constantin (0): Ist {C['actual']} | Zeit {dt:.1f}s")
    check("Plus-sati: Hagen dobija manje sati od Constantina", H['actual'] < C['actual'])
    check("Minus-sati: Katja dobija više sati od Constantina", K['actual'] > C['actual'])
    check("Generisanje i dalje brzo (< 5 s)", dt < 5, f"{dt:.1f}s")
    # nights scaled by percent
    erik = st[ids['Erik']]
    check("50 %: najviše 5 noćnih (granica važi za sve)", erik['night'] <= 5, f"Erik noćne {erik['night']}")
    # fairness over months: give Mia many weekends in previous 6 months
    pg.evaluate(f"""(()=>{{ for (let m=7;m<=12;m++){{ const mk='2026-'+String(m).padStart(2,'0'); data.plans[mk]={{month:mk, plan:{{'5_WE_Tag':'{ids['Mia']}','6_WE_Tag':'{ids['Mia']}','12_WE_Tag':'{ids['Mia']}','13_WE_Tag':'{ids['Mia']}','19_WE_Nacht':'{ids['Mia']}','20_WE_Nacht':'{ids['Mia']}'}}, stats:{{}}}}; }} saveData(); }})()""")
    totals={k:0 for k in ids}
    for run in range(5):
        pg.evaluate("data.currentPlan=null; saveData()"); pg.evaluate(GEN)
        s=pg.evaluate("data.currentStats")
        for n,i in ids.items(): totals[n]+=s[i]['weekend']
    others=[totals[n] for n in ["Hagen","Karl","Birgit","Jovan","Constantin","Katja"]]
    print("   vikendi (5 planova):", totals)
    check("Mia (mnogo vikenda prethodnih 6 meseci) dobija manje vikenda", totals['Mia'] < sum(others)/len(others), f"Mia {totals['Mia']} vs prosek {sum(others)/len(others):.1f}")
    print("errors:", errs)
finish()
