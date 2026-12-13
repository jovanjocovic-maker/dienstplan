// RTH (Rettungshubschrauber) – Dienstbeginn 6:30, zählt 8 h (Mo–Fr).
// Am Wochenende/Feiertag zählen die Stunden nicht (0 h).
// Stunden können pro Tag manuell überschrieben werden.
// (Sonnenzeiten unten werden nur noch zur Information genutzt.)
const RTH_START = '06:30';
const RTH_HOURS_WORKDAY = 8;

const RTH_LAT = 51.3397;   // Leipzig
const RTH_LON = 12.3731;
const RTH_EARLIEST_START = 7 * 60; // 7:00 Uhr (Minuten)

// Zeitverschiebung Europe/Berlin (Minuten) an einem Datum (Sommer-/Winterzeit)
function berlinOffsetMinutes(y, m, d) {
    try {
        const s = new Date(Date.UTC(y, m - 1, d, 12)).toLocaleString('en-US', { timeZone: 'Europe/Berlin', timeZoneName: 'shortOffset' });
        const mt = s.match(/GMT([+-]\d+)(?::(\d+))?/);
        if (mt) return parseInt(mt[1]) * 60 + (mt[2] ? Math.sign(parseInt(mt[1])) * parseInt(mt[2]) : 0);
    } catch (e) {}
    // Ersatz: EU-Regel (letzter Sonntag März/Oktober)
    const lastSunday = month => { const t = new Date(Date.UTC(y, month, 0)); return t.getUTCDate() - t.getUTCDay(); };
    const md = m * 100 + d;
    return (md > 300 + lastSunday(3) - 1 && md < 1000 + lastSunday(10)) ? 120 : 60;
}

// Sonnenauf- und -untergang (NOAA-Näherung, ±1–2 Minuten), Ortszeit in Minuten
function sunTimes(y, m, d, lat = RTH_LAT, lon = RTH_LON) {
    const rad = Math.PI / 180;
    const start = Date.UTC(y, 0, 1);
    const N = Math.round((Date.UTC(y, m - 1, d) - start) / 86400000) + 1;
    const g = 2 * Math.PI / (((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? 366 : 365) * (N - 1);
    const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const ha = Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl)) / rad;
    const off = berlinOffsetMinutes(y, m, d);
    return { sunrise: 720 - 4 * (lon + ha) - eqtime + off, sunset: 720 - 4 * (lon - ha) - eqtime + off };
}

function fmtClock(min) {
    const r = Math.round(min);
    return `${String(Math.floor(r / 60)).padStart(2, '0')}:${String(r % 60).padStart(2, '0')}`;
}

// Berechnete RTH-Zeiten für einen Tag
function rthComputed(y, m, d) {
    const dt = new Date(y, m - 1, d);
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const we = dt.getDay() === 0 || dt.getDay() === 6 || getHolidays(y).has(iso);
    return { start: RTH_START, end: fmtClock(6.5 * 60 + RTH_HOURS_WORKDAY * 60), hours: we ? 0 : RTH_HOURS_WORKDAY, weekend: we };
}

// Stunden für einen RTH-Dienst (manuell überschrieben oder berechnet)
function rthHours(y, m, d, id) {
    const o = data.rthHours && data.rthHours[`${y}-${m}-${d}`];
    if (o && o[id] !== undefined) return o[id];
    return rthComputed(y, m, d).hours;
}

function setRthHours(y, m, d, id, hours) {
    if (!data.rthHours) data.rthHours = {};
    const k = `${y}-${m}-${d}`;
    if (hours === null) {
        if (data.rthHours[k]) { delete data.rthHours[k][id]; if (!Object.keys(data.rthHours[k]).length) delete data.rthHours[k]; }
    } else {
        if (!data.rthHours[k]) data.rthHours[k] = {};
        data.rthHours[k][id] = hours;
    }
}
