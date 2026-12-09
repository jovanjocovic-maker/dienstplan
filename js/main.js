// Start der Anwendung
// ========== INIT ==========
function init() {
    const saved = localStorage.getItem('dienstplaner_v15');
    if (saved) {
        const parsed = JSON.parse(saved);
        // Gespeichertes Team statt Standard-Team laden
        if(parsed.employees) data.employees = parsed.employees; 
        data = { ...data, ...parsed };
    }
    updateMonthLabel();
    renderAll();
}

function renderAll() { renderEmployees(); renderPlan(); }
document.addEventListener('DOMContentLoaded', init);
