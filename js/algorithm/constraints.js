// Zuteilungsregeln: canWork, Erholung nach Nachtdienst, Schicht zuweisen
function hasAnyAssignment(plan, emp, d) {
    for (const s of Object.keys(SHIFT_TYPES)) { if (plan[`${d}_${s}`] === emp) return true; }
    if (plan[`${d}_AZV_${emp}`]) return true;
    if (plan[`${d}_Urlaub_${emp}`]) return true;
    if (plan[`${d}_ABW_${emp}`]) return true;
    if (plan[`${d}_NEF_${emp}`]) return true;
    if (plan[`${d}_RTH_${emp}`]) return true;
    return false;
}

// ---------- Wochenende/Feiertage neben Urlaub ----------
// Ein Block aus Wochenende/Feiertagen ist frei, wenn der Arbeitstag direkt davor oder direkt
// danach Urlaub ist (Urlaub Mo–Fr → beide Wochenenden; kürzerer Urlaub → das angrenzende).
// Ist der Urlaub danach (ab Montag), darf am letzten Arbeitstag davor nur Frühdienst sein.
// Gilt nur für den Algorithmus; von Hand darf man es ändern. Auch über Monatsgrenzen.
let _vwCache = new Map();
function _vwDate(dt, n) { const r = new Date(dt); r.setDate(r.getDate() + n); return r; }
const _vwHol = new Map();
function _vwOff(dt) {
    const y = dt.getFullYear();
    if (!_vwHol.has(y)) _vwHol.set(y, getHolidays(y));
    const iso = `${y}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    return dt.getDay() === 0 || dt.getDay() === 6 || _vwHol.get(y).has(iso);
}
function _vwWish(dt, emp) { return data.wishes[`${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()}`]?.[emp] || ''; }
// 'frei' | 'nurFrueh' | ''
function vacationWeekendRule(emp, d, y = data.currentYear, m = data.currentMonth) {
    const key = `${emp}|${y}-${m}-${d}`;
    if (_vwCache.has(key)) return _vwCache.get(key);
    const dt = new Date(y, m - 1, d);
    let res = '';
    if (_vwOff(dt)) {
        let s = dt, e = dt;
        while (_vwOff(_vwDate(s, -1))) s = _vwDate(s, -1);
        while (_vwOff(_vwDate(e, 1))) e = _vwDate(e, 1);
        if (_vwWish(_vwDate(s, -1), emp) === 'Urlaub' || _vwWish(_vwDate(e, 1), emp) === 'Urlaub') res = 'frei';
    } else if (_vwOff(_vwDate(dt, 1)) && _vwWish(dt, emp) !== 'Urlaub') {
        let e = _vwDate(dt, 1);
        while (_vwOff(_vwDate(e, 1))) e = _vwDate(e, 1);
        if (_vwWish(_vwDate(e, 1), emp) === 'Urlaub') res = 'nurFrueh';
    }
    _vwCache.set(key, res);
    return res;
}

// ---------- Übergang vom Vormonat ----------
// Letzte Tage des Vormonatsplans: Nachtdienst am letzten bzw. vorletzten Tag
// und Spätdienst am letzten Tag wirken in den neuen Monat hinein.
let prevMonthCarry = null;

function getPrevMonthCarry() {
    const res = { lastSpaet: new Set(), nightLastDay: new Set(), nightSecondLastDay: new Set(), trailingWork: new Map(), trailingNights: new Map(), workDays: new Map(), longDays: new Map() };
    const prevMk = addMonths(monthKey(), -1);
    const prev = data.plans && data.plans[prevMk] && data.plans[prevMk].plan;
    if (!prev) return res;
    const [py, pm] = prevMk.split('-').map(Number);
    const last = getDaysInMonth(py, pm);
    const nightOf = d => [prev[`${d}_Nacht`], prev[`${d}_WE_Nacht`]];
    for (const id of nightOf(last)) if (id) res.nightLastDay.add(id);
    for (const id of nightOf(last - 1)) if (id && !res.nightLastDay.has(id)) res.nightSecondLastDay.add(id);
    if (prev[`${last}_Spaet`]) res.lastSpaet.add(prev[`${last}_Spaet`]);
    // Arbeitstage am Stück am Ende des Vormonats
    const shifts = Object.keys(SHIFT_TYPES);
    const ids = new Set(Object.values(prev).filter(v => typeof v === 'string'));
    for (const k of Object.keys(prev)) { const mt = k.match(/^\d+_RTH_(.+)$/); if (mt) ids.add(mt[1]); }
    for (const id of ids) {
        let n = 0;
        for (let d = last; d >= 1 && (shifts.some(s => prev[`${d}_${s}`] === id) || prev[`${d}_RTH_${id}`]); d--) n++;
        if (n) res.trailingWork.set(id, n);
        let k = 0;
        for (let d = last; d >= 1 && (prev[`${d}_Nacht`] === id || prev[`${d}_WE_Nacht`] === id); d--) k++;
        if (k) res.trailingNights.set(id, k);
        // Letzte 13 Tage des Vormonats: Arbeitstage und 12-h-Dienste (0 = letzter Tag, -1 = vorletzter …)
        const wd = new Set(), ld = new Set();
        for (let d = last; d > last - 13; d--) {
            if (worksOn(prev, id, d)) wd.add(d - last);
            if (longShiftOn(prev, id, d)) ld.add(d - last);
        }
        res.workDays.set(id, wd); res.longDays.set(id, ld);
    }
    return res;
}

// Hat der Mitarbeiter an Tag d einen Dienst (kein AZV/Urlaub)?
function worksOn(plan, emp, d) {
    for (const s of Object.keys(SHIFT_TYPES)) if (plan[`${d}_${s}`] === emp) return true;
    if (plan[`${d}_RTH_${emp}`]) return true;
    return false;
}

// Hat der Mitarbeiter an Tag d einen 12-Stunden-Dienst?
function longShiftOn(plan, emp, d) {
    return Object.keys(SHIFT_TYPES).some(s => SHIFT_TYPES[s].hours >= 12 && plan[`${d}_${s}`] === emp);
}

// Ausnahmestufe des Algorithmus (siehe fillGapsWithExceptions). Normalfall: beide Regeln gelten.
const STRICT_LIMITS = { maxRun: MAX_CONSECUTIVE_WORKDAYS, freeWeekend: true };
let algoLimits = STRICT_LIMITS;

// Arbeitet die Person an Tag d? d <= 0 = Vormonat (0 = letzter Tag)
function worksOnCarry(plan, emp, d, carry = prevMonthCarry) {
    return d >= 1 ? worksOn(plan, emp, d) : !!carry?.workDays.get(emp)?.has(d);
}

// Länge der Arbeitsserie, wenn an Tag d ein Dienst dazukommt (auch über den Monatsanfang)
function runLengthWith(plan, emp, d) {
    let before = 0;
    let x = d - 1;
    while (x >= 1 && worksOn(plan, emp, x)) { before++; x--; }
    if (x === 0 && prevMonthCarry) before += prevMonthCarry.trailingWork.get(emp) || 0;
    let after = 0;
    for (let y = d + 1; worksOn(plan, emp, y); y++) after++;
    return before + 1 + after;
}

// Würde ein Dienst an Tag d zu viele Arbeitstage am Stück ergeben?
// Normalfall höchstens 6, in der Ausnahme höchstens 12; immer mind. 2 freie Tage in jedem 14-Tage-Zeitraum.
function tooManyInARow(plan, emp, d) {
    if (runLengthWith(plan, emp, d) > algoLimits.maxRun) return true;
    // Gilt auch im Normalfall: nach einer langen Serie (z. B. am Ende des Vormonats) reicht ein freier Tag nicht.
    // Gleitendes Fenster über d-13 … d+13
    const w = [];
    for (let x = d - 13; x <= d + 13; x++) w.push(x === d || worksOnCarry(plan, emp, x) ? 1 : 0);
    let n = 0;
    for (let k = 0; k < w.length; k++) {
        n += w[k] - (k >= 14 ? w[k - 14] : 0);
        if (k >= 13 && n > 14 - MIN_FREE_DAYS_IN_14) return true;
    }
    return false;
}

// ---------- Freies Wochenende (§ 8 Abs. 3) ----------
// Samstage der Wochenenden, die ganz im Monat liegen (Sa + So)
function monthSaturdays(y = data.currentYear, m = data.currentMonth) {
    const res = [], n = getDaysInMonth(y, m);
    for (let d = 1; d < n; d++) if (new Date(y, m - 1, d).getDay() === 6) res.push(d);
    return res;
}
// Frei = Sa und So kein Dienst/RTH und keine Nacht von Freitag auf Samstag (NEF ist keine Arbeitszeit)
function weekendFree(plan, emp, sat, carry = prevMonthCarry) {
    if (worksOn(plan, emp, sat) || worksOn(plan, emp, sat + 1)) return false;
    if (sat === 1) return !carry?.nightLastDay.has(emp);
    return !(plan[`${sat - 1}_Nacht`] === emp || plan[`${sat - 1}_WE_Nacht`] === emp);
}
function freeWeekendCount(plan, emp, carry = prevMonthCarry) {
    return monthSaturdays().filter(s => weekendFree(plan, emp, s, carry)).length;
}
// Würde dieser Dienst das letzte freie Wochenende des Monats nehmen?
function takesLastFreeWeekend(plan, emp, d, shift) {
    const night = shift === 'Nacht' || shift === 'WE_Nacht';
    const dow = getWeekday(d);                                   // 4 = Fr, 5 = Sa, 6 = So
    const sat = dow === 5 ? d : dow === 6 ? d - 1 : (dow === 4 && night) ? d + 1 : 0;
    if (!sat || !monthSaturdays().includes(sat) || !weekendFree(plan, emp, sat)) return false;
    return freeWeekendCount(plan, emp) - 1 < MIN_FREE_WEEKENDS;
}

// Würde ein Nachtdienst an Tag d zu mehr als MAX_NIGHTS_IN_ROW Nächten am Stück führen?
function tooManyNights(plan, emp, d) {
    const night = x => plan[`${x}_Nacht`] === emp || plan[`${x}_WE_Nacht`] === emp;
    let before = 0, x = d - 1;
    while (x >= 1 && night(x)) { before++; x--; }
    if (x === 0 && prevMonthCarry) before += prevMonthCarry.trailingNights.get(emp) || 0;
    let after = 0;
    for (let y = d + 1; night(y); y++) after++;
    return before + 1 + after > MAX_NIGHTS_IN_ROW;
}

// Was steht am Tag k des Folgemonats fest? (RTH-Wunsch oder vorhandener Plan)
// Liefert 'early' (Früh-/Tagdienst/RTH), 'night', 'late' oder ''
function nextMonthDay(emp, k) {
    const nm = addMonths(monthKey(), 1);
    const [ny, nmm] = nm.split('-').map(Number);
    if (data.wishes[`${ny}-${nmm}-${k}`]?.[emp] === 'RTH') return 'early';
    const np = data.plans && data.plans[nm] && data.plans[nm].plan;
    if (!np) return '';
    if (np[`${k}_RTH_${emp}`] || ['Frueh', 'Frueh2', 'WE_Tag'].some(s => np[`${k}_${s}`] === emp)) return 'early';
    if (np[`${k}_Nacht`] === emp || np[`${k}_WE_Nacht`] === emp) return 'night';
    if (np[`${k}_Spaet`] === emp) return 'late';
    return '';
}

function canWork(emp, d, shift, plan, mustAZV, canSpaetOrAZV, holidays) {
    const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
    const wish = data.wishes[dk]?.[emp] || '';
    
    if (isOffWish(wish) || wish === 'FREI') return false;
    // Wochenende neben Urlaub frei, Arbeitstag davor nur Früh
    const vw = vacationWeekendRule(emp, d);
    if (vw === 'frei') return false;
    if (vw === 'nurFrueh' && shift !== 'Frueh' && shift !== 'Frueh2') return false;
    // NEF am nächsten Tag (beginnt heute 16:00): Mo–Fr nur Frühdienst, WE/Feiertag gar nichts
    const dLast = getDaysInMonth(data.currentYear, data.currentMonth);
    let nefNext;
    if (d < dLast) nefNext = data.wishes[`${data.currentYear}-${data.currentMonth}-${d + 1}`]?.[emp] === 'NEF';
    else { const [ny, nm] = addMonths(monthKey(), 1).split('-').map(Number); nefNext = data.wishes[`${ny}-${nm}-1`]?.[emp] === 'NEF'; }
    if (nefNext && (isWEorHoliday(d, holidays) || !(shift === 'Frueh' || shift === 'Frueh2'))) return false;
    if (wish.includes('KEIN_Frueh') && (shift === 'Frueh' || shift === 'Frueh2' || shift === 'WE_Tag')) return false;
    if (wish.includes('KEIN_Spaet') && shift === 'Spaet') return false;
    if (wish.includes('KEIN_Nacht') && (shift === 'Nacht' || shift === 'WE_Nacht')) return false;
    if (wish.includes('KEIN_WE') && (shift === 'WE_Tag' || shift === 'WE_Nacht')) return false;
    
    const wd = getWeekday(d);
    const rules = rulesFor(emp, wd);
    if (rules.length > 0) {
        const typeMap = { 'F': 'Frueh', 'S': 'Spaet', 'N': 'Nacht' };
        const shiftType = typeMap[SHIFT_TYPES[shift].type] || '';
        // Mehrere Regeln für denselben Tag: jede muss die Schicht erlauben
        if (!rules.every(r => ruleAllowed(r).includes(shiftType))) return false;
    }
    
    if (mustAZV[emp]?.has(d) && shift !== 'Nacht' && shift !== 'WE_Nacht') return false;
    if (hasAnyAssignment(plan, emp, d)) return false;
    if (tooManyInARow(plan, emp, d)) return false;
    if (algoLimits.freeWeekend && takesLastFreeWeekend(plan, emp, d, shift)) return false;
    if (d > 1 && plan[`${d-1}_Spaet`] === emp && (shift === 'Frueh' || shift === 'Frueh2' || shift === 'WE_Tag')) return false;
    // Nachtdienst: der Tag danach ist entweder wieder Nacht oder frei
    // (der 2. Tag nach der Nacht darf jede Schicht sein)
    if (shift === 'Nacht' || shift === 'WE_Nacht') {
        if (tooManyNights(plan, emp, d)) return false;
        if (['Frueh', 'Frueh2', 'Spaet', 'WE_Tag'].some(s => plan[`${d+1}_${s}`] === emp) || plan[`${d+1}_RTH_${emp}`]) return false;
    }
    // Spätdienst nicht, wenn am nächsten Tag schon ein Frühdienst eingetragen ist (z. B. aus Wunsch)
    if (shift === 'Spaet' && (['Frueh', 'Frueh2', 'WE_Tag'].some(s => plan[`${d+1}_${s}`] === emp) || plan[`${d+1}_RTH_${emp}`])) return false;
    // Monatsende: Folgemonat (RTH-Wunsch oder vorhandener Plan) berücksichtigen
    const lastDay = getDaysInMonth(data.currentYear, data.currentMonth);
    if (shift === 'Spaet' && d === lastDay && nextMonthDay(emp, 1) === 'early') return false;
    if ((shift === 'Nacht' || shift === 'WE_Nacht') && d === lastDay && ['early', 'late'].includes(nextMonthDay(emp, 1))) return false;
    // Spätdienst am letzten Tag des Vormonats → kein Frühdienst am 1.
    if (d === 1 && prevMonthCarry && prevMonthCarry.lastSpaet.has(emp) && (shift === 'Frueh' || shift === 'Frueh2' || shift === 'WE_Tag')) return false;
    
    return true;
}

// Tag nach der (letzten) Nacht: nur Nacht oder frei. Der 2. Tag danach ist ohne Einschränkung.
// (canSpaetOrAZV bleibt als Parameter erhalten, wird aber nicht mehr befüllt.)
// Wie oft liegen bei einer Person zwei Nachtblöcke zu dicht beieinander?
// (Abstand = freie/Tag-Tage zwischen Ende des einen und Beginn des nächsten Blocks)
function nightBlockGapCount(plan, emp, days) {
    const isN = d => plan[`${d}_Nacht`] === emp || plan[`${d}_WE_Nacht`] === emp;
    let lastEnd = (prevMonthCarry && prevMonthCarry.nightLastDay.has(emp)) ? 0 : null;
    let count = 0;
    for (let d = 1; d <= days; d++) {
        if (isN(d) && !isN(d - 1)) {
            if (lastEnd !== null && d - lastEnd - 1 < NIGHT_BLOCK_MIN_GAP) count++;
        }
        if (isN(d) && !isN(d + 1)) lastEnd = d;
    }
    return count;
}

// Tage seit dem Ende des letzten Nachtblocks vor Tag d (null = keiner)
function daysSinceNightBlock(plan, emp, d) {
    if (plan[`${d - 1}_Nacht`] === emp || plan[`${d - 1}_WE_Nacht`] === emp) return null;   // Block geht weiter
    for (let x = d - 2; x >= Math.max(1, d - NIGHT_BLOCK_MIN_GAP - 1); x--) {
        if (plan[`${x}_Nacht`] === emp || plan[`${x}_WE_Nacht`] === emp) return d - x - 1;
    }
    if (prevMonthCarry && prevMonthCarry.nightLastDay.has(emp) && d - 1 <= NIGHT_BLOCK_MIN_GAP) return d - 1;
    return null;
}

function markRecovery(emp, lastNightDay, totalDays, mustAZV, canSpaetOrAZV) {
    if (lastNightDay + 1 <= totalDays) mustAZV[emp].add(lastNightDay + 1);
}

function assignShift(plan, stats, emp, d, shift, holidays) {
    plan[`${d}_${shift}`] = emp;
    const si = SHIFT_TYPES[shift];
    stats[emp].actual += si.hours;
    if (si.type === 'F') stats[emp].early++;
    if (si.type === 'S') stats[emp].late++;
    if (si.type === 'N') stats[emp].night++;
    if (si.isWeekend || isWEorHoliday(d, holidays)) stats[emp].weekend++;
    if (isSpecialDay(data.currentYear, data.currentMonth, d, holidays)) stats[emp].hol = (stats[emp].hol || 0) + 1;
}

function buildNightSequences(days, holidays, plan) {
    const seqs = [];
    let cur = null;
    for (let d = 1; d <= days; d++) {
        const isWE = isWEorHoliday(d, holidays);
        if (cur && cur.isWE !== isWE) { seqs.push(cur); cur = null; }
        if (!cur) cur = { days: [d], isWE };
        else cur.days.push(d);
    }
    if (cur) seqs.push(cur);
    return seqs;
}

// ---------- Ausnahmen: nur für Dienste, die sonst offen bleiben ----------
// Stufe 1: bis zu 12 Arbeitstage am Stück (2 freie Tage in 14 bleiben Pflicht), freies Wochenende bleibt.
// Stufe 2: zusätzlich darf das letzte freie Wochenende genommen werden.
// Ruhezeiten, Wünsche, Urlaub, Dauerregeln und Nachtgrenzen gelten immer.
function fillGapsWithExceptions(plan, stats, active, nl, days, holidays, mustAZV, canSpaetOrAZV) {
    const stages = [
        { maxRun: MAX_CONSECUTIVE_WORKDAYS_FALLBACK, freeWeekend: true },
        { maxRun: MAX_CONSECUTIVE_WORKDAYS_FALLBACK, freeWeekend: false }
    ];
    const isFA = id => active.find(x => x.id === id)?.role === 'FA';
    try {
        for (const stage of stages) {
            algoLimits = stage;
            for (let d = 1; d <= days; d++) {
                const shifts = isWEorHoliday(d, holidays) ? REQUIRED_WEEKEND : ['Frueh', 'Spaet', 'Nacht', 'Frueh2'];
                for (const shift of shifts) {
                    if (plan[`${d}_${shift}`]) continue;
                    const night = shift === 'Nacht' || shift === 'WE_Nacht';
                    let cands = [];
                    for (const e of active) {
                        if (night && stats[e.id].night >= nl[e.id].max) continue;
                        // Automatisches AZV darf weichen; Frei-Wunsch, Dauerregel und Erholungstag prüft canWork
                        const azv = `${d}_AZV_${e.id}`, had = plan[azv];
                        delete plan[azv];
                        if (canWork(e.id, d, shift, plan, mustAZV, canSpaetOrAZV, holidays))
                            cands.push({ e, run: runLengthWith(plan, e.id, d), load: stats[e.id].actual / (stats[e.id].aim || 1) });
                        if (had) plan[azv] = had;
                    }
                    if (EARLY_SHIFTS.includes(shift) && !EARLY_SHIFTS.some(sl => isFA(plan[`${d}_${sl}`]))) {
                        const fas = cands.filter(c => c.e.role === 'FA');
                        if (fas.length) cands = fas;
                    }
                    if (!cands.length) continue;
                    // möglichst kurze Serie, dann wer am wenigsten gearbeitet hat
                    cands.sort((a, b) => a.run - b.run || a.load - b.load);
                    const id = cands[0].e.id;
                    if (plan[`${d}_AZV_${id}`]) { delete plan[`${d}_AZV_${id}`]; stats[id].azv--; }
                    assignShift(plan, stats, id, d, shift, holidays);
                    if (night) markRecovery(id, d, days, mustAZV, canSpaetOrAZV);
                }
            }
        }
    } finally { algoLimits = STRICT_LIMITS; }
}

// Strafpunkte für genutzte Ausnahmen (der beste Plan braucht möglichst wenige)
function exceptionPenalty(plan, emp, days) {
    let score = 0, run = prevMonthCarry?.trailingWork.get(emp) || 0;
    for (let d = 1; d <= days; d++) {
        run = worksOn(plan, emp, d) ? run + 1 : 0;
        if (run > MAX_CONSECUTIVE_WORKDAYS) score += LONG_RUN_PENALTY;
    }
    if (freeWeekendCount(plan, emp) < MIN_FREE_WEEKENDS) score += NO_FREE_WEEKEND_PENALTY;
    return score;
}
