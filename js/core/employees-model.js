// Mitarbeiter-Modell: feste IDs und Gültigkeit pro Monat
//
// Jeder Mitarbeiter hat eine feste ID (P1, P2 …), die sich nie ändert.
// Plan, Wünsche und Regeln speichern nur die ID – der Name ist nur Anzeige
// und kann jederzeit korrigiert werden (gilt dann überall, auch rückwirkend).
//
//  employee = {
//    id: 'P1', name: 'Hagen',
//    startMonth: '2026-12',          // ab diesem Monat im Team
//    endMonth: null | '2027-03',     // ab diesem Monat NICHT mehr im Team (gelöscht)
//    history: [ { from: '2026-12', percent, role, vacation } ]  // Änderungen gelten ab „from“
//  }

const FIRST_MONTH = '2000-01'; // für übernommene Altdaten: „schon immer da“

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function addMonths(mk, n) {
    let [y, m] = mk.split('-').map(Number);
    m += n;
    while (m > 12) { m -= 12; y++; }
    while (m < 1) { m += 12; y--; }
    return `${y}-${String(m).padStart(2, '0')}`;
}

function newEmployeeId() {
    const used = new Set(data.employees.map(e => e.id));
    let n = data.nextEmployeeId || 1;
    while (used.has('P' + n)) n++;
    data.nextEmployeeId = n + 1;
    return 'P' + n;
}

function findEmployee(id) { return data.employees.find(e => e.id === id); }
function nameOf(id) { const e = findEmployee(id); return e ? e.name : id; }

// Ist der Mitarbeiter in diesem Monat im Team?
function isActiveInMonth(e, mk) {
    return e.startMonth <= mk && (!e.endMonth || mk < e.endMonth);
}

// Gültige Werte (Prozent, Rolle, Urlaub) für einen Monat
function effectiveValues(e, mk) {
    let cur = e.history[0];
    for (const h of e.history) if (h.from <= mk) cur = h;
    return cur;
}

// Mitarbeiter des Monats mit den dort gültigen Werten
function monthEmployees(mk = monthKey()) {
    return data.employees
        .filter(e => isActiveInMonth(e, mk))
        .map(e => {
            const v = effectiveValues(e, mk);
            return { id: e.id, name: e.name, percent: v.percent, role: v.role, vacation: v.vacation };
        });
}

// Änderung von Prozent/Rolle/Urlaub ab Monat mk
function setValuesFrom(e, mk, values) {
    e.history = e.history.filter(h => h.from !== mk);
    e.history.push({ from: mk, percent: values.percent, role: values.role, vacation: values.vacation });
    e.history.sort((a, b) => a.from.localeCompare(b.from));
}

// ---------- Übernahme älterer Daten (Namen als Schlüssel → IDs) ----------
function replaceKeyEverywhere(oldKey, newKey) {
    for (const w of Object.values(data.wishes || {})) {
        if (w && oldKey in w) { w[newKey] = w[oldKey]; delete w[oldKey]; }
    }
    for (const r of data.permanentRules || []) if (r.employee === oldKey) r.employee = newKey;
    const inPlan = plan => {
        if (!plan) return;
        for (const k of Object.keys(plan)) {
            if (plan[k] === oldKey) plan[k] = newKey;
            const m = k.match(/^(\d+)_(AZV|Urlaub|RTH)_(.+)$/);
            if (m && m[3] === oldKey) { plan[`${m[1]}_${m[2]}_${newKey}`] = plan[k]; delete plan[k]; }
        }
    };
    const inStats = st => { if (st && oldKey in st) { st[newKey] = st[oldKey]; delete st[oldKey]; } };
    inPlan(data.currentPlan); inStats(data.currentStats);
    for (const e of Object.values(data.plans || {})) {
        if (e.plan !== data.currentPlan) inPlan(e.plan);
        if (e.stats !== data.currentStats) inStats(e.stats);
    }
}

// Alle Personen-Schlüssel in den Daten (ohne SAAL)
function collectPersonKeys() {
    const keys = new Map(); // key -> zuletzt gesehener Monat (oder null)
    const add = (k, mk) => {
        if (typeof k !== 'string' || !k || k === 'SAAL') return;
        const prev = keys.get(k);
        if (mk && (!prev || mk > prev)) keys.set(k, mk); else if (!keys.has(k)) keys.set(k, null);
    };
    for (const w of Object.values(data.wishes || {})) for (const k of Object.keys(w || {})) add(k, null);
    for (const r of data.permanentRules || []) add(r.employee, null);
    for (const [mk, e] of Object.entries(data.plans || {})) {
        for (const [k, v] of Object.entries(e.plan || {})) {
            const m = k.match(/^(\d+)_(AZV|Urlaub|RTH)_(.+)$/);
            if (m) add(m[3], mk);
            if (typeof v === 'string') add(v, mk);
        }
        for (const k of Object.keys(e.stats || {})) add(k, mk);
    }
    return keys;
}

function migrateEmployees() {
    let changed = false;
    for (const e of data.employees) {
        if (!e.id) {
            const oldName = e.name;
            e.id = newEmployeeId();
            replaceKeyEverywhere(oldName, e.id);
            changed = true;
        }
        if (!e.history) {
            e.history = [{ from: FIRST_MONTH, percent: e.percent ?? 100, role: e.role || 'FA', vacation: e.vacation ?? 30 }];
            delete e.percent; delete e.role; delete e.vacation;
            changed = true;
        }
        if (!e.startMonth) { e.startMonth = FIRST_MONTH; changed = true; }
        if (e.endMonth === undefined) { e.endMonth = null; changed = true; }
    }
    // Namen, die nur noch in alten Daten stehen (früher gelöschte Mitarbeiter)
    const known = new Set(data.employees.map(e => e.id));
    for (const [key, lastMonth] of collectPersonKeys()) {
        if (known.has(key)) continue;
        const id = newEmployeeId();
        data.employees.push({
            id, name: key, startMonth: FIRST_MONTH,
            endMonth: lastMonth ? addMonths(lastMonth, 1) : FIRST_MONTH,
            history: [{ from: FIRST_MONTH, percent: 100, role: 'FA', vacation: 30 }]
        });
        replaceKeyEverywhere(key, id);
        known.add(id);
        changed = true;
    }
    return changed;
}

// ---------- Aufbewahrung: aktuelles + vorheriges Jahr ----------
function pruneOldData(today = new Date()) {
    const cutoffYear = today.getFullYear() - 1;
    const cutoff = `${cutoffYear}-01`;
    let changed = false;
    for (const mk of Object.keys(data.plans || {})) {
        if (mk < cutoff) { delete data.plans[mk]; changed = true; }
    }
    for (const dk of Object.keys(data.wishes || {})) {
        if (parseInt(dk) < cutoffYear) { delete data.wishes[dk]; changed = true; }
    }
    for (const dk of Object.keys(data.spWishes || {})) {
        if (parseInt(dk) < cutoffYear) { delete data.spWishes[dk]; changed = true; }
    }
    for (const mk of Object.keys(data.spImports || {})) {
        if (mk < cutoff) { delete data.spImports[mk]; changed = true; }
    }
    // Gelöschte Mitarbeiter, die nirgends mehr vorkommen, endgültig entfernen
    const used = collectPersonKeys();
    const before = data.employees.length;
    data.employees = data.employees.filter(e => !(e.endMonth && e.endMonth <= cutoff && !used.has(e.id)));
    if (data.employees.length !== before) changed = true;
    return changed;
}
