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
    if (data.currentPlan) data.plans[k] = { plan: data.currentPlan, stats: data.currentStats };
    else delete data.plans[k];
}

// Plan des gewählten Monats laden
function loadCurrentPlan() {
    const e = (data.plans || {})[monthKey()];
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
}

function hasPlanForCurrentMonth() {
    return !!(data.plans && data.plans[monthKey()]);
}
