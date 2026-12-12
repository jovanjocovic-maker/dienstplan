// Mitarbeiterprofil (Reiter Team → Name antippen)
//
// - Überstunden: Übertrag aus dem Vormonat + (Ist − Soll) des Monats.
//   Der Übertrag wird automatisch vom Vormonat übernommen und kann
//   für jeden Monat von Hand überschrieben werden (z. B. Wert aus SP-Expert).
// - Durchschnitt der Dienste der letzten 6 Monate (nur Monate mit Plan)
// - Urlaub im Kalenderjahr: Anspruch + Übertrag − genommen (Arbeitstage)
// - Wünsche für den nächsten Monat mit ✓/✗, wenn dort schon ein Plan existiert
//
// Plus = mehr gearbeitet als geplant, Minus = weniger gearbeitet.

function mkParts(mk) { const [y, m] = mk.split('-').map(Number); return { y, m }; }

function isWorkday(y, m, d, holidays) {
    const dt = new Date(y, m - 1, d);
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return dt.getDay() !== 0 && dt.getDay() !== 6 && !holidays.has(iso);
}

// Soll/Ist und Dienste eines Mitarbeiters in einem Monat (direkt aus dem Plan berechnet)
function computeMonthStats(id, mk) {
    const { y, m } = mkParts(mk);
    const entry = (data.plans || {})[mk];
    const emp = monthEmployees(mk).find(e => e.id === id);
    if (!emp) return null;
    const plan = entry ? entry.plan : null;
    const holidays = getHolidays(y);
    const days = getDaysInMonth(y, m);
    const s = { hasPlan: !!plan, target: 0, actual: 0, early: 0, late: 0, night: 0, weekend: 0, azv: 0, vacation: 0, rth: 0 };
    for (let d = 1; d <= days; d++) {
        const wish = data.wishes[`${y}-${m}-${d}`]?.[id];
        const wd = isWorkday(y, m, d, holidays);
        if (wd && wish === 'Urlaub') s.vacation++;
        if (wd && !wishSkipsTarget(wish, mk)) s.target += 8 * (emp.percent / 100);
        if (!plan) continue;
        for (const [sid, si] of Object.entries(SHIFT_TYPES)) {
            if (plan[`${d}_${sid}`] !== id) continue;
            s.actual += si.hours;
            if (sid === 'Frueh' || sid === 'Frueh2') s.early++;
            else if (sid === 'Spaet') s.late++;
            else if (sid === 'Nacht') s.night++;
            else s.weekend++;
        }
        if (plan[`${d}_AZV_${id}`]) s.azv++;
        if (plan[`${d}_RTH_${id}`]) { s.actual += rthHours(y, m, d, id); s.rth++; }
    }
    return s;
}

// ---------- Überstunden ----------
// Übertrag am Monatsanfang: Handeintrag, sonst Stand Ende Vormonat
function overtimeCarry(e, mk) {
    if (e.overtimeCarry && e.overtimeCarry[mk] !== undefined) return { value: e.overtimeCarry[mk], manual: true };
    const prev = addMonths(mk, -1);
    // Vor dem ersten Monat im Team bzw. ohne Daten → 0
    if (prev < e.startMonth || prev < earliestDataMonth()) return { value: 0, manual: false };
    return { value: overtimeEnd(e, prev), manual: false };
}

function overtimeEnd(e, mk) {
    const carry = overtimeCarry(e, mk).value;
    const s = computeMonthStats(e.id, mk);
    const delta = s && s.hasPlan ? s.actual - s.target : 0;
    return carry + delta;
}

// Frühester Monat mit Plan oder Handeintrag (Begrenzung der Rückrechnung)
function earliestDataMonth() {
    let min = Object.keys(data.plans || {}).sort()[0] || monthKey();
    for (const e of data.employees) for (const k of Object.keys(e.overtimeCarry || {})) if (k < min) min = k;
    return min;
}

// ---------- Urlaub ----------
function vacationOfYear(e, y) {
    const entitlement = effectiveValues(e, `${y}-12`).vacation;
    const carry = (e.vacationCarry && e.vacationCarry[y]) || 0;
    let used = 0;
    for (let m = 1; m <= 12; m++) {
        const mk = `${y}-${String(m).padStart(2, '0')}`;
        if (!isActiveInMonth(e, mk)) continue;
        const holidays = getHolidays(y);
        const days = getDaysInMonth(y, m);
        for (let d = 1; d <= days; d++) {
            if (data.wishes[`${y}-${m}-${d}`]?.[e.id] === 'Urlaub' && isWorkday(y, m, d, holidays)) used++;
        }
    }
    return { entitlement, carry, used, left: entitlement + carry - used };
}

// ---------- Wünsche nächster Monat ----------
function wishFulfilled(wish, slots) {
    const has = s => slots.includes(s);
    switch (wish) {
        case 'Urlaub': return slots.length === 0 || (slots.length === 1 && has('AZV'));
        case 'ZU': case 'K': case 'WB': case 'RRTH': case 'NEF': return slots.length === 0;
        case 'FREI': return slots.length === 0 || has('AZV');
        case 'Frueh': return has('Frueh') || has('Frueh2') || has('WE_Tag');
        case 'Spaet': return has('Spaet');
        case 'Nacht': return has('Nacht') || has('WE_Nacht');
        case 'RTH': return has('RTH');
        case 'KEIN_Frueh': return !(has('Frueh') || has('Frueh2') || has('WE_Tag'));
        case 'KEIN_Spaet': return !has('Spaet');
        case 'KEIN_Nacht': return !(has('Nacht') || has('WE_Nacht'));
        case 'KEIN_WE': return !(has('WE_Tag') || has('WE_Nacht'));
        default: return null;
    }
}

function wishesOfMonth(id, mk) {
    const { y, m } = mkParts(mk);
    const plan = (data.plans || {})[mk]?.plan || null;
    const out = [];
    for (let d = 1; d <= getDaysInMonth(y, m); d++) {
        const w = data.wishes[`${y}-${m}-${d}`]?.[id];
        if (!w) continue;
        let ok = null;
        if (plan) {
            const slots = Object.keys(SHIFT_TYPES).filter(s => plan[`${d}_${s}`] === id);
            if (plan[`${d}_AZV_${id}`]) slots.push('AZV');
            if (plan[`${d}_RTH_${id}`]) slots.push('RTH');
            ok = wishFulfilled(w, slots);
        }
        out.push({ d, w, ok });
    }
    return out;
}

// ---------- Anzeige ----------
let profileEmployeeId = null;

function fmtHours(h) {
    const r = Math.round(h * 10) / 10;
    return (r > 0 ? '+' : r < 0 ? '−' : '±') + Math.abs(r).toLocaleString('de-DE') + ' h';
}
function hoursClass(h) { return Math.round(h) > 0 ? 'plus' : Math.round(h) < 0 ? 'minus' : 'zero'; }
function hoursText(h) { return Math.round(h) > 0 ? 'mehr gearbeitet als geplant' : Math.round(h) < 0 ? 'weniger gearbeitet als geplant' : 'ausgeglichen'; }

function openProfile(id) {
    profileEmployeeId = id;
    renderProfile();
    openModal('profileModal');
}

function renderProfile() {
    const e = findEmployee(profileEmployeeId);
    if (!e) return;
    const mk = monthKey();
    const v = effectiveValues(e, mk);
    const { y } = mkParts(mk);

    // Überstunden
    const carry = overtimeCarry(e, mk);
    const s = computeMonthStats(e.id, mk);
    const delta = s && s.hasPlan ? s.actual - s.target : 0;
    const end = carry.value + delta;

    // Durchschnitt letzte 6 Monate (vor dem angezeigten Monat)
    const months = [];
    for (let i = 1; i <= 6; i++) {
        const pm = addMonths(mk, -i);
        if (!isActiveInMonth(e, pm)) continue;
        const ps = computeMonthStats(e.id, pm);
        if (ps && ps.hasPlan) months.push(ps);
    }
    const avg = k => months.length ? (months.reduce((a, x) => a + x[k], 0) / months.length) : null;
    const fmtAvg = k => avg(k) === null ? '–' : (Math.round(avg(k) * 10) / 10).toLocaleString('de-DE');

    // Urlaub
    const vac = vacationOfYear(e, y);

    // Wünsche nächster Monat
    const next = addMonths(mk, 1);
    const wishes = wishesOfMonth(e.id, next);
    const hasNextPlan = !!(data.plans || {})[next];

    document.getElementById('profileTitle').textContent = `👤 ${e.name}`;
    document.getElementById('profileBody').innerHTML = `
        <div class="profile-sub">${v.role === 'FA' ? 'Facharzt' : 'Assistenzarzt'} · ${v.percent} % · ${monthLabelLong(mk)}</div>

        <div class="profile-section">
            <div class="profile-head">⏱️ Überstunden</div>
            <div class="ot-big ${hoursClass(end)}">${fmtHours(end)}</div>
            <div class="profile-note">Stand Ende ${monthLabelLong(mk)} · ${hoursText(end)}</div>
            <table class="profile-table">
                <tr><td>Übertrag aus Vormonat</td><td class="${hoursClass(carry.value)}">${fmtHours(carry.value)}${carry.manual ? ' <span class="badge">manuell</span>' : ''}</td></tr>
                <tr><td>${monthLabelLong(mk)}${s && s.hasPlan ? ` (Ist ${Math.round(s.actual)} h / Soll ${Math.round(s.target)} h)` : ' (noch kein Plan)'}</td><td class="${hoursClass(delta)}">${fmtHours(delta)}</td></tr>
            </table>
            <div class="form-row" style="margin-top:10px">
                <div class="form-group"><label class="form-label">Übertrag ${monthLabelLong(mk)} ändern (h)</label>
                    <input type="number" step="0.5" class="form-input" id="profileCarry" value="${Math.round(carry.value * 10) / 10}"></div>
            </div>
            <div class="btn-grid" style="display:flex; gap:10px;">
                <button class="btn btn-secondary" style="flex:1" onclick="saveOvertimeCarry()">💾 Übertrag speichern</button>
                ${carry.manual ? `<button class="btn btn-secondary" style="flex:1" onclick="resetOvertimeCarry()">↩️ Automatisch</button>` : ''}
            </div>
        </div>

        <div class="profile-section">
            <div class="profile-head">📊 Dienste pro Monat (Ø letzte 6 Monate)</div>
            ${months.length ? `<div class="avg-grid">
                <div><b>${fmtAvg('early')}</b><span>Früh</span></div>
                <div><b>${fmtAvg('late')}</b><span>Spät</span></div>
                <div><b>${fmtAvg('night')}</b><span>Nacht</span></div>
                <div><b>${fmtAvg('weekend')}</b><span>WE/Feiertag</span></div>
                ${months.some(x => x.rth) ? `<div><b>${fmtAvg('rth')}</b><span>RTH</span></div>` : ''}
            </div><div class="profile-note">aus ${months.length} Monat${months.length === 1 ? '' : 'en'} mit Plan</div>`
            : `<div class="profile-note">Noch keine Pläne aus den letzten 6 Monaten.</div>`}
        </div>

        <div class="profile-section">
            <div class="profile-head">🏖️ Urlaub ${y}</div>
            <div class="avg-grid">
                <div><b>${vac.entitlement + vac.carry}</b><span>Anspruch${vac.carry ? ' inkl. Übertrag' : ''}</span></div>
                <div><b>${vac.used}</b><span>genommen</span></div>
                <div><b class="${vac.left < 0 ? 'minus' : ''}">${vac.left}</b><span>übrig</span></div>
            </div>
            <div class="form-row" style="margin-top:10px">
                <div class="form-group"><label class="form-label">Resturlaub aus ${y - 1} (Tage)</label>
                    <input type="number" class="form-input" id="profileVacCarry" value="${vac.carry}"></div>
            </div>
            <button class="btn btn-secondary" style="width:100%" onclick="saveVacationCarry(${y})">💾 Resturlaub speichern</button>
        </div>

        <div class="profile-section">
            <div class="profile-head">📝 Wünsche ${monthLabelLong(next)}</div>
            ${wishes.length ? wishes.map(x => `<div class="wish-row"><span>${x.d}.</span><span>${label(x.w)}</span><span class="${x.ok === true ? 'ok' : x.ok === false ? 'nok' : ''}">${x.ok === true ? '✓' : x.ok === false ? '✗' : 'offen'}</span></div>`).join('')
            : `<div class="profile-note">Keine Wünsche eingetragen.</div>`}
            ${wishes.length && !hasNextPlan ? `<div class="profile-note">Noch kein Plan für ${monthLabelLong(next)} – ✓/✗ erscheint nach „Generieren“.</div>` : ''}
        </div>`;
}

function saveOvertimeCarry() {
    const e = findEmployee(profileEmployeeId);
    const val = parseFloat(document.getElementById('profileCarry').value);
    if (isNaN(val)) { showToast('Zahl eingeben!', 'error'); return; }
    if (!e.overtimeCarry) e.overtimeCarry = {};
    e.overtimeCarry[monthKey()] = val;
    saveData(); renderProfile(); showToast('Übertrag gespeichert', 'success');
}

function resetOvertimeCarry() {
    const e = findEmployee(profileEmployeeId);
    if (e.overtimeCarry) delete e.overtimeCarry[monthKey()];
    saveData(); renderProfile(); showToast('Übertrag wieder automatisch', 'success');
}

function saveVacationCarry(y) {
    const e = findEmployee(profileEmployeeId);
    const val = parseInt(document.getElementById('profileVacCarry').value);
    if (isNaN(val)) { showToast('Zahl eingeben!', 'error'); return; }
    if (!e.vacationCarry) e.vacationCarry = {};
    if (val === 0) delete e.vacationCarry[y]; else e.vacationCarry[y] = val;
    saveData(); renderProfile(); showToast('Resturlaub gespeichert', 'success');
}
