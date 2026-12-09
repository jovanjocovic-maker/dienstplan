// Anwendungsdaten (data) und aktuelle Auswahl in der Oberfläche
let data = {
    employees: [
        { name: 'Hagen', percent: 100, vacation: 30, role: 'FA' },
        { name: 'Karl', percent: 80, vacation: 30, role: 'FA' },
        { name: 'Birgit', percent: 80, vacation: 30, role: 'FA' },
        { name: 'Jovan', percent: 100, vacation: 30, role: 'FA' },
        { name: 'Constantin', percent: 100, vacation: 30, role: 'AA' },
        { name: 'Katja', percent: 80, vacation: 30, role: 'AA' }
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
