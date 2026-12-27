// Konfiguration: Schichttypen, Monate, Wochentage
// ========== KONFIGURATION ==========
const SHIFT_TYPES = {
    'Frueh': { hours: 8, type: 'F', label: 'F', requiresFa: true },
    'Frueh2': { hours: 8, type: 'F', label: 'F' },              // 2. Person im Frühdienst (Mo–Fr)
    'Spaet': { hours: 8, type: 'S', label: 'S' },
    'Nacht': { hours: 8, type: 'N', label: 'N' },
    'WE_Tag': { hours: 12, type: 'F', label: 'WT', isWeekend: true },
    'WE_Nacht': { hours: 12, type: 'N', label: 'WN', isWeekend: true }
};

// Besetzung pro Tag: Mo–Fr 2× Früh (mind. 1 Facharzt), 1× Spät, 1× Nacht; WE/Feiertag je 1× Tag und Nacht
const REQUIRED_WEEKDAY = ['Frueh', 'Frueh2', 'Spaet', 'Nacht'];
const REQUIRED_WEEKEND = ['WE_Tag', 'WE_Nacht'];
const EARLY_SHIFTS = ['Frueh', 'Frueh2'];

// Höchstens so viele Arbeitstage am Stück (danach mindestens 1 freier Tag) – Normalfall.
// Gilt nur für den Algorithmus; manuelle Änderungen werden nur mit einem Hinweis versehen.
const MAX_CONSECUTIVE_WORKDAYS = 6;
// Ausnahme: nur wenn ein Dienst sonst offen bliebe, sind so viele Arbeitstage am Stück erlaubt
const MAX_CONSECUTIVE_WORKDAYS_FALLBACK = 12;

// TV-Ärzte/St. Georg (Arbeitsfassung, Stand 2022):
// § 8 Abs. 2 – innerhalb von zwei Wochen zwei freie Tage (hier: in jedem 14-Tage-Zeitraum, auch in der Ausnahme)
const MIN_FREE_DAYS_IN_14 = 2;
// § 8 Abs. 3 – mind. ein freies Wochenende pro Monat (Fr 23:30 – Mo 7:00)
const MIN_FREE_WEEKENDS = 1;
// § 7 Abs. 5 – höchstens 4 Zwölf-Stunden-Schichten in Folge und 8 in zwei Wochen
const MAX_LONG_SHIFTS_IN_ROW = 4;
const MAX_LONG_SHIFTS_IN_14 = 8;
// § 3 ArbZG – im Schnitt höchstens 48 h pro Woche (Ausgleich innerhalb von 24 Wochen)
const MAX_AVG_WEEK_HOURS = 48;
// Bewertung im Algorithmus (kleiner als ein offener Dienst = 1.000.000)
const LONG_RUN_PENALTY = 150000;         // pro Tag über MAX_CONSECUTIVE_WORKDAYS
const NO_FREE_WEEKEND_PENALTY = 800000;

// Höchstens so viele Nachtdienste pro Person und Monat – gilt für alle, unabhängig vom Stellenanteil
const MAX_NIGHTS_PER_MONTH = 5;

// Höchstens so viele Nachtdienste am Stück (Algorithmus)
const MAX_NIGHTS_IN_ROW = 3;

// Automatisch sperren nach so vielen Minuten ohne Bedienung (nur mit GitHub-Speicher)
const AUTO_LOCK_MINUTES = 15;

const MONTHS = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const DAYS = ['Mo','Di','Mi','Do','Fr','Sa','So'];

// Zwischen zwei Nachtblöcken sollen mindestens so viele Tage liegen (weiche Regel:
// der Algorithmus vermeidet kürzere Abstände, nimmt sie aber in Kauf, wenn sonst ein Dienst offen bliebe)
const NIGHT_BLOCK_MIN_GAP = 4;
const NIGHT_BLOCK_GAP_PENALTY = 200000;

// Programmversion (wird oben in der Kopfzeile angezeigt)
const APP_VERSION = '16.38';

// Abwesenheiten (z. B. aus SP-Expert): an diesem Tag kein Dienst,
// der Tag zählt nicht zum Soll (keine Minusstunden) – wie Urlaub,
// aber ohne Abzug vom Urlaubsanspruch. RRTH = Redundanz-RTH (frei, 0 h).
const ABSENCE_WISHES = { ZU: 'Zusatzurlaub', K: 'Krank', WB: 'Weiterbildung', RRTH: 'RRTH (Redundanz-RTH)' };
function isAbsence(w) { return w === 'Urlaub' || (typeof w === 'string' && Object.prototype.hasOwnProperty.call(ABSENCE_WISHES, w)); }

// NEF (Notarzt, 16:00 Vortag bis 16:00, in SP-Expert am End-Tag): an diesem Tag kein Dienst,
// am Vortag Mo–Fr höchstens Frühdienst, am Wochenende/Feiertag gar kein Dienst.
// NEF ist keine Arbeitszeit. NEF_MINUS_HOURS = true: der Tag bleibt im Soll (wie „NEF (FZA)“
// in SP-Expert → Minusstunden). false: Tag zählt nicht zum Soll (neutral).
const NEF_MINUS_HOURS = true;
// Wunsch, an dem der Mitarbeiter gar keinen Dienst bekommt
function isOffWish(w) { return isAbsence(w) || w === 'NEF'; }

// Deutsche Bezeichnungen für interne Schlüssel (die Schlüssel selbst bleiben gleich,
// damit gespeicherte Daten weiter funktionieren)
const LABELS = {
    Frueh: 'Früh', Spaet: 'Spät', Nacht: 'Nacht',
    WE_Tag: 'WE-Tagdienst', WE_Nacht: 'WE-Nachtdienst',
    AZV: 'AZV', FREI: 'Frei (AZV)', Urlaub: 'Urlaub', RTH: 'RTH (Hubschrauber)', NEF: 'NEF (Notarzt)', ...ABSENCE_WISHES,
    KEIN_Frueh: 'Kein Früh', KEIN_Spaet: 'Kein Spät', KEIN_Nacht: 'Kein Nacht', KEIN_WE: 'Kein Wochenende'
};
// Kurzform für den kleinen Wunsch-Kalender
const LABELS_SHORT = {
    Frueh: 'Früh', Spaet: 'Spät', Nacht: 'Nacht', FREI: 'Frei', Urlaub: 'Url.', RTH: 'RTH', ZU: 'ZU', K: 'K', WB: 'WB', RRTH: 'RRTH', NEF: 'NEF',
    KEIN_Frueh: '¬Früh', KEIN_Spaet: '¬Spät', KEIN_Nacht: '¬Nacht', KEIN_WE: '¬WE'
};
function label(key) { return LABELS[key] || key; }
function labelShort(key) { return LABELS_SHORT[key] || String(key).substring(0, 4); }
