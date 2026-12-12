// Fairness über mehrere Monate und Überstunden-Ausgleich
//
// - Ziel-Stunden („aim“): Soll minus Überstunden-Übertrag (aus dem Profil).
//   Wer Plus hat, bekommt weniger Dienste, wer Minus hat, mehr –
//   höchstens ±25 % des Monats-Solls, damit es keine Sprünge gibt.
// - Nächte und Wochenenden werden über die letzten 6 Monate betrachtet
//   (pro Vollzeitstelle), damit nicht immer dieselben mehr bekommen.
// - Höchstens MAX_NIGHTS_PER_MONTH (5) Nächte für alle; Mindestzahl nach Stellenanteil.

const BALANCE_MAX_SHARE = 0.25;   // max. Anteil des Solls, der pro Monat ausgeglichen wird
const FAIRNESS_MONTHS = 6;
// Feiertagsdienste (inkl. 24.12. und 31.12.) über 12 Monate – damit Weihnachten/Silvester
// nicht jedes Jahr dieselben trifft
const HOLIDAY_FAIRNESS_MONTHS = 12;
function isSpecialDay(y, m, d, holidays) {
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return holidays.has(iso) || (m === 12 && (d === 24 || d === 31));
}

function nightLimits(percent) {
    const p = percent / 100;
    return { max: MAX_NIGHTS_PER_MONTH, min: p >= 0.6 ? 2 : 1 };
}

// Überstunden-Übertrag am Monatsanfang (aus profile.js), begrenzt
let _carryCache = { key: null, value: {} };
function balanceAdjustment(id, target, mk = monthKey()) {
    if (typeof overtimeCarry !== 'function') return 0;
    const e = findEmployee(id);
    if (!e) return 0;
    // Übertrag nur einmal pro Erstellung berechnen (150 Simulationen)
    const key = `${mk}|${Object.keys(data.plans || {}).sort().join(',')}|${data.savedAt || 0}`;
    if (_carryCache.key !== key) _carryCache = { key, value: {} };
    if (!(id in _carryCache.value)) {
        try { _carryCache.value[id] = overtimeCarry(e, mk).value || 0; } catch (err) { _carryCache.value[id] = 0; }
    }
    const carry = _carryCache.value[id];
    const cap = target * BALANCE_MAX_SHARE;
    return Math.max(-cap, Math.min(cap, carry));
}

// Durchschnitt Nächte / Wochenend-Dienste pro Monat der letzten 6 Monate (nur Monate mit Plan)
let _historyCache = { key: null, value: null };
function historyLoad(mk = monthKey()) {
    const key = `${mk}|${Object.keys(data.plans || {}).sort().join(',')}|${data.savedAt || 0}`;
    if (_historyCache.key === key) return _historyCache.value;
    const out = {};
    for (const e of data.employees) out[e.id] = { nights: 0, weekends: 0, months: 0, holidays: 0 };
    for (let i = 1; i <= FAIRNESS_MONTHS; i++) {
        const pm = addMonths(mk, -i);
        const plan = data.plans && data.plans[pm] && data.plans[pm].plan;
        if (!plan) continue;
        const counted = new Set();
        for (const [k, v] of Object.entries(plan)) {
            if (typeof v !== 'string' || !out[v]) continue;
            const shift = k.slice(k.indexOf('_') + 1);
            counted.add(v);
            if (shift === 'Nacht' || shift === 'WE_Nacht') out[v].nights++;
            if (shift === 'WE_Tag' || shift === 'WE_Nacht') out[v].weekends++;
        }
        for (const e of data.employees) if (isActiveInMonth(e, pm) || counted.has(e.id)) out[e.id].months++;
    }
    for (let i = 1; i <= HOLIDAY_FAIRNESS_MONTHS; i++) {
        const pm = addMonths(mk, -i);
        const plan = data.plans && data.plans[pm] && data.plans[pm].plan;
        if (!plan) continue;
        const [py, pmm] = pm.split('-').map(Number);
        const H = getHolidays(py);
        for (const [k, v] of Object.entries(plan)) {
            if (typeof v !== 'string' || !out[v]) continue;
            const d = parseInt(k), shift = k.slice(k.indexOf('_') + 1);
            if (SHIFT_TYPES[shift] && isSpecialDay(py, pmm, d, H)) out[v].holidays++;
        }
    }
    for (const v of Object.values(out)) {
        v.nightsPerMonth = v.months ? v.nights / v.months : null;
        v.weekendsPerMonth = v.months ? v.weekends / v.months : null;
    }
    _historyCache = { key, value: out };
    return out;
}

// Varianz-Strafe: Last pro Vollzeitstelle inkl. Historie möglichst gleich
function fairnessPenalty(active, stats, hist) {
    const load = (e, field, histField) => {
        const h = hist[e.id] || {};
        const months = h.months || 0;
        const total = (h[histField] || 0) + stats[e.id][field];
        return total / (months + 1) / Math.max(0.1, e.percent / 100);
    };
    const variance = arr => {
        if (arr.length < 2) return 0;
        const m = arr.reduce((a, b) => a + b, 0) / arr.length;
        return arr.reduce((a, b) => a + (b - m) * (b - m), 0) / arr.length;
    };
    const hol = e => ((hist[e.id]?.holidays || 0) + (stats[e.id].hol || 0)) / Math.max(0.1, e.percent / 100);
    return variance(active.map(e => load(e, 'night', 'nights'))) * 20000
         + variance(active.map(e => load(e, 'weekend', 'weekends'))) * 20000
         + variance(active.map(hol)) * 100000;
}
