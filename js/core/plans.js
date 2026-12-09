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
        askConfirm('Monat wieder öffnen?', `${MONTHS[data.currentMonth - 1]} ${data.currentYear} wieder zum Bearbeiten freigeben?`, 'Freigeben', () => {
            delete data.lockedMonths[mk]; saveData(); renderPlan(); showToast('Monat freigegeben', 'success');
        });
    } else {
        if (!data.currentPlan) { showToast('Kein Plan zum Abschließen', 'error'); return; }
        data.lockedMonths[mk] = true; saveData(); renderPlan(); showToast('Monat abgeschlossen 🔒', 'success');
    }
}

function guardLocked() {
    if (isMonthLocked()) { showToast(`🔒 ${MONTHS[data.currentMonth - 1]} ${data.currentYear} ist abgeschlossen`, 'error'); return true; }
    return false;
}
