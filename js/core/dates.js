// Hilfsfunktionen für Datumsangaben
function getDaysInMonth(y, m) { return new Date(y, m, 0).getDate(); }
function isWEorHoliday(d, holidays) {
    const dt = new Date(data.currentYear, data.currentMonth - 1, d);
    const iso = `${data.currentYear}-${String(data.currentMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    return dt.getDay() === 0 || dt.getDay() === 6 || holidays.has(iso);
}
function getWeekday(d) {
    const dt = new Date(data.currentYear, data.currentMonth - 1, d);
    return dt.getDay() === 0 ? 6 : dt.getDay() - 1; // 0=Mo, 6=So
}
