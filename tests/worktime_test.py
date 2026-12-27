"""
Arbeitszeitregeln (v16.37): normal höchstens 6 Tage am Stück, bis 12 nur wenn ein Dienst sonst offen bliebe,
mind. 2 freie Tage in 14, mind. 1 freies Wochenende, Hinweise (keine Sperre) bei manuellen Änderungen.
"""
import json
from common import *
STRESS_JS = open(TESTS / 'stress.js').read()
def team(n): return [{"name": f"Person {i}", "percent": 100, "vacation": 30, "role": "FA" if i < max(2, n // 2 + 1) else "AA"} for i in range(n)]
INFO = """(()=>{const P=data.currentPlan,H=getHolidays(data.currentYear),n=getDaysInMonth(data.currentYear,data.currentMonth);let gaps=0;
 for(let d=1;d<=n;d++)for(const s of (isWEorHoliday(d,H)?REQUIRED_WEEKEND:REQUIRED_WEEKDAY))if(!P[`${d}_${s}`])gaps++;
 let max=0;for(const e of data.employees){let r=0;for(let d=1;d<=n;d++){r=worksOn(P,e.id,d)?r+1:0;max=Math.max(max,r)}}
 prevMonthCarry=getPrevMonthCarry();
 return {gaps,max,noWE:data.employees.filter(e=>freeWeekendCount(P,e.id)<1).length,strict:algoLimits===STRICT_LIMITS}})()"""
def start(pg, n, wishes={}):
    D = {"employees": team(n), "wishes": wishes, "permanentRules": [], "currentYear": 2027, "currentMonth": 2}
    pg.evaluate("localStorage.clear()"); pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))")
    pg.reload(); pg.wait_for_timeout(300); pg.evaluate(STRESS_JS + "\n;true")
with sync_playwright() as p:
    b = launch(p); pg = b.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg); pg.goto(URL); pg.wait_for_timeout(300)
    # 1) Genug Personal: Ausnahme wird nicht gebraucht
    start(pg, 9); pg.evaluate("__generateSync()"); r = pg.evaluate(INFO); print("9 Personen", r)
    check("Genug Personal: keine Lücken, höchstens 6 Tage, alle mit freiem Wochenende", r["gaps"] == 0 and r["max"] <= 6 and r["noWE"] == 0, str(r))
    # 2) Person 0 ist 1.–12. allein (nur Tagdienste), danach krank; Person 1 kommt erst am 13. zurück.
    #    Vom 1. bis 12. begrenzt allein die 6-Tage-Regel.
    W = {f"2027-2-{d}": ({"Person 0": "KEIN_Nacht", "Person 1": "K"} if d <= 12 else {"Person 0": "K"}) for d in range(1, 29)}
    start(pg, 2, W)
    pg.evaluate("window.__f = fillGapsWithExceptions; fillGapsWithExceptions = () => {}; __generateSync()"); a = pg.evaluate(INFO)
    pg.evaluate("fillGapsWithExceptions = window.__f; __generateSync()"); c = pg.evaluate(INFO)
    print("Engpass: ohne Ausnahme", a, "| mit", c)
    check("Ohne Ausnahme höchstens 6 Tage und ein freies Wochenende", a["max"] <= 6 and a["noWE"] == 0, str(a))
    check("Ausnahme schließt Lücken", c["gaps"] < a["gaps"])
    check("Ausnahme: genau 12 Tage am Stück, nicht mehr; Grenzen danach zurückgesetzt", c["max"] == 12 and c["strict"], str(c))
    v = pg.evaluate("__checkPlan(monthKey()).violations"); check("Keine harten Verstöße (2 freie Tage in 14)", not v, str(v[:3]))
    check("Übersicht nennt die Ausnahme", pg.evaluate("planViolations().some(v => /Tage am Stück/.test(v.text) && !/Höchstgrenze/.test(v.text))"))
    # 3) Monatsübergang
    pg.evaluate("changeMonth(1)"); pg.evaluate("__generateSync()"); v = pg.evaluate("__checkPlan(monthKey()).violations")
    check("Folgemonat: Grenzen gelten über den Monatswechsel", not v, str(v[:3]))
    # 4) Hinweise genau an den Grenzen (Februar 2027: 1. = Montag)
    start(pg, 9)
    def hints(js):
        return pg.evaluate("(()=>{const id=data.employees[0].id;const P=data.currentPlan={};" + js + ";recalcStats();return planViolations(id).map(v=>v.text)})()")
    put = "const w=(a,b)=>{for(let d=a;d<=b;d++)P[`${d}_${isWEorHoliday(d,getHolidays(2027))?'WE_Tag':'Frueh'}`]=id};"
    check("6 Tage: kein Hinweis", hints(put + "w(1,6)") == [])
    h = hints(put + "w(1,7)"); check("7 Tage: Hinweis", len(h) == 1 and h[0].startswith("7 Tage"), str(h))
    h = hints(put + "w(1,12)"); check("12 Tage: kein Verstoß gegen 2 freie Tage", len(h) == 1 and "Höchstgrenze" not in h[0], str(h))
    h = hints(put + "w(1,13)"); check("13 Tage: Höchstgrenze + 14-Tage-Regel", any("Höchstgrenze" in x for x in h) and any("nur 1 freie" in x for x in h), str(h))
    h = hints("P['5_Nacht']=id;P['13_WE_Tag']=id;P['21_WE_Tag']=id"); check("Ein Wochenende frei: kein Hinweis", h == [], str(h))
    h = hints("P['5_Nacht']=id;P['13_WE_Tag']=id;P['21_WE_Tag']=id;P['27_RTH_'+id]=true")
    check("Freitagnacht + RTH: kein freies Wochenende", h == ["kein freies Wochenende im Monat"], str(h))
    h = hints("for(let d=1;d<=5;d++)P[d+'_WE_Tag']=id"); check("5 Zwölf-Stunden-Dienste: Hinweis", any("in Folge" in x for x in h), str(h))
    # 5) Manuelle Änderung: Hinweis, aber nicht gesperrt
    hints(put + "w(1,6)")
    pg.evaluate("assignToEmp(data.employees[0].id, 7, 'WE_Tag')")
    check("Manuell: eingetragen", pg.evaluate("data.currentPlan['7_WE_Tag']===data.employees[0].id"))
    t = pg.locator("#toast"); check("Manuell: Hinweis angezeigt", "7 Tage am Stück" in t.inner_text() and "warning" in t.get_attribute("class"), t.inner_text())
    check("Übersicht über dem Plan", "7 Tage am Stück" in pg.locator("#planRules").inner_text())
    if os.environ.get("SHOT"): pg.wait_for_timeout(300); pg.screenshot(path=os.environ["SHOT"])
    check("Keine JS-Fehler", not errs, str(errs[:2]))
finish()
