// Anwendungsdaten (data) und aktuelle Auswahl in der Oberfläche
let data = {
    employees: [
        // Beispiel-Team (wird durch gespeicherte Daten ersetzt)
        { name: 'Facharzt 1', kuerzel: 'FA1', percent: 100, vacation: 30, role: 'FA' },
        { name: 'Facharzt 2', kuerzel: 'FA2', percent: 80, vacation: 30, role: 'FA' },
        { name: 'Facharzt 3', kuerzel: 'FA3', percent: 80, vacation: 30, role: 'FA' },
        { name: 'Facharzt 4', kuerzel: 'FA4', percent: 100, vacation: 30, role: 'FA' },
        { name: 'Assistenzarzt 1', kuerzel: 'AA1', percent: 100, vacation: 30, role: 'AA' },
        { name: 'Assistenzarzt 2', kuerzel: 'AA2', percent: 80, vacation: 30, role: 'AA' }
    ],
    wishes: {},
    saalNights: {},
    permanentRules: [],
    currentYear: new Date().getFullYear(),
    currentMonth: new Date().getMonth() + 1,
    currentPlan: null,
    currentStats: null
};

let deleteCallback = null;
let selectedWishDays = new Set();
let selectedSaalDays = new Set();
let selectedRuleWeekdays = new Set();
let selectedRuleShifts = new Set();
