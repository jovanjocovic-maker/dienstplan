// Reiter Team: Mitarbeiter
// ========== EMPLOYEES ==========
function addEmployee() {
    const name = document.getElementById('empName').value.trim();
    if (!name || data.employees.some(e => e.name === name)) { showToast('Ungültiger Name!', 'error'); return; }
    data.employees.push({ name, percent: parseInt(document.getElementById('empPercent').value) || 100, vacation: parseInt(document.getElementById('empVacation').value) || 30, role: document.getElementById('empRole').value });
    document.getElementById('empName').value = '';
    saveData(); renderEmployees(); showToast('Hinzugefügt!', 'success');
}

function deleteEmployee(name) {
    deleteCallback = () => { data.employees = data.employees.filter(e => e.name !== name); data.permanentRules = data.permanentRules.filter(r => r.employee !== name); saveData(); renderAll(); };
    document.getElementById('deleteText').textContent = `"${name}" wirklich löschen?`;
    openModal('deleteModal');
}

function confirmDelete() { if (deleteCallback) deleteCallback(); deleteCallback = null; closeModal('deleteModal'); }

function renderEmployees() {
    document.getElementById('empList').innerHTML = data.employees.length === 0 ? '<div style="text-align:center;color:var(--text-muted)">Keine Mitarbeiter</div>' :
        data.employees.map(e => `<div class="emp-item"><div class="emp-avatar ${e.role.toLowerCase()}">${e.name[0]}</div><div class="emp-info"><div class="emp-name">${e.name}</div><div class="emp-details">${e.role} · ${e.percent}% · ${e.vacation}d Urlaub</div></div><button class="btn-icon danger" onclick="deleteEmployee('${e.name}')">✕</button></div>`).join('');
}
