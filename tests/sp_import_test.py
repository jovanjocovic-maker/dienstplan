"""
Test für den SP-Expert-Import mit einem künstlichen PDF (erfundene Namen).
Das PDF wird hier im Test erzeugt – im Aufbau wie der SP-Expert-Ausdruck:
Kopf mit „Datum:TT.MM.JJJJ“, Monat, Tage 1–31 als Spalten, links Nachname
(Zeile mit Kürzeln) und darunter Vorname, „/“ für leere Tage, Text doppelt gezeichnet.
"""
import json
from common import *

MON = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember']
DAYS = ['Mon','Die','Mit','Don','Fre','Sam','Son']
import calendar, datetime

def sp_html(export_date, months, people):
    """people: [(nachname, vorname, {(y,m): {tag: code}})]"""
    pages = []
    for (y, m) in months:
        n = calendar.monthrange(y, m)[1]
        t = lambda x, top, s, sz=7: f'<div style="position:absolute;left:{x}px;top:{top}px;font-size:{sz}px">{s}</div><div style="position:absolute;left:{x+0.2}px;top:{top}px;font-size:{sz}px">{s}</div>'
        h = t(0, 0, f'Dienstplan TEST {y}-{m:02d} Datum:{export_date}', 9)
        h += t(0, 40, f'{MON[m-1]} {y}', 8)
        for d in range(1, n + 1):
            x = 47 + 24 * (d - 1)
            h += t(x, 40, str(d)) + t(x, 50, DAYS[datetime.date(y, m, d).weekday()])
        top = 80
        for (sur, first, codes) in people:
            h += t(0, top, sur) + t(0, top + 14, first)
            for d in range(1, n + 1):
                h += t(47 + 24 * (d - 1) + 6, top, codes.get((y, m), {}).get(d, '/'))
            top += 28
        pages.append(f'<div style="position:relative;width:1100px;height:560px;page-break-after:always;font-family:Arial">{h}</div>')
    return '<html><body style="margin:0">' + ''.join(pages) + '</body></html>'

def make_pdf(b, html, path):
    pg = b.new_page(); pg.set_content(html); pg.pdf(path=path, width='1150px', height='600px', print_background=True); pg.close()

FEB, MAR = (2027, 2), (2027, 3)
V1 = [("Muster", "Anna", {FEB: {8: 'U', 9: 'U', 10: 'U', 20: 'RTH'}, MAR: {1: 'U'}}),
      ("Beispiel", "Bernd", {FEB: {15: 'U', 16: 'U', 17: 'FZA'}}),
      ("da Silva Ferre", "Clara", {MAR: {29: 'U', 30: 'U', 31: 'U'}}),   # im PDF abgeschnitten
      ("Fremd", "Person", {FEB: {1: 'U'}})]                               # nicht im Team
V2 = [("Muster", "Anna", {FEB: {8: 'U', 9: 'U', 22: 'U'}, MAR: {1: 'U'}}), # 10. entfällt, 22. neu
      ("Beispiel", "Bernd", {FEB: {15: 'U', 16: 'U', 17: 'FZA'}}),
      ("da Silva Ferre", "Clara", {MAR: {29: 'U', 30: 'U', 31: 'U'}}),
      ("Fremd", "Person", {FEB: {1: 'U'}})]
TEAM = [{"name": "Muster, Anna", "percent": 100, "vacation": 30, "role": "FA"},
        {"name": "Beispiel, Bernd, Dr. med.", "percent": 100, "vacation": 30, "role": "FA"},
        {"name": "da Silva Ferreira, Clara", "percent": 100, "vacation": 30, "role": "AA"},
        {"name": "Fehlt, Felix", "percent": 100, "vacation": 30, "role": "AA"}]

with sync_playwright() as p:
    b = launch(p)
    import tempfile, os
    tmp = tempfile.mkdtemp()
    f1, f2 = os.path.join(tmp, 'v1.pdf'), os.path.join(tmp, 'v2.pdf')
    make_pdf(b, sp_html('09.12.2026', [FEB, MAR], V1), f1)
    make_pdf(b, sp_html('15.01.2027', [FEB, MAR], V2), f2)

    pg = b.new_page(viewport={'width': 430, 'height': 1400}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg)
    pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps({'employees': TEAM, 'wishes': {}, 'permanentRules': [], 'currentYear': 2027, 'currentMonth': 2})}))")
    pg.reload(); pg.wait_for_timeout(300)
    pg.click("text=📝 Wünsche")
    def imp(path):
        pg.set_input_files("input[type=file][accept*=pdf]", path)
        pg.wait_for_function("!document.getElementById('spImportResult').textContent.includes('wird gelesen')", timeout=30000)
        return pg.inner_text("#spImportResult")
    ids = pg.evaluate("Object.fromEntries(data.employees.map(e=>[e.name,e.id]))")
    U = lambda name: sorted(pg.evaluate(f"Object.entries(data.wishes).filter(([k,v])=>v['{ids[name]}']==='Urlaub').map(([k])=>k)"))

    t = imp(f1)
    check("Exportdatum erkannt", "Export vom 09.12.2026" in t, t.split("\n")[0][:80])
    check("3 Mitarbeiter erkannt (Titel ignoriert, abgeschnittener Name per Anfang)", "3 Mitarbeiter erkannt" in t)
    check("Fehlender Mitarbeiter gemeldet", "Fehlt, Felix" in t)
    check("Nicht zugeordnete Kürzel gemeldet (RTH, FZA)", "RTH (1)" in t and "FZA (1)" in t)
    pg.click("text=✅ Übernehmen"); pg.wait_for_timeout(200)
    check("Urlaub Muster richtig", U("Muster, Anna") == sorted(["2027-2-8", "2027-2-9", "2027-2-10", "2027-3-1"]), str(U("Muster, Anna")))
    check("Urlaub mit Titel-Namen richtig", U("Beispiel, Bernd, Dr. med.") == sorted(["2027-2-15", "2027-2-16"]))
    check("Urlaub abgeschnittener Name (Tage 29–31) richtig", U("da Silva Ferreira, Clara") == sorted(["2027-3-29", "2027-3-30", "2027-3-31"]))

    t = imp(f2)
    check("Neuerer Export: 1 neu, 1 entfallen", "➕ 1 neu" in t and "➖ 1 entfallen" in t, [l for l in t.split("\n") if "Änderungen" in l][:1])
    pg.click("text=✅ Übernehmen"); pg.wait_for_timeout(200)
    check("Nach neuerem Export: Muster 8., 9., 22.2., 1.3.", U("Muster, Anna") == sorted(["2027-2-8", "2027-2-9", "2027-2-22", "2027-3-1"]))
    check("Bericht des letzten Imports sichtbar", "Letzter Import: Export vom 15.01.2027" in pg.inner_text("#spImportResult"))

    t = imp(f1)
    check("Älterer Export: Warnung und 'Trotzdem übernehmen'", "älter" in t and "Trotzdem übernehmen" in t)
    pg.click("text=Abbrechen")
    check("Ohne Bestätigung keine Änderung", U("Muster, Anna") == sorted(["2027-2-8", "2027-2-9", "2027-2-22", "2027-3-1"]))
    check("Keine JS-Fehler", not errs, str(errs[:2]))

    # ---- Flexible Namen + Zuordnung von Hand ----
    V3 = [("Dames", "Karl Christian", {FEB: {3: 'U'}}),
          ("Dames", "Lena", {FEB: {4: 'U'}}),
          ("da Costa Oliveira Co", "Sara", {FEB: {5: 'U'}}),          # im PDF abgeschnitten
          ("Geboren", "Zora", {FEB: {6: 'U'}}),                        # im Team anders geschrieben
          ("Fremd", "Person", {FEB: {1: 'U'}})]
    TEAM3 = [{"name": n, "percent": 100, "vacation": 30, "role": "FA"} for n in
             ["Karl Dames", "Lena Dames", "Sara da Costa Oliveira Correia", "Neuname, Zora"]]
    f3 = os.path.join(tmp, 'v3.pdf'); make_pdf(b, sp_html('20.01.2027', [FEB], V3), f3)
    pg.evaluate("localStorage.clear()")
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps({'employees': TEAM3, 'wishes': {}, 'permanentRules': [], 'currentYear': 2027, 'currentMonth': 2})}))")
    pg.reload(); pg.wait_for_timeout(300); pg.click("text=📝 Wünsche")
    ids = pg.evaluate("Object.fromEntries(data.employees.map(e=>[e.name,e.id]))")
    t = imp(f3)
    check("Flexibel: 3 erkannt (Karl Dames, Lena Dames, Sara abgeschnitten)", "3 Mitarbeiter erkannt" in t, t.split("\n")[0][:120])
    check("Nicht erkannt: Auswahl für Zora angeboten", "Neuname, Zora" in t and pg.locator("#spImportResult select").count() == 1)
    first_opt = pg.evaluate("document.querySelector('#spImportResult select').options[1].value")
    check("Wahrscheinlichster PDF-Name zuerst (gleicher Vorname)", first_opt == "Geboren, Zora", first_opt)
    pg.select_option("#spImportResult select", "Geboren, Zora"); pg.wait_for_timeout(300)
    t = pg.inner_text("#spImportResult")
    check("Nach Zuordnung: 4 erkannt, keine Auswahl mehr", "4 Mitarbeiter erkannt" in t and pg.locator("#spImportResult select").count() == 0)
    pg.click("text=✅ Übernehmen"); pg.wait_for_timeout(200)
    U = lambda name: sorted(pg.evaluate(f"Object.entries(data.wishes).filter(([k,v])=>v['{ids[name]}']==='Urlaub').map(([k])=>k)"))
    check("Karl Dames ≠ Lena Dames (Vorname entscheidet)", U("Karl Dames") == ["2027-2-3"] and U("Lena Dames") == ["2027-2-4"])
    check("Sara (abgeschnitten) richtig", U("Sara da Costa Oliveira Correia") == ["2027-2-5"])
    check("Zora (von Hand) richtig", U("Neuname, Zora") == ["2027-2-6"])
    check("Namen im Team unverändert (volle Namen)", sorted(ids.keys()) == sorted(e["name"] for e in TEAM3))
    pg.reload(); pg.wait_for_timeout(300); pg.click("text=📝 Wünsche")
    t = imp(f3)
    check("Zuordnung gemerkt: beim nächsten Import automatisch", "4 Mitarbeiter erkannt" in t)
    pg.click("text=Abbrechen")
    enc = pg.evaluate("""(async()=>{ ghSalt=newSalt(); ghKey=await deriveKey('geheim123!', ghSalt);
        const f=await ghBuildFile(); const s=JSON.stringify(f);
        const r=await ghReadFile(f); ghKey=null;
        return [s.includes('Geboren'), r.employees.find(e=>e.spName)?.spName] })()""")
    check("GitHub: PDF-Name verschlüsselt und wiederhergestellt", enc == [False, "Geboren, Zora"], str(enc))
    check("Keine JS-Fehler (Namen)", not errs, str(errs[:2]))
finish()
