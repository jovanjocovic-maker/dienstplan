// Start der Anwendung
// ========== INIT ==========
function init() {
    requestPersistentStorage();
    const parsed = loadData();
    if (parsed) {
        // Gespeichertes Team statt Standard-Team laden
        if(parsed.employees) data.employees = parsed.employees; 
        data = { ...data, ...parsed };
    }
    migratePlans();
    loadCurrentPlan();
    const migrated = migrateEmployees() | removeSaalData();
    const pruned = pruneOldData();
    if (pruned) loadCurrentPlan();
    if (migrated || pruned) saveLocalOnly();
    updateMonthLabel();
    renderAll();
    resetUndo();
    initGitHub();
}

function renderAll() {
    migratePlans(); migrateEmployees(); renderEmployees(); renderPlan();
    // Offene Reiter Wünsche/Regeln mit dem neuen Monat (z. B. 🔒) aktualisieren
    if (typeof renderWishes === 'function' && document.getElementById('page-wishes')?.classList.contains('active')) renderWishes();
    if (typeof renderRules === 'function' && document.getElementById('page-rules')?.classList.contains('active')) renderRules();
}
document.addEventListener('DOMContentLoaded', init);
