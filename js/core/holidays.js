// Gesetzliche Feiertage im Freistaat Sachsen
// Grundlage: § 1 SächsSFG (Gesetz über Sonn- und Feiertage im Freistaat Sachsen)
//
// Bewusst NICHT enthalten:
//  - Fronleichnam: in Sachsen nur in einzelnen Gemeinden (Landkreis Bautzen) Feiertag
//  - Hl. Drei Könige, Allerheiligen, Mariä Himmelfahrt: keine Feiertage in Sachsen
//  - Ostersonntag, Pfingstsonntag: in Sachsen keine gesetzlichen Feiertage (sind ohnehin Sonntage)

// Ostersonntag (Gaußsche Osterformel, gregorianischer Kalender)
function getEasterSunday(year) {
    const a = year % 19, b = Math.floor(year / 100), c = year % 100;
    const d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(year, month - 1, day);
}

// Buß- und Bettag: letzter Mittwoch VOR dem 23. November (also 16.–22. November)
function getBussUndBettag(year) {
    const nov23 = new Date(year, 10, 23);
    const daysBack = ((nov23.getDay() - 3 + 7) % 7) || 7; // 3 = Mittwoch
    return new Date(year, 10, 23 - daysBack);
}

function getHolidaysForYear(year) {
    const h = new Map();
    const fmt = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const add = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };

    // Feste Feiertage
    h.set(`${year}-01-01`, 'Neujahr');
    h.set(`${year}-05-01`, 'Tag der Arbeit');
    h.set(`${year}-10-03`, 'Tag der Deutschen Einheit');
    h.set(`${year}-10-31`, 'Reformationstag');
    h.set(`${year}-12-25`, '1. Weihnachtstag');
    h.set(`${year}-12-26`, '2. Weihnachtstag');

    // Bewegliche Feiertage (abhängig von Ostern)
    const easter = getEasterSunday(year);
    h.set(fmt(add(easter, -2)), 'Karfreitag');
    h.set(fmt(add(easter, 1)), 'Ostermontag');
    h.set(fmt(add(easter, 39)), 'Christi Himmelfahrt');
    h.set(fmt(add(easter, 50)), 'Pfingstmontag');

    // Buß- und Bettag (nur Sachsen)
    h.set(fmt(getBussUndBettag(year)), 'Buß- und Bettag');

    return h;
}

function getHolidays(year) {
    const holidays = new Map();
    // Vorjahr, aktuelles und nächstes Jahr zusammenführen (sicherer Wechsel Dezember/Januar)
    for (const y of [year - 1, year, year + 1]) {
        for (const [k, v] of getHolidaysForYear(y)) holidays.set(k, v);
    }
    return holidays;
}
