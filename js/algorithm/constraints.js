// Zuteilungsregeln: canWork, Erholung nach Nachtdienst, Schicht zuweisen
function hasAnyAssignment(plan, emp, d) {
    for (const s of Object.keys(SHIFT_TYPES)) { if (plan[`${d}_${s}`] === emp) return true; }
    if (plan[`${d}_AZV_${emp}`]) return true;
    if (plan[`${d}_Urlaub_${emp}`]) return true;
    return false;
}

// ---------- Übergang vom Vormonat ----------
// Letzte Tage des Vormonatsplans: Nachtdienst am letzten bzw. vorletzten Tag
// und Spätdienst am letzten Tag wirken in den neuen Monat hinein.
let prevMonthCarry = null;

function getPrevMonthCarry() {
    const res = { lastSpaet: new Set(), nightLastDay: new Set(), nightSecondLastDay: new Set(), trailingWork: new Map(), trailingNights: new Map() };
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
    for (const id of ids) {
        let n = 0;
        for (let d = last; d >= 1 && shifts.some(s => prev[`${d}_${s}`] === id); d--) n++;
        if (n) res.trailingWork.set(id, n);
        let k = 0;
        for (let d = last; d >= 1 && (prev[`${d}_Nacht`] === id || prev[`${d}_WE_Nacht`] === id); d--) k++;
        if (k) res.trailingNights.set(id, k);
    }
    return res;
}

// Hat der Mitarbeiter an Tag d einen Dienst (kein AZV/Urlaub)?
function worksOn(plan, emp, d) {
    for (const s of Object.keys(SHIFT_TYPES)) if (plan[`${d}_${s}`] === emp) return true;
    return false;
}

// Würde ein Dienst an Tag d zu mehr als MAX_CONSECUTIVE_WORKDAYS Arbeitstagen am Stück führen?
function tooManyInARow(plan, emp, d) {
    let before = 0;
    let x = d - 1;
    while (x >= 1 && worksOn(plan, emp, x)) { before++; x--; }
    if (x === 0 && prevMonthCarry) before += prevMonthCarry.trailingWork.get(emp) || 0;
    let after = 0;
    for (let y = d + 1; worksOn(plan, emp, y); y++) after++;
    return before + 1 + after > MAX_CONSECUTIVE_WORKDAYS;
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

function canWork(emp, d, shift, plan, mustAZV, canSpaetOrAZV, holidays) {
    const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
    const wish = data.wishes[dk]?.[emp] || '';
    
    if (wish === 'Urlaub' || wish === 'FREI') return false;
    if (wish.includes('KEIN_Frueh') && (shift === 'Frueh' || shift === 'Frueh2' || shift === 'WE_Tag')) return false;
    if (wish.includes('KEIN_Spaet') && shift === 'Spaet') return false;
    if (wish.includes('KEIN_Nacht') && (shift === 'Nacht' || shift === 'WE_Nacht')) return false;
    if (wish.includes('KEIN_WE') && (shift === 'WE_Tag' || shift === 'WE_Nacht')) return false;
    
    const wd = getWeekday(d);
    const rules = data.permanentRules.filter(r => r.employee === emp && r.weekdays.includes(wd));
    if (rules.length > 0) {
        const typeMap = { 'F': 'Frueh', 'S': 'Spaet', 'N': 'Nacht' };
        const shiftType = typeMap[SHIFT_TYPES[shift].type] || '';
        if (!rules.some(r => r.allowedShifts.includes(shiftType))) return false;
    }
    
    if (mustAZV[emp]?.has(d) && shift !== 'Nacht' && shift !== 'WE_Nacht') return false;
    if (canSpaetOrAZV[emp]?.has(d) && shift !== 'Spaet') return false;
    if (hasAnyAssignment(plan, emp, d)) return false;
    if (tooManyInARow(plan, emp, d)) return false;
    if (d > 1 && plan[`${d-1}_Spaet`] === emp && (shift === 'Frueh' || shift === 'Frueh2' || shift === 'WE_Tag')) return false;
    // Nachtdienst nicht, wenn danach schon ein Tagdienst eingetragen ist (z. B. aus Wunsch):
    // Tag danach muss frei sein, übernächster Tag nur Spät oder frei
    if (shift === 'Nacht' || shift === 'WE_Nacht') {
        if (tooManyNights(plan, emp, d)) return false;
        if (['Frueh', 'Frueh2', 'Spaet', 'WE_Tag'].some(s => plan[`${d+1}_${s}`] === emp)) return false;
        const nightNext = plan[`${d+1}_Nacht`] === emp || plan[`${d+1}_WE_Nacht`] === emp;
        if (!nightNext && ['Frueh', 'Frueh2', 'WE_Tag', 'Nacht', 'WE_Nacht'].some(s => plan[`${d+2}_${s}`] === emp)) return false;
    }
    // Spätdienst nicht, wenn am nächsten Tag schon ein Frühdienst eingetragen ist (z. B. aus Wunsch)
    if (shift === 'Spaet' && ['Frueh', 'Frueh2', 'WE_Tag'].some(s => plan[`${d+1}_${s}`] === emp)) return false;
    // Spätdienst am letzten Tag des Vormonats → kein Frühdienst am 1.
    if (d === 1 && prevMonthCarry && prevMonthCarry.lastSpaet.has(emp) && (shift === 'Frueh' || shift === 'Frueh2' || shift === 'WE_Tag')) return false;
    
    return true;
}

function markRecovery(emp, lastNightDay, totalDays, mustAZV, canSpaetOrAZV) {
    if (lastNightDay + 1 <= totalDays) mustAZV[emp].add(lastNightDay + 1);
    if (lastNightDay + 2 <= totalDays) canSpaetOrAZV[emp].add(lastNightDay + 2);
}

function assignShift(plan, stats, emp, d, shift, holidays) {
    plan[`${d}_${shift}`] = emp;
    const si = SHIFT_TYPES[shift];
    stats[emp].actual += si.hours;
    if (si.type === 'F') stats[emp].early++;
    if (si.type === 'S') stats[emp].late++;
    if (si.type === 'N') stats[emp].night++;
    if (si.isWeekend || isWEorHoliday(d, holidays)) stats[emp].weekend++;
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
