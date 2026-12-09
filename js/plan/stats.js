// Statistik neu berechnen

// Statistik für alle gespeicherten Monate ab mk neu berechnen
// (z. B. nach Änderung von Prozent/Rolle ab einem Monat)
function recalcStatsFrom(mk) {
    storeCurrentPlan();
    const y0 = data.currentYear, m0 = data.currentMonth;
    for (const pmk of Object.keys(data.plans || {}).sort()) {
        if (pmk < mk || isMonthLocked(pmk)) continue;
        const [y, m] = pmk.split('-').map(Number);
        data.currentYear = y; data.currentMonth = m;
        loadCurrentPlan();
        recalcStats();
        storeCurrentPlan();
    }
    data.currentYear = y0; data.currentMonth = m0;
    loadCurrentPlan();
}

function recalcStats() {
    if (!data.currentPlan) return;
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    const holidays = getHolidays(data.currentYear);
    const stats = {};
    const monthEmps = monthEmployees();
    const active = monthEmps.filter(e => e.percent > 0);
    
    for (const e of monthEmps) {
        let target = 0;
        if (e.percent > 0) {
            for (let d = 1; d <= days; d++) {
                const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
                const wish = data.wishes[dk]?.[e.id];
                if (!isWEorHoliday(d, holidays) && wish !== 'Urlaub' && wish !== 'FREI') target += 8 * (e.percent / 100);
            }
        }
        stats[e.id] = { target, actual: 0, early: 0, late: 0, night: 0, weekend: 0, azv: 0 };
    }
    
    for (let d = 1; d <= days; d++) {
        const isWE = isWEorHoliday(d, holidays);
        for (const [sid, si] of Object.entries(SHIFT_TYPES)) {
            const emp = data.currentPlan[`${d}_${sid}`];
            if (emp && emp !== 'SAAL' && stats[emp]) {
                stats[emp].actual += si.hours;
                if (si.isWeekend || isWE) stats[emp].weekend++;
                if (si.type === 'F') stats[emp].early++;
                if (si.type === 'S') stats[emp].late++;
                if (si.type === 'N') stats[emp].night++;
            }
        }
        for (const e of active) if (data.currentPlan[`${d}_AZV_${e.id}`]) stats[e.id].azv++;
        for (const e of monthEmps) if (data.currentPlan[`${d}_RTH_${e.id}`] && stats[e.id]) {
            stats[e.id].actual += rthHours(data.currentYear, data.currentMonth, d, e.id);
            stats[e.id].rth = (stats[e.id].rth || 0) + 1;
            if (isWE) stats[e.id].weekend++;
        }
    }
    data.currentStats = stats;
}
