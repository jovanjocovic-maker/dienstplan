// GitHub-Speicher: Daten im privaten Repository speichern und laden
//
// - Namen werden vor dem Hochladen durch IDs (M1, M2 …) ersetzt und
//   zusätzlich verschlüsselt abgelegt (AES-256, Schlüssel aus dem Passwort).
// - Das Passwort wird nie gespeichert – nur im Arbeitsspeicher, solange die Seite offen ist.
// - Der GitHub-Token wird im Browser gespeichert (localStorage).

const GH_SETTINGS_KEY = 'dienstplaner_github';
const GH_FILE_FORMAT = 'dienstplaner-cloud-1';
const GH_DEFAULTS = { owner: 'jovanjocovic-maker', repo: 'dienstplan-daten', path: 'daten.json' };

let ghSettings = null;   // { owner, repo, path, token }
let ghKey = null;        // abgeleiteter Schlüssel (nur im Speicher)
let ghSalt = null;
let ghSha = null;        // aktuelle Version der Datei auf GitHub
let ghState = 'off';     // off | locked | syncing | connected | error
let ghLastSync = null;
let ghTimer = null;
let ghNewStorage = false;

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

async function ghPutFile(fileObj, retry = true) {
    const body = { message: `Dienstplan gespeichert ${new Date().toLocaleString('de-DE')}`, content: utf8ToBase64(JSON.stringify(fileObj)) };
    if (ghSha) body.sha = ghSha;
    const res = await fetch(ghUrl(), { method: 'PUT', headers: { ...ghHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if ((res.status === 409 || res.status === 422) && retry) {
        // Version auf GitHub hat sich geändert – aktuelle Version holen und erneut speichern
        const cur = await ghFetchFile();
        ghSha = cur.sha;
        return ghPutFile(fileObj, false);
    }
    if (res.status === 401) throw new Error('Token ungültig oder abgelaufen');
    if (res.status === 403 || res.status === 404) throw new Error('Token hat keine Schreibrechte');
    if (!res.ok) throw new Error(`GitHub-Fehler ${res.status}`);
    const json = await res.json();
    ghSha = json.content.sha;
}

// ---------- Namen ersetzen (Pseudonymisierung) ----------
// Alle Namen, die irgendwo in den Daten vorkommen (auch von gelöschten Mitarbeitern)
const PLAN_PERSON_KEY = /^(\d+)_(AZV|Urlaub)_(.+)$/;
const NOT_A_PERSON = new Set(['SAAL']);

function ghCollectNames() {
    const all = new Set();
    const add = n => { if (typeof n === 'string' && n && !NOT_A_PERSON.has(n)) all.add(n); };
    for (const e of data.employees || []) add(e.name);
    for (const w of Object.values(data.wishes || {})) for (const n of Object.keys(w || {})) add(n);
    for (const r of data.permanentRules || []) add(r.employee);
    const addPlan = plan => {
        for (const [k, v] of Object.entries(plan || {})) {
            const m = k.match(PLAN_PERSON_KEY);
            if (m) add(m[3]);
            if (typeof v === 'string') add(v);
        }
    };
    addPlan(data.currentPlan);
    for (const n of Object.keys(data.currentStats || {})) add(n);
    for (const e of Object.values(data.plans || {})) {
        addPlan(e.plan);
        for (const n of Object.keys(e.stats || {})) add(n);
    }
    return all;
}

function ghFindPlainNames(p) {
    const ok = x => /^[MX]\d+$/.test(x) || NOT_A_PERSON.has(x);
    const bad = [];
    for (const e of p.employees || []) if ('name' in e || !ok(e.id)) bad.push('employee');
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
    for (const e of Object.values(p.plans || {})) {
        checkPlan(e.plan);
        for (const n of Object.keys(e.stats || {})) if (!ok(n)) bad.push('stats');
    }
    return bad;
}

async function ghBuildFile() {
    // IDs: M1, M2 … = aktuelles Team; X1, X2 … = Namen, die nur noch in alten Daten stehen
    const ids = new Map();
    data.employees.forEach((e, i) => ids.set(e.name, 'M' + (i + 1)));
    const others = [];
    for (const n of ghCollectNames()) {
        if (ids.has(n)) continue;
        const x = 'X' + (others.length + 1);
        ids.set(n, x);
        others.push({ id: x, nameEnc: await encryptText(ghKey, n) });
    }
    const id = n => ids.get(n) || n;

    const employees = [];
    for (const e of data.employees) {
        const { name, ...rest } = e;
        employees.push({ ...rest, id: id(name), nameEnc: await encryptText(ghKey, name) });
    }
    const wishes = {};
    for (const [dk, w] of Object.entries(data.wishes || {})) {
        wishes[dk] = {};
        for (const [n, v] of Object.entries(w)) wishes[dk][id(n)] = v;
    }
    const permanentRules = (data.permanentRules || []).map(r => ({ ...r, employee: id(r.employee) }));
    const mapPlan = plan => {
        if (!plan) return plan;
        const out = {};
        for (const [k, v] of Object.entries(plan)) {
            const m = k.match(/^(\d+)_(AZV|Urlaub)_(.+)$/);
            const nk = m ? `${m[1]}_${m[2]}_${id(m[3])}` : k;
            out[nk] = typeof v === 'string' ? id(v) : v;
        }
        return out;
    };
    const mapStats = st => {
        if (!st) return st;
        const out = {};
        for (const [n, v] of Object.entries(st)) out[id(n)] = v;
        return out;
    };
    const plans = {};
    for (const [mk, e] of Object.entries(data.plans || {})) plans[mk] = { plan: mapPlan(e.plan), stats: mapStats(e.stats) };
    const payload = { ...data, employees, others, wishes, permanentRules, plans, currentPlan: mapPlan(data.currentPlan), currentStats: mapStats(data.currentStats) };

    // Sicherheitsprüfung: an jeder Stelle, an der eine Person steht, darf nur eine ID (M1, X1 …) stehen
    const bad = ghFindPlainNames(payload);
    if (bad.length) throw new Error('Sicherheitsprüfung: Name nicht verschlüsselt – Hochladen abgebrochen');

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
            const m = k.match(/^(\d+)_(AZV|Urlaub)_(.+)$/);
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
    ghState = 'syncing'; renderGitHubStatus();
    try {
        await ghPutFile(await ghBuildFile());
        ghLastSync = new Date();
        ghState = 'connected';
    } catch (err) {
        ghState = 'error';
        showToast('⚠️ GitHub: ' + err.message, 'error');
    }
    renderGitHubStatus();
}

// Wird von saveData() aufgerufen – kurz warten, damit viele Klicks nur 1x hochladen
function scheduleGitHubSync() {
    if (!ghKey) return;
    clearTimeout(ghTimer);
    ghTimer = setTimeout(ghUpload, 1500);
}

// ---------- Entsperren ----------
function openGitHubUnlock() {
    document.getElementById('ghPassword').value = '';
    document.getElementById('ghPassword2').value = '';
    document.getElementById('ghPassword2Group').style.display = ghNewStorage ? '' : 'none';
    document.getElementById('ghUnlockInfo').textContent = ghNewStorage
        ? 'Noch keine Daten auf GitHub. Lege jetzt ein Passwort fest (zweimal eingeben). Ohne dieses Passwort können die Namen nicht wiederhergestellt werden!'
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
            ghNewStorage = false;
            ghLastSync = new Date();
            ghState = 'connected';
            closeModal('ghUnlockModal');
            showToast('GitHub-Speicher eingerichtet!', 'success');
        } else {
            if (file.format !== GH_FILE_FORMAT) throw new Error('Unbekanntes Dateiformat');
            const key = await deriveKey(pw, file.salt, file.iterations || CRYPTO_ITERATIONS);
            try {
                if ((await decryptText(key, file.check)) !== CRYPTO_CHECK_TEXT) throw new Error();
            } catch (e) { showToast('Falsches Passwort!', 'error'); return; }
            ghKey = key; ghSalt = file.salt; ghSha = sha;
            const remote = await ghReadFile(file);
            closeModal('ghUnlockModal');
            // Browser-Daten gelten nur als „neuer“, wenn sie schon einmal mit diesem
            // Repository verbunden waren – sonst würden z. B. Beispieldaten die echten überschreiben.
            const linked = data.ghLinked === ghRepoId();
            if (!linked || (remote.savedAt || 0) >= (data.savedAt || 0)) {
                if (remote.employees) data.employees = remote.employees;
                data = { ...data, ...remote, plans: remote.plans, ghLinked: ghRepoId() };
                normalizeLoadedPlans();
                saveLocalOnly();
                updateMonthLabel();
                renderAll();
                ghLastSync = new Date();
                ghState = 'connected';
                showToast('Daten von GitHub geladen', 'success');
            } else {
                // Im Browser gibt es neuere Änderungen → hochladen
                await ghUpload();
                showToast('Neuere Daten aus dem Browser hochgeladen', 'success');
            }
        }
    } catch (err) {
        ghState = 'error';
        showToast('⚠️ ' + err.message, 'error');
    } finally {
        btn.disabled = false; btn.textContent = '🔓 Entsperren';
        renderGitHubStatus();
    }
}

function lockGitHub() {
    ghKey = null; ghState = ghConfigured() ? 'locked' : 'off';
    renderGitHubStatus();
    showToast('Gesperrt', 'success');
}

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
    renderGitHubStatus();
    if (ghConfigured()) openGitHubUnlock();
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
        barHtml = ghState === 'error'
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
    if (typeof renderDataFileStatus === 'function') renderDataFileStatus();
}
