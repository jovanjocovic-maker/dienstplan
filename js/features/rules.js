// Reiter Regeln: Dauerregeln
//
// Eine Regel: { employee, weekdays: [0..6], mode: 'allow'|'deny', allowedShifts / shifts, fromMonth, toMonth }
// - mode 'allow' („nur erlaubt“): an diesen Tagen nur die gewählten Schichten (ältere Regeln: allowedShifts)
// - mode 'deny'  („nicht erlaubt“): an diesen Tagen alles außer den gewählten Schichten
// - 'FREI' heißt in den Regeln „AZV“ (freier Tag = Minusstunden)
// - fromMonth / toMonth ("2027-01"): Gültigkeit; leer = unbegrenzt
// Intern wird jede Regel auf die erlaubten Schichten zurückgeführt (ruleAllowed),
// damit der Algorithmus nur eine Form kennt.

const RULE_SHIFTS = ['Frueh', 'Spaet', 'Nacht', 'FREI'];
const RULE_LABELS = { Frueh: 'Früh', Spaet: 'Spät', Nacht: 'Nacht', FREI: 'AZV' };
function ruleLabel(s) { return RULE_LABELS[s] || label(s); }

// Erlaubte Schichten einer Regel
function ruleAllowed(r) {
    if (r.mode === 'deny') return RULE_SHIFTS.filter(s => !(r.shifts || []).includes(s));
    return r.allowedShifts || [];
}

function ruleActiveIn(r, mk) {
    return (!r.fromMonth || mk >= r.fromMonth) && (!r.toMonth || mk <= r.toMonth);
}

// Regeln eines Mitarbeiters für einen Wochentag im Monat mk (Standard: angezeigter Monat)
function rulesFor(emp, wd, mk = monthKey()) {
    return (data.permanentRules || []).filter(r => r.employee === emp && r.weekdays.includes(wd) && ruleActiveIn(r, mk));
}

// Mitarbeiter verlässt das Team ab mk: Regeln enden im Vormonat
function endRulesFor(id, mk, startMonth = null) {
    const last = addMonths(mk, -1);
    if (startMonth && startMonth >= mk) {      // war nie vor mk im Team → Regeln ganz entfernen
        data.permanentRules = (data.permanentRules || []).filter(r => r.employee !== id);
        return;
    }
    data.permanentRules = (data.permanentRules || []).filter(r => {
        if (r.employee !== id) return true;
        if (r.fromMonth && r.fromMonth >= mk) return false;       // hätte erst danach gegolten
        if (!r.toMonth || r.toMonth > last) r.toMonth = last;
        return true;
    });
}

// ========== FORMULAR ==========
let ruleMode = 'allow';
let editingRule = null;   // Index der Regel, die bearbeitet wird

function renderRules() {
    const sel = document.getElementById('ruleEmp');
    const cv = sel.value;
    const emps = monthEmployees().filter(e => e.percent > 0);
    let opts = emps.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('');
    const editEmp = editingRule !== null ? data.permanentRules[editingRule]?.employee : null;
    if (editEmp && !emps.some(e => e.id === editEmp)) opts += `<option value="${editEmp}">${esc(nameOf(editEmp))}</option>`;
    sel.innerHTML = opts;
    if (editEmp) sel.value = editEmp;
    else if (cv && emps.some(e => e.id === cv)) sel.value = cv;
    document.getElementById('ruleWeekdays').innerHTML = DAYS.map((n, i) => `<button class="toggle-btn ${selectedRuleWeekdays.has(i) ? 'active' : ''}" onclick="toggleRuleWeekday(${i})">${n}</button>`).join('');
    document.getElementById('ruleMode').innerHTML =
        `<button class="toggle-btn ${ruleMode === 'allow' ? 'active' : ''}" onclick="setRuleMode('allow')">✅ nur erlaubt</button>` +
        `<button class="toggle-btn ${ruleMode === 'deny' ? 'active' : ''}" onclick="setRuleMode('deny')">🚫 nicht erlaubt</button>`;
    document.getElementById('ruleShiftsLabel').textContent = ruleMode === 'allow' ? 'Erlaubte Schichten' : 'Nicht erlaubte Schichten';
    document.getElementById('ruleShifts').innerHTML = RULE_SHIFTS.map(s => `<button class="toggle-btn ${selectedRuleShifts.has(s) ? 'active' : ''}" onclick="toggleRuleShift('${s}')">${ruleLabel(s)}</button>`).join('');
    const from = document.getElementById('ruleFrom');
    if (!from.value && editingRule === null) from.value = monthKey();
    document.getElementById('ruleSaveBtn').textContent = editingRule === null ? '+ Regel hinzufügen' : '💾 Änderung speichern';
    document.getElementById('ruleCancelBtn').style.display = editingRule === null ? 'none' : '';
    renderRuleList();
}

function toggleRuleWeekday(i) { selectedRuleWeekdays.has(i) ? selectedRuleWeekdays.delete(i) : selectedRuleWeekdays.add(i); renderRules(); }
function toggleRuleShift(s) { selectedRuleShifts.has(s) ? selectedRuleShifts.delete(s) : selectedRuleShifts.add(s); renderRules(); }
function setRuleMode(m) { ruleMode = m; renderRules(); }

function resetRuleForm() {
    editingRule = null; ruleMode = 'allow';
    selectedRuleWeekdays.clear(); selectedRuleShifts.clear();
    document.getElementById('ruleFrom').value = monthKey();
    document.getElementById('ruleTo').value = '';
}

function addRule() {
    if (selectedRuleWeekdays.size === 0 || selectedRuleShifts.size === 0) { showToast('Tage und Schichten wählen!', 'error'); return; }
    if (ruleMode === 'deny' && selectedRuleShifts.size === RULE_SHIFTS.length) { showToast('Mindestens eine Schicht muss erlaubt bleiben!', 'error'); return; }
    const fromMonth = document.getElementById('ruleFrom').value || null;
    const toMonth = document.getElementById('ruleTo').value || null;
    if (fromMonth && toMonth && toMonth < fromMonth) { showToast('„bis“ liegt vor „ab“!', 'error'); return; }
    const shifts = RULE_SHIFTS.filter(s => selectedRuleShifts.has(s));
    const rule = { employee: document.getElementById('ruleEmp').value, weekdays: [...selectedRuleWeekdays].sort(), mode: ruleMode };
    if (ruleMode === 'deny') rule.shifts = shifts; else rule.allowedShifts = shifts;
    if (fromMonth) rule.fromMonth = fromMonth;
    if (toMonth) rule.toMonth = toMonth;
    const editing = editingRule !== null;
    if (editing) data.permanentRules[editingRule] = rule; else data.permanentRules.push(rule);
    resetRuleForm(); saveData(); renderRules();
    showToast(editing ? 'Regel geändert!' : 'Regel hinzugefügt!', 'success');
}

function editRule(i) {
    const r = data.permanentRules[i];
    if (!r) return;
    editingRule = i;
    ruleMode = r.mode === 'deny' ? 'deny' : 'allow';
    selectedRuleWeekdays = new Set(r.weekdays);
    selectedRuleShifts = new Set(r.mode === 'deny' ? r.shifts : r.allowedShifts);
    document.getElementById('ruleFrom').value = r.fromMonth || '';
    document.getElementById('ruleTo').value = r.toMonth || '';
    renderRules();
    document.getElementById('page-rules').scrollIntoView({ behavior: 'smooth' });
}

function cancelRuleEdit() { resetRuleForm(); renderRules(); }

function ruleValidityText(r) {
    const f = r.fromMonth ? monthLabelLong(r.fromMonth) : null, t = r.toMonth ? monthLabelLong(r.toMonth) : null;
    if (f && t) return `${f} – ${t}`;
    if (f) return `ab ${f}`;
    if (t) return `bis ${t}`;
    return 'immer';
}

function renderRuleList() {
    const mk = monthKey();
    const rules = data.permanentRules || [];
    document.getElementById('ruleList').innerHTML = rules.length === 0 ? '<div style="text-align:center;color:var(--text-muted)">Keine Regeln</div>' :
        rules.map((r, i) => {
            const what = r.mode === 'deny' ? `nicht ${r.shifts.map(ruleLabel).join(', ')}` : `nur ${r.allowedShifts.map(ruleLabel).join(', ')}`;
            const active = ruleActiveIn(r, mk);
            return `<div class="rule-item" style="${active ? '' : 'opacity:0.5'}"><div><div class="rule-name">${esc(nameOf(r.employee))}</div>` +
                `<div class="rule-details">${r.weekdays.map(d => DAYS[d]).join(', ')}: ${what} · ${ruleValidityText(r)}${active ? '' : ` (gilt nicht im ${monthLabelLong(mk)})`}</div></div>` +
                `<div style="display:flex;gap:4px"><button class="btn-icon" onclick="editRule(${i})" title="Bearbeiten">✏️</button>` +
                `<button class="btn-icon danger" onclick="deleteRule(${i})" title="Löschen">✕</button></div></div>`;
        }).join('');
}

function deleteRule(i) {
    if (editingRule === i) resetRuleForm();
    else if (editingRule !== null && editingRule > i) editingRule--;
    data.permanentRules.splice(i, 1); saveData(); renderRules();
}
