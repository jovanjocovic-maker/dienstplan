// Ponovno racunanje statistike
function recalcStats() {
    if (!data.currentPlan) return;
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    const holidays = getHolidays(data.currentYear);
    const stats = {};
    const active = data.employees.filter(e => e.percent > 0);
    
    for (const e of data.employees) {
        let target = 0;
        if (e.percent > 0) {
            for (let d = 1; d <= days; d++) {
                const dk = `${data.currentYear}-${data.currentMonth}-${d}`;
                const wish = data.wishes[dk]?.[e.name];
                if (!isWEorHoliday(d, holidays) && wish !== 'Urlaub' && wish !== 'FREI') target += 8 * (e.percent / 100);
            }
        }
        stats[e.name] = { target, actual: 0, early: 0, late: 0, night: 0, weekend: 0, azv: 0 };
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
        for (const e of active) if (data.currentPlan[`${d}_AZV_${e.name}`]) stats[e.name].azv++;
    }
    data.currentStats = stats;
}
