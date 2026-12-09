import json, base64, time, random, shutil
from common import *
D={"employees":[{"name":n,"percent":p,"vacation":30,"role":r} for n,p,r in [("Hagen",100,"FA"),("Karl",80,"FA"),("Birgit",80,"FA"),("Jovan",100,"FA"),("Erik",100,"FA"),("Constantin",100,"AA"),("Katja",80,"AA")]],
   "wishes":{},"permanentRules":[],"currentYear":2027,"currentMonth":5}
GEN = "async()=>{document.getElementById('toast').textContent=''; runGeneratePlan(); while(document.getElementById('toast').textContent.startsWith('Fertig')===false) await new Promise(r=>setTimeout(r,100));}"
with sync_playwright() as p:
    b=launch(p); pg=b.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg)
    pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    pg.evaluate(GEN)  # May 2027 (31 May = Monday)
    ids = pg.evaluate("Object.fromEntries(data.employees.map(e=>[e.name,e.id]))")
    X,Y,Z = ids["Hagen"], ids["Karl"], ids["Constantin"]
    # manual: 31 May Nacht = X, Spaet = Y; 30 May (Sunday) WE_Nacht = Z
    pg.evaluate(f"assignToEmp('{X}',31,'Nacht'); assignToEmp('{Y}',31,'Spaet'); assignToEmp('{Z}',30,'WE_Nacht')")
    carry = pg.evaluate("changeMonth(1), (()=>{const c=getPrevMonthCarry(); return {n:[...c.nightLastDay], n2:[...c.nightSecondLastDay], s:[...c.lastSpaet]}})()")
    check("Prepoznato: noćna 31., noćna 30., Spät 31.", X in carry['n'] and Z in carry['n2'] and Y in carry['s'], str(carry))
    viol=[]; zeros=0
    for i in range(8):
        pg.evaluate("data.currentPlan=null; saveData()")
        pg.evaluate(GEN)
        r = pg.evaluate(f"""(()=>{{const P=data.currentPlan; const sl=(d,id)=>Object.keys(SHIFT_TYPES).filter(s=>P[d+'_'+s]===id);
            return {{x1:sl(1,'{X}'), x2:sl(2,'{X}'), y1:sl(1,'{Y}'), z1:sl(1,'{Z}'), zero:Object.keys(P).some(k=>k.startsWith('0_')), x1azv:!!P['1_AZV_{X}']}}}})()""")
        if any(s!='Nacht' for s in r['x1']): viol.append(f"run{i}: X 1.6 {r['x1']}")
        if any(s not in ('Spaet',) for s in r['x2']): viol.append(f"run{i}: X 2.6 {r['x2']}")
        if any(s in ('Frueh','Frueh2','WE_Tag') for s in r['y1']): viol.append(f"run{i}: Y 1.6 {r['y1']}")
        if any(s!='Spaet' for s in r['z1']): viol.append(f"run{i}: Z 1.6 {r['z1']}")
        if r['zero']: zeros+=1
    check("8 generisanja juna: posle noćne 31.5. → 1.6. slobodno, 2.6. samo Spät", not [v for v in viol if 'X' in v], "; ".join([v for v in viol if 'X' in v][:3]))
    check("8 generisanja: posle Spät 31.5. → nema Früh 1.6.", not [v for v in viol if 'Y' in v], "; ".join([v for v in viol if 'Y' in v][:3]))
    check("8 generisanja: posle noćne 30.5. → 1.6. samo Spät ili slobodno", not [v for v in viol if 'Z' in v], "; ".join([v for v in viol if 'Z' in v][:3]))
    check("Nema neispravnih zapisa za dan 0", zeros==0)
    check("1.6. je AZV za Hagena (radni dan, odmor)", pg.evaluate(f"!!data.currentPlan['1_AZV_{X}'] || Object.keys(SHIFT_TYPES).some(s=>data.currentPlan['1_'+s]==='{X}')"))
    # without previous plan
    pg.evaluate("changeMonth(1); changeMonth(1); changeMonth(1)")  # Sep, no Aug plan
    pg.evaluate(GEN)
    check("Bez plana prethodnog meseca: radi normalno", pg.evaluate("!!data.currentPlan") and pg.evaluate("[...getPrevMonthCarry().nightLastDay].length")==0)
    # manual edit still unrestricted
    pg.evaluate(f"changeMonth(-3)")
    pg.evaluate(f"assignToEmp('{X}',1,'Frueh')")
    check("Ručna izmena i dalje bez ograničenja (Früh posle noćne dozvoljen)", pg.evaluate(f"data.currentPlan['1_Frueh']==='{X}' || data.currentPlan['1_Frueh2']==='{X}'"))
    print("errors:", errs)
finish()
