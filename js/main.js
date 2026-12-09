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
    updateMonthLabel();
    renderAll();
    initDataFile();
    initGitHub();
}

function renderAll() { renderEmployees(); renderPlan(); }
document.addEventListener('DOMContentLoaded', init);
