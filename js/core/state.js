// Anwendungsdaten (data) und aktuelle Auswahl in der Oberfläche
let data = {
    employees: [
        // Beispiel-Team (wird durch gespeicherte Daten ersetzt)
        // (alte Form ohne ID – wird beim Start automatisch umgewandelt)
        { name: 'Facharzt 1', percent: 100, vacation: 30, role: 'FA' },
        { name: 'Facharzt 2', percent: 80, vacation: 30, role: 'FA' },
        { name: 'Facharzt 3', percent: 80, vacation: 30, role: 'FA' },
        { name: 'Facharzt 4', percent: 100, vacation: 30, role: 'FA' },
        { name: 'Assistenzarzt 1', percent: 100, vacation: 30, role: 'AA' },
        { name: 'Assistenzarzt 2', percent: 80, vacation: 30, role: 'AA' }
    ],
    wishes: {},
    permanentRules: [],
    currentYear: new Date().getFullYear(),
    currentMonth: new Date().getMonth() + 1,
    currentPlan: null,
    currentStats: null
};

// Beispiel-Team erkennen: nur Namen wie „Facharzt 1“ / „Assistenzarzt 2“ (oder gar kein Team).
// Ein Beispiel-Team ist nie „echte“ Daten: es wird nicht auf GitHub gespeichert und
// überschreibt nie ein selbst eingegebenes Team.
const EXAMPLE_NAME = /^(Facharzt|Assistenzarzt) \d+$/;
function isExampleTeam(employees) {
    return !employees || !employees.length || employees.every(e => EXAMPLE_NAME.test(String(e.name || '').trim()));
}

let deleteCallback = null;
let selectedWishDays = new Set();
let selectedRuleWeekdays = new Set();
let selectedRuleShifts = new Set();
