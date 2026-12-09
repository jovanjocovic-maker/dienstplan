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
    initDataFile();
    initGitHub();
}

function renderAll() { migratePlans(); migrateEmployees(); renderEmployees(); renderPlan(); }
document.addEventListener('DOMContentLoaded', init);
