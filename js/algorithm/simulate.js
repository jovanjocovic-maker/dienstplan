// Eine Simulation des Plans: Phasen 0–8 + Bewertung
function simulate() {
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    const holidays = getHolidays(data.currentYear);
    const plan = {};
    const stats = {};
    const active = data.employees.filter(e => e.percent > 0);
    if (active.length === 0) return null;
    
    // Statistik initialisieren
    for (const e of active) {
        let target = 0;
        for (let d = 1; d <= days; d++) {
            const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
            const wish = data.wishes[dk]?.[e.name];
            if (!isWEorHoliday(d, holidays) && wish !== 'Urlaub' && wish !== 'FREI') {
                target += 8 * (e.percent / 100);
            }
        }
        stats[e.name] = { target, actual: 0, early: 0, late: 0, night: 0, weekend: 0, azv: 0 };
    }
    
    const mustAZV = {};
    const canSpaetOrAZV = {};
    for (const e of active) {
        mustAZV[e.name] = new Set();
        canSpaetOrAZV[e.name] = new Set();
    }
    
    // ========== PHASE 0: SAAL-NÄCHTE ==========
    for (let d = 1; d <= days; d++) {
        const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
        if (data.saalNights[dk]) {
            const shift = isWEorHoliday(d, holidays) ? 'WE_Nacht' : 'Nacht';
            plan[`${d}_${shift}`] = 'SAAL';
        }
    }
    
    // ========== PHASE 1: URLAUB & FREI WÜNSCHE ==========
    for (let d = 1; d <= days; d++) {
        const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
        const isWE = isWEorHoliday(d, holidays);
        
        for (const e of active) {
            const wish = data.wishes[dk]?.[e.name];
            if (wish === 'Urlaub') {
                plan[`${d}_Urlaub_${e.name}`] = true;
            } else if (wish === 'FREI' && !isWE) {
                plan[`${d}_AZV_${e.name}`] = true;
                stats[e.name].azv++;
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
            const wish = data.wishes[dk]?.[e.name];
            if (wish === 'Urlaub' || wish === 'FREI') continue;
            if (plan[`${d}_AZV_${e.name}`]) continue;
            
            const rules = data.permanentRules.filter(r => r.employee === e.name && r.weekdays.includes(wd));
            if (rules.length > 0) {
                const onlyFrei = rules.every(r => r.allowedShifts.length === 1 && r.allowedShifts[0] === 'FREI');
                if (onlyFrei) {
                    plan[`${d}_AZV_${e.name}`] = true;
                    stats[e.name].azv++;
                }
            }
        }
    }
    
    // ========== PHASE 3: SCHICHTWÜNSCHE ==========
    for (let d = 1; d <= days; d++) {
        const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
        const isWE = isWEorHoliday(d, holidays);
        
        for (const e of active) {
            const wish = data.wishes[dk]?.[e.name];
            if (!wish || wish === 'Urlaub' || wish === 'FREI' || wish.startsWith('KEIN')) continue;
            if (hasAnyAssignment(plan, e.name, d)) continue;
            
            if (wish === 'Frueh' && !isWE && !plan[`${d}_Frueh`]) {
                if (canWork(e.name, d, 'Frueh', plan, mustAZV, canSpaetOrAZV, holidays)) assignShift(plan, stats, e.name, d, 'Frueh', holidays);
            } else if (wish === 'Spaet' && !isWE && !plan[`${d}_Spaet`]) {
                if (canWork(e.name, d, 'Spaet', plan, mustAZV, canSpaetOrAZV, holidays)) assignShift(plan, stats, e.name, d, 'Spaet', holidays);
            } else if (wish === 'Nacht') {
                const shift = isWE ? 'WE_Nacht' : 'Nacht';
                if (!plan[`${d}_${shift}`] && canWork(e.name, d, shift, plan, mustAZV, canSpaetOrAZV, holidays)) {
                    assignShift(plan, stats, e.name, d, shift, holidays);
                    markRecovery(e.name, d, days, mustAZV, canSpaetOrAZV);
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
            let bestEmp = null, bestSize = 0, bestScore = Infinity;
            
            for (const e of active) {
                if (stats[e.name].night >= 5) continue;
                
                let canDo = 0;
                for (let j = 0; j < maxBlock && stats[e.name].night + canDo < 5; j++) {
                    const d = seq.days[i + j];
                    if (plan[`${d}_${shift}`]) break;
                    if (!canWork(e.name, d, shift, plan, mustAZV, canSpaetOrAZV, holidays)) break;
                    canDo++;
                }
                
                if (canDo >= 2 || (canDo === 1 && !bestEmp)) {
                    const needsMore = stats[e.name].night < 2;
                    const score = (needsMore ? -1000 : 0) - canDo * 100 + stats[e.name].night * 50 + Math.random() * 10;
                    if (canDo > bestSize || (canDo === bestSize && score < bestScore)) {
                        bestEmp = e; bestSize = canDo; bestScore = score;
                    }
                }
            }
            
            if (bestEmp && bestSize > 0) {
                for (let j = 0; j < bestSize; j++) assignShift(plan, stats, bestEmp.name, seq.days[i + j], shift, holidays);
                markRecovery(bestEmp.name, seq.days[i + bestSize - 1], days, mustAZV, canSpaetOrAZV);
                i += bestSize;
            } else { i++; }
        }
    }
    
    // ========== PHASE 5: RECOVERY TAGE -> AZV ==========
    for (const e of active) {
        for (const d of mustAZV[e.name]) {
            if (d <= days && !hasAnyAssignment(plan, e.name, d) && !isWEorHoliday(d, holidays)) {
                plan[`${d}_AZV_${e.name}`] = true;
                stats[e.name].azv++;
            }
        }
    }
    
    // ========== PHASE 6: TAGSCHICHTEN ==========
    for (let d = 1; d <= days; d++) {
        const isWE = isWEorHoliday(d, holidays);
        const shifts = isWE ? ['WE_Tag'] : ['Frueh', 'Spaet'];
        
        for (const shift of shifts) {
            if (plan[`${d}_${shift}`]) continue;
            let cands = active.filter(e => canWork(e.name, d, shift, plan, mustAZV, canSpaetOrAZV, holidays));
            
            if (shift === 'Frueh') {
                const fas = cands.filter(e => e.role === 'FA');
                if (fas.length > 0) cands = fas;
            }
            if (cands.length === 0) continue;
            
            cands.sort((a, b) => {
                const sa = stats[a.name], sb = stats[b.name];
                if (shift === 'Spaet') {
                    const aNeed = sa.late < 2 ? 2 - sa.late : 0;
                    const bNeed = sb.late < 2 ? 2 - sb.late : 0;
                    if (aNeed !== bNeed) return bNeed - aNeed;
                }
                return (sa.actual / (sa.target || 1)) - (sb.actual / (sb.target || 1)) + (Math.random() - 0.5) * 0.1;
            });
            assignShift(plan, stats, cands[0].name, d, shift, holidays);
        }
    }
    
    // ========== PHASE 7: RECOVERY TAG 2 -> Spät oder AZV ==========
    for (const e of active) {
        for (const d of canSpaetOrAZV[e.name]) {
            if (d <= days && !hasAnyAssignment(plan, e.name, d) && !isWEorHoliday(d, holidays)) {
                if (stats[e.name].late < 2 && !plan[`${d}_Spaet`]) {
                    assignShift(plan, stats, e.name, d, 'Spaet', holidays);
                } else {
                    plan[`${d}_AZV_${e.name}`] = true;
                    stats[e.name].azv++;
                }
            }
        }
    }
    
    // ========== PHASE 8: ALLE ARBEITSTAGE OHNE ZUWEISUNG = AZV ==========
    for (let d = 1; d <= days; d++) {
        const isWE = isWEorHoliday(d, holidays);
        if (isWE) continue;
        for (const e of active) {
            const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
            const wish = data.wishes[dk]?.[e.name];
            if (wish === 'Urlaub') continue;
            if (!hasAnyAssignment(plan, e.name, d)) {
                plan[`${d}_AZV_${e.name}`] = true;
                stats[e.name].azv++;
            }
        }
    }
    
    // ========== SCORE & OPTIMIERUNG (Zickzack-Vermeidung) ==========
    let score = 0;
    for (let d = 1; d <= days; d++) {
        const isWE = isWEorHoliday(d, holidays);
        const required = isWE ? ['WE_Tag', 'WE_Nacht'] : ['Frueh', 'Spaet', 'Nacht'];
        for (const s of required) { if (!plan[`${d}_${s}`]) score += 1000000; }
        if (!isWE && plan[`${d}_Frueh`]) {
            const emp = data.employees.find(x => x.name === plan[`${d}_Frueh`]);
            if (!emp || emp.role !== 'FA') score += 100000;
        }
    }
    
    // Zickzack-Vermeidung
    for (const e of active) {
        const s = stats[e.name];
        if (s.night < 2) score += (2 - s.night) * 500000;
        if (s.night > 5) score += (s.night - 5) * 500000;
        if (s.late < 2) score += (2 - s.late) * 300000;
        score += Math.pow(s.actual - s.target, 2) * 10;
        
        // Strafpunkte für jeden Wechsel des Schichttyps (Früh <-> Spät)
        let lastShiftType = null;
        let shiftChanges = 0;
        for (let d = 1; d <= days; d++) {
            let currentType = null;
            if (plan[`${d}_Frueh`] === e.name || plan[`${d}_WE_Tag`] === e.name) currentType = 'F';
            else if (plan[`${d}_Spaet`] === e.name) currentType = 'S';
            else if (plan[`${d}_Nacht`] === e.name || plan[`${d}_WE_Nacht`] === e.name) currentType = 'N';
            
            if (currentType && lastShiftType && currentType !== lastShiftType) shiftChanges++;
            if (currentType) lastShiftType = currentType;
        }
        score += shiftChanges * 25000; // Hohe Strafe für häufige Schichtwechsel
    }
    
    return { plan, stats, score };
}
