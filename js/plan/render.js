// Anzeige des Plans und der Statistik
// ========== RENDER PLAN ==========
function renderPlan() {
    const locked = isMonthLocked();
    const badge = document.getElementById('planLockBadge');
    if (badge) badge.innerHTML = locked ? '<span class="badge" style="background:#e2e8f0">🔒 abgeschlossen</span>' : '';
    const lb = document.getElementById('lockMonthBtn');
    if (lb) lb.textContent = locked ? '🔓 Freigeben' : '🔒 Abschließen';
    const pi = document.getElementById('planInfo');
    if (pi) {
        const inf = data.planInfo?.[monthKey()];
        pi.textContent = inf ? `erstellt ${new Date(inf.at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · v${inf.v}` : (data.currentPlan ? 'erstellt mit älterer Version' : '');
    }
    const pm = document.getElementById('printMonth');
    if (pm) pm.textContent = `– ${MONTHS[data.currentMonth - 1]} ${data.currentYear}`;
    renderPlanViolations();
    if (!data.currentPlan) {
        document.getElementById('planGrid').innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-muted)">Noch kein Plan. Tippe auf „Generieren“.</div>';
        document.getElementById('statsGrid').innerHTML = '';
        document.getElementById('statsTable').innerHTML = '';
        return;
    }
    
    const plan = data.currentPlan;
    if (!data.currentStats) recalcStats(); // z. B. ältere Daten ohne Statistik
    const stats = data.currentStats || {};
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    const holidays = getHolidays(data.currentYear);
    const active = monthEmployees().filter(e => e.percent > 0);
    
    let total = 0, filled = 0, faOk = 0, faTotal = 0;
    for (let d = 1; d <= days; d++) {
        const isWE = isWEorHoliday(d, holidays);
        const required = isWE ? REQUIRED_WEEKEND : REQUIRED_WEEKDAY;
        for (const s of required) { total++; if (plan[`${d}_${s}`]) filled++; }
        if (!isWE) {
            faTotal++;
            if (EARLY_SHIFTS.some(sl => active.find(e => e.id === plan[`${d}_${sl}`])?.role === 'FA')) faOk++;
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
        html += `<tr><td>${esc(emp.name)} (${emp.percent}%)</td>`;
        for (let d = 1; d <= days; d++) {
            const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
            const wish = data.wishes[dk]?.[emp.id];
            const isWE = isWEorHoliday(d, holidays);
            
            let code = '', cellClass = 'free', title = '';
            if (wish === 'Urlaub') { code = 'U'; cellClass = 'urlaub'; title = 'Urlaub'; }
            else if (wish === 'NEF') { code = 'NEF'; cellClass = 'rth'; title = 'NEF (Notarzt, keine Arbeitszeit)'; }
            else if (isAbsence(wish)) { code = wish; cellClass = wish === 'RRTH' ? 'rth' : 'urlaub'; title = label(wish); }
            else if (plan[`${d}_AZV_${emp.id}`]) { code = 'AZV'; cellClass = 'azv'; title = 'AZV'; }
            else if (plan[`${d}_RTH_${emp.id}`]) { code = 'RTH'; cellClass = 'rth'; title = `RTH ${rthHours(data.currentYear, data.currentMonth, d, emp.id)} h`; }
            else {
                if (isWE) {
                    if (plan[`${d}_WE_Tag`] === emp.id) { code = 'F'; cellClass = 'weekend'; title = 'WE Tagdienst'; }
                    else if (plan[`${d}_WE_Nacht`] === emp.id) { code = 'N'; cellClass = 'night'; title = 'WE Nachtdienst'; }
                } else {
                    if (plan[`${d}_Frueh`] === emp.id || plan[`${d}_Frueh2`] === emp.id) { code = 'F'; cellClass = 'early'; title = 'Frühdienst'; }
                    else if (plan[`${d}_Spaet`] === emp.id) { code = 'S'; cellClass = 'late'; title = 'Spätdienst'; }
                    else if (plan[`${d}_Nacht`] === emp.id) { code = 'N'; cellClass = 'night'; title = 'Nachtdienst'; }
                }
            }
            // Wunsch / Dauerregel markieren; Dienst trotz Abwesenheit sichtbar machen
            const ws = wishStatus(emp.id, d);
            if (ws) {
                if (ws.absent && ws.actual) {
                    code = `${{ early: plan[`${d}_RTH_${emp.id}`] ? 'RTH' : 'F', late: 'S', night: 'N' }[ws.actual]}<small>/${code}</small>`;
                    title = `Dienst trotz ${title}`;
                }
                cellClass += ws.broken ? ' wish-broken' : ' wish';
                title = `${title ? title + ' – ' : ''}${ws.broken ? 'Wunsch nicht erfüllt' : 'Wunsch'}: ${ws.text}`;
            }
            html += `<td class="plan-cell ${cellClass}" onclick="openEditByEmp('${emp.id}',${d})" title="${esc(title)}">${code}</td>`;
        }
        html += '</tr>';
    }
    
    html += '<tr><td colspan="' + (days + 1) + '"></td></tr>';
    
    const counters = [
        { code: 'F', label: 'FD', shifts: ['Frueh', 'Frueh2', 'WE_Tag'], need: we => we ? 1 : 2 },
        { code: 'S', label: 'SD', shifts: ['Spaet'], need: we => we ? 0 : 1 },
        { code: 'N', label: 'ND', shifts: ['Nacht', 'WE_Nacht'], need: we => 1 }
    ];
    for (const counter of counters) {
        html += `<tr><td>${counter.label}</td>`;
        for (let d = 1; d <= days; d++) {
            let count = 0;
            for (const shift of counter.shifts) { if (plan[`${d}_${shift}`]) count++; }
            const need = counter.need(isWEorHoliday(d, holidays));
            const color = need === 0 ? 'var(--text-muted)' : count < need ? 'var(--danger)' : 'var(--success)';
            html += `<td style="font-weight:bold;color:${color}">${count || '-'}</td>`;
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
        const s = stats[e.id] || { early: 0, late: 0, night: 0, weekend: 0, azv: 0, actual: 0, target: 1 };
        const diff = Math.round(s.actual - s.target);
        st += `<tr><td><strong>${esc(e.name)}</strong></td><td>${e.role}</td>
            <td style="color:${s.early < 2 ? 'var(--danger)' : 'inherit'}">${s.early}</td>
            <td style="color:${s.late < 2 ? 'var(--danger)' : 'inherit'}">${s.late}</td>
            <td style="color:${s.night < 2 ? 'var(--danger)' : 'inherit'}">${s.night}</td>
            <td>${s.weekend}</td><td>${s.azv || 0}</td><td>${s.actual}h</td>
            <td style="color:${Math.abs(diff) > 8 ? 'var(--danger)' : Math.abs(diff) > 4 ? 'var(--warning)' : 'var(--success)'}">${diff >= 0 ? '+' : ''}${diff}h</td></tr>`;
    }
    st += '</tbody></table>';
    document.getElementById('statsTable').innerHTML = st;
}
