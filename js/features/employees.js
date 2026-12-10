// Reiter Team: Mitarbeiter anlegen, bearbeiten, löschen
//
// - Jeder Mitarbeiter hat eine feste ID; der Name ist nur Anzeige.
// - Neuer Mitarbeiter: im Team ab dem angezeigten Monat.
// - Prozent/Rolle/Urlaub ändern: gilt ab dem angezeigten Monat (frühere Monate bleiben).
// - Name ändern: gilt überall (gleiche Person, z. B. Tippfehler oder Namensänderung).
// - Löschen: ab dem angezeigten Monat nicht mehr im Team; frühere Monate bleiben.

function monthLabelLong(mk = monthKey()) {
    const [y, m] = mk.split('-').map(Number);
    return `${MONTHS[m - 1]} ${y}`;
}

function nameTaken(name, exceptId) {
    const mk = monthKey();
    return data.employees.some(e => e.id !== exceptId && e.name === name && (!e.endMonth || e.endMonth > mk));
}

// ========== ANLEGEN ==========
function addEmployee() {
    const name = document.getElementById('empName').value.trim();
    if (!name) { showToast('Name fehlt!', 'error'); return; }
    if (nameTaken(name, null)) { showToast('Name existiert bereits!', 'error'); return; }
    const mk = monthKey();
    data.employees.push({
        id: newEmployeeId(),
        name,
        startMonth: mk,
        endMonth: null,
        history: [{
            from: mk,
            percent: parseInt(document.getElementById('empPercent').value) || 100,
            role: document.getElementById('empRole').value,
            vacation: parseInt(document.getElementById('empVacation').value) || 30
        }]
    });
    document.getElementById('empName').value = '';
    saveData(); renderAll(); showToast(`Hinzugefügt ab ${monthLabelLong(mk)}`, 'success');
}

// ========== BEARBEITEN ==========
let editEmployeeId = null;

function openEmployeeEdit(id) {
    const e = findEmployee(id);
    if (!e) return;
    editEmployeeId = id;
    const v = effectiveValues(e, monthKey());
    document.getElementById('editEmpName').value = e.name;
    document.getElementById('editEmpPercent').value = v.percent;
    document.getElementById('editEmpVacation').value = v.vacation;
    document.getElementById('editEmpRole').value = v.role;
    document.getElementById('editEmpInfo').textContent =
        `Prozent, Rolle und Urlaub gelten ab ${monthLabelLong()} (frühere Monate bleiben unverändert). Der Name gilt überall.`;
    openModal('employeeModal');
}

function saveEmployeeEdit() {
    const e = findEmployee(editEmployeeId);
    if (!e) return;
    const newName = document.getElementById('editEmpName').value.trim();
    const percent = parseInt(document.getElementById('editEmpPercent').value);
    const vacation = parseInt(document.getElementById('editEmpVacation').value);
    const role = document.getElementById('editEmpRole').value;

    if (!newName) { showToast('Name fehlt!', 'error'); return; }
    if (newName !== e.name && nameTaken(newName, e.id)) { showToast('Name existiert bereits!', 'error'); return; }
    if (isNaN(percent) || percent < 0 || percent > 100) { showToast('Prozent: 0–100!', 'error'); return; }
    if (isNaN(vacation) || vacation < 0) { showToast('Urlaubstage ungültig!', 'error'); return; }

    e.name = newName;
    const mk = monthKey();
    const cur = effectiveValues(e, mk);
    if (cur.percent !== percent || cur.role !== role || cur.vacation !== vacation) {
        setValuesFrom(e, mk, { percent, role, vacation });
    }

    recalcStatsFrom(mk);
    saveData();
    closeModal('employeeModal');
    renderAll();
    showToast('Gespeichert!', 'success');
}

// ========== LÖSCHEN (ab angezeigtem Monat) ==========
function deleteEmployee(id) {
    const e = findEmployee(id);
    if (!e) return;
    const mk = monthKey();
    askConfirm('Aus dem Team entfernen?',
        `„${e.name}“ ab ${monthLabelLong(mk)} entfernen? Frühere Monate bleiben erhalten. Dienste und Wünsche ab ${monthLabelLong(mk)} werden gelöscht (abgeschlossene Monate bleiben unverändert).`,
        'Entfernen',
        () => {
            removeEmployeeFrom(e, mk);
            saveData(); renderAll();
            showToast(`Entfernt ab ${monthLabelLong(mk)}`, 'success');
        });
}

function removeEmployeeFrom(e, mk) {
    const id = e.id;
    e.endMonth = mk;
    // Dienste ab diesem Monat entfernen (Dienst wird dann frei)
    const clearPlan = plan => {
        if (!plan) return;
        for (const k of Object.keys(plan)) {
            const m = k.match(/^(\d+)_(AZV|Urlaub|RTH)_(.+)$/);
            if ((m && m[3] === id) || plan[k] === id) delete plan[k];
        }
    };
    for (const [pmk, p] of Object.entries(data.plans || {})) {
        if (pmk >= mk && !isMonthLocked(pmk)) { clearPlan(p.plan); if (p.stats) delete p.stats[id]; }
    }
    if (data.currentPlan && monthKey() >= mk && !isMonthLocked()) { clearPlan(data.currentPlan); recalcStats(); }
    // Wünsche ab diesem Monat entfernen
    for (const dk of Object.keys(data.wishes || {})) {
        const [y, m] = dk.split('-').map(Number);
        const wmk = `${y}-${String(m).padStart(2, '0')}`;
        if (wmk >= mk && !isMonthLocked(wmk) && data.wishes[dk][id] !== undefined) {
            delete data.wishes[dk][id];
            if (Object.keys(data.wishes[dk]).length === 0) delete data.wishes[dk];
        }
    }
    // Dauerregeln gelten nur für aktive Mitarbeiter
    data.permanentRules = data.permanentRules.filter(r => r.employee !== id);
    // Erst in diesem Monat angelegt und nirgends verwendet → komplett löschen
    if (e.startMonth >= mk && !collectPersonKeys().has(id)) {
        data.employees = data.employees.filter(x => x.id !== id);
    }
}

function confirmDelete() { if (deleteCallback) deleteCallback(); deleteCallback = null; closeModal('deleteModal'); }

// ========== ANZEIGE ==========
function renderEmployees() {
    const list = monthEmployees();
    const mk = monthKey();
    document.getElementById('empTeamMonth').textContent = monthLabelLong(mk);
    document.getElementById('empList').innerHTML = list.length === 0 ? '<div style="text-align:center;color:var(--text-muted)">Keine Mitarbeiter in diesem Monat</div>' :
        list.map(e => {
            const full = findEmployee(e.id);
            const since = full.startMonth > FIRST_MONTH ? ` · seit ${monthLabelLong(full.startMonth)}` : '';
            return `<div class="emp-item"><div class="emp-avatar ${e.role.toLowerCase()}">${esc(e.name[0] || '?')}</div><div class="emp-info" onclick="openProfile('${e.id}')" style="cursor:pointer"><div class="emp-name">${esc(e.name)}</div><div class="emp-details">${e.role} · ${e.percent}% · ${e.vacation} Tage Urlaub${since}</div><div class="emp-ot ${hoursClass(overtimeEnd(full, mk))}">⏱️ ${fmtHours(overtimeEnd(full, mk))}</div></div><button class="btn-icon" title="Bearbeiten" onclick="openEmployeeEdit('${e.id}')">✏️</button><button class="btn-icon danger" title="Entfernen" onclick="deleteEmployee('${e.id}')">✕</button></div>`;
        }).join('');
}
