import json, base64, time, random, shutil
from common import *
D={"employees":[{"name":n,"percent":p,"vacation":30,"role":r} for n,p,r in [("Hagen",100,"FA"),("Karl",80,"FA"),("Birgit",80,"FA"),("Jovan",100,"FA"),("Erik",100,"FA"),("Constantin",100,"AA"),("Katja",80,"AA")]],
   "wishes":{"2027-1-4":{"Katja":"Urlaub"},"2027-1-5":{"Katja":"Urlaub"},"2027-1-9":{"Katja":"Urlaub"},"2027-1-12":{"Katja":"KEIN_Nacht"},"2027-1-14":{"Katja":"Frueh"}},
   "permanentRules":[],"currentYear":2026,"currentMonth":12}
GEN = "async()=>{document.getElementById('toast').textContent=''; runGeneratePlan(); while(document.getElementById('toast').textContent.startsWith('Fertig')===false) await new Promise(r=>setTimeout(r,100));}"
with sync_playwright() as p:
    b=launch(p)
    ctx=b.new_context(viewport={'width':430,'height':1400}); ctx.add_init_script(MOCK); pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg)
    pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    K = pg.evaluate("data.employees.find(e=>e.name==='Katja').id")
    pg.evaluate(GEN)                                     # Dec
    pg.click("text=👥 Team"); pg.wait_for_timeout(100)
    pg.evaluate(f"openProfile('{K}')"); pg.wait_for_timeout(100)
    check("Profil se otvara", pg.is_visible("#profileModal") and "Katja" in pg.inner_text("#profileTitle"))
    pg.fill("#profileCarry","12"); pg.evaluate("saveOvertimeCarry()"); pg.wait_for_timeout(100)
    decEnd = pg.evaluate(f"overtimeEnd(findEmployee('{K}'),'2026-12')")
    decStats = pg.evaluate(f"computeMonthStats('{K}','2026-12')")
    check("Dec: kraj = 12 + (ist − soll)", abs(decEnd - (12 + decStats['actual']-decStats['target']))<0.01, f"{decEnd:.1f}")
    check("Dec: oznaka 'manuell'", "manuell" in pg.inner_text("#profileBody"))
    pg.evaluate("closeModal('profileModal')"); pg.evaluate("changeMonth(1)"); pg.evaluate(GEN)   # Jan
    carryJan = pg.evaluate(f"overtimeCarry(findEmployee('{K}'),'2027-01')")
    check("Jan: prenos automatski iz decembra", abs(carryJan['value']-decEnd)<0.01 and not carryJan['manual'], f"{carryJan}")
    pg.evaluate("changeMonth(1)"); pg.evaluate(GEN)   # Feb
    pg.evaluate("changeMonth(-1)")                    # back to Jan
    pg.evaluate(f"openProfile('{K}')"); pg.fill("#profileCarry","-5"); pg.evaluate("saveOvertimeCarry()")
    janEnd = pg.evaluate(f"overtimeEnd(findEmployee('{K}'),'2027-01')"); janS=pg.evaluate(f"computeMonthStats('{K}','2027-01')")
    check("Jan ručno −5: kraj = −5 + delta", abs(janEnd-(-5+janS['actual']-janS['target']))<0.01, f"{janEnd:.1f}")
    check("Feb: prenos prati ručnu izmenu januara", abs(pg.evaluate(f"overtimeCarry(findEmployee('{K}'),'2027-02').value")-janEnd)<0.01)
    check("Dec ostaje nepromenjen", abs(pg.evaluate(f"overtimeEnd(findEmployee('{K}'),'2026-12')")-decEnd)<0.01)
    pg.evaluate("resetOvertimeCarry()")
    check("Automatski: Jan opet iz decembra", abs(pg.evaluate(f"overtimeCarry(findEmployee('{K}'),'2027-01').value")-decEnd)<0.01)
    body = pg.inner_text("#profileBody")
    # vacation 2027: Jan 4,5 workdays; Jan 9 is Saturday (not counted)
    check("Godišnji 2027: 2 dana (subota se ne računa)", pg.evaluate(f"vacationOfYear(findEmployee('{K}'),2027).used")==2)
    pg.fill("#profileVacCarry","5"); pg.evaluate("saveVacationCarry(2027)"); pg.wait_for_timeout(100)
    v = pg.evaluate(f"vacationOfYear(findEmployee('{K}'),2027)")
    check("Resturlaub 5: preostalo 30+5−2=33", v['left']==33, str(v))
    # wishes next month: viewing Dec -> Jan wishes
    pg.evaluate("closeModal('profileModal')"); pg.evaluate("changeMonth(-1)"); pg.evaluate(f"openProfile('{K}')")
    body = pg.inner_text("#profileBody")
    check("Dec profil: želje za januar sa ✓/✗", "Wünsche Januar 2027" in body and ("✓" in body or "✗" in body), body[body.find("Wünsche"):][:160].replace("\n"," | "))
    ws = pg.evaluate(f"wishesOfMonth('{K}','2027-01')")
    check("Urlaub ispunjen (bez smene)", all(w['ok'] for w in ws if w['w']=='Urlaub'))
    pg.evaluate("closeModal('profileModal')"); pg.evaluate("changeMonth(1)"); pg.evaluate("changeMonth(1)"); pg.evaluate(f"openProfile('{K}')")
    check("Feb profil: mart bez plana → 'offen' ili bez želja", "Wünsche März 2027" in pg.inner_text("#profileBody"))
    pg.evaluate("closeModal('profileModal')"); pg.evaluate("changeMonth(1)"); pg.evaluate(f"openProfile('{K}')")
    body = pg.inner_text("#profileBody")
    check("Mart: prosek iz 3 meseca", "aus 3 Monaten" in body, body[body.find("Dienste"):][:120].replace("\n"," | "))
    avg = pg.evaluate(f"(()=>{{const m=['2026-12','2027-01','2027-02'].map(x=>computeMonthStats('{K}',x)); return m.reduce((a,x)=>a+x.early,0)/3}})()")
    check("Prosek Früh tačan", f"{round(avg*10)/10}".replace('.',',').rstrip('0').rstrip(',') in body or str(round(avg,1)).replace('.',',') in body, f"{avg:.2f}")
    pg.evaluate("closeModal('profileModal')")
    # new employee in March: carry 0
    pg.click("text=👥 Team"); pg.fill("#empName","Neu Kollege"); pg.click("text=+ Hinzufügen"); pg.wait_for_timeout(100)
    N = pg.evaluate("data.employees.find(e=>e.name==='Neu Kollege').id")
    check("Novi radnik: prenos 0", pg.evaluate(f"overtimeCarry(findEmployee('{N}'),'2027-03').value")==0)
    check("Team lista prikazuje ⏱️ sate", "⏱️" in pg.inner_text("#empList"))
    # GitHub roundtrip
    pg.evaluate("ghSettings={owner:'o',repo:'r',path:'daten.json',token:'TESTTOKEN'};ghSaveSettings();ghNewStorage=true;openGitHubUnlock()")
    pg.fill("#ghPassword","geheim123!"); pg.fill("#ghPassword2","geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(4000)
    txt=base64.b64decode(pg.evaluate("JSON.parse(localStorage.getItem('MOCK')).file")).decode()
    check("GitHub: bez imena", not any(n in txt for n in ["Hagen","Katja","Karl","Neu Kollege"]))
    snap = pg.evaluate("JSON.stringify(data.employees.map(e=>[e.id,e.overtimeCarry,e.vacationCarry]))")
    pg.evaluate("""(()=>{const keep={MOCK:localStorage.getItem('MOCK'),gh:localStorage.getItem('dienstplaner_github')};localStorage.clear();localStorage.setItem('MOCK',keep.MOCK);localStorage.setItem('dienstplaner_github',keep.gh);})()""")
    pg.reload(); pg.wait_for_timeout(400); pg.fill("#ghPassword","geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(4000)
    check("GitHub: prenos i resturlaub vraćeni", pg.evaluate("JSON.stringify(data.employees.map(e=>[e.id,e.overtimeCarry,e.vacationCarry]))")==snap)
    print("errors:", errs)
finish()
