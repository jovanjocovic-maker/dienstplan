// Konfiguracija: tipovi smena, meseci, dani
// ========== KONFIGURATION ==========
const SHIFT_TYPES = {
    'Frueh': { hours: 8, type: 'F', label: 'F', requiresFa: true },
    'Spaet': { hours: 8, type: 'S', label: 'S' },
    'Nacht': { hours: 10, type: 'N', label: 'N' },
    'WE_Tag': { hours: 12, type: 'F', label: 'WT', isWeekend: true },
    'WE_Nacht': { hours: 12, type: 'N', label: 'WN', isWeekend: true }
};

const MONTHS = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const DAYS = ['Mo','Di','Mi','Do','Fr','Sa','So'];
