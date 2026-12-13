// Reiter Wünsche
// ========== WISHES ==========
function renderWishes() {
    const sel = document.getElementById('wishEmp');
    const cv = sel.value;
    sel.innerHTML = monthEmployees().filter(e => e.percent > 0).map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('');
    if (cv && monthEmployees().some(e => e.id === cv)) sel.value = cv;
    const locked = isMonthLocked();
    document.getElementById('wishLockInfo').innerHTML = locked
        ? `<div class="info-box" style="color:#92400e">🔒 ${MONTHS[data.currentMonth - 1]} ${data.currentYear} ist abgeschlossen – Wünsche können nicht geändert werden.</div>` : '';
    const btn = document.getElementById('wishAddBtn');
    btn.disabled = locked; btn.style.opacity = locked ? 0.4 : '';
    if (locked) selectedWishDays.clear();
    renderWishCalendar();
    renderWishList();
    renderWishWarnings();
    if (typeof spRenderPreview === 'function' && !spImportPreview) spRenderPreview();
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

// Abgeschlossener Monat: Wünsche bleiben, wie sie sind
function guardWishLocked(mk = monthKey()) {
    if (!isMonthLocked(mk)) return false;
    const [y, m] = mk.split('-').map(Number);
    showToast(`🔒 ${MONTHS[m - 1]} ${y} ist abgeschlossen – Wünsche bleiben unverändert`, 'error');
    return true;
}

function toggleWishDay(d) { if (guardWishLocked()) return; selectedWishDays.has(d) ? selectedWishDays.delete(d) : selectedWishDays.add(d); renderWishCalendar(); }

function addWish() {
    const emp = document.getElementById('wishEmp').value;
    const type = document.getElementById('wishType').value;
    if (guardWishLocked()) return;
    if (!emp || selectedWishDays.size === 0) { showToast('Tage wählen!', 'error'); return; }
    for (const d of selectedWishDays) { const dk = `${data.currentYear}-${data.currentMonth}-${d}`; if (!data.wishes[dk]) data.wishes[dk] = {}; data.wishes[dk][emp] = type; }
    selectedWishDays.clear();
    const removed = applyAbsencesToPlans();
    saveData(); renderWishes(); showToast('Gespeichert!' + absenceToast(removed), removed.length ? 'warning' : 'success');
}

function renderWishList() {
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    let wishes = [];
    for (let d = 1; d <= days; d++) { const dk = `${data.currentYear}-${data.currentMonth}-${d}`; for (const [emp, w] of Object.entries(data.wishes[dk] || {})) wishes.push({ d, emp, w, dk }); }
    document.getElementById('wishList').innerHTML = wishes.length === 0 ? '<div style="text-align:center;color:var(--text-muted)">Keine Wünsche</div>' :
        wishes.map(x => `<div class="rule-item"><div><div class="rule-name">${esc(nameOf(x.emp))}</div><div class="rule-details">${x.d}. ${MONTHS[data.currentMonth-1]}: ${label(x.w)}</div></div><button class="btn-icon danger" onclick="deleteWish('${x.dk}','${x.emp}')" ${isMonthLocked() ? 'disabled style="opacity:0.3"' : ''}>✕</button></div>`).join('');
}

function deleteWish(dk, emp) { const [wy, wm] = dk.split('-').map(Number); if (guardWishLocked(monthKey(wy, wm))) return; if (data.wishes[dk]) { delete data.wishes[dk][emp]; if (Object.keys(data.wishes[dk]).length === 0) delete data.wishes[dk]; } saveData(); renderWishes(); }

// Wunsch für einen Zeitraum (z. B. Urlaub 28.12.–10.01.)
function addWishRange() {
    const emp = document.getElementById('wishEmp').value;
    const type = document.getElementById('wishType').value;
    const from = document.getElementById('wishFrom').value;
    const to = document.getElementById('wishTo').value;
    if (!emp) { showToast('Mitarbeiter wählen!', 'error'); return; }
    if (!from || !to) { showToast('Von und bis wählen!', 'error'); return; }
    const [fy, fm, fd] = from.split('-').map(Number);
    const [ty, tm, td] = to.split('-').map(Number);
    let cur = new Date(fy, fm - 1, fd);
    const end = new Date(ty, tm - 1, td);
    if (end < cur) { showToast('„bis“ liegt vor „von“!', 'error'); return; }
    if ((end - cur) / 86400000 > 366) { showToast('Höchstens 1 Jahr!', 'error'); return; }
    const skip = document.getElementById('wishSkipWE').checked;
    let n = 0, skippedLocked = 0;
    while (cur <= end) {
        const y = cur.getFullYear(), m = cur.getMonth() + 1, d = cur.getDate();
        if (isMonthLocked(monthKey(y, m))) { skippedLocked++; cur.setDate(cur.getDate() + 1); continue; }
        const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const we = cur.getDay() === 0 || cur.getDay() === 6 || getHolidays(y).has(iso);
        if (!(skip && we)) {
            const dk = `${y}-${m}-${d}`;
            if (!data.wishes[dk]) data.wishes[dk] = {};
            data.wishes[dk][emp] = type;
            n++;
        }
        cur.setDate(cur.getDate() + 1);
    }
    const removed = applyAbsencesToPlans();
    saveData(); renderWishes();
    showToast(`${n} Tage gespeichert (${label(type)})` + (skippedLocked ? ` · ${skippedLocked} Tage in abgeschlossenen Monaten übersprungen` : '') + absenceToast(removed), n ? (removed.length ? 'warning' : 'success') : 'error');
}

// ---------- Hinweise vor dem Generieren ----------
// 1. Knappe Tage: zu wenige Personen verfügbar (Mo–Fr: 4 Dienste + 1 Person frei nach der Nacht;
//    WE/Feiertag: 2 Dienste + 1). Dort bleibt wahrscheinlich ein Dienst offen.
//    Kein Facharzt verfügbar (Mo–Fr) → Frühdienst ohne Facharzt.
// 2. Widersprüchliche Wünsche: Dienst-Wunsch am Vortag eines NEF, Dienst-Wunsch am freien
//    Wochenende neben Urlaub, Dienst-Wunsch an einem Dauerregel-freien Tag.
function wishWarnings(y = data.currentYear, m = data.currentMonth) {
    const mk = monthKey(y, m);
    const days = getDaysInMonth(y, m);
    const H = getHolidays(y);
    const emps = monthEmployees(mk).filter(e => e.percent > 0);
    const W = (yy, mm, d, id) => data.wishes[`${yy}-${mm}-${d}`]?.[id] || '';
    const [ny, nm] = addMonths(mk, 1).split('-').map(Number);
    _vwCache = new Map();
    const tight = [], conflicts = [];
    const SHIFT_WISH = ['Frueh', 'Spaet', 'Nacht', 'RTH'];
    for (let d = 1; d <= days; d++) {
        const dt = new Date(y, m - 1, d);
        const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const we = dt.getDay() === 0 || dt.getDay() === 6 || H.has(iso);
        const wd = (dt.getDay() + 6) % 7;
        const ruleFree = e => !we && rulesFor(e.id, wd, mk).some(r => { const a = ruleAllowed(r); return a.length === 1 && a[0] === 'FREI'; });
        const avail = emps.filter(e => {
            const w = W(y, m, d, e.id);
            if (isOffWish(w) || w === 'FREI' || w === 'RTH') return false;
            if (ruleFree(e)) return false;
            return vacationWeekendRule(e.id, d, y, m) !== 'frei';
        });
        const need = we ? 3 : 5;
        if (avail.length < need) tight.push(`${d}.${m}.: nur ${avail.length} von ${emps.length} verfügbar`);
        else if (!we && !avail.some(e => e.role === 'FA')) tight.push(`${d}.${m}.: kein Facharzt verfügbar`);
        for (const e of emps) {
            const w = W(y, m, d, e.id);
            if (!SHIFT_WISH.includes(w)) continue;
            const next = d < days ? W(y, m, d + 1, e.id) : W(ny, nm, 1, e.id);
            if (next === 'NEF' && (we || w !== 'Frueh')) conflicts.push(`${nameOf(e.id)} ${d}.${m}.: ${label(w)} am Tag vor NEF`);
            if (w !== 'RTH' && vacationWeekendRule(e.id, d, y, m) === 'frei') conflicts.push(`${nameOf(e.id)} ${d}.${m}.: ${label(w)} am freien Wochenende neben Urlaub`);
            if (w !== 'RTH' && ruleFree(e)) conflicts.push(`${nameOf(e.id)} ${d}.${m}.: ${label(w)} an einem Dauerregel-freien Tag`);
        }
    }
    return { tight, conflicts };
}

function renderWishWarnings() {
    const box = document.getElementById('wishWarnings');
    if (!box) return;
    let w;
    try { w = wishWarnings(); } catch (err) { box.innerHTML = ''; return; }
    let html = '';
    if (w.tight.length) html += `<div class="info-box" style="color:#92400e">⚠️ <b>Knappe Tage</b> – hier bleibt wahrscheinlich ein Dienst offen:<br>${w.tight.map(esc).join('<br>')}</div>`;
    if (w.conflicts.length) html += `<div class="info-box" style="color:#92400e">⚠️ <b>Widersprüchliche Wünsche</b> – bitte prüfen (Schichtwunsch wird nicht erfüllt, RTH bleibt stehen):<br>${w.conflicts.map(esc).join('<br>')}</div>`;
    box.innerHTML = html;
}
