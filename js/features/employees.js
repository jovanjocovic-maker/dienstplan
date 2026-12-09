// Reiter Team: Mitarbeiter anlegen, bearbeiten, löschen
// Jede Änderung wird sofort gespeichert (saveData) und bleibt erhalten.

// ========== ANLEGEN ==========
// Kürzel-Vorschlag beim Tippen des Namens (solange nicht von Hand geändert)
function onNewNameInput() {
    const k = document.getElementById('empKuerzel');
    if (k.dataset.manual === '1' && k.value) return;
    k.dataset.manual = '';
    k.value = suggestKuerzel(document.getElementById('empName').value, kuerzelTaken(null));
}

function addEmployee() {
    const name = document.getElementById('empName').value.trim();
    if (!name || data.employees.some(e => e.name === name)) { showToast('Ungültiger Name!', 'error'); return; }
    const kuerzel = normalizeKuerzel(document.getElementById('empKuerzel').value) || suggestKuerzel(name, kuerzelTaken(null));
    const err = validateKuerzel(kuerzel, null);
    if (err) { showToast(err, 'error'); return; }
    data.employees.push({ name, kuerzel, percent: parseInt(document.getElementById('empPercent').value) || 100, vacation: parseInt(document.getElementById('empVacation').value) || 30, role: document.getElementById('empRole').value });
    document.getElementById('empName').value = '';
    document.getElementById('empKuerzel').value = '';
    document.getElementById('empKuerzel').dataset.manual = '';
    saveData(); renderEmployees(); showToast('Hinzugefügt!', 'success');
}

// ========== BEARBEITEN ==========
let editEmployeeIndex = null;

function openEmployeeEdit(i) {
    const e = data.employees[i];
    if (!e) return;
    editEmployeeIndex = i;
    document.getElementById('editEmpName').value = e.name;
    document.getElementById('editEmpKuerzel').value = e.kuerzel || '';
    document.getElementById('editEmpPercent').value = e.percent;
    document.getElementById('editEmpVacation').value = e.vacation;
    document.getElementById('editEmpRole').value = e.role;
    openModal('employeeModal');
}

function saveEmployeeEdit() {
    const e = data.employees[editEmployeeIndex];
    if (!e) return;
    const newName = document.getElementById('editEmpName').value.trim();
    const percent = parseInt(document.getElementById('editEmpPercent').value);
    const vacation = parseInt(document.getElementById('editEmpVacation').value);
    const role = document.getElementById('editEmpRole').value;
    const kuerzel = normalizeKuerzel(document.getElementById('editEmpKuerzel').value);

    if (!newName) { showToast('Name fehlt!', 'error'); return; }
    if (newName !== e.name && data.employees.some(x => x.name === newName)) { showToast('Name existiert bereits!', 'error'); return; }
    const kErr = validateKuerzel(kuerzel, e.name);
    if (kErr) { showToast(kErr, 'error'); return; }
    if (isNaN(percent) || percent < 0 || percent > 100) { showToast('Prozent: 0–100!', 'error'); return; }
    if (isNaN(vacation) || vacation < 0) { showToast('Urlaubstage ungültig!', 'error'); return; }

    if (newName !== e.name) renameEmployeeEverywhere(e.name, newName);
    e.kuerzel = kuerzel;
    e.percent = percent;
    e.vacation = vacation;
    e.role = role;

    if (data.currentPlan) recalcStats();
    saveData();
    closeModal('employeeModal');
    renderAll();
    showToast('Gespeichert!', 'success');
}

// Bei Umbenennung: Name in Wünschen, Dauerregeln und aktuellem Plan mitändern
function renameEmployeeEverywhere(oldName, newName) {
    const emp = data.employees.find(x => x.name === oldName);
    if (emp) emp.name = newName;

    for (const dk of Object.keys(data.wishes)) {
        const w = data.wishes[dk];
        if (w && oldName in w) { w[newName] = w[oldName]; delete w[oldName]; }
    }
    for (const r of data.permanentRules) {
        if (r.employee === oldName) r.employee = newName;
    }
    const plan = data.currentPlan;
    if (plan) {
        for (const key of Object.keys(plan)) {
            if (plan[key] === oldName) plan[key] = newName;
            const m = key.match(/^(\d+)_(AZV|Urlaub)_(.+)$/);
            if (m && m[3] === oldName) { plan[`${m[1]}_${m[2]}_${newName}`] = plan[key]; delete plan[key]; }
        }
    }
}

// ========== LÖSCHEN ==========
function deleteEmployee(i) {
    const e = data.employees[i];
    if (!e) return;
    const name = e.name;
    deleteCallback = () => { data.employees = data.employees.filter(x => x.name !== name); data.permanentRules = data.permanentRules.filter(r => r.employee !== name); saveData(); renderAll(); };
    document.getElementById('deleteText').textContent = `"${name}" wirklich löschen?`;
    openModal('deleteModal');
}

function confirmDelete() { if (deleteCallback) deleteCallback(); deleteCallback = null; closeModal('deleteModal'); }

// ========== ANZEIGE ==========
function renderEmployees() {
    document.getElementById('empList').innerHTML = data.employees.length === 0 ? '<div style="text-align:center;color:var(--text-muted)">Keine Mitarbeiter</div>' :
        data.employees.map((e, i) => `<div class="emp-item"><div class="emp-avatar ${e.role.toLowerCase()}" style="font-size:${(e.kuerzel||'').length > 2 ? 12 : 15}px">${e.kuerzel || e.name[0]}</div><div class="emp-info" onclick="openEmployeeEdit(${i})" style="cursor:pointer"><div class="emp-name">${e.kuerzel ? `<b>${e.kuerzel}</b> · ` : ''}${e.name}</div><div class="emp-details">${e.role} · ${e.percent}% · ${e.vacation} Tage Urlaub</div></div><button class="btn-icon" title="Bearbeiten" onclick="openEmployeeEdit(${i})">✏️</button><button class="btn-icon danger" title="Löschen" onclick="deleteEmployee(${i})">✕</button></div>`).join('');
}
