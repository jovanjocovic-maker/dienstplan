"""
Abwesenheit nach der Planerstellung (z. B. krank):
- Person wird an dem Tag aus dem Plan ausgetragen, der Dienst bleibt offen (manuell besetzen)
- keine Minusstunden (Tag zählt nicht zum Soll), Stunden der Schicht entfallen
- abgeschlossene Monate bleiben unverändert
- RTH: Mo–Fr 8 h, Wochenende 0 h
"""
import json
from common import *
NAMES = [("A","FA"),("B","FA"),("C","FA"),("D","FA"),("E","FA"),("F","AA"),("G","AA")]
D = {"employees":[{"name":n,"percent":100,"vacation":30,"role":r} for n,r in NAMES],"wishes":{},"permanentRules":[],"currentYear":2027,"currentMonth":2}
GEN = "async()=>{document.getElementById('toast').textContent=''; runGeneratePlan(); while(!document.getElementById('toast').textContent.startsWith('Fertig')) await new Promise(r=>setTimeout(r,100));}"
with sync_playwright() as p:
    b = launch(p); pg = b.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg); pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    ids = pg.evaluate("Object.fromEntries(data.employees.map(e=>[e.name,e.id]))"); C = ids["C"]
    pg.click("text=📋 Plan"); pg.evaluate(GEN)
    P = pg.evaluate("data.currentPlan")
    work = sorted((int(k.split('_')[0]), k.split('_',1)[1]) for k,v in P.items() if v==C and k.split('_',1)[1] in ("Frueh","Frueh2","Spaet","Nacht"))
    d, slot = work[0]
    st0 = pg.evaluate(f"data.currentStats['{C}']")
    # krank über das Wunschformular (Tag anklicken + speichern)
    pg.click("text=📝 Wünsche"); pg.wait_for_timeout(100)
    pg.select_option("#wishEmp", C); pg.select_option("#wishType", "K")
    pg.evaluate(f"toggleWishDay({d})"); pg.evaluate("addWish()"); pg.wait_for_timeout(100)
    toast = pg.inner_text("#toast")
    P = pg.evaluate("data.currentPlan")
    check("Aus dem Plan ausgetragen", not any(v == C and k.startswith(f"{d}_") for k, v in P.items()), str([k for k,v in P.items() if v==C and k.startswith(f"{d}_")]))
    check("Dienst bleibt offen", not P.get(f"{d}_{slot}"))
    check("Hinweis im Toast", "ausgetragen, Dienst offen" in toast and "C" in toast, toast)
    st1 = pg.evaluate(f"data.currentStats['{C}']")
    hrs = pg.evaluate(f"SHIFT_TYPES['{slot}'].hours")
    check("Soll −8 h (keine Minusstunden)", abs((st0['target'] - st1['target']) - 8) < 0.01, f"{st0['target']} → {st1['target']}")
    check("Ist − Schichtstunden", abs((st0['actual'] - st1['actual']) - hrs) < 0.01, f"{st0['actual']} → {st1['actual']}")
    check("Saldo unverändert", abs((st1['actual'] - st1['target']) - (st0['actual'] - st0['target'] - hrs + 8)) < 0.01)
    cell = pg.evaluate(f"[...[...document.querySelectorAll('.plan-table tbody tr')].find(r=>r.cells[0].textContent.startsWith('C')).cells].map(c=>c.textContent)[{d}]")
    pg.click("text=📋 Plan"); pg.wait_for_timeout(100)
    cell = pg.evaluate(f"[...[...document.querySelectorAll('.plan-table tbody tr')].find(r=>r.cells[0].textContent.startsWith('C')).cells].map(c=>c.textContent)[{d}]")
    check("Plan zeigt K", cell == "K", cell)
    # abgeschlossener Monat bleibt
    pg.evaluate("data.lockedMonths = {'2027-02': true}; saveData()")
    d2, s2 = work[1]
    pg.evaluate(f"data.wishes['2027-2-{d2}'] = {{'{C}':'K'}}; applyAbsencesToPlans()")
    check("Abgeschlossener Monat: Plan unverändert", pg.evaluate(f"data.plans['2027-02'].plan['{d2}_{s2}']") == C)
    # Zeitraum über das Formular (addWishRange) in nicht abgeschlossenem Monat
    pg.evaluate("data.lockedMonths = {}; saveData()")
    pg.evaluate(f"data.wishes['2027-2-{d2}'] = {{}}; applyAbsencesToPlans()")
    # RTH
    check("RTH Mo–Fr 8 h, Sa 0 h", pg.evaluate("rthComputed(2027,2,3).hours") == 8 and pg.evaluate("rthComputed(2027,2,6).hours") == 0)
    check("Keine JS-Fehler", not errs, str(errs[:2]))
finish()
