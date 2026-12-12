// GitHub-Speicher: Daten im privaten Repository speichern und laden
//
// - Namen werden vor dem Hochladen durch IDs (M1, M2 …) ersetzt und
//   zusätzlich verschlüsselt abgelegt (AES-256, Schlüssel aus dem Passwort).
// - Das Passwort wird nie gespeichert – nur im Arbeitsspeicher, solange die Seite offen ist.
// - Der GitHub-Token wird im Browser gespeichert (localStorage).

const GH_SETTINGS_KEY = 'dienstplaner_github';
const GH_FILE_FORMAT = 'dienstplaner-cloud-2';
const GH_FILE_FORMAT_V1 = 'dienstplaner-cloud-1';
const GH_DEFAULTS = { owner: 'jovanjocovic-maker', repo: 'dienstplan-daten', path: 'daten.json' };

let ghSettings = null;   // { owner, repo, path, token }
let ghKey = null;        // abgeleiteter Schlüssel (nur im Speicher)
let ghSalt = null;
let ghSha = null;        // aktuelle Version der Datei auf GitHub
let ghState = 'off';     // off | locked | syncing | connected | error
let ghLastSync = null;
let ghTimer = null;
let ghNewStorage = false;
let ghSyncedAt = 0;      // savedAt der zuletzt mit GitHub abgeglichenen Daten
let ghLastCheck = 0;

function ghConfigured() { return !!(ghSettings && ghSettings.token); }
function ghRepoId() { return ghSettings ? `${ghSettings.owner}/${ghSettings.repo}` : ''; }

function ghLoadSettings() {
    try { ghSettings = JSON.parse(localStorage.getItem(GH_SETTINGS_KEY)) || null; } catch (e) { ghSettings = null; }
}
function ghSaveSettings() {
    try { localStorage.setItem(GH_SETTINGS_KEY, JSON.stringify(ghSettings)); } catch (e) {}
}

// ---------- GitHub API ----------
function utf8ToBase64(text) { return bytesToBase64(new TextEncoder().encode(text)); }
function base64ToUtf8(b64) { return new TextDecoder().decode(base64ToBytes(b64.replace(/\s/g, ''))); }

function ghUrl() {
    const s = ghSettings;
    return `https://api.github.com/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}/contents/${encodeURIComponent(s.path)}`;
}
function ghHeaders() {
    return { 'Authorization': `Bearer ${ghSettings.token}`, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
}

// Liefert { file, sha } oder { file: null } wenn die Datei noch nicht existiert
async function ghFetchFile() {
    const res = await fetch(ghUrl() + `?t=${Date.now()}`, { headers: ghHeaders(), cache: 'no-store' });
    if (res.status === 404) {
        // Datei fehlt – oder Repository/Token falsch? Repository prüfen.
        const repoRes = await fetch(`https://api.github.com/repos/${encodeURIComponent(ghSettings.owner)}/${encodeURIComponent(ghSettings.repo)}`, { headers: ghHeaders(), cache: 'no-store' });
        if (!repoRes.ok) throw new Error('Repository nicht gefunden oder Token ohne Zugriff');
        return { file: null, sha: null };
    }
    if (res.status === 401) throw new Error('Token ungültig oder abgelaufen');
    if (!res.ok) throw new Error(`GitHub-Fehler ${res.status}`);
    const json = await res.json();
    return { file: JSON.parse(base64ToUtf8(json.content)), sha: json.sha };
}

// Fehler, wenn die Datei auf GitHub inzwischen von einem anderen Gerät geändert wurde
class GhConflictError extends Error {}

async function ghPutFile(fileObj) {
    const body = { message: `Dienstplan gespeichert ${new Date().toLocaleString('de-DE')}`, content: utf8ToBase64(JSON.stringify(fileObj)) };
    if (ghSha) body.sha = ghSha;
    const res = await fetch(ghUrl(), { method: 'PUT', headers: { ...ghHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (res.status === 409 || res.status === 422) {
        // Nicht überschreiben – der Benutzer entscheidet (siehe ghShowConflict)
        throw new GhConflictError('Daten wurden auf einem anderen Gerät geändert');
    }
    if (res.status === 401) throw new Error('Token ungültig oder abgelaufen');
    if (res.status === 403 || res.status === 404) throw new Error('Token hat keine Schreibrechte');
    if (!res.ok) throw new Error(`GitHub-Fehler ${res.status}`);
    const json = await res.json();
    ghSha = json.content.sha;
}

// ---------- Namen verschlüsseln ----------
// Plan, Wünsche und Regeln enthalten nur IDs (P1, P2 …). Die Namen stehen nur in
// der Mitarbeiterliste – und werden dort vor dem Hochladen verschlüsselt.
const PLAN_PERSON_KEY = /^(\d+)_(AZV|Urlaub|ABW|NEF|RTH)_(.+)$/;
const NOT_A_PERSON = new Set(['SAAL']);

// Sicherheitsprüfung: an jeder Personen-Stelle darf nur eine bekannte ID stehen
function ghFindPlainNames(p, idPattern = /^P\d+$/) {
    const known = new Set((p.employees || []).map(e => e.id));
    const ok = x => NOT_A_PERSON.has(x) || (idPattern.test(x) && (known.size === 0 || known.has(x)));
    const bad = [];
    for (const e of p.employees || []) if ('name' in e || 'spName' in e || !idPattern.test(e.id) || !e.nameEnc) bad.push('employee');
    for (const w of Object.values(p.wishes || {})) for (const n of Object.keys(w || {})) if (!ok(n)) bad.push('wish');
    for (const r of p.permanentRules || []) if (!ok(r.employee)) bad.push('rule');
    const checkPlan = plan => {
        for (const [k, v] of Object.entries(plan || {})) {
            const m = k.match(PLAN_PERSON_KEY);
            if (m && !ok(m[3])) bad.push('planKey');
            if (typeof v === 'string' && !ok(v)) bad.push('plan');
        }
    };
    checkPlan(p.currentPlan);
    for (const n of Object.keys(p.currentStats || {})) if (!ok(n)) bad.push('stats');
    for (const o of Object.values(p.rthHours || {})) for (const n of Object.keys(o || {})) if (!ok(n)) bad.push('rth');
    for (const o of Object.values(p.spWishes || {})) for (const n of Object.keys(o || {})) if (!ok(n)) bad.push('sp');
    for (const c of (p.spLastReport?.changes || []).concat(p.spLastReport?.conflicts || [])) if (!ok(c.id)) bad.push('spReport');
    for (const e of Object.values(p.plans || {})) {
        checkPlan(e.plan);
        for (const n of Object.keys(e.stats || {})) if (!ok(n)) bad.push('stats');
    }
    return bad;
}

// Nur das Beispiel-Team im Browser? Dann wird nichts davon hochgeladen –
// GitHub bekommt nur eine leere Hülle (für Passwort-Prüfung), damit Beispieldaten
// nie ein echtes Team überschreiben können.
function ghEmptyPayload() {
    return { employees: [], wishes: {}, permanentRules: [], plans: {}, currentPlan: null, currentStats: null,
             currentYear: data.currentYear, currentMonth: data.currentMonth };
}

async function ghBuildFile() {
    migrateEmployees(); // sicherstellen: überall nur IDs
    let payload;
    if (isExampleTeam(data.employees)) {
        payload = ghEmptyPayload();
    } else {
        const employees = [];
        for (const e of data.employees) {
            const { name, spName, ...rest } = e;
            const out = { ...rest, nameEnc: await encryptText(ghKey, name) };
            if (spName) out.spNameEnc = await encryptText(ghKey, spName);
            employees.push(out);
        }
        payload = { ...data, employees };
    }
    if (ghFindPlainNames(payload).length) {
        throw new Error('Sicherheitsprüfung: Name nicht verschlüsselt – Hochladen abgebrochen');
    }
    return {
        format: GH_FILE_FORMAT,
        salt: ghSalt,
        iterations: CRYPTO_ITERATIONS,
        check: await encryptText(ghKey, CRYPTO_CHECK_TEXT),
        savedAt: data.savedAt || Date.now(),
        data: payload
    };
}

async function ghReadFile(file) {
    if (file.format === GH_FILE_FORMAT_V1) return ghReadFileV1(file);
    const p = file.data || {};
    const employees = [];
    for (const e of p.employees || []) {
        const { nameEnc, spNameEnc, ...rest } = e;
        const out = { ...rest, name: await decryptText(ghKey, nameEnc) };
        if (spNameEnc) out.spName = await decryptText(ghKey, spNameEnc);
        employees.push(out);
    }
    return { ...p, employees, savedAt: file.savedAt };
}

// Älteres Format (v15.8–v16.0): Namen durch M1/X1 ersetzt
async function ghReadFileV1(file) {
    const p = file.data || {};
    const names = new Map();
    const employees = [];
    for (const e of p.employees || []) {
        const { id, nameEnc, ...rest } = e;
        const name = await decryptText(ghKey, nameEnc);
        names.set(id, name);
        employees.push({ ...rest, name });
    }
    for (const o of p.others || []) {
        names.set(o.id, await decryptText(ghKey, o.nameEnc));
    }
    const nm = x => names.get(x) || x;
    const wishes = {};
    for (const [dk, w] of Object.entries(p.wishes || {})) {
        wishes[dk] = {};
        for (const [x, v] of Object.entries(w)) wishes[dk][nm(x)] = v;
    }
    const permanentRules = (p.permanentRules || []).map(r => ({ ...r, employee: nm(r.employee) }));
    const mapPlan = plan => {
        if (!plan) return plan;
        const out = {};
        for (const [k, v] of Object.entries(plan)) {
            const m = k.match(/^(\d+)_(AZV|Urlaub|ABW|NEF|RTH)_(.+)$/);
            const nk = m ? `${m[1]}_${m[2]}_${nm(m[3])}` : k;
            out[nk] = typeof v === 'string' ? nm(v) : v;
        }
        return out;
    };
    const mapStats = st => {
        if (!st) return st;
        const out = {};
        for (const [x, v] of Object.entries(st)) out[nm(x)] = v;
        return out;
    };
    delete p.others;
    let plans;
    if (p.plans) {
        plans = {};
        for (const [mk, e] of Object.entries(p.plans)) plans[mk] = { plan: mapPlan(e.plan), stats: mapStats(e.stats) };
    }
    return { ...p, employees, wishes, permanentRules, plans, currentPlan: mapPlan(p.currentPlan), currentStats: mapStats(p.currentStats), savedAt: file.savedAt };
}

// ---------- Hochladen ----------
async function ghUpload() {
    if (!ghKey) return;
    if (isExampleTeam(data.employees)) {
        // Beispiel-Team wird nicht gespeichert – nichts zu tun
        ghSyncedAt = data.savedAt || 0;
        ghState = 'connected'; renderGitHubStatus();
        return;
    }
    ghState = 'syncing'; renderGitHubStatus();
    try {
        const savedAt = data.savedAt;
        await ghPutFile(await ghBuildFile());
        ghSyncedAt = savedAt;
        ghLastSync = new Date();
        ghState = 'connected';
        ghRememberLock();
    } catch (err) {
        if (err instanceof GhConflictError) { ghShowConflict(); return; }
        ghState = 'error';
        showToast('⚠️ GitHub: ' + err.message, 'error');
    }
    renderGitHubStatus();
}

// ---------- Beim Entsperren: welche Daten gelten? ----------
// Grundsatz: Was im Browser selbst eingegeben wurde, wird nie ohne Nachfrage überschrieben.
let ghPending = null; // { file, sha } während der Auswahl-Dialog offen ist

async function ghRemoteIsExample(file) {
    try { return isExampleTeam((await ghReadFile(file)).employees); } catch (e) { return false; }
}

// Inhalt ohne Anzeige-/Zeitfelder, Schlüssel sortiert – zum Vergleichen
function ghContentKey(d) {
    const { currentYear, currentMonth, currentPlan, currentStats, savedAt, ghLinked, ...rest } = d || {};
    const sortKeys = v => Array.isArray(v) ? v.map(sortKeys)
        : (v && typeof v === 'object') ? Object.keys(v).sort().reduce((o, k) => (v[k] === undefined ? o : (o[k] = sortKeys(v[k]), o)), {})
        : v;
    return JSON.stringify(sortKeys(rest));
}

async function ghKeepLocal(msg) {
    data.ghLinked = ghRepoId();
    saveLocalOnly();
    await ghUpload();
    if (ghState === 'connected' && msg) showToast(msg, 'success');
}

async function ghDecideOnUnlock(file, sha, remote, lock) {
    if (typeof storeCurrentPlan === 'function') storeCurrentPlan();
    const localExample = isExampleTeam(data.employees);
    const remoteExample = isExampleTeam(remote.employees);
    const linked = data.ghLinked === ghRepoId();

    // 1. Auf GitHub nur Beispiel/leer → Browser-Daten bleiben
    if (remoteExample) {
        if (localExample) { data.ghLinked = ghRepoId(); saveLocalOnly(); ghSyncedAt = data.savedAt || 0; ghState = 'connected'; ghRememberLock(); return; }
        return ghKeepLocal('Dein Team aus dem Browser wurde auf GitHub gespeichert');
    }
    // 2. Im Browser nur Beispiel → GitHub laden
    if (localExample) {
        await ghApplyRemote(file, sha);
        return showToast('Daten von GitHub geladen', 'success');
    }
    // 3. Beide gleich → nur verbinden
    if (ghContentKey(remote) === ghContentKey(data)) {
        await ghApplyRemote(file, sha);
        return showToast('Daten von GitHub geladen', 'success');
    }
    if (linked) {
        const localChanged = (data.savedAt || 0) > (lock?.syncedAt || 0);
        const remoteChanged = !lock || lock.sha !== sha;
        if (localChanged && remoteChanged) { ghShowConflict(); return; } // beide geändert → fragen
        if (localChanged) return ghKeepLocal('Neuere Daten aus dem Browser hochgeladen');
        await ghApplyRemote(file, sha);
        return showToast('Daten von GitHub geladen', 'success');
    }
    // 4. Browser noch nie verbunden, beide haben echte, unterschiedliche Daten → fragen
    ghPending = { file, sha };
    ghShowChoice(remote);
}

function ghTeamInfo(d) {
    const emps = d.employees || [];
    const when = d.savedAt ? new Date(d.savedAt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'unbekannt';
    const names = emps.slice(0, 4).map(e => e.name).join(', ') + (emps.length > 4 ? ' …' : '');
    return `${emps.length} Mitarbeiter (${names}) – zuletzt geändert ${when}`;
}

function ghShowChoice(remote) {
    clearTimeout(ghTimer);
    ghState = 'conflict';
    renderGitHubStatus();
    document.getElementById('ghChoiceLocal').textContent = ghTeamInfo(data);
    document.getElementById('ghChoiceRemote').textContent = ghTeamInfo(remote);
    openModal('ghChoiceModal');
}

// Browser-Daten behalten → GitHub wird überschrieben
async function ghChoiceKeepLocal() {
    closeModal('ghChoiceModal');
    if (!ghPending) return;
    ghSha = ghPending.sha; ghPending = null;
    await ghKeepLocal('Dein Team aus dem Browser wurde auf GitHub gespeichert');
}

// GitHub-Daten laden → Browser-Daten werden ersetzt (Kopie bleibt im Browser)
async function ghChoiceLoadRemote() {
    closeModal('ghChoiceModal');
    if (!ghPending) return;
    const { file, sha } = ghPending; ghPending = null;
    try { localStorage.setItem(STORAGE_KEY + '_vor_github', JSON.stringify(data)); } catch (e) {}
    await ghApplyRemote(file, sha);
    showToast('Daten von GitHub geladen', 'success');
}

// ---------- Änderungen von einem anderen Gerät ----------
// Fremde Daten übernehmen (ersetzt die Daten in diesem Browser)
async function ghApplyRemote(file, sha) {
    const remote = await ghReadFile(file);
    if (remote.employees) data.employees = remote.employees;
    data = { ...data, ...remote, plans: remote.plans, ghLinked: ghRepoId() };
    normalizeLoadedPlans();
    saveLocalOnly();
    updateMonthLabel();
    renderAll();
    ghSha = sha;
    ghSyncedAt = data.savedAt || 0;
    ghLastSync = new Date();
    ghState = 'connected';
    ghRememberLock();
    resetUndo();
    renderGitHubStatus();
}

function ghHasUnsyncedChanges() {
    return (data.savedAt || 0) > ghSyncedAt;
}

function ghShowConflict() {
    clearTimeout(ghTimer);
    ghState = 'conflict';
    renderGitHubStatus();
    openModal('ghConflictModal');
}

// Variante 1: Daten des anderen Geräts laden (eigene, nicht hochgeladene Änderungen verwerfen)
async function ghResolveLoadRemote() {
    closeModal('ghConflictModal');
    try {
        const { file, sha } = await ghFetchFile();
        if (file) await ghApplyRemote(file, sha);
        showToast('Daten vom anderen Gerät geladen', 'success');
    } catch (err) { ghState = 'error'; showToast('⚠️ ' + err.message, 'error'); renderGitHubStatus(); }
}

// Variante 2: eigene Daten behalten (Änderungen des anderen Geräts überschreiben)
async function ghResolveKeepMine() {
    closeModal('ghConflictModal');
    try {
        const { sha } = await ghFetchFile();
        ghSha = sha;
        await ghUpload();
        if (ghState === 'connected') showToast('Eigene Daten gespeichert', 'success');
    } catch (err) { ghState = 'error'; showToast('⚠️ ' + err.message, 'error'); renderGitHubStatus(); }
}

// Beim Zurückkehren zur App prüfen, ob ein anderes Gerät etwas geändert hat
async function ghCheckRemote() {
    if (!ghKey || ghState === 'syncing' || ghState === 'conflict') return;
    if (Date.now() - ghLastCheck < 15000) return;
    ghLastCheck = Date.now();
    try {
        const { file, sha } = await ghFetchFile();
        if (!file || sha === ghSha) return;
        if (ghHasUnsyncedChanges()) { ghShowConflict(); return; }
        if (await ghRemoteIsExample(file) && !isExampleTeam(data.employees)) {
            // Auf GitHub nur Beispiel/leer → eigenes Team bleibt und wird gespeichert
            ghSha = sha; await ghUpload(); return;
        }
        await ghApplyRemote(file, sha);
        showToast('Neue Daten vom anderen Gerät geladen', 'success');
    } catch (err) { /* still – beim nächsten Speichern wird erneut geprüft */ }
}

document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ghCheckRemote(); });
window.addEventListener('focus', () => ghCheckRemote());

// Wird von saveData() aufgerufen – kurz warten, damit viele Klicks nur 1x hochladen
function scheduleGitHubSync() {
    if (!ghKey) return;
    clearTimeout(ghTimer);
    ghTimer = setTimeout(ghUpload, 1500);
}

// ---------- Entsperren ----------
function openGitHubUnlock() {
    document.getElementById('ghLaterBtn').style.display = screenLocked ? 'none' : '';
    document.getElementById('ghPassword').value = '';
    document.getElementById('ghPassword2').value = '';
    document.getElementById('ghPassword2Group').style.display = ghNewStorage ? '' : 'none';
    document.getElementById('ghUnlockInfo').textContent = ghNewStorage
        ? 'Noch keine Daten auf GitHub. Lege jetzt ein Passwort fest (zweimal eingeben). Ohne dieses Passwort können die Namen nicht wiederhergestellt werden!'
        : screenLocked
            ? `Automatisch gesperrt nach ${AUTO_LOCK_MINUTES} Minuten ohne Bedienung. Passwort eingeben, um weiterzuarbeiten.`
            : 'Passwort eingeben, um die Daten von GitHub zu laden.';
    openModal('ghUnlockModal');
    setTimeout(() => document.getElementById('ghPassword').focus(), 50);
}

async function unlockGitHub() {
    const pw = document.getElementById('ghPassword').value;
    if (!pw) { showToast('Passwort eingeben!', 'error'); return; }
    const btn = document.getElementById('ghUnlockBtn');
    btn.disabled = true; btn.textContent = '⏳ Bitte warten…';
    try {
        const { file, sha } = await ghFetchFile();
        if (!file) {
            // Erste Einrichtung
            if (!ghNewStorage) { ghNewStorage = true; openGitHubUnlock(); return; }
            if (pw.length < 8) { showToast('Passwort: mindestens 8 Zeichen!', 'error'); return; }
            if (pw !== document.getElementById('ghPassword2').value) { showToast('Passwörter stimmen nicht überein!', 'error'); return; }
            ghSalt = newSalt();
            data.ghLinked = ghRepoId();
            saveLocalOnly();
            ghKey = await deriveKey(pw, ghSalt);
            ghSha = null;
            if (!data.savedAt) data.savedAt = Date.now();
            await ghPutFile(await ghBuildFile());
            ghSyncedAt = data.savedAt;
            ghRememberLock();
            ghNewStorage = false;
            ghLastSync = new Date();
            ghState = 'connected';
            closeModal('ghUnlockModal');
            unlockScreen();
            showToast('GitHub-Speicher eingerichtet!', 'success');
        } else {
            if (file.format !== GH_FILE_FORMAT && file.format !== GH_FILE_FORMAT_V1) throw new Error('Unbekanntes Dateiformat');
            const key = await deriveKey(pw, file.salt, file.iterations || CRYPTO_ITERATIONS);
            try {
                if ((await decryptText(key, file.check)) !== CRYPTO_CHECK_TEXT) throw new Error();
            } catch (e) { showToast('Falsches Passwort!', 'error'); return; }
            const lock = ghReadLock();
            ghKey = key; ghSalt = file.salt; ghSha = sha;
            const remote = await ghReadFile(file);
            closeModal('ghUnlockModal');
            unlockScreen();
            lastActivity = Date.now();
            await ghDecideOnUnlock(file, sha, remote, lock);
        }
    } catch (err) {
        // Kein Internet: Passwort mit dem gespeicherten Prüfwert prüfen und offline weiterarbeiten
        const offline = err instanceof TypeError ? await ghUnlockOffline(pw) : false;
        if (offline === true) {
            closeModal('ghUnlockModal');
            unlockScreen();
            lastActivity = Date.now();
            ghState = 'error';
            showToast('Offline entsperrt – Änderungen werden gespeichert, sobald GitHub erreichbar ist', 'error');
        } else if (offline === 'wrong') {
            showToast('Falsches Passwort!', 'error');
        } else {
            ghState = 'error';
            showToast('⚠️ ' + err.message, 'error');
        }
    } finally {
        btn.disabled = false; btn.textContent = '🔓 Entsperren';
        renderGitHubStatus();
    }
}

function lockGitHub() {
    lockScreen(false);
}

// ---------- Sperren (manuell oder automatisch nach Inaktivität) ----------
let screenLocked = false;
let lastActivity = Date.now();

async function lockScreen(auto) {
    if (!ghConfigured() || screenLocked) return;
    // Noch nicht hochgeladene Änderungen zuerst speichern
    if (ghKey && ghHasUnsyncedChanges()) { clearTimeout(ghTimer); try { await ghUpload(); } catch (e) {} }
    ghKey = null;
    ghState = 'locked';
    screenLocked = true;
    document.body.classList.add('app-locked');
    renderGitHubStatus();
    openGitHubUnlock();
    if (!auto) showToast('Gesperrt', 'success');
}

function unlockScreen() {
    screenLocked = false;
    document.body.classList.remove('app-locked');
}

['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'wheel'].forEach(ev =>
    document.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true }));

function checkAutoLock() {
    if (ghKey && !screenLocked && Date.now() - lastActivity > AUTO_LOCK_MINUTES * 60000) lockScreen(true);
}
setInterval(checkAutoLock, 30000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkAutoLock(); });

// ---------- Einstellungen ----------
function connectGitHub() {
    const token = document.getElementById('ghToken').value.trim();
    const repo = document.getElementById('ghRepo').value.trim() || GH_DEFAULTS.repo;
    const owner = document.getElementById('ghOwner').value.trim() || GH_DEFAULTS.owner;
    if (!token) { showToast('Token eingeben!', 'error'); return; }
    ghSettings = { owner, repo, path: GH_DEFAULTS.path, token };
    ghSaveSettings();
    ghState = 'locked';
    ghNewStorage = false;
    renderGitHubStatus();
    openGitHubUnlock();
}

function removeGitHubToken() {
    askConfirm('Token entfernen?', 'GitHub-Token von diesem Gerät entfernen? (Daten auf GitHub bleiben erhalten)', 'Entfernen', () => {
        try { localStorage.removeItem(GH_SETTINGS_KEY); } catch (e) {}
        ghSettings = null; ghKey = null; ghSha = null; ghState = 'off';
        renderGitHubStatus();
        showToast('Token entfernt', 'success');
    });
}

// ---------- Start ----------
function initGitHub() {
    ghLoadSettings();
    ghState = ghConfigured() ? 'locked' : 'off';
    if (ghConfigured()) {
        // Mit GitHub-Speicher startet die App gesperrt (Daten erst nach Passwort sichtbar)
        screenLocked = true;
        document.body.classList.add('app-locked');
    }
    renderGitHubStatus();
    if (ghConfigured()) openGitHubUnlock();
}

// ---------- Passwortprüfung ohne Internet ----------
// Gespeichert wird nur ein verschlüsselter Prüfwert (kein Passwort, keine Namen).
const GH_LOCK_KEY = 'dienstplaner_github_lock';

async function ghRememberLock() {
    if (!ghKey || !ghSalt) return;
    try {
        localStorage.setItem(GH_LOCK_KEY, JSON.stringify({
            salt: ghSalt, iterations: CRYPTO_ITERATIONS, check: await encryptText(ghKey, CRYPTO_CHECK_TEXT), sha: ghSha, syncedAt: ghSyncedAt
        }));
    } catch (e) {}
}

function ghReadLock() {
    try { return JSON.parse(localStorage.getItem(GH_LOCK_KEY)) || null; } catch (e) { return null; }
}

async function ghUnlockOffline(pw) {
    const lock = ghReadLock();
    if (!lock) return false;
    const key = await deriveKey(pw, lock.salt, lock.iterations || CRYPTO_ITERATIONS);
    try { if ((await decryptText(key, lock.check)) !== CRYPTO_CHECK_TEXT) return 'wrong'; } catch (e) { return 'wrong'; }
    ghKey = key; ghSalt = lock.salt; ghSha = lock.sha || null;
    return true;
}

// Gerät abmelden: Token und Daten in diesem Browser löschen (Daten auf GitHub bleiben)
function ghLogoutDevice() {
    askConfirm('Dieses Gerät abmelden?', 'Token und alle Dienstplan-Daten in diesem Browser werden gelöscht. Die Daten auf GitHub bleiben erhalten und können mit Token und Passwort wieder geladen werden.', 'Abmelden', () => {
        try {
            for (const k of Object.keys(localStorage)) if (k.startsWith('dienstplaner')) localStorage.removeItem(k);
        } catch (e) {}
        location.reload();
    });
}

// ---------- Anzeige ----------
function renderGitHubStatus() {
    const bar = document.getElementById('ghBar');
    const card = document.getElementById('ghCard');
    if (!bar || !card) return;
    const time = ghLastSync ? ghLastSync.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
    const repo = ghSettings ? `${ghSettings.owner}/${ghSettings.repo}` : '';
    let barHtml = '', cardHtml = '';

    if (ghState === 'off') {
        cardHtml = `<div class="info-box">Daten verschlüsselt in einem <b>privaten</b> GitHub-Repository speichern. Namen sind ohne Passwort nicht lesbar.</div>
            <div class="form-group"><label class="form-label">GitHub-Token</label><input type="password" class="form-input" id="ghToken" placeholder="github_pat_…" autocomplete="off"></div>
            <div class="form-row">
                <div class="form-group"><label class="form-label">Konto</label><input type="text" class="form-input" id="ghOwner" value="${GH_DEFAULTS.owner}"></div>
                <div class="form-group"><label class="form-label">Repository</label><input type="text" class="form-input" id="ghRepo" value="${GH_DEFAULTS.repo}"></div>
            </div>
            <button class="btn btn-primary" onclick="connectGitHub()">☁️ Verbinden</button>`;
    } else if (ghState === 'locked') {
        barHtml = `<button class="df-warn" onclick="openGitHubUnlock()">🔒 Entsperren</button>`;
        cardHtml = `<div class="info-box">Verbunden mit <b>${repo}</b>, aber gesperrt. Passwort eingeben, um Daten zu laden und zu speichern.</div>
            <button class="btn btn-primary" onclick="openGitHubUnlock()">🔓 Entsperren</button>
            <button class="btn btn-secondary" style="width:100%;margin-top:10px" onclick="removeGitHubToken()">🗑️ Token von diesem Gerät entfernen</button>`;
    } else {
        const icon = ghState === 'syncing' ? '⏳' : ghState === 'error' ? '⚠️' : '☁️';
        const text = ghState === 'syncing' ? 'Speichere…' : ghState === 'error' ? 'Fehler' : `✓${time ? ' · ' + time : ''}`;
        barHtml = ghState === 'conflict'
            ? (ghPending
                ? `<button class="df-warn" onclick="openModal('ghChoiceModal')">⚠️ Welche Daten sollen gelten?</button>`
                : `<button class="df-warn" onclick="openModal('ghConflictModal')">⚠️ Anderes Gerät hat geändert</button>`)
            : ghState === 'error'
            ? `<button class="df-warn" onclick="ghUpload()">⚠️ GitHub: erneut speichern</button>`
            : `<span class="df-ok">${icon} GitHub ${text}</span>`;
        cardHtml = `<div class="info-box">Verbunden mit <b>${repo}</b>. Jede Änderung wird automatisch verschlüsselt gespeichert${time ? ' (zuletzt ' + time + ')' : ''}.</div>
            <div class="btn-grid" style="display:flex; gap:10px;">
                <button class="btn btn-secondary" style="flex:1;" onclick="ghUpload()">☁️ Jetzt speichern</button>
                <button class="btn btn-secondary" style="flex:1;" onclick="lockGitHub()">🔒 Sperren</button>
            </div>
            <button class="btn btn-secondary" style="width:100%;margin-top:10px" onclick="removeGitHubToken()">🗑️ Token von diesem Gerät entfernen</button>`;
    }
    bar.innerHTML = barHtml;
    card.innerHTML = cardHtml;
}
