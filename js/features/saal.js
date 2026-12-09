// Nachtdienste des Saalanästhesisten
// ========== SAAL NIGHTS ==========
function loadSaalDays() {
    selectedSaalDays.clear();
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    for (let d = 1; d <= days; d++) {
        const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
        if (data.saalNights[dk]) selectedSaalDays.add(d);
    }
    renderSaalCalendar();
}

function renderSaalCalendar() {
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    const first = new Date(data.currentYear, data.currentMonth - 1, 1).getDay();
    const offset = first === 0 ? 6 : first - 1;
    const holidays = getHolidays(data.currentYear);
    
    let html = DAYS.map(d => `<div class="calendar-header">${d}</div>`).join('');
    for (let i = 0; i < offset; i++) html += '<div></div>';
    
    for (let d = 1; d <= days; d++) {
        const dt = new Date(data.currentYear, data.currentMonth - 1, d);
        const iso = `${data.currentYear}-${String(data.currentMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        const isWE = dt.getDay() === 0 || dt.getDay() === 6;
        const isHol = holidays.has(iso);
        const sel = selectedSaalDays.has(d);
        
        let cls = 'calendar-day';
        if (isWE) cls += ' weekend';
        if (isHol) cls += ' holiday';
        if (sel) cls += ' selected-saal';
        
        html += `<div class="${cls}" onclick="toggleSaalDay(${d})"><span class="day-number">${d}</span>${sel ? '<span class="wish-indicator">SAAL</span>' : ''}</div>`;
    }
    document.getElementById('saalCalendar').innerHTML = html;
}

function toggleSaalDay(d) {
    selectedSaalDays.has(d) ? selectedSaalDays.delete(d) : selectedSaalDays.add(d);
    renderSaalCalendar();
}

function saveSaalNights() {
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    for (let d = 1; d <= days; d++) {
        const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
        if (selectedSaalDays.has(d)) data.saalNights[dk] = true;
        else delete data.saalNights[dk];
    }
    saveData();
    showToast('Saal-Nächte gespeichert!', 'success');
}
