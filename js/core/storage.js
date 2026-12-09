// Speichern im Browser (localStorage) + Backup/Wiederherstellung (JSON)
//
// WICHTIG: Der Schlüssel 'dienstplaner_v15' darf NICHT geändert werden,
// sonst findet eine neue Version die gespeicherten Daten nicht mehr.
const STORAGE_KEY = 'dienstplaner_v15';
let storageWarned = false;

// ---------- Rückgängig ----------
// Vor jeder inhaltlichen Änderung wird der vorherige Stand gemerkt (max. 30 Schritte,
// nur in dieser Sitzung). Monatswechsel zählen nicht als Änderung.
const UNDO_MAX = 30;
let undoStack = [];
let lastSnapshot = null;

function contentSnapshot() {
    const { currentYear, currentMonth, currentPlan, currentStats, savedAt, ghLinked, ...rest } = data;
    return JSON.stringify(rest);
}

function resetUndo() {
    undoStack = [];
    lastSnapshot = contentSnapshot();
    updateUndoButton();
}

function updateUndoButton() {
    const b = document.getElementById('undoBtn');
    if (!b) return;
    b.disabled = undoStack.length === 0;
    b.style.opacity = undoStack.length ? '' : 0.4;
    b.title = undoStack.length ? `Rückgängig (${undoStack.length})` : 'Nichts rückgängig zu machen';
}

function undo() {
    if (!undoStack.length) { showToast('Nichts rückgängig zu machen'); return; }
    if (typeof generatingMonth !== 'undefined' && generatingMonth) return;
    const prev = JSON.parse(undoStack.pop());
    const view = { currentYear: data.currentYear, currentMonth: data.currentMonth };
    data = { ...prev, ...view, savedAt: data.savedAt, ghLinked: data.ghLinked };
    loadCurrentPlan();
    lastSnapshot = contentSnapshot();
    saveData(true);
    updateMonthLabel(); renderAll();
    if (typeof renderWishes === 'function' && document.getElementById('page-wishes')?.classList.contains('active')) renderWishes();
    if (typeof renderRules === 'function' && document.getElementById('page-rules')?.classList.contains('active')) renderRules();
    showToast('↩️ Rückgängig gemacht', 'success');
}

function saveData(fromUndo = false) {
    if (typeof storeCurrentPlan === 'function') storeCurrentPlan();
    if (!fromUndo && lastSnapshot !== null) {
        const snap = contentSnapshot();
        if (snap !== lastSnapshot) {
            undoStack.push(lastSnapshot);
            if (undoStack.length > UNDO_MAX) undoStack.shift();
            lastSnapshot = snap;
        }
    }
    updateUndoButton();
    data.savedAt = Date.now();
    saveLocalOnly();
    if (typeof scheduleGitHubSync === 'function') scheduleGitHubSync();
}

// Nur in den Browser schreiben (ohne GitHub)
function saveLocalOnly() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (err) {
        // z. B. privater Modus in Safari oder Speicher voll
        if (!storageWarned) {
            showBanner('⚠️ Dieser Browser kann die Daten nicht speichern (z. B. privater Modus oder Speicher voll). Änderungen gehen beim Schließen verloren – bitte GitHub-Speicher verwenden oder „Backup herunterladen“.');
            storageWarned = true;
        }
    }
}

function loadData() {
    let saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (err) { return null; }
    if (!saved) return null;
    try {
        return JSON.parse(saved);
    } catch (err) {
        // Beschädigte Daten nicht einfach verwerfen: Kopie behalten
        const copyKey = `${STORAGE_KEY}_defekt_${new Date().toISOString().slice(0, 19)}`;
        try { localStorage.setItem(copyKey, saved); } catch (e) {}
        setTimeout(() => showBanner(`⚠️ Die im Browser gespeicherten Daten waren beschädigt. Eine Kopie wurde unter „${copyKey}“ aufbewahrt. Mit GitHub-Speicher werden die Daten nach dem Entsperren wiederhergestellt.`), 0);
        return null;
    }
}

// Browser bitten, die Daten dauerhaft zu behalten (Safari/Chrome löschen sonst evtl. nach längerer Nichtnutzung)
function requestPersistentStorage() {
    if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(() => {});
    }
}

// ========== BACKUP / RESTORE ==========
function exportBackup() {
    const dataStr = JSON.stringify(data);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Dienstplan_Backup_${data.currentYear}.json`;
    a.click();
    showToast('Backup heruntergeladen!', 'success');
}

function importBackup(e) {
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const imported = JSON.parse(e.target.result);
            data = {...data, ...imported, plans: imported.plans};
            normalizeLoadedPlans();
            saveData();
            renderAll();
            showToast('Backup erfolgreich geladen!', 'success');
        } catch(err) {
            showToast('Fehler beim Laden der Datei!', 'error');
        }
    };
    reader.readAsText(file);
    e.target.value = ''; // Eingabefeld zurücksetzen
}
