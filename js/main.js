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
    if (ensureKuerzel()) saveLocalOnly();
    updateMonthLabel();
    renderAll();
    initDataFile();
}

function renderAll() { ensureKuerzel(); renderEmployees(); renderPlan(); }
document.addEventListener('DOMContentLoaded', init);
