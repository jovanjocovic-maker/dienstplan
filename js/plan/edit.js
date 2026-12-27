// Manuelle Änderung einer Zelle im Plan
function openEditByEmp(empId, d) {
    if (guardLocked()) return;
    const plan = data.currentPlan || {};
    const isWE = isWEorHoliday(d, getHolidays(data.currentYear));
    
    document.getElementById('editTitle').textContent = `${nameOf(empId)} – Tag ${d}`;
    
    let currentShift = '';
    if (plan[`${d}_AZV_${empId}`]) currentShift = 'AZV';
    else if (plan[`${d}_RTH_${empId}`]) currentShift = 'RTH';
    else if (isWE) {
        if (plan[`${d}_WE_Tag`] === empId) currentShift = 'WE_Tag';
        else if (plan[`${d}_WE_Nacht`] === empId) currentShift = 'WE_Nacht';
    } else {
        if (plan[`${d}_Frueh`] === empId || plan[`${d}_Frueh2`] === empId) currentShift = 'Frueh';
        else if (plan[`${d}_Spaet`] === empId) currentShift = 'Spaet';
        else if (plan[`${d}_Nacht`] === empId) currentShift = 'Nacht';
    }
    
    document.getElementById('editInfo').textContent = currentShift ? `Aktuell: ${label(currentShift)}` : 'Keine Zuweisung';
    
    let html = '<div style="display:flex;flex-direction:column;gap:8px">';
    const ws = wishStatus(empId, d);
    if (ws) html += `<div class="wish-note${ws.broken ? ' broken' : ''}">${ws.broken ? '❗ Nicht erfüllt' : '★ Wunsch'}: <b>${esc(ws.text)}</b></div>`;
    if (isWE) {
        html += `<button class="btn ${currentShift === 'WE_Tag' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'WE_Tag')">🌅 Tagdienst (F)</button>`;
        html += `<button class="btn ${currentShift === 'WE_Nacht' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'WE_Nacht')">🌙 Nachtdienst (N)</button>`;
    } else {
        html += `<button class="btn ${currentShift === 'Frueh' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'Frueh')">🌅 Frühdienst (F)</button>`;
        html += `<button class="btn ${currentShift === 'Spaet' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'Spaet')">🌆 Spätdienst (S)</button>`;
        html += `<button class="btn ${currentShift === 'Nacht' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'Nacht')">🌙 Nachtdienst (N)</button>`;
        html += `<button class="btn ${currentShift === 'AZV' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'AZV')">📅 AZV</button>`;
    }
    html += `<button class="btn ${currentShift === 'RTH' ? 'btn-primary' : 'btn-secondary'}" onclick="assignToEmp('${empId}',${d},'RTH')">🚁 RTH (Hubschrauber)</button>`;
    if (currentShift === 'RTH') {
        const y = data.currentYear, m = data.currentMonth;
        const c = rthComputed(y, m, d);
        const manual = data.rthHours?.[`${y}-${m}-${d}`]?.[empId] !== undefined;
        html += `<div class="info-box" style="margin:0">RTH ab ${c.start} = ${c.hours} h${c.weekend ? ' (Wochenende/Feiertag: Stunden zählen nicht)' : ''}${manual ? `<br><b>Manuell: ${rthHours(y, m, d, empId)} h</b>` : ''}</div>
            <div style="display:flex;gap:8px"><input type="number" step="0.25" min="0" max="24" class="form-input" id="rthHoursInput" value="${rthHours(y, m, d, empId)}" style="flex:1">
            <button class="btn btn-secondary" style="width:auto" onclick="saveRthHours('${empId}',${d})">💾 Stunden</button>
            ${manual ? `<button class="btn btn-secondary" style="width:auto" onclick="resetRthHours('${empId}',${d})">↩️</button>` : ''}</div>`;
    }
    html += `<button class="btn btn-danger" onclick="assignToEmp('${empId}',${d},'')">❌ Entfernen</button>`;
    html += `<div class="diag-box">${planCheckInfo(empId, d)}</div></div>`;
    document.getElementById('editOptions').innerHTML = html;
    openModal('editModal');
}

// force = true: Warnung wurde bestätigt
function assignToEmp(empId, d, shift, force = false) {
    if (guardLocked()) return;
    if (!data.currentPlan) data.currentPlan = {};
    const before = data.currentPlan;
    const plan = { ...before };   // erst prüfen, dann übernehmen
    const isWE = isWEorHoliday(d, getHolidays(data.currentYear));
    const allShifts = isWE ? ['WE_Tag', 'WE_Nacht'] : ['Frueh', 'Frueh2', 'Spaet', 'Nacht'];
    for (const s of allShifts) if (plan[`${d}_${s}`] === empId) delete plan[`${d}_${s}`];
    delete plan[`${d}_AZV_${empId}`];
    delete plan[`${d}_RTH_${empId}`];

    let msg = 'Geändert!', replacedId = null;
    if (shift === 'Frueh') {
        // Frühdienst hat 2 Plätze: freien Platz nehmen, sonst Platz 2 ersetzen
        const slot = !plan[`${d}_Frueh`] ? 'Frueh' : !plan[`${d}_Frueh2`] ? 'Frueh2' : 'Frueh2';
        const replaced = plan[`${d}_${slot}`];
        if (replaced) replacedId = replaced;
        if (replaced) msg = `Geändert – ${nameOf(replaced)} aus dem Frühdienst genommen`;
        plan[`${d}_${slot}`] = empId;
    } else if (shift === 'AZV') plan[`${d}_AZV_${empId}`] = true;
    else if (shift === 'RTH') plan[`${d}_RTH_${empId}`] = true;
    else if (shift) {
        const replaced = plan[`${d}_${shift}`];
        if (replaced && replaced !== empId) replacedId = replaced;
        if (replaced && replaced !== empId) msg = `Geändert – ${nameOf(replaced)} ersetzt`;
        plan[`${d}_${shift}`] = empId;
    }

    if (!force) {
        const warn = editWarnings(before, plan, empId, d, replacedId);
        if (warn.length) { showEditWarning(warn, !shift, () => assignToEmp(empId, d, shift, true)); return; }
    }
    data.currentPlan = plan;
    recalcStats(); saveData(); closeModal('editModal'); renderPlan(); showToast(msg, 'success');
}

// RTH-Stunden für einen Tag manuell setzen / zurücksetzen
function saveRthHours(empId, d) {
    const h = parseFloat(document.getElementById('rthHoursInput').value);
    if (isNaN(h) || h < 0 || h > 24) { showToast('Stunden: 0–24!', 'error'); return; }
    setRthHours(data.currentYear, data.currentMonth, d, empId, h);
    recalcStats(); saveData(); renderPlan(); openEditByEmp(empId, d); showToast('RTH-Stunden gespeichert', 'success');
}
function resetRthHours(empId, d) {
    setRthHours(data.currentYear, data.currentMonth, d, empId, null);
    recalcStats(); saveData(); renderPlan(); openEditByEmp(empId, d); showToast('RTH-Stunden wieder berechnet', 'success');
}

// Prüfung für einen Tag: warum darf die Person laut Algorithmus (nicht) eingeteilt werden?
function planCheckInfo(empId, d) {
    const y = data.currentYear, m = data.currentMonth;
    const fmt = dt => `${dt.getDate()}.${dt.getMonth() + 1}.`;
    const wishOf = dt => data.wishes[`${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()}`]?.[empId] || '–';
    const lines = [];
    const wish = data.wishes[`${y}-${m}-${d}`]?.[empId];
    lines.push(`Wunsch: ${wish ? label(wish) : '–'}`);
    try {
        _vwCache = new Map();
        const vw = vacationWeekendRule(empId, d);
        const dt = new Date(y, m - 1, d);
        if (_vwOff(dt)) {
            let s = dt, e = dt;
            while (_vwOff(_vwDate(s, -1))) s = _vwDate(s, -1);
            while (_vwOff(_vwDate(e, 1))) e = _vwDate(e, 1);
            const b = _vwDate(s, -1), a = _vwDate(e, 1);
            lines.push(`WE/Feiertag ${fmt(s)}–${fmt(e)}: davor ${fmt(b)} = ${wishOf(b)}, danach ${fmt(a)} = ${wishOf(a)}`);
        }
        lines.push(`Wochenende neben Urlaub: ${vw === 'frei' ? '<b>frei (kein Dienst)</b>' : vw === 'nurFrueh' ? '<b>nur Frühdienst</b>' : 'nicht betroffen'}`);
    } catch (err) {
        lines.push(`Prüfung fehlgeschlagen: ${esc(String(err))}`);
    }
    const hints = planViolations(empId);
    lines.push(`Arbeitszeit: ${hints.length ? '⚠️ ' + hints.map(v => esc(v.text)).join('; ') : 'keine Hinweise'}`);
    const inf = data.planInfo?.[monthKey()];
    lines.push(`Plan: ${inf ? `erstellt ${new Date(inf.at).toLocaleString('de-DE')} mit v${inf.v}` : 'mit älterer Version erstellt'} · App v${APP_VERSION} · ID ${esc(empId)}`);
    return '🔎 ' + lines.join('<br>');
}
