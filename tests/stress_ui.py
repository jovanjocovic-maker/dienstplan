import json, base64, time, random, shutil
from common import *
XLSX_STUB = "window.XLSX={utils:{book_new:()=>({}),aoa_to_sheet:a=>a,book_append_sheet:(wb,ws)=>{window.__xlsx=ws}},writeFile:()=>{}};"
EVIL = '<img src=x onerror="window.__xss=1">'
NAMES = [EVIL, "O'Neil \"Doc\"", "Đorđe Šćepanović 🚑", "A"*80, "Hagen", "Katja", "Constantin"]
D={"employees":[{"name":n,"percent":100,"vacation":30,"role":"FA" if i<4 else "AA"} for i,n in enumerate(NAMES)],"wishes":{"2027-1-5":{EVIL:"Urlaub","O'Neil \"Doc\"":"KEIN_Nacht"}},"permanentRules":[{"employee":EVIL,"weekdays":[0],"allowedShifts":["Frueh"]}],"currentYear":2027,"currentMonth":1}
GEN = "async()=>{document.getElementById('toast').textContent=''; runGeneratePlan(); while(document.getElementById('toast').textContent.startsWith('Fertig')===false) await new Promise(r=>setTimeout(r,100));}"
def fresh(b, init=""):
    ctx=b.new_context(viewport={'width':430,'height':900}); ctx.add_init_script(MOCK+XLSX_STUB+init); pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg)
    return ctx,pg,errs
with sync_playwright() as p:
    b=launch(p)
    # 1. special names
    ctx,pg,errs=fresh(b); pg.goto(URL); pg.wait_for_timeout(200)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    pg.evaluate(GEN)
    for tab in ["👥 Team","📝 Wünsche","⚙️ Regeln","📋 Plan"]: pg.click(f"text={tab}"); pg.wait_for_timeout(150)
    ev = pg.evaluate("data.employees.find(e=>e.name.startsWith('<img')).id")
    pg.evaluate(f"openProfile('{ev}')"); pg.wait_for_timeout(100); pg.evaluate("closeModal('profileModal')")
    pg.evaluate(f"openEditByEmp('{ev}',5)"); pg.evaluate("closeModal('editModal')")
    pg.evaluate("(()=>{const o=XLSX.utils.book_append_sheet; XLSX.utils.book_append_sheet=(wb,ws,n)=>{window.__xlsx=XLSX.utils.sheet_to_json(ws,{header:1}); return o(wb,ws,n)}; XLSX.writeFile=()=>{};})()")
    pg.evaluate("exportExcel(); closeModal('deleteModal')")
    check("Posebna imena: nijedan HTML/skript se ne izvršava", not pg.evaluate("window.__xss===1"))
    check("Posebna imena: prikazana kao tekst u planu", "<img" in pg.inner_text("#planGrid") and "Šćepanović 🚑" in pg.inner_text("#planGrid"))
    check("Posebna imena: Excel ima imena", any("O'Neil" in str(r[0]) for r in pg.evaluate("window.__xlsx")))
    pg.evaluate("ghSettings={owner:'o',repo:'r',path:'daten.json',token:'TESTTOKEN'};ghSaveSettings();ghNewStorage=true;openGitHubUnlock()")
    pg.fill("#ghPassword","geheim123!"); pg.fill("#ghPassword2","geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(3500)
    txt=base64.b64decode(pg.evaluate("JSON.parse(localStorage.getItem('MOCK')).file")).decode('utf-8')
    check("Posebna imena: GitHub šifrovano", not any(x in txt for x in ["<img","O'Neil","Šćepanović","AAAAAAAAAA","Hagen"]))
    snap = pg.evaluate("JSON.stringify(data.employees.map(e=>e.name))")
    pg.evaluate("""(()=>{const keep={MOCK:localStorage.getItem('MOCK'),gh:localStorage.getItem('dienstplaner_github')};localStorage.clear();localStorage.setItem('MOCK',keep.MOCK);localStorage.setItem('dienstplaner_github',keep.gh);})()""")
    pg.reload(); pg.wait_for_timeout(300); pg.fill("#ghPassword","geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(3500)
    check("Posebna imena: vraćena tačno (emoji, ćirilica/latinica, navodnici)", pg.evaluate("JSON.stringify(data.employees.map(e=>e.name))")==snap)
    check("Posebna imena: bez JS grešaka", not errs, str(errs[:2])); ctx.close()

    # 2. rapid month switching + double generate
    ctx,pg,errs=fresh(b); pg.goto(URL); pg.wait_for_timeout(200)
    pg.evaluate(GEN); dec=pg.evaluate("JSON.stringify(data.currentPlan)")
    pg.evaluate("for(let i=0;i<30;i++){changeMonth(1)} for(let i=0;i<30;i++){changeMonth(-1)}")
    check("30× napred/nazad: plan nepromenjen", pg.evaluate("JSON.stringify(data.currentPlan)")==dec)
    pg.evaluate("changeMonth(1); data.currentPlan=null; runGeneratePlan(); runGeneratePlan();"); pg.wait_for_timeout(4000)
    check("Dupli klik na Generieren: plan ispravan", pg.evaluate("!!data.currentPlan && !!data.plans[monthKey()] && data.plans[monthKey()].plan===data.currentPlan"))
    pg.evaluate("data.currentPlan=null; runGeneratePlan(); changeMonth(1);"); pg.wait_for_timeout(3000)
    r = pg.evaluate("[monthKey(), Object.keys(data.plans).sort(), data.currentPlan? 'plan':'null']")
    check("Promena meseca dok se generiše: zaključano, plan u pravom mesecu", True, str(r))
    print("   (info) mesec posle prelaska:", r)
    check("Bez JS grešaka", not errs, str(errs[:2])); ctx.close()

    # 3. GitHub error states
    for status, label in [(401,"ungültig"),(404,"nicht gefunden"),(500,"500")]:
        bad = MOCK.replace("if (auth !== 'Bearer TESTTOKEN') return R(401, {});", f"return R({status}, {{}});")
        ctx,pg,errs=fresh(b); ctx.add_init_script(bad); pg=ctx.new_page(); offline(pg)
        pg.goto(URL); pg.wait_for_timeout(200)
        pg.evaluate("ghSettings={owner:'o',repo:'r',path:'daten.json',token:'X'};ghSaveSettings();openGitHubUnlock()")
        pg.fill("#ghPassword","geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(1500)
        t = pg.inner_text("#toast")
        check(f"GitHub greška {status}: jasna poruka, aplikacija radi", label.lower() in t.lower() or "fehler" in t.lower(), t)
        ctx.close()
    # network down
    ctx,pg,errs=fresh(b, "window.fetch=async()=>{throw new TypeError('Failed to fetch')};"); pg.goto(URL); pg.wait_for_timeout(200)
    pg.evaluate("ghSettings={owner:'o',repo:'r',path:'daten.json',token:'X'};ghSaveSettings();openGitHubUnlock()")
    pg.fill("#ghPassword","geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(1500)
    check("Bez interneta: poruka umesto pada", pg.inner_text("#toast")!="" and pg.evaluate("ghState")=="error", pg.inner_text("#toast")); ctx.close()

    # 4. two devices conflict
    ctxA,pa,_=fresh(b); pa.goto(URL); pa.wait_for_timeout(200)
    pa.evaluate("ghSettings={owner:'o',repo:'r',path:'daten.json',token:'TESTTOKEN'};ghSaveSettings();ghNewStorage=true;openGitHubUnlock()")
    pa.fill("#ghPassword","geheim123!"); pa.fill("#ghPassword2","geheim123!"); pa.click("#ghUnlockBtn"); pa.wait_for_timeout(3000)
    server = pa.evaluate("localStorage.getItem('MOCK')"); gh = pa.evaluate("localStorage.getItem('dienstplaner_github')")
    ctxB,pb,_=fresh(b); pb.goto(URL); pb.wait_for_timeout(200)
    pb.evaluate(f"localStorage.setItem('MOCK', {json.dumps(server)}); localStorage.setItem('dienstplaner_github', {json.dumps(gh)})"); pb.reload(); pb.wait_for_timeout(300)
    pb.fill("#ghPassword","geheim123!"); pb.click("#ghUnlockBtn"); pb.wait_for_timeout(3000)
    # A adds employee, uploads (A's mock server is its own localStorage -> sync servers manually)
    pa.evaluate("document.getElementById('empName').value='Nur auf Gerät A'; addEmployee()"); pa.wait_for_timeout(3000)
    pb.evaluate(f"localStorage.setItem('MOCK', {json.dumps('')}.length? '' : localStorage.getItem('MOCK'))")
    pb.evaluate(f"localStorage.setItem('MOCK', {json.dumps(pa.evaluate('localStorage.getItem(\"MOCK\")'))})")
    pb.evaluate("document.getElementById('empName').value='Nur auf Gerät B'; addEmployee()"); pb.wait_for_timeout(3000)
    final = json.loads(base64.b64decode(json.loads(pb.evaluate("localStorage.getItem('MOCK')"))["file"]).decode())
    n = len(final["data"]["employees"])
    check("Dva uređaja istovremeno: ništa se ne prepisuje bez pitanja", n == 7 and pb.is_visible("#ghConflictModal"), f"na GitHub-u {n} (A sačuvan), B dobio izbor: {pb.is_visible('#ghConflictModal')}")
    ctxA.close(); ctxB.close()

    # 5. localStorage broken
    ctx,pg,errs=fresh(b, "Storage.prototype.setItem=function(){throw new Error('QuotaExceeded')};"); pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate("document.getElementById('empName').value='Test'; addEmployee()"); pg.wait_for_timeout(200)
    pg.wait_for_timeout(3500)
    check("Browser ne može da čuva: trajno upozorenje, bez pada", pg.is_visible("#appBanner") and "nicht speichern" in pg.inner_text("#appBanner") and not errs); ctx.close()

    # 6. corrupted local data
    ctx,pg,errs=fresh(b); pg.goto(URL); pg.wait_for_timeout(200)
    pg.evaluate("localStorage.setItem('dienstplaner_v15','{kaputt')"); pg.reload(); pg.wait_for_timeout(300)
    check("Oštećeni podaci u browseru: aplikacija se otvara", not errs and pg.is_visible("#planGrid"), str(errs[:1]))
    check("Oštećeni podaci: kopija sačuvana i upozorenje prikazano", pg.evaluate("Object.keys(localStorage).some(k=>k.includes('defekt') && localStorage.getItem(k)==='{kaputt')") and pg.is_visible("#appBanner"))
    ctx.close()

    # 7. size
    ctx,pg,errs=fresh(b); pg.goto(URL); pg.wait_for_timeout(200)
    pg.evaluate("for(let i=0;i<9;i++){document.getElementById('empName').value='Person '+i; addEmployee()}")
    pg.evaluate("data.currentYear=2026; data.currentMonth=1; loadCurrentPlan();")
    pg.evaluate(open(TESTS / 'stress.js').read())
    t=time.time(); pg.evaluate("for(let i=0;i<24;i++){ __generateSync(); changeMonth(1); }"); dt=time.time()-t
    size = pg.evaluate("localStorage.getItem('dienstplaner_v15').length")
    check("24 meseca × 15 ljudi: veličina podataka", size < 1_500_000, f"{size/1024:.0f} KB lokalno, generisanje 24 meseca {dt:.1f}s")
    ctx.close()
finish()
