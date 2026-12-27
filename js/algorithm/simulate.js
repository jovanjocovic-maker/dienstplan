// Eine Simulation des Plans: Übergang Vormonat, Phasen 1–8 + Bewertung
function simulate() {
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    const holidays = getHolidays(data.currentYear);
    const plan = {};
    const stats = {};
    const active = monthEmployees().filter(e => e.percent > 0);
    if (active.length === 0) return null;
    _vwCache = new Map();   // Wünsche können sich seit dem letzten Lauf geändert haben
    
    // Statistik initialisieren
    for (const e of active) {
        let target = 0;
        for (let d = 1; d <= days; d++) {
            const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
            const wish = data.wishes[dk]?.[e.id];
            if (!isWEorHoliday(d, holidays) && !wishSkipsTarget(wish, monthKey())) {
                target += 8 * (e.percent / 100);
            }
        }
        // aim = Soll minus Überstunden-Übertrag (Ausgleich, siehe fairness.js)
        const aim = target - balanceAdjustment(e.id, target);
        stats[e.id] = { target, aim, actual: 0, early: 0, late: 0, night: 0, weekend: 0, azv: 0 };
    }
    const hist = historyLoad();
    const nl = {};
    for (const e of active) nl[e.id] = nightLimits(e.percent);
    
    const mustAZV = {};
    const canSpaetOrAZV = {};
    for (const e of active) {
        mustAZV[e.id] = new Set();
        canSpaetOrAZV[e.id] = new Set();
    }

    // ========== ÜBERGANG VOM VORMONAT ==========
    // Nachtdienst am letzten Tag des Vormonats → 1. frei (AZV), 2. nur Spät oder AZV
    // Nachtdienst am vorletzten Tag → 1. nur Spät oder AZV
    prevMonthCarry = getPrevMonthCarry();
    for (const e of active) {
        if (prevMonthCarry.nightLastDay.has(e.id)) markRecovery(e.id, 0, days, mustAZV, canSpaetOrAZV);
    }
    
    // ========== PHASE 1: URLAUB & FREI WÜNSCHE ==========
    for (let d = 1; d <= days; d++) {
        const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
        const isWE = isWEorHoliday(d, holidays);
        
        for (const e of active) {
            const wish = data.wishes[dk]?.[e.id];
            if (wish === 'Urlaub') {
                plan[`${d}_Urlaub_${e.id}`] = true;
            } else if (wish === 'NEF') {
                // Notarzt: kein Dienst, keine Stunden (siehe NEF_MINUS_HOURS)
                plan[`${d}_NEF_${e.id}`] = true;
            } else if (isAbsence(wish)) {
                // ZU, K, WB, RRTH: kein Dienst, keine Minusstunden
                plan[`${d}_ABW_${e.id}`] = true;
            } else if (wish === 'FREI' && !isWE) {
                plan[`${d}_AZV_${e.id}`] = true;
                stats[e.id].azv++;
            } else if (wish === 'RTH') {
                // Hubschrauber-Dienst: fester Termin, zählt als Arbeitstag mit eigenen Stunden
                plan[`${d}_RTH_${e.id}`] = true;
                stats[e.id].actual += rthHours(data.currentYear, data.currentMonth, d, e.id);
                if (isWE) stats[e.id].weekend++;
            }
        }
    }
    
    // ========== PHASE 2: DAUERREGELN ==========
    for (let d = 1; d <= days; d++) {
        const isWE = isWEorHoliday(d, holidays);
        if (isWE) continue;
        
        const wd = getWeekday(d);
        for (const e of active) {
            const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
            const wish = data.wishes[dk]?.[e.id];
            if (isOffWish(wish) || wish === 'FREI') continue;
            if (hasAnyAssignment(plan, e.id, d)) continue;   // z. B. RTH an einem Dauerregel-freien Tag
            
            const rules = rulesFor(e.id, wd);
            if (rules.length > 0) {
                const onlyFrei = rules.some(r => { const a = ruleAllowed(r); return a.length === 1 && a[0] === 'FREI'; });
                if (onlyFrei) {
                    plan[`${d}_AZV_${e.id}`] = true;
                    stats[e.id].azv++;
                }
            }
        }
    }
    
    // ========== PHASE 3: SCHICHTWÜNSCHE ==========
    for (let d = 1; d <= days; d++) {
        const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
        const isWE = isWEorHoliday(d, holidays);
        
        for (const e of active) {
            const wish = data.wishes[dk]?.[e.id];
            if (!wish || isOffWish(wish) || wish === 'FREI' || wish.startsWith('KEIN')) continue;
            if (hasAnyAssignment(plan, e.id, d)) continue;
            
            if (wish === 'Frueh' && !isWE) {
                // Facharzt bevorzugt auf Platz 1, sonst Platz 2
                const order = e.role === 'FA' ? ['Frueh', 'Frueh2'] : ['Frueh2', 'Frueh'];
                const slot = order.find(sl => !plan[`${d}_${sl}`]);
                if (slot && canWork(e.id, d, slot, plan, mustAZV, canSpaetOrAZV, holidays)) assignShift(plan, stats, e.id, d, slot, holidays);
            } else if (wish === 'Frueh' && isWE && !plan[`${d}_WE_Tag`]) {
                // Wochenende/Feiertag: Früh-Wunsch = Tagdienst (z. B. ICFL aus SP-Expert)
                if (canWork(e.id, d, 'WE_Tag', plan, mustAZV, canSpaetOrAZV, holidays)) assignShift(plan, stats, e.id, d, 'WE_Tag', holidays);
            } else if (wish === 'Spaet' && !isWE && !plan[`${d}_Spaet`]) {
                if (canWork(e.id, d, 'Spaet', plan, mustAZV, canSpaetOrAZV, holidays)) assignShift(plan, stats, e.id, d, 'Spaet', holidays);
            } else if (wish === 'Nacht') {
                const shift = isWE ? 'WE_Nacht' : 'Nacht';
                if (!plan[`${d}_${shift}`] && canWork(e.id, d, shift, plan, mustAZV, canSpaetOrAZV, holidays)) {
                    assignShift(plan, stats, e.id, d, shift, holidays);
                    markRecovery(e.id, d, days, mustAZV, canSpaetOrAZV);
                }
            }
        }
    }
    
    // ========== PHASE 4: NACHT-BLÖCKE ==========
    const nightSeqs = buildNightSequences(days, holidays, plan);
    for (const seq of nightSeqs) {
        let i = 0;
        while (i < seq.days.length) {
            const shift = seq.isWE ? 'WE_Nacht' : 'Nacht';
            if (plan[`${seq.days[i]}_${shift}`]) { i++; continue; }
            
            const maxBlock = Math.min(3, seq.days.length - i);
            let bestEmp = null, bestSize = 0, bestScore = Infinity, bestGap = false;
            
            for (const e of active) {
                if (stats[e.id].night >= nl[e.id].max) continue;
                
                let canDo = 0;
                const tentative = []; // Blocktage vorläufig eintragen, damit z. B. „Tage am Stück“ den ganzen Block sieht
                for (let j = 0; j < maxBlock && stats[e.id].night + canDo < nl[e.id].max; j++) {
                    const d = seq.days[i + j];
                    if (plan[`${d}_${shift}`]) break;
                    if (!canWork(e.id, d, shift, plan, mustAZV, canSpaetOrAZV, holidays)) break;
                    plan[`${d}_${shift}`] = e.id; tentative.push(`${d}_${shift}`);
                    canDo++;
                }
                for (const k of tentative) delete plan[k];
                
                if (canDo >= 2 || (canDo === 1 && !bestEmp)) {
                    const needsMore = stats[e.id].night < nl[e.id].min;
                    const histN = hist[e.id]?.nightsPerMonth ?? 0;
                    // Wochenend-/Feiertagsnächte gleichmäßig verteilen (pro Vollzeitstelle, inkl. Historie)
                    const fte = Math.max(0.1, e.percent / 100);
                    const d0 = seq.days[i];
                    const weLoad = seq.isWE ? (stats[e.id].weekend / fte + (hist[e.id]?.weekendsPerMonth ?? 0) / fte) * 60 : 0;
                    const holLoad = isSpecialDay(data.currentYear, data.currentMonth, d0, holidays) ? ((hist[e.id]?.holidays || 0) + (stats[e.id].hol || 0)) / fte * 300 : 0;
                    // Neuer Block zu kurz nach dem letzten Nachtblock → stark benachteiligen
                    const since = daysSinceNightBlock(plan, e.id, d0);
                    const gapPen = since !== null && since < NIGHT_BLOCK_MIN_GAP ? 3000 : 0;
                    const score = (needsMore ? -1000 : 0) - canDo * 100 + stats[e.id].night * 50 + histN * 30 + weLoad + holLoad + gapPen + Math.random() * 10;
                    // Ein zu dicht folgender Block zählt wie ein um 1 kürzerer Block
                    const eff = canDo - (gapPen ? 1 : 0);
                    const bestEff = bestSize - (bestGap ? 1 : 0);
                    if (!bestEmp || eff > bestEff || (eff === bestEff && score < bestScore)) {
                        bestGap = !!gapPen;
                        bestEmp = e; bestSize = canDo; bestScore = score;
                    }
                }
            }
            
            if (bestEmp && bestSize > 0) {
                for (let j = 0; j < bestSize; j++) assignShift(plan, stats, bestEmp.id, seq.days[i + j], shift, holidays);
                markRecovery(bestEmp.id, seq.days[i + bestSize - 1], days, mustAZV, canSpaetOrAZV);
                i += bestSize;
            } else { i++; }
        }
    }
    
    // ========== PHASE 5: RECOVERY TAGE -> AZV ==========
    for (const e of active) {
        for (const d of mustAZV[e.id]) {
            if (d <= days && !hasAnyAssignment(plan, e.id, d) && !isWEorHoliday(d, holidays)) {
                plan[`${d}_AZV_${e.id}`] = true;
                stats[e.id].azv++;
            }
        }
    }
    
    // ========== PHASE 6: TAGSCHICHTEN ==========
    for (let d = 1; d <= days; d++) {
        const isWE = isWEorHoliday(d, holidays);
        // Knapper Tag: zuerst Früh, Spät und eine noch offene Nacht besetzen –
        // die 2. Person im Frühdienst kommt zuletzt (bleibt bei Personalmangel offen)
        const shifts = isWE ? ['WE_Tag', 'WE_Nacht'] : ['Frueh', 'Spaet', 'Nacht', 'Frueh2'];
        
        for (const shift of shifts) {
            if (plan[`${d}_${shift}`]) continue;
            const night = shift === 'Nacht' || shift === 'WE_Nacht';
            let cands = active.filter(e => (!night || stats[e.id].night < nl[e.id].max) && canWork(e.id, d, shift, plan, mustAZV, canSpaetOrAZV, holidays));
            
            // Mindestens ein Facharzt im Frühdienst
            const fruehHasFA = EARLY_SHIFTS.some(sl => active.find(x => x.id === plan[`${d}_${sl}`])?.role === 'FA');
            if ((shift === 'Frueh' || shift === 'Frueh2') && !fruehHasFA) {
                const fas = cands.filter(e => e.role === 'FA');
                if (fas.length > 0) cands = fas;
            }
            if (cands.length === 0) continue;
            
            cands.sort((a, b) => {
                const sa = stats[a.id], sb = stats[b.id];
                if (shift === 'Spaet') {
                    const aNeed = sa.late < 2 ? 2 - sa.late : 0;
                    const bNeed = sb.late < 2 ? 2 - sb.late : 0;
                    if (aNeed !== bNeed) return bNeed - aNeed;
                }
                let r = (sa.actual / (sa.aim || 1)) - (sb.actual / (sb.aim || 1));
                if (shift === 'WE_Tag') {
                    const fa = Math.max(0.1, a.percent / 100), fb = Math.max(0.1, b.percent / 100);
                    r += ((hist[a.id]?.weekendsPerMonth ?? 0) / fa - (hist[b.id]?.weekendsPerMonth ?? 0) / fb) * 0.05;
                    r += (sa.weekend / fa - sb.weekend / fb) * 0.08;
                    if (isSpecialDay(data.currentYear, data.currentMonth, d, holidays))
                        r += (((hist[a.id]?.holidays || 0) + (sa.hol || 0)) / fa - ((hist[b.id]?.holidays || 0) + (sb.hol || 0)) / fb) * 0.3;
                }
                return r + (Math.random() - 0.5) * 0.1;
            });
            assignShift(plan, stats, cands[0].id, d, shift, holidays);
            if (night) markRecovery(cands[0].id, d, days, mustAZV, canSpaetOrAZV);
        }
    }
    
    // ========== PHASE 8: ALLE ARBEITSTAGE OHNE ZUWEISUNG = AZV ==========
    for (let d = 1; d <= days; d++) {
        const isWE = isWEorHoliday(d, holidays);
        if (isWE) continue;
        for (const e of active) {
            const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
            const wish = data.wishes[dk]?.[e.id];
            if (isOffWish(wish)) continue;
            if (!hasAnyAssignment(plan, e.id, d)) {
                plan[`${d}_AZV_${e.id}`] = true;
                stats[e.id].azv++;
            }
        }
    }
    
    // ========== PHASE 9: KNAPPER TAG → 2. PERSON AUS DEM FRÜHDIENST ABZIEHEN ==========
    // Bleibt Mo–Fr Früh, Spät oder Nacht offen, während Früh mit 2 Personen besetzt ist,
    // übernimmt eine der beiden den offenen Dienst (wenn alle Regeln es erlauben).
    // Im Frühdienst bleibt dabei möglichst der Facharzt.
    for (let d = 1; d <= days; d++) {
        if (isWEorHoliday(d, holidays)) continue;
        for (const s of ['Frueh', 'Spaet', 'Nacht']) {
            if (plan[`${d}_${s}`] || !plan[`${d}_Frueh2`]) continue;
            if (s === 'Frueh') { plan[`${d}_Frueh`] = plan[`${d}_Frueh2`]; delete plan[`${d}_Frueh2`]; continue; }
            const p1 = plan[`${d}_Frueh`], p2 = plan[`${d}_Frueh2`];
            const role = id => active.find(x => x.id === id)?.role;
            const faInEarly = role(p1) === 'FA' || role(p2) === 'FA';
            // Kandidaten: wer geht, wer bleibt (bevorzugt geht die 2. Person)
            for (const [go, stay] of [[p2, p1], [p1, p2]]) {
                if (faInEarly && role(stay) !== 'FA') continue;
                if (s === 'Nacht' && stats[go].night >= nl[go].max) continue;
                // vorläufig aus dem Frühdienst nehmen
                delete plan[`${d}_Frueh`]; delete plan[`${d}_Frueh2`];
                const si = SHIFT_TYPES.Frueh2; stats[go].actual -= si.hours; stats[go].early--;
                if (canWork(go, d, s, plan, mustAZV, canSpaetOrAZV, holidays)) {
                    plan[`${d}_Frueh`] = stay;
                    assignShift(plan, stats, go, d, s, holidays);
                    if (s === 'Nacht') markRecovery(go, d, days, mustAZV, canSpaetOrAZV);
                    break;
                }
                plan[`${d}_Frueh`] = p1; plan[`${d}_Frueh2`] = p2; stats[go].actual += si.hours; stats[go].early++;
            }
        }
    }

    // ========== PHASE 10: AUSNAHMEN FÜR OFFENE DIENSTE ==========
    // Bis zu 12 Tage am Stück bzw. kein freies Wochenende – nur wenn der Dienst sonst offen bliebe
    fillGapsWithExceptions(plan, stats, active, nl, days, holidays, mustAZV, canSpaetOrAZV);

    // ========== SCORE & OPTIMIERUNG (Zickzack-Vermeidung) ==========
    let score = 0;
    for (let d = 1; d <= days; d++) {
        const isWE = isWEorHoliday(d, holidays);
        const required = isWE ? REQUIRED_WEEKEND : REQUIRED_WEEKDAY;
        for (const s of required) { if (!plan[`${d}_${s}`]) score += 1000000; }
        if (!isWE) {
            const hasFA = EARLY_SHIFTS.some(sl => active.find(x => x.id === plan[`${d}_${sl}`])?.role === 'FA');
            if (!hasFA) score += 100000;
        }
    }
    
    // Fairness über 6 Monate (Nächte, Wochenenden pro Vollzeitstelle)
    score += fairnessPenalty(active, stats, hist);

    // Zickzack-Vermeidung
    for (const e of active) {
        const s = stats[e.id];
        if (s.night < nl[e.id].min) score += (nl[e.id].min - s.night) * 500000;
        if (s.night > nl[e.id].max) score += (s.night - nl[e.id].max) * 500000;
        if (s.late < 2) score += (2 - s.late) * 300000;
        score += Math.pow(s.actual - s.aim, 2) * 10;
        
        // Strafpunkte für jeden Wechsel des Schichttyps (Früh <-> Spät)
        let lastShiftType = null;
        let shiftChanges = 0;
        for (let d = 1; d <= days; d++) {
            let currentType = null;
            if (plan[`${d}_Frueh`] === e.id || plan[`${d}_Frueh2`] === e.id || plan[`${d}_WE_Tag`] === e.id) currentType = 'F';
            else if (plan[`${d}_Spaet`] === e.id) currentType = 'S';
            else if (plan[`${d}_Nacht`] === e.id || plan[`${d}_WE_Nacht`] === e.id) currentType = 'N';
            
            if (currentType && lastShiftType && currentType !== lastShiftType) shiftChanges++;
            if (currentType) lastShiftType = currentType;
        }
        score += shiftChanges * 25000; // Hohe Strafe für häufige Schichtwechsel
        // Nachtblöcke zu dicht hintereinander (z. B. N N – F N N N)
        score += nightBlockGapCount(plan, e.id, days) * NIGHT_BLOCK_GAP_PENALTY;
        // Mehr als 6 Tage am Stück / kein freies Wochenende
        score += exceptionPenalty(plan, e.id, days);
    }
    
    return { plan, stats, score };
}
