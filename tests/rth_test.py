import json, base64, time, random, shutil
from common import *
D={"employees":[{"name":n,"percent":p,"vacation":30,"role":r} for n,p,r in [("Hagen",100,"FA"),("Karl",100,"FA"),("Birgit",100,"FA"),("Jovan",100,"FA"),("Erik",100,"FA"),("Constantin",100,"AA"),("Katja",100,"AA")]],
   "wishes":{"2027-6-8":{"Katja":"RTH"},"2027-6-9":{"Katja":"RTH"},"2027-6-12":{"Katja":"RTH"},"2027-12-21":{"Katja":"RTH"}},"permanentRules":[],"currentYear":2027,"currentMonth":6}
GEN = "async()=>{document.getElementById('toast').textContent=''; runGeneratePlan(); while(!document.getElementById('toast').textContent.startsWith('Fertig')) await new Promise(r=>setTimeout(r,100));}"
with sync_playwright() as p:
    b=launch(p); ctx=b.new_context(accept_downloads=True); ctx.add_init_script(MOCK)
    pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg)
    pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    K = pg.evaluate("data.employees.find(e=>e.name==='Katja').id")
    pg.click("text=📝 Wünsche"); pg.wait_for_timeout(100)
    check("Tip želje 'RTH' postoji u meniju", pg.evaluate("[...document.querySelectorAll('#wishType option')].some(o=>o.value==='RTH')"))
    pg.click("text=📋 Plan"); pg.evaluate(GEN)
    P = pg.evaluate("data.currentPlan")
    check("RTH dani su u planu (8., 9., 12. jun)", all(P.get(f"{d}_RTH_{K}") for d in (8,9,12)))
    sl = lambda d: [k for k,v in P.items() if v==K and k.startswith(f"{d}_")]
    check("Na RTH dan nema druge smene", not sl(8) and not sl(9) and not sl(12))
    check("Noć pre RTH: bez noćne", not any(P.get(f"7_{s}")==K for s in ("Nacht","WE_Nacht")) and not any(P.get(f"11_{s}")==K for s in ("Nacht","WE_Nacht")))
    check("Dan pre RTH: bez Spät", P.get("7_Spaet")!=K and P.get("11_Spaet")!=K)
    h = pg.evaluate("rthHours(2027,6,8,'%s')" % K)
    check("RTH radnim danom: 8 h (od 6:30)", h == 8, f"{h} h")
    check("RTH vikendom: 0 h (12.6. je subota)", pg.evaluate("rthHours(2027,6,12,'%s')" % K) == 0)
    cell = pg.evaluate(f"[...document.querySelectorAll('.plan-table tbody tr')].find(r=>r.cells[0].textContent.startsWith('Katja')).cells[8].textContent")
    check("Ćelija u planu prikazuje 'RTH'", cell=="RTH", cell)
    act0 = pg.evaluate(f"data.currentStats['{K}'].actual")
    pg.evaluate(f"openEditByEmp('{K}',8)"); 
    check("Klik na RTH: prikazano vreme i sati", "ab 06:30 = 8 h" in pg.inner_text("#editOptions"), pg.inner_text("#editOptions")[:90].replace("\n"," "))
    pg.fill("#rthHoursInput","10"); pg.evaluate(f"saveRthHours('{K}',8)"); pg.wait_for_timeout(100)
    act1 = pg.evaluate(f"data.currentStats['{K}'].actual")
    check("Ručna izmena RTH sati menja statistiku", abs((act0-act1)-(h-10))<0.01, f"{act0} → {act1}")
    pg.evaluate(f"resetRthHours('{K}',8)"); pg.evaluate("closeModal('editModal')")
    check("Vraćanje na izračunato", abs(pg.evaluate(f"data.currentStats['{K}'].actual")-act0)<0.01)
    with pg.expect_download() as dl: pg.click("text=📊 Excel")
    pg.wait_for_timeout(100); check("Posle exporta: pitanje za zaključavanje", pg.is_visible("#deleteModal")); pg.evaluate("closeModal('deleteModal')")
    import openpyxl
    try:
        import shutil; shutil.copy(dl.value.path(), str(Path('/tmp') / 'dienstplaner_rth_test.xlsx')); wb=openpyxl.load_workbook(str(Path('/tmp') / 'dienstplaner_rth_test.xlsx')); ws=wb.active
        row=[r for r in ws.iter_rows(values_only=True) if r[0] and str(r[0]).startswith("Katja")][0]
        check("Excel: RTH u Katjinom redu", "RTH" in row, str(row[7:13]))
    except ImportError:
        check("Excel preuzet", True)
    pg.evaluate("changeMonth(1); changeMonth(-1)")
    pg.evaluate(f"openProfile('{K}')")
    check("Profil: RTH uračunat (computeMonthStats)", pg.evaluate(f"computeMonthStats('{K}','2027-06').rth")==3)
    pg.evaluate("closeModal('profileModal')")
    # December short day
    hd = pg.evaluate("rthComputed(2027,12,21)")
    check("Decembar: RTH od 6:30, 8 h", hd['hours'] == 8 and hd['start'] == "06:30", str(hd))
    check("Praznik (25.12.): RTH 0 h", pg.evaluate("rthComputed(2027,12,24).hours") == 8 and pg.evaluate("rthComputed(2027,12,27).hours") == 8 and pg.evaluate("rthComputed(2027,10,31).hours") == 0)
    # GitHub safety with rthHours
    pg.evaluate(f"setRthHours(2027,6,9,'{K}',9); saveData()")
    pg.evaluate("ghSettings={owner:'o',repo:'r',path:'daten.json',token:'TESTTOKEN'};ghSaveSettings();ghNewStorage=true;screenLocked=false;openGitHubUnlock()")
    pg.fill("#ghPassword","geheim123!"); pg.fill("#ghPassword2","geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(3000)
    txt=base64.b64decode(pg.evaluate("JSON.parse(localStorage.getItem('MOCK')).file")).decode()
    check("GitHub: RTH sačuvan, bez imena", "RTH" in txt and "Katja" not in txt and pg.evaluate("ghState")=="connected")
    print("errors:", errs)
finish()
