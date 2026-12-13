// Pläne pro Monat
// Jeder Kalendermonat behält seinen eigenen Plan (data.plans["2026-12"]).
// data.currentPlan / data.currentStats zeigen immer den Plan des gewählten Monats.

function monthKey(y = data.currentYear, m = data.currentMonth) {
    return `${y}-${String(m).padStart(2, '0')}`;
}

// Aktuellen Plan in data.plans übernehmen (wird von saveData aufgerufen)
function storeCurrentPlan() {
    if (!data.plans) data.plans = {};
    const k = monthKey();
    if (data.currentPlan) data.plans[k] = { month: k, plan: data.currentPlan, stats: data.currentStats };
    else delete data.plans[k];
}

// Plan des gewählten Monats laden
function loadCurrentPlan() {
    const k = monthKey();
    const e = (data.plans || {})[k];
    if (e && e.month && e.month !== k) console.warn(`Plan unter ${k} gehört zu ${e.month}`);
    data.currentPlan = e ? e.plan : null;
    data.currentStats = e ? e.stats : null;
}

// Ältere Daten (nur ein Plan) übernehmen
function migratePlans() {
    if (!data.plans) {
        data.plans = {};
        if (data.currentPlan) storeCurrentPlan();
    }
    initFreiMinusFrom();
}

// ---------- „Frei“ = AZV = Minusstunden (ab v16.20) ----------
// Früher hat ein Frei-Wunsch den Tag aus dem Soll genommen (keine Minusstunden).
// Jetzt zählt der Tag im Soll mit → Minusstunden. Damit sich abgeschlossene Monate
// und der Überstunden-Übertrag nicht nachträglich ändern, gilt die neue Rechnung
// erst ab dem ersten offenen Monat (data.freiMinusFrom, wird einmal festgelegt).
function initFreiMinusFrom() {
    if (data.freiMinusFrom) return false;
    const months = Object.keys(data.plans || {}).sort();
    const open = months.filter(k => !isMonthLocked(k));
    if (open.length) data.freiMinusFrom = open[0];
    else if (months.length) data.freiMinusFrom = addMonths(months[months.length - 1], 1);
    else data.freiMinusFrom = '0000-00';
    return true;
}

// Zählt dieser Tag NICHT zum Soll? (Urlaub/ZU/K/WB/RRTH immer; Frei nur in Monaten vor der Umstellung)
function wishSkipsTarget(wish, mk) {
    if (isAbsence(wish)) return true;
    if (wish === 'NEF' && !NEF_MINUS_HOURS) return true;
    return wish === 'FREI' && mk < (data.freiMinusFrom || '0000-00');
}

// Nach dem Laden fremder Daten (Backup, Datei, GitHub): Pläne vereinheitlichen
function normalizeLoadedPlans() {
    migratePlans();
    loadCurrentPlan();
    migrateEmployees();
    removeSaalData();
}

// Kategorie „Saalanästhesist“ gibt es nicht mehr (v16.2): alte Einträge entfernen
function removeSaalData() {
    let changed = false;
    if ('saalNights' in data) { delete data.saalNights; changed = true; }
    const clean = plan => {
        if (!plan) return;
        for (const k of Object.keys(plan)) if (plan[k] === 'SAAL') { delete plan[k]; changed = true; }
    };
    clean(data.currentPlan);
    for (const e of Object.values(data.plans || {})) clean(e.plan);
    return changed;
}

function hasPlanForCurrentMonth() {
    return !!(data.plans && data.plans[monthKey()]);
}

// ---------- Abgeschlossene Monate ----------
// Ein abgeschlossener Monat kann nicht neu generiert oder im Plan geändert werden.
function isMonthLocked(mk = monthKey()) {
    return !!(data.lockedMonths && data.lockedMonths[mk]);
}

function toggleMonthLock() {
    const mk = monthKey();
    if (!data.lockedMonths) data.lockedMonths = {};
    if (isMonthLocked(mk)) {
        askConfirm('Monat wieder öffnen?', `${MONTHS[data.currentMonth - 1]} ${data.currentYear} wieder zum Bearbeiten freigeben? Achtung: Wird der Plan danach neu generiert, gehen die manuellen Änderungen verloren.`, 'Freigeben', () => {
            delete data.lockedMonths[mk]; saveData(); renderPlan(); showToast('Monat freigegeben', 'success');
        });
    } else {
        if (!data.currentPlan) { showToast('Kein Plan zum Abschließen', 'error'); return; }
        data.lockedMonths[mk] = true; saveData(); renderPlan(); showToast('Monat abgeschlossen 🔒', 'success');
    }
}

// ---------- Monat für Monat ----------
// Ein Plan darf nur für den nächsten Monat erstellt werden:
// - alle früheren Monate mit Plan müssen abgeschlossen sein
// - höchstens einen Monat nach dem letzten abgeschlossenen Monat
// Liefert null (ok) oder den Monat, der zuerst erledigt werden muss.
function monthOrderBlocker(mk = monthKey()) {
    const planned = Object.keys(data.plans || {}).filter(k => data.plans[k] && data.plans[k].plan).sort();
    const openBefore = planned.find(k => k < mk && !isMonthLocked(k));
    if (openBefore) return { mk: openBefore, reason: 'open' };
    const locked = Object.keys(data.lockedMonths || {}).filter(k => data.lockedMonths[k]).sort();
    if (locked.length) {
        const next = addMonths(locked[locked.length - 1], 1);
        if (mk > next) return { mk: next, reason: 'missing' };
    }
    return null;
}

function guardMonthOrder() {
    const b = monthOrderBlocker();
    if (!b) return false;
    const [y, m] = b.mk.split('-').map(Number);
    const name = `${MONTHS[m - 1]} ${y}`;
    showToast(b.reason === 'open' ? `Zuerst ${name} abschließen 🔒 – Pläne nur Monat für Monat` : `Zuerst den Plan für ${name} erstellen und abschließen`, 'error');
    return true;
}

function guardLocked() {
    if (isMonthLocked()) { showToast(`🔒 ${MONTHS[data.currentMonth - 1]} ${data.currentYear} ist abgeschlossen`, 'error'); return true; }
    return false;
}

// Abwesenheit (K, Urlaub, ZU, WB, RRTH, NEF …), die nach der Planerstellung eingetragen wird:
// Person an dem Tag aus dem Plan austragen – der Dienst bleibt offen (manuell besetzen).
// Keine Minusstunden: der Tag zählt nicht zum Soll (bei NEF siehe NEF_MINUS_HOURS).
// Nur Monate mit Plan, die nicht abgeschlossen sind. Liefert die ausgetragenen Dienste.
function applyAbsencesToPlans() {
    storeCurrentPlan();
    const removed = [];
    const touched = [];
    for (const [mk, entry] of Object.entries(data.plans || {})) {
        if (!entry || !entry.plan || isMonthLocked(mk)) continue;
        const [y, m] = mk.split('-').map(Number);
        const plan = entry.plan;
        let changed = false;
        for (let d = 1; d <= getDaysInMonth(y, m); d++) {
            const wd = data.wishes[`${y}-${m}-${d}`];
            if (!wd) continue;
            for (const [id, w] of Object.entries(wd)) {
                if (!isOffWish(w)) continue;
                for (const s of Object.keys(SHIFT_TYPES)) {
                    if (plan[`${d}_${s}`] === id) { delete plan[`${d}_${s}`]; removed.push({ mk, d, id, s }); changed = true; }
                }
                if (plan[`${d}_RTH_${id}`]) { delete plan[`${d}_RTH_${id}`]; removed.push({ mk, d, id, s: 'RTH' }); changed = true; }
                if (plan[`${d}_AZV_${id}`]) { delete plan[`${d}_AZV_${id}`]; changed = true; }
            }
        }
        if (changed) touched.push(mk);
    }
    loadCurrentPlan();
    if (touched.length) {
        recalcStatsFrom(touched.sort()[0]);
        if (typeof renderPlan === 'function') renderPlan();
    }
    return removed;
}

function absenceToast(removed) {
    if (!removed.length) return '';
    const parts = removed.slice(0, 3).map(r => `${nameOf(r.id)} ${r.d}.${r.mk.split('-')[1].replace(/^0/, '')}. ${label(r.s)}`);
    return ` · ausgetragen, Dienst offen: ${parts.join(', ')}${removed.length > 3 ? ` (+${removed.length - 3})` : ''}`;
}
