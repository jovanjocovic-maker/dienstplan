// Excel-Export (SheetJS)
// ========== EXCEL-EXPORT ==========
function exportExcel() {
    if (!data.currentPlan) { showToast('Kein Plan!', 'error'); return; }
    
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    const holidays = getHolidays(data.currentYear);
    const active = monthEmployees().filter(e => e.percent > 0);
    const stats = data.currentStats || {};
    
    const wsData = [];
    
    // Zeile 1: Tage des Monats
    const headerRow = ['Mitarbeiter / Tag'];
    for (let d = 1; d <= days; d++) headerRow.push(d);
    wsData.push(headerRow);
    
    // Zeile 2: Wochentage
    const weekdayRow = [''];
    for (let d = 1; d <= days; d++) {
        const dt = new Date(data.currentYear, data.currentMonth - 1, d);
        weekdayRow.push(DAYS[dt.getDay() === 0 ? 6 : dt.getDay() - 1]);
    }
    wsData.push(weekdayRow);
    
    // Zeilen pro Mitarbeiter
    for (const emp of active) {
        const row = [`${emp.name} (${emp.percent}%)`];
        for (let d = 1; d <= days; d++) {
            const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
            const wish = data.wishes[dk]?.[emp.id];
            const isWE = isWEorHoliday(d, holidays);
            let code = '';
            
            if (wish === 'Urlaub') code = 'U';
            else if (data.currentPlan[`${d}_AZV_${emp.id}`]) code = 'AZV';
            else if (data.currentPlan[`${d}_RTH_${emp.id}`]) code = 'RTH';
            else if (isWE) {
                if (data.currentPlan[`${d}_WE_Tag`] === emp.id) code = 'F';
                else if (data.currentPlan[`${d}_WE_Nacht`] === emp.id) code = 'N';
            } else {
                if (data.currentPlan[`${d}_Frueh`] === emp.id || data.currentPlan[`${d}_Frueh2`] === emp.id) code = 'F';
                else if (data.currentPlan[`${d}_Spaet`] === emp.id) code = 'S';
                else if (data.currentPlan[`${d}_Nacht`] === emp.id) code = 'N';
            }
            row.push(code);
        }
        wsData.push(row);
    }
    
    wsData.push(['']);
    
    // Zähler pro Tag
    const counters = [{ code: 'F', label: 'FD' }, { code: 'S', label: 'SD' }, { code: 'N', label: 'ND' }];
    for (const counter of counters) {
        const row = [counter.label];
        for (let d = 1; d <= days; d++) {
            let count = 0;
            const isWE = isWEorHoliday(d, holidays);
            for (const emp of active) {
                if (isWE) {
                    if (counter.code === 'F' && data.currentPlan[`${d}_WE_Tag`] === emp.id) count++;
                    if (counter.code === 'N' && data.currentPlan[`${d}_WE_Nacht`] === emp.id) count++;
                } else {
                    if (counter.code === 'F' && data.currentPlan[`${d}_Frueh`] === emp.id) count++;
                    if (counter.code === 'F' && data.currentPlan[`${d}_Frueh2`] === emp.id) count++;
                    if (counter.code === 'S' && data.currentPlan[`${d}_Spaet`] === emp.id) count++;
                    if (counter.code === 'N' && data.currentPlan[`${d}_Nacht`] === emp.id) count++;
                }
            }
            row.push(count || '');
        }
        wsData.push(row);
    }
    
    // Feiertage
    const ferienRow = ['Feiertage'];
    for (let d = 1; d <= days; d++) {
        const iso = `${data.currentYear}-${String(data.currentMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        ferienRow.push(holidays.get(iso) || '');
    }
    wsData.push(ferienRow);
    
    // Arbeitsmappe erstellen
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    
    // Blatt hinzufügen und speichern
    XLSX.utils.book_append_sheet(wb, ws, "Dienstplan");
    XLSX.writeFile(wb, `Dienstplan_${MONTHS[data.currentMonth-1]}_${data.currentYear}.xlsx`);
    
    showToast('Excel-Datei erstellt!', 'success');
    offerLockAfterExport();
}

// Nach dem Export: Monat gleich abschließen?
function offerLockAfterExport() {
    if (isMonthLocked() || !data.currentPlan) return;
    const name = `${MONTHS[data.currentMonth - 1]} ${data.currentYear}`;
    askConfirm('Monat jetzt abschließen?', `${name} ist exportiert. Jetzt abschließen 🔒? Danach können Plan und Wünsche nicht mehr geändert werden (Freigeben ist jederzeit möglich).`, 'Abschließen', () => {
        if (!data.lockedMonths) data.lockedMonths = {};
        data.lockedMonths[monthKey()] = true;
        saveData(); renderPlan(); showToast('Monat abgeschlossen 🔒', 'success');
    });
}
