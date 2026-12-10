"""
v16.20–v16.24: FREI = AZV (minus sati), zaključan mesec štiti želje, trajna pravila
(AZV, „nicht erlaubt“, važenje, izmena, odlazak iz tima), plan samo mesec po mesec,
Excel sa bojama / fiksiranim redovima / listom Statistik.
"""
import json, shutil
from common import *
D={"employees":[{"name":n,"percent":p,"vacation":30,"role":r} for n,p,r in [("Hagen",100,"FA"),("Karl",80,"FA"),("Birgit",80,"FA"),("Jovan",100,"FA"),("Erik",100,"FA"),("Constantin",100,"AA"),("Katja",80,"AA")]],
   "wishes":{},"permanentRules":[],"currentYear":2027,"currentMonth":1}
GEN = "async()=>{document.getElementById('toast').textContent=''; runGeneratePlan(); while(!document.getElementById('toast').textContent.startsWith('Fertig')) await new Promise(r=>setTimeout(r,100));}"
with sync_playwright() as p:
    b=launch(p); ctx=b.new_context(viewport={'width':1200,'height':900}, accept_downloads=True); pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg)
    pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    ids = pg.evaluate("Object.fromEntries(data.employees.map(e=>[e.name,e.id]))")
    K, H, KA = ids["Katja"], ids["Hagen"], ids["Karl"]

    # ---- 1. FREI = minus sati ----
    check("Novi podaci: FREI = minus od početka", pg.evaluate("data.freiMinusFrom")=="0000-00")
    t0 = pg.evaluate(f"computeMonthStats('{H}','2027-01').target")
    pg.evaluate(f"data.wishes['2027-1-5']={{'{H}':'FREI'}}; data.wishes['2027-1-6']={{'{H}':'Urlaub'}}; saveData()")
    t1 = pg.evaluate(f"computeMonthStats('{H}','2027-01').target")
    check("FREI ostaje u cilju (minus sati), Urlaub ne", abs((t0-t1)-8)<0.01, f"{t0} → {t1}")
    pg.evaluate(GEN)
    check("Algoritam: isti cilj kao statistika", abs(pg.evaluate(f"data.currentStats['{H}'].target")-t1)<0.01)
    check("FREI dan u planu = AZV", pg.evaluate(f"!!data.currentPlan['5_AZV_{H}']"))
    # Stari podaci: zaključani meseci zadržavaju staro računanje
    old = pg.evaluate("""(()=>{ const d={plans:{'2026-11':{plan:{}},'2026-12':{plan:{}}}, lockedMonths:{'2026-11':true}}; const save={...data};
        data.plans=d.plans; data.lockedMonths=d.lockedMonths; delete data.freiMinusFrom; initFreiMinusFrom(); const r=data.freiMinusFrom;
        const a=wishSkipsTarget('FREI','2026-11'), c=wishSkipsTarget('FREI','2026-12'); data={...save}; return [r,a,c]; })()""")
    check("Stari podaci: nova računica od prvog otključanog meseca", old==["2026-12",True,False], str(old))

    # ---- 2. zaključan mesec štiti želje ----
    pg.click("#lockMonthBtn"); pg.wait_for_timeout(100)
    pg.click("text=📝 Wünsche"); pg.wait_for_timeout(150)
    check("Wünsche: poruka 🔒 i dugme isključeno", "abgeschlossen" in pg.inner_text("#wishLockInfo") and pg.evaluate("document.getElementById('wishAddBtn').disabled"))
    pg.evaluate(f"selectedWishDays=new Set([12]); document.getElementById('wishEmp').value='{K}'; addWish()")
    check("Zaključan mesec: nova želja odbijena", pg.evaluate(f"!data.wishes['2027-1-12']"))
    pg.evaluate(f"deleteWish('2027-1-5','{H}')")
    check("Zaključan mesec: brisanje želje odbijeno", pg.evaluate(f"data.wishes['2027-1-5']?.['{H}']==='FREI'"))
    pg.select_option("#wishEmp", K); pg.select_option("#wishType","Urlaub")
    pg.fill("#wishFrom","2027-01-25"); pg.fill("#wishTo","2027-02-05"); pg.click("text=+ Zeitraum speichern"); pg.wait_for_timeout(100)
    jan = pg.evaluate(f"Object.keys(data.wishes).filter(k=>k.startsWith('2027-1-') && data.wishes[k]['{K}']==='Urlaub').length")
    feb = pg.evaluate(f"Object.keys(data.wishes).filter(k=>k.startsWith('2027-2-') && data.wishes[k]['{K}']==='Urlaub').length")
    check("Period preko zaključanog meseca: samo februar", jan==0 and feb==5, f"jan {jan}, feb {feb}")
    check("Poruka: preskočeni dani", "übersprungen" in pg.inner_text("#toast"), pg.inner_text("#toast"))

    # ---- 5/6. mesec po mesec ----
    pg.click("text=📋 Plan")
    pg.evaluate("changeMonth(2)")   # mart, februar nema plan
    pg.evaluate("generatePlan()"); pg.wait_for_timeout(100)
    check("Mart pre februara: odbijeno", "Februar 2027" in pg.inner_text("#toast") and not pg.evaluate("data.currentPlan"), pg.inner_text("#toast"))
    pg.evaluate("changeMonth(-1)")
    pg.evaluate(GEN)
    check("Februar posle zaključanog januara: dozvoljeno", pg.evaluate("!!data.currentPlan"))
    pg.evaluate("changeMonth(1)"); pg.evaluate("generatePlan()"); pg.wait_for_timeout(100)
    check("Mart dok je februar otvoren: odbijeno", "abschließen" in pg.inner_text("#toast") and not pg.evaluate("data.currentPlan"), pg.inner_text("#toast"))
    pg.evaluate("changeMonth(-1)")

    # ---- Excel ----
    with pg.expect_download() as dl: pg.click("text=📊 Excel")
    pg.wait_for_timeout(200)
    check("Posle exporta: pitanje 'Monat jetzt abschließen?'", pg.is_visible("#deleteModal") and "abschließen" in pg.inner_text("#deleteTitle"))
    pg.click("#deleteBtn"); pg.wait_for_timeout(100)
    check("Potvrda: februar zaključan", pg.evaluate("isMonthLocked('2027-02')"))
    import openpyxl
    f = '/tmp/dienstplaner_upgrade_test.xlsx'; shutil.copy(dl.value.path(), f)
    wb = openpyxl.load_workbook(f)
    check("Excel: listovi Dienstplan i Statistik", wb.sheetnames==["Dienstplan","Statistik"], str(wb.sheetnames))
    ws = wb["Dienstplan"]
    check("Excel: fiksirano ime + zaglavlje (C4)", ws.freeze_panes=="C4", str(ws.freeze_panes))
    hdr = [c.value for c in ws[2]]
    sat = hdr.index(6)+1          # 6.2.2027 = subota
    fill = lambda c: (c.fill.fgColor.rgb or '')[-6:] if c.fill and c.fill.fill_type=='solid' else ''
    check("Excel: vikend sivo", fill(ws.cell(2, sat))=="7F7F7F" and all(fill(ws.cell(r, sat)) in ("D9D9D9","BDD7EE","C6EFCE","F8CBAD") for r in range(4, 11)))
    krow = next(r for r in range(4, 11) if ws.cell(r,1).value=="Katja")
    kcode = [(ws.cell(krow,c).value, fill(ws.cell(krow,c))) for c in range(3, ws.max_column+1)]
    check("Excel: Urlaub zeleno", any(v=='U' and f=="C6EFCE" for v,f in kcode), str(kcode[:6]))
    allc = [(ws.cell(r,c).value, fill(ws.cell(r,c))) for r in range(4,11) for c in range(3, 31)]
    check("Excel: noć plavo, AZV žuto", all(f=="BDD7EE" for v,f in allc if v=='N') and all(f=="FFEB9C" for v,f in allc if v=='AZV') and any(v=='N' for v,f in allc))
    check("Excel: vikend dan = F (bez posebnog koda)", not any(v in ('WT','T') for v,f in allc))
    check("Excel: procenat u posebnoj koloni", ws.cell(krow,2).value==80 and ws.cell(krow,1).value=="Katja")
    st = wb["Statistik"]
    srow = [c.value for c in next(r for r in st.iter_rows() if r[0].value=="Hagen")]
    hs = pg.evaluate(f"computeMonthStats('{H}','2027-02')")
    check("Statistik: Soll/Ist kao u aplikaciji", abs(srow[3]-round(hs['target'],1))<0.06 and abs(srow[4]-round(hs['actual'],1))<0.06, str(srow[:8]))
    check("Statistik: fiksirano zaglavlje", st.freeze_panes=="B3", str(st.freeze_panes))

    # ---- trajna pravila ----
    pg.evaluate("changeMonth(1)")   # mart
    pg.click("text=⚙️ Regeln"); pg.wait_for_timeout(150)
    check("Pravila: dugme AZV umesto Frei", "AZV" in pg.inner_text("#ruleShifts") and "Frei" not in pg.inner_text("#ruleShifts"))
    check("Pravila: 'gilt ab' = prikazani mesec", pg.input_value("#ruleFrom")=="2027-03")
    pg.select_option("#ruleEmp", KA)
    pg.evaluate("toggleRuleWeekday(1); setRuleMode('deny'); toggleRuleShift('Spaet')"); pg.click("#ruleSaveBtn"); pg.wait_for_timeout(100)
    r = pg.evaluate("data.permanentRules[0]")
    check("Pravilo 'Di: nicht Spät' sačuvano", r["mode"]=="deny" and r["shifts"]==["Spaet"] and r["fromMonth"]=="2027-03", str(r))
    check("Lista: 'nicht Spät'", "nicht Spät" in pg.inner_text("#ruleList"))
    check("ruleAllowed: Früh, Nacht, AZV", pg.evaluate("ruleAllowed(data.permanentRules[0])")==["Frueh","Nacht","FREI"])
    pg.select_option("#ruleEmp", K)
    pg.evaluate("toggleRuleWeekday(0); setRuleMode('allow'); toggleRuleShift('FREI')"); pg.click("#ruleSaveBtn"); pg.wait_for_timeout(100)
    pg.evaluate(GEN)
    P = pg.evaluate("data.currentPlan")
    tue = [d for d in range(1,32) if pg.evaluate(f"new Date(2027,2,{d}).getDay()")==2]
    mon = [d for d in range(1,32) if pg.evaluate(f"new Date(2027,2,{d}).getDay()===1 && !isWEorHoliday({d}, getHolidays(2027))")]  # bez Ostermontag
    check("Algoritam: Karl utorkom nikad Spät", all(P.get(f"{d}_Spaet")!=KA for d in tue))
    check("Algoritam: Katja ponedeljkom AZV", len(mon)==4 and all(P.get(f"{d}_AZV_{K}") for d in mon), str(mon))
    check("Februar (pre važenja): pravila ne važe", pg.evaluate(f"rulesFor('{KA}',1,'2027-02').length")==0 and pg.evaluate(f"rulesFor('{KA}',1,'2027-03').length")==1)
    # izmena
    pg.evaluate("editRule(0)"); pg.wait_for_timeout(100)
    check("Izmena: forma popunjena", pg.inner_text("#ruleSaveBtn").startswith("💾") and pg.evaluate("ruleMode")=="deny" and pg.evaluate("[...selectedRuleShifts]")==["Spaet"])
    pg.fill("#ruleTo","2027-06"); pg.click("#ruleSaveBtn"); pg.wait_for_timeout(100)
    check("Izmena sačuvana (bis Juni), bez nove regle", pg.evaluate("data.permanentRules.length")==2 and pg.evaluate("data.permanentRules[0].toMonth")=="2027-06")
    # odlazak iz tima od maja: pravila do aprila, želje u zaključanom mesecu ostaju
    pg.evaluate("data.lockedMonths['2027-03']=true")
    pg.evaluate(f"data.wishes['2027-3-15']={{'{K}':'Urlaub'}}; data.wishes['2027-5-10']={{'{K}':'Urlaub'}}; saveData()")
    pg.evaluate("changeMonth(-1)")  # februar
    pg.evaluate(f"removeEmployeeFrom(findEmployee('{K}'), '2027-03'); saveData()")
    check("Odlazak od marta: želja u zaključanom martu ostaje", pg.evaluate(f"data.wishes['2027-3-15']?.['{K}']==='Urlaub'"))
    check("Odlazak od marta: želja u otvorenom maju obrisana", pg.evaluate(f"!data.wishes['2027-5-10']"))
    check("Odlazak: pravilo koje počinje u martu uklonjeno", not pg.evaluate(f"data.permanentRules.some(r=>r.employee==='{K}')"))
    pg.evaluate(f"data.permanentRules.push({{employee:'{H}',weekdays:[4],allowedShifts:['Frueh']}}); removeEmployeeFrom(findEmployee('{H}'),'2027-05')")
    hr = pg.evaluate(f"data.permanentRules.find(r=>r.employee==='{H}')")
    check("Odlazak od maja: staro pravilo važi do aprila", hr and hr.get("toMonth")=="2027-04", str(hr))
    print("errors:", errs)
    check("Bez JS grešaka", not errs, str(errs[:3]))
finish()
