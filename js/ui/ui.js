// Oberfläche: Meldungen, Dialoge, Monats- und Reiter-Navigation
function showToast(msg, type = '') { const t = document.getElementById('toast'); t.textContent = msg; t.className = 'toast show ' + type; setTimeout(() => t.classList.remove('show'), 3000); }
// Dauerhafter Hinweis oben (verschwindet nicht von selbst)
function showBanner(msg) {
    const b = document.getElementById('appBanner');
    if (!b) return;
    b.innerHTML = `<span>${msg}</span><button onclick="this.parentElement.style.display='none'" title="Schließen">✕</button>`;
    b.style.display = 'flex';
}
// Drucken / als PDF speichern (Plan-Ansicht, Querformat)
function printPlan() {
    showPage('plan', document.querySelectorAll('.tab')[0]);
    if (!data.currentPlan) { showToast('Kein Plan zum Drucken', 'error'); return; }
    setTimeout(() => window.print(), 100);
}
function openModal(id) { document.getElementById(id).classList.add('active'); }
function closeModal(id) { document.getElementById(id).classList.remove('active'); }
function updateMonthLabel() { document.getElementById('monthLabel').textContent = `${MONTHS[data.currentMonth - 1].substring(0,3)} ${data.currentYear}`; }


function changeMonth(delta) {
    if (typeof generatingMonth !== 'undefined' && generatingMonth) { showToast('Bitte warten – Plan wird erstellt…'); return; }
    storeCurrentPlan();                 // Plan des alten Monats behalten
    data.currentMonth += delta;
    if (data.currentMonth > 12) { data.currentMonth = 1; data.currentYear++; }
    if (data.currentMonth < 1) { data.currentMonth = 12; data.currentYear--; }
    loadCurrentPlan();                  // Plan des neuen Monats laden (falls vorhanden)
    saveData(); updateMonthLabel(); renderAll();
}

// Bestätigungsdialog (Titel, Text, Button-Beschriftung, Aktion)
function askConfirm(title, text, buttonLabel, callback) {
    document.getElementById('deleteTitle').textContent = title;
    document.getElementById('deleteText').textContent = text;
    document.getElementById('deleteBtn').textContent = buttonLabel;
    deleteCallback = callback;
    openModal('deleteModal');
}

function showPage(pageId, btn) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.getElementById('page-' + pageId).classList.add('active');
    if (btn) btn.classList.add('active');
    if (pageId === 'wishes') renderWishes();
    if (pageId === 'rules') renderRules();
}
