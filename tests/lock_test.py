import json, base64, time, random, shutil
from common import *
OFFLINE = "window.__offline=false; const __f=window.fetch; window.fetch=async(...a)=>{ if(window.__offline) throw new TypeError('Failed to fetch'); return __f(...a); };"
with sync_playwright() as p:
    b=launch(p)
    ctx=b.new_context(); ctx.add_init_script(MOCK); ctx.add_init_script(OFFLINE)
    offline(ctx)
    pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(200)
    check("Bez GitHub-a: aplikacija nije zaključana", not pg.evaluate("document.body.classList.contains('app-locked')"))
    pg.evaluate("ghSettings={owner:'o',repo:'r',path:'daten.json',token:'TESTTOKEN'};ghSaveSettings();ghNewStorage=true;openGitHubUnlock()")
    pg.fill("#ghPassword","geheim123!"); pg.fill("#ghPassword2","geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(3000)
    # unsynced change, then inactivity
    pg.evaluate("document.getElementById('empName').value='Vor Sperre'; addEmployee(); clearTimeout(ghTimer);")
    pg.evaluate("lastActivity = Date.now() - 16*60000; checkAutoLock();"); pg.wait_for_timeout(3000)
    check("Posle 15 min bez rada: zaključano i zamagljeno", pg.evaluate("document.body.classList.contains('app-locked')") and pg.is_visible("#ghUnlockModal"))
    check("Zaključano: nema dugmeta 'Später'", not pg.is_visible("#ghLaterBtn"))
    check("Poruka o automatskom zaključavanju", "Automatisch gesperrt" in pg.inner_text("#ghUnlockInfo"))
    names = pg.evaluate("(async()=>{ const {file}=await ghFetchFile(); return file.data.employees.length })()")
    check("Nesačuvana izmena snimljena pre zaključavanja", names==7, f"{names} na GitHub-u")
    pg.fill("#ghPassword","falsch123"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(2000)
    check("Pogrešna lozinka: ostaje zaključano", pg.evaluate("document.body.classList.contains('app-locked')"))
    pg.fill("#ghPassword","geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(2500)
    check("Tačna lozinka: otključano", not pg.evaluate("document.body.classList.contains('app-locked')") and pg.evaluate("ghState")=="connected")
    # reload -> starts locked
    pg.reload(); pg.wait_for_timeout(400)
    check("Ponovno otvaranje: počinje zaključano", pg.evaluate("document.body.classList.contains('app-locked')") and not pg.is_visible("#ghLaterBtn"))
    # offline
    pg.evaluate("window.__offline=true")
    pg.fill("#ghPassword","falsch123"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(2000)
    check("Bez interneta + pogrešna lozinka: odbijeno", pg.evaluate("document.body.classList.contains('app-locked')") and "Falsches Passwort" in pg.inner_text("#toast"))
    pg.fill("#ghPassword","geheim123!"); pg.click("#ghUnlockBtn"); pg.wait_for_timeout(2000)
    check("Bez interneta + tačna lozinka: radi offline", not pg.evaluate("document.body.classList.contains('app-locked')") and "Offline" in pg.inner_text("#toast"))
    pg.evaluate("document.getElementById('empName').value='Offline erfasst'; addEmployee();"); pg.wait_for_timeout(2500)
    pg.evaluate("window.__offline=false; ghUpload()"); pg.wait_for_timeout(2500)
    rn = pg.evaluate("(async()=>{ const {file}=await ghFetchFile(); const r=await ghReadFile(file); return r.employees.map(e=>e.name) })()")
    check("Kad se internet vrati: offline izmena snimljena", "Offline erfasst" in rn and pg.evaluate("ghState")=="connected", pg.evaluate("ghState"))
    # logout device
    pg.reload(); pg.wait_for_timeout(300)
    pg.click("text=Dieses Gerät abmelden"); pg.wait_for_timeout(200); pg.click("#deleteBtn"); pg.wait_for_timeout(800)
    check("Odjava uređaja: lokalni podaci i token obrisani", pg.evaluate("!localStorage.getItem('dienstplaner_github') && !localStorage.getItem('dienstplaner_github_lock') && !data.employees.some(e=>e.name==='Vor Sperre')") and not pg.evaluate("document.body.classList.contains('app-locked')"))
    check("Odjava uređaja: podaci na GitHub-u ostaju", pg.evaluate("!!JSON.parse(localStorage.getItem('MOCK')).file"))
    print("errors:", errs)
finish()
