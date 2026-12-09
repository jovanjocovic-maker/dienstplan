// Manuelle Änderung einer Zelle im Plan
function openEditByEmp(empId, d) {
    const plan = data.currentPlan || {};
    const isWE = isWEorHoliday(d, getHolidays(data.currentYear));
    const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
    const wish = data.wishes[dk]?.[empId];
    
    document.getElementById('editTitle').textContent = `${nameOf(empId)} – Tag ${d}`;
    
    let currentShift = '';
    if (plan[`${d}_AZV_${empId}`]) currentShift = 'AZV';
    else if (isWE) {
        if (plan[`${d}_WE_Tag`] === empId) currentShift = 'WE_Tag';
        else if (plan[`${d}_WE_Nacht`] === empId) currentShift = 'WE_Nacht';
    } else {
        if (plan[`${d}_Frueh`] === empId || plan[`${d}_Frueh2`] === empId) currentShift = 'Frueh';
        else if (plan[`${d}_Spaet`] === empId) currentShift = 'Spaet';
        else if (plan[`${d}_Nacht`] === empId) currentShift = 'Nacht';
    }
    
    document.getElementById('editInfo').textContent = currentShift ? `Aktuell: ${label(currentShift)}` : (wish ? `Wunsch: ${label(wish)}` : 'Keine Zuweisung');
    
    let html = '<div style="display:flex;flex-direction:column;gap:8px">';
    if (isWE) {
        html += `<button class="btn ${currentShift === 'WE_Tag' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'WE_Tag')">🌅 Tagdienst (F)</button>`;
        html += `<button class="btn ${currentShift === 'WE_Nacht' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'WE_Nacht')">🌙 Nachtdienst (N)</button>`;
    } else {
        html += `<button class="btn ${currentShift === 'Frueh' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'Frueh')">🌅 Frühdienst (F)</button>`;
        html += `<button class="btn ${currentShift === 'Spaet' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'Spaet')">🌆 Spätdienst (S)</button>`;
        html += `<button class="btn ${currentShift === 'Nacht' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'Nacht')">🌙 Nachtdienst (N)</button>`;
        html += `<button class="btn ${currentShift === 'AZV' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'AZV')">📅 AZV</button>`;
    }
    html += `<button class="btn btn-danger" onclick="assignToEmp('${empId}',${d},'')">❌ Entfernen</button></div>`;
    document.getElementById('editOptions').innerHTML = html;
    openModal('editModal');
}

function assignToEmp(empId, d, shift) {
    if (!data.currentPlan) data.currentPlan = {};
    const isWE = isWEorHoliday(d, getHolidays(data.currentYear));
    const allShifts = isWE ? ['WE_Tag', 'WE_Nacht'] : ['Frueh', 'Frueh2', 'Spaet', 'Nacht'];
    for (const s of allShifts) if (data.currentPlan[`${d}_${s}`] === empId) delete data.currentPlan[`${d}_${s}`];
    delete data.currentPlan[`${d}_AZV_${empId}`];

    let msg = 'Geändert!';
    if (shift === 'Frueh') {
        // Frühdienst hat 2 Plätze: freien Platz nehmen, sonst Platz 2 ersetzen
        const slot = !data.currentPlan[`${d}_Frueh`] ? 'Frueh' : !data.currentPlan[`${d}_Frueh2`] ? 'Frueh2' : 'Frueh2';
        const replaced = data.currentPlan[`${d}_${slot}`];
        if (replaced) msg = `Geändert – ${nameOf(replaced)} aus dem Frühdienst genommen`;
        data.currentPlan[`${d}_${slot}`] = empId;
    } else if (shift === 'AZV') data.currentPlan[`${d}_AZV_${empId}`] = true;
    else if (shift) {
        const replaced = data.currentPlan[`${d}_${shift}`];
        if (replaced && replaced !== empId) msg = `Geändert – ${nameOf(replaced)} ersetzt`;
        data.currentPlan[`${d}_${shift}`] = empId;
    }

    recalcStats(); saveData(); closeModal('editModal'); renderPlan(); showToast(msg, 'success');
}
