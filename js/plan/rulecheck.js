// Prüfung des angezeigten Plans: Arbeitszeit und Wünsche (blockiert nichts, warnt nur)
// Regeln und Quellen: siehe js/core/config.js (ArbZG, TV-Ärzte/St. Georg, eigene Regeln)

const RULE_LEVELS = { gesetz: 'Gesetz', tarif: 'Tarifvertrag', intern: 'Eigene Regel', wunsch: 'Wunsch' };

// Art des Dienstes an Tag d: 'early' (Früh, WE-Tag, RTH) | 'late' | 'night' | ''
function shiftKindOn(plan, id, d) {
    if (['Frueh', 'Frueh2', 'WE_Tag'].some(s => plan[`${d}_${s}`] === id) || plan[`${d}_RTH_${id}`]) return 'early';
    if (plan[`${d}_Spaet`] === id) return 'late';
    if (plan[`${d}_Nacht`] === id || plan[`${d}_WE_Nacht`] === id) return 'night';
    return '';
}

// Liefert [{ id, level, key, val, from, to, text }], optional nur für eine Person.
// key/val/from/to dienen dem Vergleich vorher/nachher (nur Verschlechterungen melden).
function planViolations(onlyId = null, plan = data.currentPlan) {
    if (!plan) return [];
    const out = [];
    const y = data.currentYear, m = data.currentMonth, days = getDaysInMonth(y, m);
    const holidays = getHolidays(y);
    const carry = getPrevMonthCarry();
    const fmt = d => { const t = new Date(y, m - 1, d); return `${t.getDate()}.${t.getMonth() + 1}.`; };
    _vwCache = new Map();

    for (const e of monthEmployees()) {
        if (e.percent <= 0 || (onlyId && e.id !== onlyId)) continue;
        const add = (level, key, val, text, from = 1, to = days) => out.push({ id: e.id, level, key, val, from, to, text });
        const works = d => worksOnCarry(plan, e.id, d, carry);
        const long = d => d >= 1 ? longShiftOn(plan, e.id, d) : !!carry.longDays.get(e.id)?.has(d);
        const kind = d => {
            if (d > days) return nextMonthDay(e.id, d - days);
            if (d >= 1) return shiftKindOn(plan, e.id, d);
            return carry.nightLastDay.has(e.id) ? 'night' : carry.lastSpaet.has(e.id) ? 'late' : '';   // nur letzter Tag des Vormonats
        };

        // Ruhezeit (§ 5 ArbZG)
        for (let d = 0; d <= days; d++) {
            const a = kind(d), b = kind(d + 1);
            if (a === 'late' && b === 'early') add('gesetz', 'rest', 1, `Früh-/Tagdienst am ${fmt(d + 1)} direkt nach Spät: Ruhezeit vermutlich unter 11 h (§ 5 ArbZG; im Krankenhaus 10 h nur mit Ausgleich)`, d, d + 1);
            if (a === 'night' && (b === 'early' || b === 'late')) add('gesetz', 'rest', 2, `${b === 'early' ? 'Früh-/Tagdienst' : 'Spätdienst'} am ${fmt(d + 1)} direkt nach Nacht: Ruhezeit unterschritten (§ 5 ArbZG)`, d, d + 1);
        }

        // Durchschnittliche Wochenarbeitszeit im Monat (§ 3 ArbZG)
        let hours = 0;
        for (let d = 1; d <= days; d++) {
            for (const [s, si] of Object.entries(SHIFT_TYPES)) if (plan[`${d}_${s}`] === e.id) hours += si.hours;
            if (plan[`${d}_RTH_${e.id}`]) hours += rthHours(y, m, d, e.id);
        }
        const week = hours / (days / 7);
        if (week > MAX_AVG_WEEK_HOURS) add('gesetz', 'hours', week, `${Math.round(week * 10) / 10} h pro Woche im Monatsschnitt – über ${MAX_AVG_WEEK_HOURS} h nur mit Ausgleich innerhalb von 24 Wochen (§ 3 ArbZG)`);

        // Serien, die in diesen Monat reichen (Vormonat: letzte 13 Tage)
        const runs = (test, max, report) => {
            for (let d = -12, start = null; d <= days + 1; d++) {
                if (d <= days && test(d)) { if (start === null) start = d; continue; }
                if (start !== null && d - 1 >= 1 && d - start > max) report(d - start, start, d - 1);
                start = null;
            }
        };
        runs(works, MAX_CONSECUTIVE_WORKDAYS, (n, a, b) => n > MAX_CONSECUTIVE_WORKDAYS_FALLBACK
            ? add('tarif', 'run', n, `${n} Tage am Stück (${fmt(a)}–${fmt(b)}) – über der Höchstgrenze von ${MAX_CONSECUTIVE_WORKDAYS_FALLBACK}`, a, b)
            : add('intern', 'run', n, `${n} Tage am Stück (${fmt(a)}–${fmt(b)}), normal höchstens ${MAX_CONSECUTIVE_WORKDAYS}`, a, b));
        runs(long, MAX_LONG_SHIFTS_IN_ROW, (n, a, b) => add('tarif', 'longrun', n, `${n} Zwölf-Stunden-Dienste in Folge (${fmt(a)}–${fmt(b)}), höchstens ${MAX_LONG_SHIFTS_IN_ROW} (§ 7 Abs. 5)`, a, b));
        const night = d => d >= 1 ? shiftKindOn(plan, e.id, d) === 'night' : d > -(carry.trailingNights.get(e.id) || 0);
        runs(night, MAX_NIGHTS_IN_ROW, (n, a, b) => add('intern', 'nightrun', n, `${n} Nächte in Folge (${fmt(a)}–${fmt(b)}), höchstens ${MAX_NIGHTS_IN_ROW}`, a, b));

        // Ungünstigster 14-Tage-Zeitraum
        const worst = test => {
            let best = { n: 0, s: 0 };
            for (let s = -12; s + 13 <= days; s++) {
                let n = 0;
                for (let x = s; x < s + 14; x++) if (test(x)) n++;
                if (n > best.n) best = { n, s };
            }
            return best;
        };
        const w = worst(works), l = worst(long);
        if (14 - w.n < MIN_FREE_DAYS_IN_14) add('tarif', 'free14', w.n, `nur ${14 - w.n} freie Tage in zwei Wochen (${fmt(w.s)}–${fmt(w.s + 13)}), mindestens ${MIN_FREE_DAYS_IN_14} (§ 8 Abs. 2)`);
        if (l.n > MAX_LONG_SHIFTS_IN_14) add('tarif', 'long14', l.n, `${l.n} Zwölf-Stunden-Dienste in zwei Wochen (${fmt(l.s)}–${fmt(l.s + 13)}), höchstens ${MAX_LONG_SHIFTS_IN_14} (§ 7 Abs. 5)`);
        if (freeWeekendCount(plan, e.id, carry) < MIN_FREE_WEEKENDS) add('tarif', 'freeWE', 1, 'kein freies Wochenende im Monat (§ 8 Abs. 3)');

        // Eigene Regeln: Nächte pro Monat (WE-Nächte zählen mit), Tag vor NEF, Wochenende neben Urlaub
        let nights = 0;
        for (let d = 1; d <= days; d++) if (night(d)) nights++;
        if (nights > MAX_NIGHTS_PER_MONTH) add('intern', 'nights', nights, `${nights} Nachtdienste im Monat, höchstens ${MAX_NIGHTS_PER_MONTH}`);
        for (let d = 1; d <= days; d++) {
            const k = kind(d);
            if (!k) continue;
            const isRth = !!plan[`${d}_RTH_${e.id}`], we = isWEorHoliday(d, holidays);
            const t = new Date(y, m - 1, d + 1);
            const nefNext = data.wishes[`${t.getFullYear()}-${t.getMonth() + 1}-${t.getDate()}`]?.[e.id] === 'NEF';
            if (nefNext && (we || k !== 'early')) add('intern', 'nef', 1, `Dienst am ${fmt(d)}, NEF beginnt um 16:00 (am Vortag ${we ? 'kein Dienst' : 'höchstens Früh'})`, d, d);
            const vw = isRth ? '' : vacationWeekendRule(e.id, d);
            if (vw === 'frei') add('intern', 'vacWE', 1, `Dienst am ${fmt(d)}, am freien Wochenende neben dem Urlaub`, d, d);
            if (vw === 'nurFrueh' && k !== 'early') add('intern', 'vacWE', 1, `${fmt(d)}: am Tag vor dem Urlaub nur Frühdienst`, d, d);
        }
    }
    return out;
}

// ---------- Wünsche ----------
// Wunsch bzw. Dauerregel einer Person an Tag d und ob der Plan sie verletzt.
// Liefert null (nichts eingetragen) oder { text, broken, actual, absent }
function wishStatus(id, d, plan = data.currentPlan) {
    const wish = data.wishes[`${data.currentYear}-${data.currentMonth}-${d}`]?.[id] || '';
    const kind = plan ? shiftKindOn(plan, id, d) : '';
    const rth = !!(plan && plan[`${d}_RTH_${id}`]);
    const texts = [];
    let broken = false;
    if (wish) {
        texts.push(label(wish));
        const want = { Frueh: 'early', Spaet: 'late', Nacht: 'night' }[wish];
        if (isOffWish(wish) || wish === 'FREI') broken = !!kind;
        else if (wish === 'RTH') broken = !rth;
        else if (want) broken = rth || kind !== want;
        else if (wish === 'KEIN_Frueh') broken = kind === 'early';
        else if (wish === 'KEIN_Spaet') broken = kind === 'late';
        else if (wish === 'KEIN_Nacht') broken = kind === 'night';
        else if (wish === 'KEIN_WE') broken = !!(plan && (plan[`${d}_WE_Tag`] === id || plan[`${d}_WE_Nacht`] === id));
    }
    // Dauerregeln (bei Abwesenheit und RTH-Wunsch ohne Bedeutung)
    if (!isOffWish(wish) && wish !== 'RTH') {
        const type = { early: 'Frueh', late: 'Spaet', night: 'Nacht' }[kind];
        for (const r of rulesFor(id, getWeekday(d))) {
            const allowed = ruleAllowed(r);
            texts.push(r.mode === 'deny' ? `Dauerregel: nicht ${(r.shifts || []).map(ruleLabel).join(', ')}` : `Dauerregel: nur ${allowed.map(ruleLabel).join(', ')}`);
            if (type && !allowed.includes(type)) broken = true;
        }
    }
    if (!texts.length) return null;
    return { text: texts.join(' · '), broken: !!plan && broken, actual: kind, absent: isOffWish(wish) };
}

// ---------- Warnung vor einer manuellen Änderung ----------
// Vergleicht den Plan vorher/nachher für die geänderte Person (und eine ersetzte Person).
function editWarnings(before, after, empId, d, replacedId) {
    const warn = [];
    const old = planViolations(empId, before);
    for (const v of planViolations(empId, after)) {
        const known = old.some(o => o.key === v.key && o.val >= v.val && o.from <= v.to && o.to >= v.from);
        if (!known) warn.push(v);
    }
    for (const id of [empId, replacedId]) {
        if (!id) continue;
        const a = wishStatus(id, d, before), b = wishStatus(id, d, after);
        if (b && b.broken && !(a.broken && a.actual === b.actual)) warn.push({ id, level: 'wunsch', text: `${d}.${data.currentMonth}.: ${b.text}` });
    }
    const order = Object.keys(RULE_LEVELS);
    return warn.sort((x, z) => order.indexOf(x.level) - order.indexOf(z.level));
}

function ruleItems(list) {
    return list.map(v => `<li><span class="rule-tag ${v.level}">${RULE_LEVELS[v.level]}</span> <b>${esc(nameOf(v.id))}</b>: ${esc(v.text)}</li>`).join('');
}

let warnCallback = null;
function showEditWarning(list, removing, callback) {
    const has = l => list.some(v => v.level === l);
    document.getElementById('warnTitle').textContent = '⚠️ ' + (has('gesetz') ? 'Gesetzliche Vorgabe verletzt' : has('tarif') ? 'Tarifvertrag verletzt' : has('wunsch') ? 'Wunsch wird verletzt' : 'Eigene Planungsregel verletzt');
    document.getElementById('warnList').innerHTML = ruleItems(list);
    document.getElementById('warnOkBtn').textContent = removing ? 'Trotzdem entfernen' : 'Trotzdem eintragen';
    warnCallback = callback;
    openModal('warnModal');
}
function confirmWarning() { const cb = warnCallback; cancelWarning(); if (cb) cb(); }
function cancelWarning() { warnCallback = null; closeModal('warnModal'); }

// ---------- Übersicht über dem Plan, Legende darunter ----------
function renderPlanViolations() {
    const el = document.getElementById('planRules'), leg = document.getElementById('planLegend');
    if (!el) return;
    if (!data.currentPlan) { el.innerHTML = ''; if (leg) leg.innerHTML = ''; return; }
    const v = planViolations();
    el.innerHTML = v.length
        ? `<details class="rule-box" open><summary>⚠️ Regeln: ${v.length} ${v.length === 1 ? 'Hinweis' : 'Hinweise'}</summary><ul>${ruleItems(v)}</ul></details>`
        : '<div class="rule-ok">✓ Arbeitszeitregeln eingehalten</div>';
    if (!leg) return;
    let ok = 0, broken = 0;
    for (const e of monthEmployees()) if (e.percent > 0) for (let d = 1; d <= getDaysInMonth(data.currentYear, data.currentMonth); d++) {
        const w = wishStatus(e.id, d);
        if (w) w.broken ? broken++ : ok++;
    }
    leg.innerHTML = `<span><i class="plan-cell free wish"></i> Wunsch/Dauerregel erfüllt (${ok}) – möglichst nicht ändern</span><span><i class="plan-cell free wish-broken"></i> Wunsch/Dauerregel nicht erfüllt (${broken})</span>`;
}
