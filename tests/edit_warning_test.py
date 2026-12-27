"""
Warnfenster vor manuellen Änderungen (Gesetz / Tarif / eigene Regel / Wunsch) und Markierung der Wünsche im Plan.
Februar 2027: 1. = Montag, WE = 6./7., 13./14., 20./21., 27./28.
"""
import json
from common import *
TEAM = [{"name": f"Person {i}", "percent": 100, "vacation": 30, "role": "FA" if i < 3 else "AA"} for i in range(4)]
W = {"2027-2-2": {"Person 0": "KEIN_Nacht"}, "2027-2-3": {"Person 0": "Frueh"}, "2027-2-4": {"Person 0": "FREI"},
     "2027-2-9": {"Person 0": "Urlaub"}, "2027-2-17": {"Person 0": "NEF"}, "2027-2-18": {"Person 1": "Spaet"}, "2027-2-10": {"Person 2": "RTH"}}
D = {"employees": TEAM, "wishes": W, "currentYear": 2027, "currentMonth": 2,
     "permanentRules": [{"employee": "Person 3", "weekdays": [0], "allowedShifts": ["FREI"]}, {"employee": "Person 3", "weekdays": [1], "mode": "deny", "shifts": ["Spaet"]}]}
with sync_playwright() as p:
    b = launch(p); pg = b.new_page(viewport={"width": 1400, "height": 900}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg); pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    ids = pg.evaluate("Object.fromEntries(data.employees.map(e=>[e.name,e.id]))"); A, B, C, R = (ids[f"Person {i}"] for i in range(4))
    def plan(js=""): pg.evaluate("(()=>{const P={};const set=(id,s,...ds)=>ds.forEach(d=>P[`${d}_${s}`]=id);const A='%s',B='%s',C='%s',R='%s';%s;data.currentPlan=P;recalcStats();saveData();renderPlan()})()" % (A, B, C, R, js))
    def edit(who, d, s):
        """Änderung versuchen; liefert Text des Warnfensters oder '' (direkt eingetragen)"""
        pg.evaluate(f"openEditByEmp('{who}',{d}); assignToEmp('{who}',{d},'{s}')")
        if not pg.is_visible("#warnModal"): return ""
        return pg.inner_text("#warnModal")
    slot = lambda k: pg.evaluate(f"data.currentPlan['{k}']||null")
    def cancel(): pg.click("#warnModal .btn-secondary"); pg.evaluate("closeModal('editModal')")

    plan(); t = edit(B, 1, "Frueh"); check("Harmlose Änderung: kein Fenster, eingetragen", t == "" and slot("1_Frueh") == B, t)
    # Gesetz
    plan("set(B,'Nacht',1)"); t = edit(B, 2, "Frueh")
    check("Früh nach Nacht: Gesetz", "Gesetzliche Vorgabe" in t and "§ 5 ArbZG" in t, t); check("Vor Bestätigung nichts eingetragen", slot("2_Frueh") is None)
    cancel(); check("Abbrechen: Plan unverändert", slot("2_Frueh") is None and slot("1_Nacht") == B)
    edit(B, 2, "Frueh"); pg.click("#warnOkBtn")
    check("Trotzdem eintragen: übernommen, Fenster zu", slot("2_Frueh") == B and not pg.is_visible("#warnModal") and not pg.is_visible("#editModal"))
    pg.evaluate("undo()"); check("Rückgängig nach Bestätigung", slot("2_Frueh") is None)
    plan("set(B,'Frueh',3)"); t = edit(B, 2, "Spaet"); check("Spät vor Früh: Gesetz (auch rückwärts)", "§ 5 ArbZG" in t, t); cancel()
    plan("set(B,'Frueh',1,2,3,4,5,8,9,10,11,12,15,16,17,18,19,22,23,24,25);set(B,'WE_Tag',6,13,20)"); t = edit(B, 27, "WE_Tag")
    check("Über 48 h/Woche: Gesetz", "§ 3 ArbZG" in t, t); cancel()
    # Tarif
    plan("set(B,'WE_Tag',6,13,20)"); t = edit(B, 26, "Nacht"); check("Letztes freies Wochenende: Tarif", "Tarifvertrag verletzt" in t and "kein freies Wochenende" in t and "Gesetz\n" not in t, t); cancel()
    # Eigene Regel
    plan("set(B,'Frueh',1,2,3,4,5);set(B,'WE_Tag',6)"); t = edit(B, 7, "WE_Tag"); check("7. Tag: eigene Regel, nicht Gesetz", "Eigene" in t and "7 Tage am Stück" in t and "ArbZG" not in t, t); cancel()
    plan("set(B,'Nacht',1,2,3)"); t = edit(B, 4, "Nacht"); check("4. Nacht in Folge", "4 Nächte in Folge" in t, t); cancel()
    plan("set(B,'Nacht',1,2,8,9,15)"); t = edit(B, 22, "Nacht"); check("6. Nacht im Monat", "6 Nachtdienste" in t, t); cancel()
    plan(); t = edit(A, 16, "Spaet"); check("Spät am Tag vor NEF", "NEF" in t, t); cancel()
    plan(); check("Früh am Tag vor NEF erlaubt", edit(A, 16, "Frueh") == "")
    # Nur Verschlechterungen
    plan("set(B,'Frueh',1,2,3,4,5,8);set(B,'WE_Tag',6,7)"); t = edit(B, 8, ""); check("Serie verkürzen: keine Warnung", t == "" and slot("8_Frueh") is None, t)
    # Wünsche
    plan(); t = edit(A, 2, "Nacht"); check("Kein-Nacht-Wunsch", "Wunsch wird verletzt" in t and "Kein Nacht" in t, t); cancel()
    plan(); check("Kein-Nacht-Wunsch: Früh ohne Warnung", edit(A, 2, "Frueh") == "")
    plan(); t = edit(A, 4, "Frueh"); check("Frei-Wunsch", "Frei (AZV)" in t, t); cancel()
    plan(); t = edit(A, 9, "Frueh"); check("Dienst im Urlaub", "Urlaub" in t, t); pg.click("#warnOkBtn")
    cell = lambda who, d: pg.evaluate(f"(()=>{{const c=[...document.querySelectorAll('.plan-cell')].find(x=>(x.getAttribute('onclick')||'')===`openEditByEmp('{who}',{d})`);return [c.textContent,c.className,c.title]}})()")
    c = cell(A, 9); check("Dienst im Urlaub ist sichtbar und rot markiert", c[0] == "F/U" and "wish-broken" in c[1], str(c))
    plan("set(B,'Spaet',18)"); t = edit(B, 18, ""); check("Gewünschten Dienst entfernen", "Wunsch" in t and "Trotzdem entfernen" in t, t); cancel(); check("… bleibt bei Abbrechen", slot("18_Spaet") == B)
    t = edit(C, 18, "Spaet"); check("Person mit Wunschdienst ersetzen", "Person 1" in t and "Spät" in t, t); cancel()
    plan(f"P['10_RTH_'+C]=true"); t = edit(C, 10, "Spaet"); check("RTH-Wunsch ersetzen", "RTH" in t, t); cancel()
    plan(); t = edit(R, 1, "Frueh"); check("Dauerregel nur AZV", "Dauerregel: nur AZV" in t, t); cancel()
    plan(); t = edit(R, 2, "Spaet"); check("Dauerregel nicht Spät", "Dauerregel: nicht Spät" in t, t); cancel()
    plan(); check("Dauerregel: Früh ohne Warnung", edit(R, 2, "Frueh") == "")
    # Markierung
    plan("set(A,'Frueh',3);set(A,'Nacht',2);set(B,'Spaet',18)")
    c = cell(A, 3); check("Erfüllter Wunsch: lila Rahmen", c[1].split()[-1] == "wish" and "Wunsch: Früh" in c[2], str(c))
    c = cell(A, 2); check("Verletzter Wunsch: rot", "wish-broken" in c[1], str(c))
    c = cell(B, 5); check("Tag ohne Wunsch: keine Markierung", "wish" not in c[1], str(c))
    check("Legende vorhanden", "nicht erfüllt" in pg.inner_text("#planLegend"))
    pg.evaluate(f"openEditByEmp('{A}',3)"); check("Bearbeiten-Dialog zeigt den Wunsch", "Wunsch: Früh" in pg.inner_text(".wish-note")); pg.evaluate("closeModal('editModal')")
    if os.environ.get("SHOT"):
        pg.wait_for_timeout(3300); pg.screenshot(path=os.environ["SHOT"] + "1.png"); plan("set(A,'Spaet',1);set(B,'Nacht',1)"); edit(B, 2, "Frueh"); cancel()
        plan("set(A,'Nacht',1)"); edit(A, 2, "Nacht"); cancel(); plan("set(A,'Spaet',1,3)"); edit(A, 4, "Frueh"); pg.set_viewport_size({"width": 390, "height": 780}); pg.wait_for_timeout(300); pg.screenshot(path=os.environ["SHOT"] + "2.png"); cancel()
    # Automatisch erstellter Plan: keine gesetzlichen/tariflichen Hinweise
    pg.evaluate("(()=>{let best=null;for(let i=0;i<40;i++){const r=simulate();if(!best||r.score<best.score)best=r}data.currentPlan=best.plan;data.currentStats=best.stats;saveData();renderPlan()})()")
    v = pg.evaluate("planViolations().filter(v=>v.level==='gesetz'||v.key==='free14'||v.key==='nightrun').map(v=>v.text)"); check("Automatischer Plan: Ruhezeit und Höchstgrenzen eingehalten", not v, str(v[:3]))
    check("Keine JS-Fehler", not errs, str(errs[:2]))
finish()
