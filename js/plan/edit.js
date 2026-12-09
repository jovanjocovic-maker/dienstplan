// Manuelle Änderung einer Zelle im Plan
function openEditByEmp(empName, d) {
    const plan = data.currentPlan || {};
    const isWE = isWEorHoliday(d, getHolidays(data.currentYear));
    const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
    const wish = data.wishes[dk]?.[empName];
    
    document.getElementById('editTitle').textContent = `${kz(empName)} – Tag ${d}`;
    
    let currentShift = '';
    if (plan[`${d}_AZV_${empName}`]) currentShift = 'AZV';
    else if (isWE) {
        if (plan[`${d}_WE_Tag`] === empName) currentShift = 'WE_Tag';
        else if (plan[`${d}_WE_Nacht`] === empName) currentShift = 'WE_Nacht';
    } else {
        if (plan[`${d}_Frueh`] === empName) currentShift = 'Frueh';
        else if (plan[`${d}_Spaet`] === empName) currentShift = 'Spaet';
        else if (plan[`${d}_Nacht`] === empName) currentShift = 'Nacht';
    }
    
    document.getElementById('editInfo').textContent = currentShift ? `Aktuell: ${label(currentShift)}` : (wish ? `Wunsch: ${label(wish)}` : 'Keine Zuweisung');
    
    let html = '<div style="display:flex;flex-direction:column;gap:8px">';
    if (isWE) {
        html += `<button class="btn ${currentShift === 'WE_Tag' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empName}',${d},'WE_Tag')">🌅 Tagdienst (F)</button>`;
        html += `<button class="btn ${currentShift === 'WE_Nacht' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empName}',${d},'WE_Nacht')">🌙 Nachtdienst (N)</button>`;
    } else {
        html += `<button class="btn ${currentShift === 'Frueh' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empName}',${d},'Frueh')">🌅 Frühdienst (F)</button>`;
        html += `<button class="btn ${currentShift === 'Spaet' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empName}',${d},'Spaet')">🌆 Spätdienst (S)</button>`;
        html += `<button class="btn ${currentShift === 'Nacht' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empName}',${d},'Nacht')">🌙 Nachtdienst (N)</button>`;
        html += `<button class="btn ${currentShift === 'AZV' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empName}',${d},'AZV')">📅 AZV</button>`;
    }
    html += `<button class="btn btn-danger" onclick="assignToEmp('${empName}',${d},'')">❌ Entfernen</button></div>`;
    document.getElementById('editOptions').innerHTML = html;
    openModal('editModal');
}

function assignToEmp(empName, d, shift) {
    if (!data.currentPlan) data.currentPlan = {};
    const isWE = isWEorHoliday(d, getHolidays(data.currentYear));
    const allShifts = isWE ? ['WE_Tag', 'WE_Nacht'] : ['Frueh', 'Spaet', 'Nacht'];
    for (const s of allShifts) if (data.currentPlan[`${d}_${s}`] === empName) delete data.currentPlan[`${d}_${s}`];
    delete data.currentPlan[`${d}_AZV_${empName}`];
    
    if (shift === 'AZV') data.currentPlan[`${d}_AZV_${empName}`] = true;
    else if (shift) data.currentPlan[`${d}_${shift}`] = empName;
    
    recalcStats(); saveData(); closeModal('editModal'); renderPlan(); showToast('Geändert!', 'success');
}
