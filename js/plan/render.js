// Anzeige des Plans und der Statistik
// ========== RENDER PLAN ==========
function renderPlan() {
    if (!data.currentPlan) {
        document.getElementById('planGrid').innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-muted)">Noch kein Plan. Tippe auf „Generieren“.</div>';
        document.getElementById('statsGrid').innerHTML = '';
        document.getElementById('statsTable').innerHTML = '';
        return;
    }
    
    const plan = data.currentPlan;
    const stats = data.currentStats;
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    const holidays = getHolidays(data.currentYear);
    const active = data.employees.filter(e => e.percent > 0);
    
    let total = 0, filled = 0, faOk = 0, faTotal = 0;
    for (let d = 1; d <= days; d++) {
        const isWE = isWEorHoliday(d, holidays);
        const required = isWE ? ['WE_Tag', 'WE_Nacht'] : ['Frueh', 'Spaet', 'Nacht'];
        for (const s of required) { total++; if (plan[`${d}_${s}`]) filled++; }
        if (!isWE) {
            faTotal++;
            const emp = data.employees.find(e => e.name === plan[`${d}_Frueh`]);
            if (emp && emp.role === 'FA') faOk++;
        }
    }
    
    document.getElementById('statsGrid').innerHTML = `
        <div class="stat-card ${filled === total ? 'success' : 'warning'}"><div class="stat-value">${filled}/${total}</div><div class="stat-label">Besetzt</div></div>
        <div class="stat-card ${faOk === faTotal ? 'success' : 'danger'}"><div class="stat-value">${faOk}/${faTotal}</div><div class="stat-label">FA Früh</div></div>
        <div class="stat-card"><div class="stat-value">${active.length}</div><div class="stat-label">Team</div></div>
    `;
    
    let html = '<table class="plan-table"><thead><tr><th></th>';
    for (let d = 1; d <= days; d++) {
        const dt = new Date(data.currentYear, data.currentMonth - 1, d);
        const iso = `${data.currentYear}-${String(data.currentMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        const isWE = dt.getDay() === 0 || dt.getDay() === 6;
        const isHol = holidays.has(iso);
        const dn = DAYS[dt.getDay() === 0 ? 6 : dt.getDay() - 1];
        html += `<th class="day-header ${isHol ? 'holiday' : isWE ? 'weekend' : ''}">${d}<br><small>${dn}</small></th>`;
    }
    html += '</tr></thead><tbody>';
    
    for (const emp of active) {
        html += `<tr><td>${kz(emp.name)} (${emp.percent}%)</td>`;
        for (let d = 1; d <= days; d++) {
            const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
            const wish = data.wishes[dk]?.[emp.name];
            const isWE = isWEorHoliday(d, holidays);
            
            let code = '', cellClass = 'free', title = '';
            if (wish === 'Urlaub') { code = 'U'; cellClass = 'urlaub'; title = 'Urlaub'; }
            else if (plan[`${d}_AZV_${emp.name}`]) { code = 'AZV'; cellClass = 'azv'; title = 'AZV'; }
            else {
                if (isWE) {
                    if (plan[`${d}_WE_Tag`] === emp.name) { code = 'F'; cellClass = 'weekend'; title = 'WE Tagdienst'; }
                    else if (plan[`${d}_WE_Nacht`] === emp.name) { code = 'N'; cellClass = 'night'; title = 'WE Nachtdienst'; }
                } else {
                    if (plan[`${d}_Frueh`] === emp.name) { code = 'F'; cellClass = 'early'; title = 'Frühdienst'; }
                    else if (plan[`${d}_Spaet`] === emp.name) { code = 'S'; cellClass = 'late'; title = 'Spätdienst'; }
                    else if (plan[`${d}_Nacht`] === emp.name) { code = 'N'; cellClass = 'night'; title = 'Nachtdienst'; }
                }
            }
            html += `<td class="plan-cell ${cellClass}" onclick="openEditByEmp('${emp.name}',${d})" title="${title}">${code}</td>`;
        }
        html += '</tr>';
    }
    
    // Zeile Saalanästhesist
    html += '<tr><td>Saalanästhesist</td>';
    for (let d = 1; d <= days; d++) {
        const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
        const isWE = isWEorHoliday(d, holidays);
        const shift = isWE ? 'WE_Nacht' : 'Nacht';
        if (data.saalNights[dk] || plan[`${d}_${shift}`] === 'SAAL') html += `<td class="plan-cell saal" title="Saal-Nacht">N</td>`;
        else html += `<td class="plan-cell free">#</td>`;
    }
    html += '</tr><tr><td colspan="' + (days + 1) + '"></td></tr>';
    
    const counters = [
        { code: 'F', label: 'FD', shifts: ['Frueh', 'WE_Tag'] },
        { code: 'S', label: 'SD', shifts: ['Spaet'] },
        { code: 'N', label: 'ND', shifts: ['Nacht', 'WE_Nacht'] }
    ];
    for (const counter of counters) {
        html += `<tr><td>${counter.label}</td>`;
        for (let d = 1; d <= days; d++) {
            let count = 0;
            for (const shift of counter.shifts) { const emp = plan[`${d}_${shift}`]; if (emp && emp !== 'SAAL') count++; }
            html += `<td style="font-weight:bold;color:${count === 0 ? 'var(--danger)' : count >= 1 ? 'var(--success)' : ''}">${count || '-'}</td>`;
        }
        html += '</tr>';
    }
    
    html += '<tr><td>Feiertage</td>';
    for (let d = 1; d <= days; d++) {
        const iso = `${data.currentYear}-${String(data.currentMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        const holidayName = holidays.get(iso);
        html += `<td style="font-size:8px;color:var(--danger)">${holidayName ? holidayName.substring(0, 6) : ''}</td>`;
    }
    html += '</tr></tbody></table>';
    document.getElementById('planGrid').innerHTML = html;
    
    let st = '<table class="emp-stats-table"><thead><tr><th>Name</th><th>Rolle</th><th>F</th><th>S</th><th>N</th><th>WE</th><th>AZV</th><th>Std</th><th>Diff</th></tr></thead><tbody>';
    for (const e of active) {
        const s = stats[e.name] || { early: 0, late: 0, night: 0, weekend: 0, azv: 0, actual: 0, target: 1 };
        const diff = Math.round(s.actual - s.target);
        st += `<tr><td><strong>${kz(e.name)}</strong></td><td>${e.role}</td>
            <td style="color:${s.early < 2 ? 'var(--danger)' : 'inherit'}">${s.early}</td>
            <td style="color:${s.late < 2 ? 'var(--danger)' : 'inherit'}">${s.late}</td>
            <td style="color:${s.night < 2 ? 'var(--danger)' : 'inherit'}">${s.night}</td>
            <td>${s.weekend}</td><td>${s.azv || 0}</td><td>${s.actual}h</td>
            <td style="color:${Math.abs(diff) > 8 ? 'var(--danger)' : Math.abs(diff) > 4 ? 'var(--warning)' : 'var(--success)'}">${diff >= 0 ? '+' : ''}${diff}h</td></tr>`;
    }
    st += '</tbody></table>';
    document.getElementById('statsTable').innerHTML = st;
}
