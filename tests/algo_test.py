import json, base64, time, random, shutil
from common import *
DATA = {"employees":[{"name":"FA Eins","percent":100,"vacation":30,"role":"FA"},{"name":"FA Zwei","percent":100,"vacation":30,"role":"FA"},{"name":"FA Drei","percent":80,"vacation":30,"role":"FA"},{"name":"FA Vier","percent":100,"vacation":30,"role":"FA"},{"name":"FA Fünf","percent":100,"vacation":30,"role":"FA"},{"name":"AA Eins","percent":100,"vacation":30,"role":"AA"},{"name":"AA Zwei","percent":80,"vacation":30,"role":"AA"},{"name":"AA Drei","percent":100,"vacation":30,"role":"AA"}],
  "wishes":{"2026-12-7":{"FA Eins":"KEIN_Frueh"},"2026-12-8":{"FA Eins":"KEIN_Frueh"},"2026-12-9":{"AA Eins":"Urlaub"},"2026-12-10":{"AA Eins":"Urlaub","AA Zwei":"Frueh"}},
  "saalNights":{"2026-12-15":True,"2026-12-16":True},"permanentRules":[],"currentYear":2026,"currentMonth":12,
  "currentPlan":{"15_Nacht":"SAAL","1_Frueh":"FA Eins"},"currentStats":None}
VERIFY = r"""(mk)=>{
  const e = data.plans[mk]; const plan=e.plan; const [y,m]=mk.split('-').map(Number);
  data.currentYear=y; data.currentMonth=m; const H=getHolidays(y); const days=getDaysInMonth(y,m);
  const emps=monthEmployees(mk); const role=id=>emps.find(x=>x.id===id)?.role;
  const out={days, wd:0, wdTwoEarly:0, wdFA:0, weOne:0, problems:[]};
  const slotsOf=(d,id)=>Object.keys(SHIFT_TYPES).filter(s=>plan[`${d}_${s}`]===id).concat(plan[`${d}_AZV_${id}`]?['AZV']:[]);
  for(let d=1; d<=days; d++){
    const we=isWEorHoliday(d,H);
    if(!we){ out.wd++;
      const f1=plan[`${d}_Frueh`], f2=plan[`${d}_Frueh2`];
      if(f1&&f2) out.wdTwoEarly++;
      if(f1&&f2&&f1===f2) out.problems.push(`d${d}: ista osoba 2x Früh`);
      if(role(f1)==='FA'||role(f2)==='FA') out.wdFA++;
      if(plan[`${d}_WE_Tag`]||plan[`${d}_WE_Nacht`]) out.problems.push(`d${d}: WE smena radnim danom`);
    } else {
      if(plan[`${d}_WE_Tag`]) out.weOne++;
      for(const s of ['Frueh','Frueh2','Spaet','Nacht']) if(plan[`${d}_${s}`]) out.problems.push(`d${d}: radna smena vikendom (${s})`);
    }
    for(const x of emps){
      const sl=slotsOf(d,x.id); if(sl.length>1) out.problems.push(`d${d} ${x.name}: više smena ${sl}`);
      const dk=`${y}-${m}-${d}`, w=data.wishes[dk]?.[x.id];
      if(w==='Urlaub' && sl.some(s=>s!=='AZV')) out.problems.push(`d${d} ${x.name}: radi na godišnjem`);
      if(w==='KEIN_Frueh' && sl.some(s=>['Frueh','Frueh2','WE_Tag'].includes(s))) out.problems.push(`d${d} ${x.name}: Früh uprkos KEIN_Frueh`);
      if(d>1){ const prev=slotsOf(d-1,x.id);
        if(prev.includes('Spaet') && sl.some(s=>['Frueh','Frueh2','WE_Tag'].includes(s))) out.problems.push(`d${d} ${x.name}: Früh posle Spät`);
        if((prev.includes('Nacht')||prev.includes('WE_Nacht')) && sl.some(s=>['Frueh','Frueh2','Spaet','WE_Tag'].includes(s))) out.problems.push(`d${d} ${x.name}: dnevna posle noćne`);
      }
    }
  }
  out.saal = JSON.stringify(data).includes('SAAL') || ('saalNights' in data);
  return out; }"""
GEN = "async()=>{runGeneratePlan(); const t=Date.now(); while(Date.now()-t<60000){await new Promise(r=>setTimeout(r,100)); if(document.getElementById('toast').textContent.startsWith('Fertig')) break;} document.getElementById('toast').textContent=''; }"
with sync_playwright() as p:
    b=launch(p)
    ctx=b.new_context(viewport={'width':1200,'height':900}); pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg)
    pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(DATA)}))"); pg.reload(); pg.wait_for_timeout(400)
    check("Stari Saal podaci obrisani pri učitavanju", pg.evaluate("!('saalNights' in data) && !JSON.stringify(data).includes('SAAL')"))
    pg.click("text=📝 Wünsche"); pg.wait_for_timeout(150)
    check("Wünsche: nema Saal kartice", "Saalanästhesist" not in pg.inner_text("#page-wishes"))
    pg.click("text=📋 Plan"); pg.evaluate("data.currentPlan=null; saveData()")
    for i,mk in enumerate(['2026-12','2027-01','2027-02']):
        if i: pg.evaluate("changeMonth(1)")
        pg.evaluate(GEN)
        r = pg.evaluate(VERIFY, mk)
        check(f"{mk}: radni dani sa 2 u Früh", r['wdTwoEarly']==r['wd'], f"{r['wdTwoEarly']}/{r['wd']}")
        check(f"{mk}: radni dani sa FA u Früh", r['wdFA']==r['wd'], f"{r['wdFA']}/{r['wd']}")
        check(f"{mk}: vikend/praznik 1 dnevna", r['weOne']==r['days']-r['wd'], f"{r['weOne']}/{r['days']-r['wd']}")
        check(f"{mk}: pravila poštovana (odmor, želje, dupli)", not r['problems'], "; ".join(r['problems'][:5]))
        check(f"{mk}: nema SAAL", not r['saal'])
    pg.evaluate("changeMonth(-1)"); pg.evaluate("changeMonth(-1)")
    check("Plan: nema reda Saalanästhesist", "Saalanästhesist" not in pg.inner_text("#planGrid"))
    st = pg.evaluate("[...document.querySelectorAll('.stat-card')].map(c=>c.innerText.replace('\\n',' '))")
    print("   kartice:", st)
    # FD counter row values for first week
    fd = pg.evaluate("[...[...document.querySelectorAll('.plan-table tbody tr')].find(r=>r.cells[0].textContent==='FD').cells].slice(1,8).map(c=>c.textContent+':'+c.style.color)")
    print("   FD 1-7:", fd)
    check("FD brojač: radni dan 2 zeleno", any(x.startswith('2:') and 'success' in x for x in fd))
    # manual edit: free early slot then replacement
    plan_ids = pg.evaluate("monthEmployees().map(e=>e.id)")
    d = pg.evaluate("(()=>{for(let d=1;d<=31;d++) if(!isWEorHoliday(d,getHolidays(2026))) return d})()")
    pg.evaluate(f"delete data.currentPlan['{d}_Frueh2']; saveData()")
    who = pg.evaluate(f"monthEmployees().find(e=>!Object.keys(SHIFT_TYPES).some(s=>data.currentPlan['{d}_'+s]===e.id) && !data.currentPlan['{d}_AZV_'+e.id]) ?.id || monthEmployees().find(e=>data.currentPlan['{d}_AZV_'+e.id])?.id")
    pg.evaluate(f"assignToEmp('{who}',{d},'Frueh',true)"); pg.wait_for_timeout(100)
    check("Ručno: Früh popunjava slobodno 2. mesto", pg.evaluate(f"data.currentPlan['{d}_Frueh2']==='{who}'"))
    other = pg.evaluate(f"monthEmployees().find(e=>e.id!=='{who}' && e.id!==data.currentPlan['{d}_Frueh'])?.id")
    pg.evaluate(f"assignToEmp('{other}',{d},'Frueh',true)"); pg.wait_for_timeout(100)
    check("Ručno: 3. osoba zamenjuje mesto 2 uz poruku", pg.evaluate(f"data.currentPlan['{d}_Frueh2']==='{other}'") and "Frühdienst genommen" in pg.inner_text("#toast"), pg.inner_text("#toast"))
    print("errors:", errs)
finish()
