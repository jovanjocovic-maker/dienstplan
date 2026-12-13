"""
Jahres-Stresstest: ganzes Jahr Monat für Monat (generieren → abschließen → nächster Monat),
mit allen sächsischen Feiertagen und realistischen Wünschen
(Urlaub, ZU, K, WB, NEF, RTH, RRTH, Frei, Schichtwünsche, KEIN_…, Dauerregeln).

Aufruf:  python3 tests/year_stress.py [seed] [jahr]
"""
import json, random, calendar, datetime, sys, time
from common import *

SEED = int(sys.argv[1]) if len(sys.argv) > 1 else 1
YEAR = int(sys.argv[2]) if len(sys.argv) > 2 else 2027
ITER = int(sys.argv[3]) if len(sys.argv) > 3 else 150
NIGHTS = sys.argv[4] if len(sys.argv) > 4 else ''   # z. B. '5' = max. 5 Nächte für alle (Experiment)
rng = random.Random(SEED)
STRESS_JS = open(TESTS / 'stress.js').read()

TEAM = [("Dames, Karl", "FA", 100), ("Fischer, Hagen", "FA", 100), ("Jocovic, Jovan", "FA", 100),
        ("Kleczewski, Birgit", "FA", 80), ("Muster, Anna", "FA", 80), ("da Costa, Sara", "AA", 100), ("Wenzel, Luisa", "AA", 100)]
if SEED % 3 == 2:   # Variante: knappes Team mit 6 Personen
    TEAM = TEAM[:6]

def easter(y):
    a, b, c = y % 19, y // 100, y % 100; d, e = b // 4, b % 4; f = (b + 8) // 25; g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30; i, k = c // 4, c % 4; l = (32 + 2 * e + 2 * i - h - k) % 7; m = (a + 11 * h + 22 * l) // 451
    return datetime.date(y, (h + l - 7 * m + 114) // 31, (h + l - 7 * m + 114) % 31 + 1)
def holidays(y):
    e = easter(y); n23 = datetime.date(y, 11, 23); bb = n23 - datetime.timedelta(days=((n23.weekday() - 2) % 7) or 7)
    return {datetime.date(y, 1, 1), datetime.date(y, 5, 1), datetime.date(y, 10, 3), datetime.date(y, 10, 31), datetime.date(y, 12, 25), datetime.date(y, 12, 26),
            e - datetime.timedelta(2), e + datetime.timedelta(1), e + datetime.timedelta(39), e + datetime.timedelta(50), bb}
HOL = holidays(YEAR) | holidays(YEAR + 1)
def workday(d): return d.weekday() < 5 and d not in HOL
DAYS = [datetime.date(YEAR, 1, 1) + datetime.timedelta(i) for i in range(366 if calendar.isleap(YEAR) else 365)]
WORKDAYS = [d for d in DAYS if workday(d)]

wishes = {}
MAX_ABSENT = 2   # so viele Urlaub/ZU gleichzeitig werden genehmigt
def put(name, d, w, force=False):
    k = f"{d.year}-{d.month}-{d.day}"
    if not force and name in wishes.get(k, {}): return False
    if w in ("Urlaub", "ZU") and sum(1 for x in wishes.get(k, {}).values() if x in ("Urlaub", "ZU")) >= MAX_ABSENT: return False
    wishes.setdefault(k, {})[name] = w; return True
def block(name, start, n_work, w):
    """n_work Arbeitstage ab start (nur Arbeitstage)"""
    i = WORKDAYS.index(start) if start in WORKDAYS else None
    if i is None: return
    for d in WORKDAYS[i:i + n_work]: put(name, d, w)

names = [t[0] for t in TEAM]
# Weihnachten/Silvester: 2–3 Personen Urlaub
xmas = [d for d in WORKDAYS if d.month == 12 and d.day >= 21]
for n in rng.sample(names, 2): [put(n, d, "Urlaub") for d in xmas]
for n in names:
    used = sum(1 for k, v in wishes.items() for x, w in v.items() if x == n and w == "Urlaub")
    # Sommer 10 Tage, 5 Tage Frühjahr/Herbst, Rest kurze Blöcke
    block(n, rng.choice([d for d in WORKDAYS if d.month in (6, 7, 8)]), 10, "Urlaub"); used += 10
    block(n, rng.choice([d for d in WORKDAYS if d.month in (3, 4, 10)]), 5, "Urlaub"); used += 5
    for _ in range(40):
        if used >= 30: break
        k = min(rng.randint(1, 4), 30 - used); block(n, rng.choice(WORKDAYS), k, "Urlaub")
        used = sum(1 for v in wishes.values() for x, w in v.items() if x == n and w == "Urlaub")
    # Krank: 1–3 Blöcke 2–5 Kalendertage (auch Wochenende)
    for _ in range(rng.randint(1, 3)):
        s = rng.choice(DAYS)
        for i in range(rng.randint(2, 5)):
            d = s + datetime.timedelta(i)
            if d.year == YEAR: put(n, d, "K", force=True)
    # Weiterbildung, Frei, Schichtwünsche
    for d in rng.sample(WORKDAYS, 3): put(n, d, "WB")
    for d in rng.sample(WORKDAYS, 4): put(n, d, "FREI")
    for d in rng.sample(DAYS, 30): put(n, d, rng.choice(["Frueh", "Spaet", "Nacht", "KEIN_Frueh", "KEIN_Spaet", "KEIN_Nacht", "KEIN_WE"]))
# Zusatzurlaub (Schicht/Nacht): 4 Personen je 3–5 Tage
for n in rng.sample(names, 4): block(n, rng.choice(WORKDAYS), rng.randint(3, 5), "ZU")
# NEF: Jovan ~2/Monat, Birgit ~1/Monat; RTH Birgit ~3/Monat; RRTH ~1/Monat
for m in range(1, 13):
    md = [d for d in DAYS if d.month == m]
    for d in rng.sample(md, 2): put("Jocovic, Jovan", d, "NEF")
    put("Kleczewski, Birgit", rng.choice(md), "NEF")
    for d in rng.sample(md, 3): put("Kleczewski, Birgit", d, "RTH")
    put("Wenzel, Luisa" if len(names) > 6 else "da Costa, Sara", rng.choice(md), "RRTH")
# NEF am 1. Januar des Folgejahres (Grenze Dez → Jan) und am 1. eines Monats
put("Jocovic, Jovan", datetime.date(YEAR, 7, 1), "NEF", force=True)
RULES = [{"employee": "Kleczewski, Birgit", "weekdays": [4], "allowedShifts": ["FREI"]},          # 80 %: freitags frei
         {"employee": "Muster, Anna", "weekdays": [2], "allowedShifts": ["FREI"]},                # 80 %: mittwochs frei
         {"employee": "Fischer, Hagen", "weekdays": [0], "allowedShifts": ["Frueh", "Spaet"]}]   # montags keine Nacht
D = {"employees": [{"name": n, "percent": p, "vacation": 30, "role": r} for n, r, p in TEAM],
     "wishes": wishes, "permanentRules": RULES, "currentYear": YEAR, "currentMonth": 1}

EXTRA = r"""
window.__checkExtra = function(mk) {
  const P = data.plans[mk].plan; const [y, m] = mk.split('-').map(Number);
  const H = getHolidays(y); const days = getDaysInMonth(y, m); const emps = monthEmployees(mk).filter(e=>e.percent>0);
  const iso = d => `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  const wk = d => { const dt = new Date(y, m-1, d); return dt.getDay()===0||dt.getDay()===6||H.has(iso(d)); };
  const SH = Object.keys(SHIFT_TYPES);
  const sl = (d,id) => SH.filter(s => P[`${d}_${s}`]===id).concat(P[`${d}_RTH_${id}`] ? ['RTH'] : []);
  const W = (yy, mm, d, id) => data.wishes[`${yy}-${mm}-${d}`]?.[id] || '';
  const gapsBy = {};
  for (let d = 1; d <= days; d++) for (const s of (wk(d) ? REQUIRED_WEEKEND : REQUIRED_WEEKDAY)) if (!P[`${d}_${s}`]) gapsBy[s] = (gapsBy[s]||0) + 1;
  // Untergrenze: verfügbare Personen pro Tag (ohne Abwesenheit/Frei/Dauerregel-frei/WE neben Urlaub)
  let deficit = 0, gapOnTightDay = 0;
  for (let d = 1; d <= days; d++) {
    const we = wk(d), wd = (new Date(y, m-1, d).getDay() + 6) % 7;
    const avail = emps.filter(e => { const w = W(y, m, d, e.id); if (isOffWish(w) || w === 'FREI' || w === 'RTH') return false;
      if (!we && rulesFor(e.id, wd, mk).some(r => { const a = ruleAllowed(r); return a.length === 1 && a[0] === 'FREI'; })) return false;
      if (vacationWeekendRule(e.id, d, y, m) === 'frei') return false; return true; }).length;
    const need = we ? 3 : 5;   // Dienste + Person, die nach der Nacht von gestern frei hat
    const gapsToday = (we ? REQUIRED_WEEKEND : REQUIRED_WEEKDAY).filter(s => !P[`${d}_${s}`]).length;
    if (avail < need) { deficit += need - avail; gapOnTightDay += gapsToday; }
  }
  // Spät/Nacht offen, obwohl Früh mit 2 Personen besetzt (sollte nur vorkommen, wenn Regeln es verhindern)
  // Nachtblöcke mit weniger als 4 Tagen Abstand (unabhängig von der App gezählt)
  let closeBlocks = 0;
  for (const e of emps) { const isN = d => P[`${d}_Nacht`]===e.id || P[`${d}_WE_Nacht`]===e.id; let last = null;
    for (let d = 1; d <= days; d++) { if (isN(d) && !isN(d-1) && last !== null && d - last - 1 < 4) closeBlocks++; if (isN(d) && !isN(d+1)) last = d; } }
  let pullMissed = 0;
  for (let d = 1; d <= days; d++) if (!wk(d) && P[`${d}_Frueh2`] && (!P[`${d}_Spaet`] || !P[`${d}_Nacht`])) pullMissed++;
  const v = [], stat = { closeBlocks, pullMissed, deficit, gapOnTightDay, gapsBy, wishShift: 0, wishShiftOk: 0, vacWE: 0, vacWEworked: 0, perEmp: {} };
  const [ny, nm] = addMonths(mk, 1).split('-').map(Number);
  for (const e of emps) {
    const pe = stat.perEmp[e.name] = { nights: 0, we: 0, hol: 0, early: 0, late: 0, xmas: 0 };
    for (let d = 1; d <= days; d++) {
      const s = sl(d, e.id), w = W(y, m, d, e.id);
      if (isOffWish(w) && s.length) v.push(`ABWESEND ${e.name} ${d}.${m}. ${w} aber ${s}`);
      if (isOffWish(w) && P[`${d}_AZV_${e.id}`]) v.push(`AZV an ${w}-Tag ${e.name} ${d}.${m}.`);
      // NEF am Folgetag (auch über die Monatsgrenze)
      const wn = d < days ? W(y, m, d+1, e.id) : W(ny, nm, 1, e.id);
      { const s2 = s.filter(x => x !== 'RTH');   // RTH ist ein fester Termin (Widerspruch wird im Reiter Wünsche gemeldet)
        if (wn === 'NEF' && s2.length && (wk(d) || s2.some(x => x !== 'Frueh' && x !== 'Frueh2'))) v.push(`NEF-VORTAG ${e.name} ${d}.${m}. ${s2}`); }
      if (['Frueh','Spaet','Nacht'].includes(w)) {
        stat.wishShift++;
        const ok = w === 'Frueh' ? s.some(x => ['Frueh','Frueh2','WE_Tag'].includes(x)) : w === 'Spaet' ? s.includes('Spaet') : s.some(x => x==='Nacht'||x==='WE_Nacht');
        if (ok) stat.wishShiftOk++;
      }
      for (const x of s) {
        if (x === 'Nacht' || x === 'WE_Nacht') pe.nights++;
        if (wk(d) && x !== 'RTH') pe.we++;
        if (isSpecialDay(y, m, d, H) && x !== 'RTH') pe.hol++;
        if (x === 'Frueh' || x === 'Frueh2') pe.early++;
        if (x === 'Spaet') pe.late++;
        if (m === 12 && [24,25,26,31].includes(d) && x !== 'RTH') pe.xmas++;
        if (m === 1 && d === 1 && x !== 'RTH') pe.xmas++;
      }
    }
    if (pe.nights > MAX_NIGHTS_PER_MONTH) v.push(`NAECHTE ${e.name} ${pe.nights} Nächte im ${m}.`);
    // Wochenende direkt vor/nach einem Urlaubsblock (Sa/So angrenzend an Urlaub Mo bzw. Fr)
    for (let d = 1; d <= days; d++) {
      const dt = new Date(y, m-1, d); if (dt.getDay() !== 6) continue;     // Samstag
      const fri = new Date(y, m-1, d-1), mon = new Date(y, m-1, d+2);
      const u = x => W(x.getFullYear(), x.getMonth()+1, x.getDate(), e.id) === 'Urlaub';
      if (!(u(fri) || u(mon))) continue;
      stat.vacWE++;
      const wkS = x => x <= days ? sl(x, e.id).filter(q => q !== 'RTH') : [];
      if (wkS(d).length || wkS(d+1).length) { stat.vacWEworked++; v.push(`WE-NEBEN-URLAUB ${e.name} ${d}.${m}. ${wkS(d)} ${wkS(d+1)}`); }
      // Urlaub ab Montag → Freitag davor nur Früh
      if (u(mon) && !u(fri) && d > 1 && !H.has(iso(d-1))) { const fs = sl(d-1, e.id).filter(q => q !== 'RTH'); if (fs.some(q => q !== 'Frueh' && q !== 'Frueh2')) v.push(`FREITAG-VOR-URLAUB ${e.name} ${d-1}.${m}. ${fs}`); }
    }
  }
  return { v, stat };
};
"""

with sync_playwright() as p:
    b = launch(p)
    pg = b.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    offline(pg); pg.goto(URL); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('dienstplaner_v15', JSON.stringify({json.dumps(D)}))"); pg.reload(); pg.wait_for_timeout(300)
    pg.evaluate(STRESS_JS + "\n;true")
    if NIGHTS: pg.evaluate(f"nightLimits = p => ({{ max: {NIGHTS}, min: p >= 60 ? 2 : 1 }}); true");
    pg.evaluate(EXTRA + "\n;true")
    print(f"Seed {SEED}, Jahr {YEAR}, Team {len(TEAM)} Personen, {sum(len(v) for v in wishes.values())} Wünsche")
    allv, tot = [], {"gaps": 0, "faMiss": 0, "wishShift": 0, "wishShiftOk": 0, "vacWE": 0, "vacWEworked": 0}
    per = {}
    t0 = time.time()
    for k in range(12):
        if k: pg.evaluate("changeMonth(1)")
        mk = pg.evaluate("monthKey()")
        blocker = pg.evaluate("monthOrderBlocker()")
        if blocker: allv.append(f"{mk}: Monatsreihenfolge blockiert {blocker}")
        ts = time.time(); pg.evaluate(f"__generateSync({ITER})"); dt = time.time() - ts
        ww = pg.evaluate("wishWarnings()"); tot["warnTight"] = tot.get("warnTight", 0) + len(ww["tight"]); tot["warnConf"] = tot.get("warnConf", 0) + len(ww["conflicts"])
        r = pg.evaluate(f"__checkPlan('{mk}')"); x = pg.evaluate(f"__checkExtra('{mk}')")
        pg.evaluate("data.lockedMonths = data.lockedMonths || {}; data.lockedMonths[monthKey()] = true; saveData()")
        vs = r.get("violations", []) + x["v"]
        allv += [f"{mk}: {s}" for s in vs]
        tot["gaps"] += r["gaps"]; tot["faMiss"] += r["faMiss"]
        for g, c in x["stat"]["gapsBy"].items(): tot.setdefault("gapsBy", {}).setdefault(g, 0); tot["gapsBy"][g] += c
        tot["close"] = tot.get("close", 0) + x["stat"]["closeBlocks"]
        tot["pull"] = tot.get("pull", 0) + x["stat"]["pullMissed"]
        tot["deficit"] = tot.get("deficit", 0) + x["stat"]["deficit"]; tot["tight"] = tot.get("tight", 0) + x["stat"]["gapOnTightDay"]
        for kk in ("wishShift", "wishShiftOk", "vacWE", "vacWEworked"): tot[kk] += x["stat"][kk]
        for n, s in x["stat"]["perEmp"].items():
            q = per.setdefault(n, {"nights": 0, "we": 0, "hol": 0, "early": 0, "late": 0, "xmas": 0})
            for kk in q: q[kk] += s[kk]
        print(f"  {mk}: Lücken {r['gaps']}, FA fehlt {r['faMiss']}, Verstöße {len(vs)}, Nacht-max {r['maxNightRun']}, Serie-max {r['maxWorkRun']}, Δh {round(r['minDiff'])}…{round(r['maxDiff'])}, {dt:.1f}s")
    # Jahresende: Überstundensaldo
    saldo = pg.evaluate(f"Object.fromEntries(data.employees.map(e=>[e.name, Math.round(overtimeEnd(e,'{YEAR}-12')*10)/10]))")
    pct = {n: p_ for n, _, p_ in TEAM}
    print("\nPro Person (Jahr): Nächte | WE/Feiertag-Dienste | davon Feiertag+24./31.12. | Früh | Spät | Weihnachten/Silvester/Neujahr | Saldo h")
    for n, q in per.items():
        f = pct[n] / 100
        print(f"  {n:22s} {pct[n]:3d}%  N {q['nights']:3d} ({q['nights']/f:5.1f}/VZ)  WE {q['we']:3d} ({q['we']/f:5.1f}/VZ)  FT {q['hol']:2d}  F {q['early']:3d}  S {q['late']:3d}  X {q['xmas']}  Saldo {saldo.get(n):+.1f}")
    print(f"\nSchichtwünsche erfüllt: {tot['wishShiftOk']}/{tot['wishShift']}; Wochenenden neben Urlaub: {tot['vacWEworked']}/{tot['vacWE']} gearbeitet")
    print("Lücken nach Schicht:", tot.get("gapsBy"), "| Personal-Defizit (Untergrenze):", tot.get("deficit"), "| Lücken an knappen Tagen:", tot.get("tight"))
    print(f"Hinweise im Reiter Wünsche: {tot.get('warnTight')} knappe Tage, {tot.get('warnConf')} widersprüchliche Wünsche")
    print(f"Lücken gesamt {tot['gaps']}, FA fehlt gesamt {tot['faMiss']}, Zeit {round(time.time()-t0)} s")
    for s in allv[:40]: print("  ⚠️", s)
    check("Keine Regelverstöße", not allv, f"{len(allv)} Verstöße")
    print(f"(Info) Nachtblöcke mit < 4 Tagen Abstand: {tot.get('close')}")
    print(f"(Info) Tage mit offenem Spät/Nacht trotz 2 Personen im Früh: {tot.get('pull')}")
    print(f"(Info) offene Dienste {tot['gaps']}, davon an knappen Tagen {tot.get('tight')}; Früh ohne FA {tot['faMiss']}")
    check("Keine JS-Fehler", not errs, str(errs[:2]))
finish()
