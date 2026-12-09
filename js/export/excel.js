// Excel export (SheetJS)
// ========== PRAVI EXCEL EXPORT (SheetJS) ==========
function exportExcel() {
    if (!data.currentPlan) { showToast('Kein Plan!', 'error'); return; }
    
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    const holidays = getHolidays(data.currentYear);
    const active = data.employees.filter(e => e.percent > 0);
    const stats = data.currentStats || {};
    
    const wsData = [];
    
    // Row 1: Prazno + Brojevi dana
    const headerRow = ['Mitarbeiter / Tag'];
    for (let d = 1; d <= days; d++) headerRow.push(d);
    wsData.push(headerRow);
    
    // Row 2: Prazno + Imena dana
    const weekdayRow = [''];
    for (let d = 1; d <= days; d++) {
        const dt = new Date(data.currentYear, data.currentMonth - 1, d);
        weekdayRow.push(DAYS[dt.getDay() === 0 ? 6 : dt.getDay() - 1]);
    }
    wsData.push(weekdayRow);
    
    // Redovi sa zaposlenima
    for (const emp of active) {
        const row = [`${emp.name} (${emp.percent}%)`];
        for (let d = 1; d <= days; d++) {
            const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
            const wish = data.wishes[dk]?.[emp.name];
            const isWE = isWEorHoliday(d, holidays);
            let code = '';
            
            if (wish === 'Urlaub') code = 'U';
            else if (data.currentPlan[`${d}_AZV_${emp.name}`]) code = 'AZV';
            else if (isWE) {
                if (data.currentPlan[`${d}_WE_Tag`] === emp.name) code = 'F';
                else if (data.currentPlan[`${d}_WE_Nacht`] === emp.name) code = 'N';
            } else {
                if (data.currentPlan[`${d}_Frueh`] === emp.name) code = 'F';
                else if (data.currentPlan[`${d}_Spaet`] === emp.name) code = 'S';
                else if (data.currentPlan[`${d}_Nacht`] === emp.name) code = 'N';
            }
            row.push(code);
        }
        wsData.push(row);
    }
    
    // Saalanästhesist
    const saalRow = ['Saalanästhesist'];
    for (let d = 1; d <= days; d++) {
        const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
        const isWE = isWEorHoliday(d, holidays);
        const shift = isWE ? 'WE_Nacht' : 'Nacht';
        if (data.saalNights[dk] || data.currentPlan[`${d}_${shift}`] === 'SAAL') saalRow.push('N');
        else saalRow.push('');
    }
    wsData.push(saalRow);
    
    wsData.push(['']);
    
    // Brojači
    const counters = [{ code: 'F', label: 'FD' }, { code: 'S', label: 'SD' }, { code: 'N', label: 'ND' }];
    for (const counter of counters) {
        const row = [counter.label];
        for (let d = 1; d <= days; d++) {
            let count = 0;
            const isWE = isWEorHoliday(d, holidays);
            for (const emp of active) {
                if (isWE) {
                    if (counter.code === 'F' && data.currentPlan[`${d}_WE_Tag`] === emp.name) count++;
                    if (counter.code === 'N' && data.currentPlan[`${d}_WE_Nacht`] === emp.name) count++;
                } else {
                    if (counter.code === 'F' && data.currentPlan[`${d}_Frueh`] === emp.name) count++;
                    if (counter.code === 'S' && data.currentPlan[`${d}_Spaet`] === emp.name) count++;
                    if (counter.code === 'N' && data.currentPlan[`${d}_Nacht`] === emp.name) count++;
                }
            }
            row.push(count || '');
        }
        wsData.push(row);
    }
    
    // Praznici
    const ferienRow = ['Ferien'];
    for (let d = 1; d <= days; d++) {
        const iso = `${data.currentYear}-${String(data.currentMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        ferienRow.push(holidays.get(iso) || '');
    }
    wsData.push(ferienRow);
    
    // Kreiranje radne sveske (Workbook)
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    
    // Dodavanje sveske i čuvanje
    XLSX.utils.book_append_sheet(wb, ws, "Dienstplan");
    XLSX.writeFile(wb, `Dienstplan_${MONTHS[data.currentMonth-1]}_${data.currentYear}.xlsx`);
    
    showToast('Excel uspešno kreiran!', 'success');
}
