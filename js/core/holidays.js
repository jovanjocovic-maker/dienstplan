// Praznici (Feiertage)
// ========== FEIERTAGE (Obuhvata celu godinu + prelaze) ==========
function getHolidaysForYear(year) {
    const h = new Map();
    const fmt = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const add = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
    
    // Feste Feiertage
    h.set(`${year}-01-01`, 'Neujahr');
    h.set(`${year}-01-06`, 'Hl. Drei Könige');
    h.set(`${year}-05-01`, 'Tag der Arbeit');
    h.set(`${year}-10-03`, 'Tag der Einheit');
    h.set(`${year}-11-01`, 'Allerheiligen');
    h.set(`${year}-12-25`, '1. Weihnachtstag');
    h.set(`${year}-12-26`, '2. Weihnachtstag');
    
    // Ostern (Gauss)
    const a=year%19, b=Math.floor(year/100), c=year%100, d=Math.floor(b/4), e=b%4;
    const f=Math.floor((b+8)/25), g=Math.floor((b-f+1)/3), hh=(19*a+b-d-g+15)%30;
    const i=Math.floor(c/4), k=c%4, l=(32+2*e+2*i-hh-k)%7, m=Math.floor((a+11*hh+22*l)/451);
    const mo=Math.floor((hh+l-7*m+114)/31), dy=((hh+l-7*m+114)%31)+1;
    const easter = new Date(year, mo-1, dy);
    
    h.set(fmt(add(easter,-2)), 'Karfreitag');
    h.set(fmt(easter), 'Ostersonntag');
    h.set(fmt(add(easter,1)), 'Ostermontag');
    h.set(fmt(add(easter,39)), 'Christi Himmelfahrt');
    h.set(fmt(add(easter,49)), 'Pfingstsonntag');
    h.set(fmt(add(easter,50)), 'Pfingstmontag');
    h.set(fmt(add(easter,60)), 'Fronleichnam');
    
    // Buß- und Bettag
    const nov23 = new Date(year, 10, 23);
    const bbt = new Date(nov23);
    bbt.setDate(23 - ((nov23.getDay() + 4) % 7));
    h.set(fmt(bbt), 'Buß- und Bettag');
    
    return h;
}

function getHolidays(year) {
    const holidays = new Map();
    // Spajamo prethodnu, trenutnu i sledeću godinu zbog sigurnog prelaza decembar/januar
    const hPrev = getHolidaysForYear(year - 1);
    const hCurr = getHolidaysForYear(year);
    const hNext = getHolidaysForYear(year + 1);
    
    for (const [k, v] of hPrev) holidays.set(k, v);
    for (const [k, v] of hCurr) holidays.set(k, v);
    for (const [k, v] of hNext) holidays.set(k, v);
    
    return holidays;
}
