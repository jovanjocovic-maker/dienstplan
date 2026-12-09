// Reiter Regeln: Dauerregeln
// ========== RULES ==========
function renderRules() {
    const sel = document.getElementById('ruleEmp');
    const cv = sel.value;
    sel.innerHTML = data.employees.filter(e => e.percent > 0).map(e => `<option value="${e.name}">${e.kuerzel || e.name} – ${e.name}</option>`).join('');
    if (cv && data.employees.some(e => e.name === cv)) sel.value = cv;
    document.getElementById('ruleWeekdays').innerHTML = DAYS.map((n, i) => `<button class="toggle-btn ${selectedRuleWeekdays.has(i) ? 'active' : ''}" onclick="toggleRuleWeekday(${i})">${n}</button>`).join('');
    document.getElementById('ruleShifts').innerHTML = ['Frueh', 'Spaet', 'Nacht', 'FREI'].map(s => `<button class="toggle-btn ${selectedRuleShifts.has(s) ? 'active' : ''}" onclick="toggleRuleShift('${s}')">${label(s)}</button>`).join('');
    renderRuleList();
}

function toggleRuleWeekday(i) { selectedRuleWeekdays.has(i) ? selectedRuleWeekdays.delete(i) : selectedRuleWeekdays.add(i); renderRules(); }
function toggleRuleShift(s) { selectedRuleShifts.has(s) ? selectedRuleShifts.delete(s) : selectedRuleShifts.add(s); renderRules(); }

function addRule() {
    if (selectedRuleWeekdays.size === 0 || selectedRuleShifts.size === 0) { showToast('Tage und Schichten wählen!', 'error'); return; }
    data.permanentRules.push({ employee: document.getElementById('ruleEmp').value, weekdays: [...selectedRuleWeekdays], allowedShifts: [...selectedRuleShifts] });
    selectedRuleWeekdays.clear(); selectedRuleShifts.clear(); saveData(); renderRules(); showToast('Regel hinzugefügt!', 'success');
}

function renderRuleList() {
    document.getElementById('ruleList').innerHTML = data.permanentRules.length === 0 ? '<div style="text-align:center;color:var(--text-muted)">Keine Regeln</div>' :
        data.permanentRules.map((r, i) => `<div class="rule-item"><div><div class="rule-name">${kz(r.employee)}</div><div class="rule-details">${r.weekdays.map(d => DAYS[d]).join(', ')}: ${r.allowedShifts.map(label).join(', ')}</div></div><button class="btn-icon danger" onclick="deleteRule(${i})">✕</button></div>`).join('');
}

function deleteRule(i) { data.permanentRules.splice(i, 1); saveData(); renderRules(); }
