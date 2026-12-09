// Datendatei: Alle Daten automatisch in eine JSON-Datei speichern
// (z. B. im persönlichen Ordner auf dem Netzlaufwerk der Klinik).
//
// - Funktioniert in Microsoft Edge und Google Chrome (File System Access API).
// - Die Datei wird einmal ausgewählt bzw. angelegt; danach wird jede Änderung
//   automatisch hineingeschrieben.
// - Der Browser merkt sich die Datei. Nach einem Neustart genügt ein Klick auf
//   „Weiter mit …“, um die Verbindung wiederherzustellen (Sicherheitsregel des Browsers).
// - localStorage bleibt als Zwischenspeicher erhalten.

const DATAFILE_DB = 'dienstplaner_datei';
const DATAFILE_STORE = 'handles';

let dataFileHandle = null;      // verbundene Datei
let dataFileStoredHandle = null; // gemerkte Datei (noch ohne Erlaubnis)
let dataFileState = 'none';      // none | connected | needs-permission | unsupported | error
let dataFileLastSave = null;
let dataFileWriteTimer = null;

function dataFileSupported() {
    return typeof window.showSaveFilePicker === 'function' && typeof window.showOpenFilePicker === 'function';
}

// ---------- Datei-Handle im Browser merken (IndexedDB) ----------
function idbOpen() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DATAFILE_DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(DATAFILE_STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}
async function idbSet(key, value) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(DATAFILE_STORE, 'readwrite');
        tx.objectStore(DATAFILE_STORE).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}
async function idbGet(key) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(DATAFILE_STORE, 'readonly');
        const req = tx.objectStore(DATAFILE_STORE).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}
async function idbDelete(key) {
    const db = await idbOpen();
    return new Promise((resolve) => {
        const tx = db.transaction(DATAFILE_STORE, 'readwrite');
        tx.objectStore(DATAFILE_STORE).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
    });
}

// ---------- Lesen / Schreiben ----------
async function readDataFile(handle) {
    const file = await handle.getFile();
    const text = await file.text();
    return text.trim() ? JSON.parse(text) : null;
}

async function writeDataFile() {
    if (!dataFileHandle) return;
    try {
        const w = await dataFileHandle.createWritable();
        await w.write(JSON.stringify(data, null, 1));
        await w.close();
        dataFileLastSave = new Date();
        dataFileState = 'connected';
    } catch (err) {
        dataFileState = 'error';
        showToast('⚠️ Datendatei konnte nicht gespeichert werden!', 'error');
    }
    renderDataFileStatus();
}

// Wird von saveData() aufgerufen – kurz warten, damit viele Klicks nur 1x schreiben
function scheduleDataFileWrite() {
    if (!dataFileHandle) return;
    clearTimeout(dataFileWriteTimer);
    dataFileWriteTimer = setTimeout(writeDataFile, 400);
}

// Geladene Daten übernehmen (gleiche Logik wie beim Start)
function applyLoadedData(loaded) {
    if (!loaded) return;
    if (loaded.employees) data.employees = loaded.employees;
    data = { ...data, ...loaded, plans: loaded.plans };
    normalizeLoadedPlans();
    saveLocalOnly();
    updateMonthLabel();
    renderAll();
}

async function connectHandle(handle, { preferFile }) {
    dataFileHandle = handle;
    dataFileStoredHandle = handle;
    await idbSet('datafile', handle);
    let fileData = null;
    try { fileData = await readDataFile(handle); } catch (err) { fileData = null; }

    // Wer ist neuer? (savedAt wird bei jedem Speichern gesetzt)
    const fileTime = fileData?.savedAt || 0;
    const localTime = data.savedAt || 0;
    if (fileData && (preferFile || fileTime >= localTime)) {
        applyLoadedData(fileData);
        showToast(`Daten aus „${handle.name}“ geladen`, 'success');
    } else {
        await writeDataFile();
        showToast(`Gespeichert in „${handle.name}“`, 'success');
    }
    dataFileState = 'connected';
    renderDataFileStatus();
}

// ---------- Aktionen (Buttons) ----------
async function createDataFile() {
    try {
        const handle = await window.showSaveFilePicker({
            suggestedName: 'Dienstplan_Daten.json',
            types: [{ description: 'Dienstplan-Daten', accept: { 'application/json': ['.json'] } }]
        });
        dataFileHandle = handle;
        await writeDataFile();
        await idbSet('datafile', handle);
        dataFileStoredHandle = handle;
        showToast(`Datendatei angelegt: ${handle.name}`, 'success');
        renderDataFileStatus();
    } catch (err) { if (err.name !== 'AbortError') showToast('Datei konnte nicht angelegt werden!', 'error'); }
}

async function openDataFile() {
    try {
        const [handle] = await window.showOpenFilePicker({
            types: [{ description: 'Dienstplan-Daten', accept: { 'application/json': ['.json'] } }]
        });
        if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') {
            showToast('Keine Schreiberlaubnis für die Datei!', 'error'); return;
        }
        await connectHandle(handle, { preferFile: true });
    } catch (err) { if (err.name !== 'AbortError') showToast('Datei konnte nicht geöffnet werden!', 'error'); }
}

async function reconnectDataFile() {
    const handle = dataFileStoredHandle;
    if (!handle) return;
    try {
        if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') {
            showToast('Zugriff auf die Datei nicht erlaubt', 'error'); return;
        }
        await connectHandle(handle, { preferFile: false });
    } catch (err) {
        showToast('Datei nicht gefunden – bitte neu auswählen', 'error');
        dataFileStoredHandle = null; dataFileState = 'none';
        await idbDelete('datafile');
        renderDataFileStatus();
    }
}

async function disconnectDataFile() {
    dataFileHandle = null; dataFileStoredHandle = null; dataFileState = 'none';
    await idbDelete('datafile');
    renderDataFileStatus();
    showToast('Datendatei getrennt', 'success');
}

// ---------- Start ----------
async function initDataFile() {
    if (!dataFileSupported()) { dataFileState = 'unsupported'; renderDataFileStatus(); return; }
    try {
        const handle = await idbGet('datafile');
        if (handle) {
            dataFileStoredHandle = handle;
            const perm = await handle.queryPermission({ mode: 'readwrite' });
            if (perm === 'granted') await connectHandle(handle, { preferFile: false });
            else dataFileState = 'needs-permission';
        }
    } catch (err) { dataFileState = 'none'; }
    renderDataFileStatus();
}

// ---------- Anzeige ----------
function renderDataFileStatus() {
    const bar = document.getElementById('dataFileBar');
    const card = document.getElementById('dataFileCard');
    if (!bar || !card) return;
    const name = (dataFileHandle || dataFileStoredHandle)?.name || '';
    const time = dataFileLastSave ? dataFileLastSave.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';

    let barHtml = '', cardHtml = '';
    if (dataFileState === 'unsupported') {
        barHtml = '';
        cardHtml = `<div class="info-box">Automatisches Speichern in eine Datei geht nur in <b>Microsoft Edge</b> oder <b>Google Chrome</b>. Hier bitte regelmäßig „Backup herunterladen“ nutzen.</div>`;
    } else if (dataFileState === 'connected') {
        barHtml = `<span class="df-ok">💾 ${name} ✓${time ? ' · ' + time : ''}</span>`;
        cardHtml = `<div class="info-box">Verbunden mit <b>${name}</b>. Jede Änderung wird automatisch gespeichert${time ? ' (zuletzt ' + time + ')' : ''}.</div>
            <div class="btn-grid" style="display:flex; gap:10px;">
                <button class="btn btn-secondary" style="flex:1;" onclick="openDataFile()">📂 Andere Datei öffnen</button>
                <button class="btn btn-secondary" style="flex:1;" onclick="disconnectDataFile()">⛔ Trennen</button>
            </div>`;
    } else if (dataFileState === 'needs-permission') {
        barHtml = `<button class="df-warn" onclick="reconnectDataFile()">💾 Weiter mit ${name}</button>`;
        cardHtml = `<div class="info-box">Zuletzt verwendet: <b>${name}</b>. Der Browser fragt nach jedem Neustart einmal nach Erlaubnis.</div>
            <button class="btn btn-primary" onclick="reconnectDataFile()">💾 Weiter mit ${name}</button>
            <div class="btn-grid" style="display:flex; gap:10px; margin-top:10px;">
                <button class="btn btn-secondary" style="flex:1;" onclick="openDataFile()">📂 Andere Datei öffnen</button>
                <button class="btn btn-secondary" style="flex:1;" onclick="disconnectDataFile()">⛔ Vergessen</button>
            </div>`;
    } else {
        barHtml = `<button class="df-warn" onclick="showPage('employees', document.querySelectorAll('.tab')[1])">⚠️ Nur im Browser gespeichert</button>`;
        cardHtml = `<div class="info-box">Lege einmalig eine Datendatei an, z. B. in deinem persönlichen Ordner auf dem Netzlaufwerk. Danach wird jede Änderung automatisch dort gespeichert – auch wenn der Browser-Verlauf gelöscht wird.</div>
            <div class="btn-grid" style="display:flex; gap:10px;">
                <button class="btn btn-primary" style="flex:1;" onclick="createDataFile()">➕ Neue Datendatei</button>
                <button class="btn btn-secondary" style="flex:1;" onclick="openDataFile()">📂 Vorhandene öffnen</button>
            </div>`;
    }
    // Wenn GitHub-Speicher eingerichtet ist, zeigt der Kopfbereich dessen Status
    if (typeof ghConfigured === 'function' && ghConfigured()) barHtml = '';
    bar.innerHTML = barHtml;
    card.innerHTML = cardHtml;
}
