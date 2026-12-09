import json, base64, time, random, shutil
from common import *
def remote_names(pg):
    return pg.evaluate("(async()=>{ const {file}=await ghFetchFile(); const r=await ghReadFile(file); return r.employees.map(e=>e.name) })()")
with sync_playwright() as p:
    b=launch(p)
    ctx=b.new_context(); ctx.add_init_script(MOCK)
    offline(ctx)
    A=ctx.new_page(); errs=[]; A.on("pageerror", lambda e: errs.append(str(e)))
    A.goto(URL); A.wait_for_timeout(200)
    A.evaluate("ghSettings={owner:'o',repo:'r',path:'daten.json',token:'TESTTOKEN'};ghSaveSettings();ghNewStorage=true;openGitHubUnlock()")
    A.fill("#ghPassword","geheim123!"); A.fill("#ghPassword2","geheim123!"); A.click("#ghUnlockBtn"); A.wait_for_timeout(3000)
    B=ctx.new_page(); B.on("pageerror", lambda e: errs.append(str(e))); B.goto(URL); B.wait_for_timeout(300)
    B.fill("#ghPassword","geheim123!"); B.click("#ghUnlockBtn"); B.wait_for_timeout(3000)
    check("Oba uređaja otključana", A.evaluate("ghState")=="connected" and B.evaluate("ghState")=="connected")
    # Scenario 1: A changes, B has no changes -> B auto-loads on focus
    A.evaluate("document.getElementById('empName').value='Von Gerät A'; addEmployee()"); A.wait_for_timeout(3000)
    B.evaluate("ghLastCheck=0; ghCheckRemote()"); B.wait_for_timeout(2500)
    check("B bez izmena: pri povratku u aplikaciju automatski učita izmenu sa A", B.evaluate("data.employees.some(e=>e.name==='Von Gerät A')"), B.inner_text("#toast"))
    # Scenario 2: both change -> conflict on B
    A.evaluate("document.getElementById('empName').value='Nur A'; addEmployee()"); A.wait_for_timeout(3000)
    B.evaluate("document.getElementById('empName').value='Nur B'; addEmployee()"); B.wait_for_timeout(3500)
    check("Oba menjala: B dobija upozorenje (ništa se ne prepisuje)", B.is_visible("#ghConflictModal") and B.evaluate("ghState")=="conflict")
    check("Na GitHub-u i dalje izmena sa A", "Nur A" in remote_names(B) and "Nur B" not in remote_names(B))
    B.click("text=⬇️ Daten vom anderen Gerät laden"); B.wait_for_timeout(2500)
    check("Izbor 'učitaj sa drugog uređaja': B ima A-ove podatke", B.evaluate("data.employees.some(e=>e.name==='Nur A') && !data.employees.some(e=>e.name==='Nur B')") and B.evaluate("ghState")=="connected")
    # Scenario 3: keep mine
    A.evaluate("document.getElementById('empName').value='Zweites A'; addEmployee()"); A.wait_for_timeout(3000)
    B.evaluate("document.getElementById('empName').value='Zweites B'; addEmployee()"); B.wait_for_timeout(3500)
    check("Drugi sukob prepoznat", B.is_visible("#ghConflictModal"))
    B.click("text=⬆️ Meine Daten behalten"); B.wait_for_timeout(3500)
    rn = remote_names(B)
    check("Izbor 'zadrži moje': na GitHub-u B-ova verzija", "Zweites B" in rn and "Zweites A" not in rn and B.evaluate("ghState")=="connected", str(rn[-3:]))
    # A then notices on focus (A has no unsynced changes) -> auto-load
    A.evaluate("ghLastCheck=0; ghCheckRemote()"); A.wait_for_timeout(2500)
    check("A posle toga automatski dobija B-ovu verziju", A.evaluate("data.employees.some(e=>e.name==='Zweites B')"))
    # Scenario 4: A edits while B idle, B edits a bit later after focus check (normal flow) -> no conflict
    A.evaluate("document.getElementById('empName').value='Normal A'; addEmployee()"); A.wait_for_timeout(3000)
    B.evaluate("ghLastCheck=0; ghCheckRemote()"); B.wait_for_timeout(2500)
    B.evaluate("document.getElementById('empName').value='Normal B'; addEmployee()"); B.wait_for_timeout(3500)
    rn = remote_names(B)
    check("Normalan rad naizmenično: obe izmene sačuvane, bez upozorenja", "Normal A" in rn and "Normal B" in rn and not B.is_visible("#ghConflictModal"))
    print("errors:", errs)
finish()
