// Reiter Wünsche
// ========== WISHES ==========
function renderWishes() {
    const sel = document.getElementById('wishEmp');
    const cv = sel.value;
    sel.innerHTML = data.employees.filter(e => e.percent > 0).map(e => `<option value="${e.name}">${e.kuerzel || e.name} – ${e.name}</option>`).join('');
    if (cv && data.employees.some(e => e.name === cv)) sel.value = cv;
    renderWishCalendar();
    renderWishList();
}

function renderWishCalendar() {
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    const first = new Date(data.currentYear, data.currentMonth - 1, 1).getDay();
    const offset = first === 0 ? 6 : first - 1;
    const holidays = getHolidays(data.currentYear);
    const emp = document.getElementById('wishEmp').value;
    
    let html = DAYS.map(d => `<div class="calendar-header">${d}</div>`).join('');
    for (let i = 0; i < offset; i++) html += '<div></div>';
    
    for (let d = 1; d <= days; d++) {
        const dt = new Date(data.currentYear, data.currentMonth - 1, d);
        const iso = `${data.currentYear}-${String(data.currentMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        const isWE = dt.getDay() === 0 || dt.getDay() === 6;
        const isHol = holidays.has(iso);
        const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
        const wish = data.wishes[dk]?.[emp];
        const sel = selectedWishDays.has(d);
        
        let cls = 'calendar-day';
        if (isWE) cls += ' weekend';
        if (isHol) cls += ' holiday';
        if (sel) cls += ' selected';
        if (wish) cls += ' has-wish';
        
        html += `<div class="${cls}" onclick="toggleWishDay(${d})"><span class="day-number">${d}</span>${wish ? `<span class="wish-indicator">${labelShort(wish)}</span>` : ''}</div>`;
    }
    document.getElementById('wishCalendar').innerHTML = html;
}

function toggleWishDay(d) { selectedWishDays.has(d) ? selectedWishDays.delete(d) : selectedWishDays.add(d); renderWishCalendar(); }

function addWish() {
    const emp = document.getElementById('wishEmp').value;
    const type = document.getElementById('wishType').value;
    if (!emp || selectedWishDays.size === 0) { showToast('Tage wählen!', 'error'); return; }
    for (const d of selectedWishDays) { const dk = `${data.currentYear}-${data.currentMonth}-${d}`; if (!data.wishes[dk]) data.wishes[dk] = {}; data.wishes[dk][emp] = type; }
    selectedWishDays.clear(); saveData(); renderWishes(); showToast('Gespeichert!', 'success');
}

function renderWishList() {
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    let wishes = [];
    for (let d = 1; d <= days; d++) { const dk = `${data.currentYear}-${data.currentMonth}-${d}`; for (const [emp, w] of Object.entries(data.wishes[dk] || {})) wishes.push({ d, emp, w, dk }); }
    document.getElementById('wishList').innerHTML = wishes.length === 0 ? '<div style="text-align:center;color:var(--text-muted)">Keine Wünsche</div>' :
        wishes.map(x => `<div class="rule-item"><div><div class="rule-name">${kz(x.emp)}</div><div class="rule-details">${x.d}. ${MONTHS[data.currentMonth-1]}: ${label(x.w)}</div></div><button class="btn-icon danger" onclick="deleteWish('${x.dk}','${x.emp}')">✕</button></div>`).join('');
}

function deleteWish(dk, emp) { if (data.wishes[dk]) { delete data.wishes[dk][emp]; if (Object.keys(data.wishes[dk]).length === 0) delete data.wishes[dk]; } saveData(); renderWishes(); }
