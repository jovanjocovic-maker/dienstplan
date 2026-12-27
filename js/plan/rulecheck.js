// Arbeitszeit-Hinweise für den angezeigten Plan (blockiert nichts)
// Regeln und Quellen: siehe js/core/config.js (TV-Ärzte/St. Georg)
// Liefert [{ id, text }], optional nur für eine Person.
function planViolations(onlyId = null) {
    const plan = data.currentPlan;
    if (!plan) return [];
    const out = [];
    const m = data.currentMonth, days = getDaysInMonth(data.currentYear, m);
    const carry = getPrevMonthCarry();
    const fmt = d => { const t = new Date(data.currentYear, m - 1, d); return `${t.getDate()}.${t.getMonth() + 1}.`; };

    for (const e of monthEmployees()) {
        if (e.percent <= 0 || (onlyId && e.id !== onlyId)) continue;
        const add = text => out.push({ id: e.id, text });
        const works = d => worksOnCarry(plan, e.id, d, carry);
        const long = d => d >= 1 ? longShiftOn(plan, e.id, d) : !!carry.longDays.get(e.id)?.has(d);
        // Serien, die in diesen Monat reichen (Vormonat: letzte 13 Tage)
        const runs = (test, max, msg) => {
            for (let d = -12, start = null; d <= days + 1; d++) {
                if (d <= days && test(d)) { if (start === null) start = d; continue; }
                if (start !== null && d - 1 >= 1 && d - start > max) add(msg(d - start, fmt(start), fmt(d - 1)));
                start = null;
            }
        };
        runs(works, MAX_CONSECUTIVE_WORKDAYS, (n, a, b) => n > MAX_CONSECUTIVE_WORKDAYS_FALLBACK
            ? `${n} Tage am Stück (${a}–${b}) – über der Höchstgrenze von ${MAX_CONSECUTIVE_WORKDAYS_FALLBACK}`
            : `${n} Tage am Stück (${a}–${b}), normal höchstens ${MAX_CONSECUTIVE_WORKDAYS}`);
        runs(long, MAX_LONG_SHIFTS_IN_ROW, (n, a, b) => `${n} Zwölf-Stunden-Dienste in Folge (${a}–${b}), höchstens ${MAX_LONG_SHIFTS_IN_ROW}`);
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
        if (14 - w.n < MIN_FREE_DAYS_IN_14) add(`nur ${14 - w.n} freie Tage in zwei Wochen (${fmt(w.s)}–${fmt(w.s + 13)}), mindestens ${MIN_FREE_DAYS_IN_14}`);
        if (l.n > MAX_LONG_SHIFTS_IN_14) add(`${l.n} Zwölf-Stunden-Dienste in zwei Wochen (${fmt(l.s)}–${fmt(l.s + 13)}), höchstens ${MAX_LONG_SHIFTS_IN_14}`);
        if (freeWeekendCount(plan, e.id, carry) < MIN_FREE_WEEKENDS) add('kein freies Wochenende im Monat');
    }
    return out;
}

// Übersicht über dem Plan
function renderPlanViolations() {
    const el = document.getElementById('planRules');
    if (!el) return;
    if (!data.currentPlan) { el.innerHTML = ''; return; }
    const v = planViolations();
    el.innerHTML = v.length
        ? `<details class="rule-box" open><summary>⚠️ Arbeitszeit: ${v.length} ${v.length === 1 ? 'Hinweis' : 'Hinweise'}</summary><ul>${v.map(x => `<li><b>${esc(nameOf(x.id))}</b>: ${esc(x.text)}</li>`).join('')}</ul></details>`
        : '<div class="rule-ok">✓ Arbeitszeitregeln eingehalten</div>';
}
