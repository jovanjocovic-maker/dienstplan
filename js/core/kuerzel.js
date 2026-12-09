// Kürzel (Abkürzung) für Mitarbeiter
// Im Plan, in der Statistik und im Excel-Export wird nur das Kürzel angezeigt.

const KUERZEL_PATTERN = /^[A-ZÄÖÜ0-9]{1,4}$/;

// Kürzel zu einem Namen (Fallback: Name selbst)
function kz(name) {
    const e = data.employees.find(x => x.name === name);
    return (e && e.kuerzel) || name;
}

function normalizeKuerzel(s) {
    return String(s || '').trim().toUpperCase().replace(/\s+/g, '');
}

// Vorschlag aus dem Namen: erste 2 Buchstaben, sonst erster+letzter, sonst mit Zahl
function suggestKuerzel(name, taken) {
    const clean = String(name || '').toUpperCase().replace(/[^A-ZÄÖÜ]/g, '');
    if (!clean) return '';
    const candidates = [clean.slice(0, 2), clean[0] + clean[clean.length - 1], clean.slice(0, 3)];
    for (const c of candidates) if (c && !taken.has(c)) return c;
    for (let i = 2; i < 100; i++) { const c = clean.slice(0, 2) + i; if (!taken.has(c)) return c; }
    return clean.slice(0, 2);
}

function kuerzelTaken(exceptName) {
    return new Set(data.employees.filter(e => e.name !== exceptName && e.kuerzel).map(e => e.kuerzel));
}

// Prüfung; gibt Fehlermeldung oder '' zurück
function validateKuerzel(k, exceptName) {
    if (!k) return 'Kürzel fehlt!';
    if (!KUERZEL_PATTERN.test(k)) return 'Kürzel: 1–4 Zeichen (A–Z, 0–9)!';
    if (kuerzelTaken(exceptName).has(k)) return 'Kürzel existiert bereits!';
    return '';
}

// Ältere Daten ohne Kürzel: automatisch ergänzen
function ensureKuerzel() {
    let changed = false;
    for (const e of data.employees) {
        if (!e.kuerzel) { e.kuerzel = suggestKuerzel(e.name, kuerzelTaken(e.name)); changed = true; }
    }
    return changed;
}
