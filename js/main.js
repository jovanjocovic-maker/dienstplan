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
    updateMonthLabel();
    renderAll();
    initDataFile();
    initGitHub();
}

function renderAll() { migratePlans(); renderEmployees(); renderPlan(); }
document.addEventListener('DOMContentLoaded', init);
