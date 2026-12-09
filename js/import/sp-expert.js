// Import aus SP-Expert (PDF-Ausdruck „Dienstplan …“, z. B. über „Microsoft Print to PDF“)
//
// Aufbau des PDFs (pro Seite): oben Monat („Februar 2027“) und die Tage 1–31,
// links Nachname und darunter Vorname, rechts pro Tag ein Kürzel („/“ = nichts).
// Die Kürzel werden über ihre Position dem richtigen Tag zugeordnet.
//
// Namen werden genau so verglichen wie in SP-Expert geschrieben
// („Nachname, Vorname“ oder „Nachname Vorname“ – Komma, Leerzeichen und
// Groß-/Kleinschreibung spielen keine Rolle).
//
// Das PDF wird nur im Browser gelesen und nirgendwohin geschickt.

// Welche SP-Expert-Kürzel als welcher Wunsch übernommen werden (weitere folgen)
const SP_CODE_MAP = {
    'U': 'Urlaub'
};

const SP_MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

function spNormName(s) {
    return String(s || '').toLowerCase().replace(/[,\s]+/g, ' ').trim();
}

// PDF lesen → [{ name, mk: '2027-02', codes: { 15: 'U', … } }]
async function spParsePdf(arrayBuffer) {
    if (typeof pdfjsLib === 'undefined') throw new Error('PDF-Bibliothek fehlt');
    // Sicherheit: keine Ausführung von Code aus Schriften im PDF
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer, isEvalSupported: false, disableFontFace: true }).promise;
    const rows = [];
    for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const H = page.getViewport({ scale: 1 }).height;
        const tc = await page.getTextContent();
        const items = tc.items
            .filter(i => i.str && i.str.trim())
            .map(i => ({ s: i.str.trim(), x: i.transform[4], top: H - i.transform[5], w: i.width || 0 }))
            // SP-Expert zeichnet Text teils doppelt (fett) – gleiche Texte an fast gleicher Stelle nur einmal
            .filter((it, idx, arr) => !arr.slice(0, idx).some(o => o.s === it.s && Math.abs(o.x - it.x) < 2 && Math.abs(o.top - it.top) < 2));

        // Monat und Jahr
        let mk = null;
        for (const it of items) {
            const m = it.s.match(new RegExp(`^(${SP_MONTHS.join('|')})\\s+(\\d{4})$`));
            if (m) { mk = `${m[2]}-${String(SP_MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}`; break; }
        }
        if (!mk) continue;

        // Tagesköpfe: Zahlen 1–31 im Kopfbereich (über der ersten Datenzeile)
        const dataTop = Math.min(...items.filter(i => i.s === '/').map(i => i.top), Infinity);
        const dayHeads = items.filter(i => /^\d{1,2}$/.test(i.s) && i.top < dataTop && +i.s >= 1 && +i.s <= 31);
        const dayX = new Map();
        for (const it of dayHeads) if (!dayX.has(+it.s)) dayX.set(+it.s, it.x + it.w / 2);
        if (dayX.size < 28) continue;
        const firstDayX = Math.min(...[...dayX.values()]) - 14;

        // Zeilen nach Höhe gruppieren
        const lineOf = new Map();
        for (const it of items) {
            if (it.top < dataTop - 2) continue;
            const key = Math.round(it.top);
            let k = [...lineOf.keys()].find(t => Math.abs(t - key) <= 2);
            if (k === undefined) { k = key; lineOf.set(k, []); }
            lineOf.get(k).push(it);
        }
        const lines = [...lineOf.entries()].sort((a, b) => a[0] - b[0]).map(([top, its]) => ({
            top,
            label: its.filter(i => i.x < firstDayX).sort((a, b) => a.x - b.x).map(i => i.s).join(' '),
            codes: its.filter(i => i.x >= firstDayX)
        }));

        // Zeile mit Kürzeln = Nachname; folgende Zeilen ohne Kürzel = Vorname
        for (let i = 0; i < lines.length; i++) {
            const ln = lines[i];
            if (!ln.codes.length || !ln.label) continue;
            let first = '';
            for (let j = i + 1; j < lines.length && !lines[j].codes.length && lines[j].label; j++) first += (first ? ' ' : '') + lines[j].label;
            const codes = {};
            for (const c of ln.codes) {
                const cx = c.x + c.w / 2;
                let best = null, dist = Infinity;
                for (const [d, x] of dayX) { const dd = Math.abs(x - cx); if (dd < dist) { dist = dd; best = d; } }
                if (best !== null && dist < 14 && c.s !== '/') codes[best] = c.s;
            }
            rows.push({ name: `${ln.label}${first ? ', ' + first : ''}`, mk, codes });
        }
    }
    return rows;
}

// ---------- Oberfläche ----------
let spImportPreview = null;

async function spImportFile(input) {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    const box = document.getElementById('spImportResult');
    box.innerHTML = '<div class="info-box">⏳ PDF wird gelesen…</div>';
    try {
        const rows = await spParsePdf(await file.arrayBuffer());
        spImportPreview = spBuildPreview(rows);
        spRenderPreview();
    } catch (err) {
        spImportPreview = null;
        box.innerHTML = `<div class="info-box" style="color:var(--danger)">⚠️ PDF konnte nicht gelesen werden: ${esc(err.message)}</div>`;
    }
}

function spBuildPreview(rows) {
    const months = [...new Set(rows.map(r => r.mk))].sort();
    const entries = [];          // { id, name, mk, d, code, wish, existing }
    const unmapped = {};         // Kürzel ohne Zuordnung → Anzahl
    const matchedIds = new Set();
    const pdfNames = new Set(rows.map(r => spNormName(r.name)));
    let otherPeople = new Set();

    for (const r of rows) {
        const [y, m] = r.mk.split('-').map(Number);
        const emp = monthEmployees(r.mk).find(e => spNormName(e.name) === spNormName(r.name));
        if (!emp) { otherPeople.add(spNormName(r.name)); continue; }
        matchedIds.add(emp.id);
        for (const [d, code] of Object.entries(r.codes)) {
            const wish = SP_CODE_MAP[code];
            if (!wish) { unmapped[code] = (unmapped[code] || 0) + 1; continue; }
            const dk = `${y}-${m}-${d}`;
            entries.push({ id: emp.id, name: emp.name, mk: r.mk, d: +d, code, wish, existing: data.wishes[dk]?.[emp.id] || null });
        }
    }
    // Teammitglieder, die im PDF fehlen (in den Monaten des PDFs)
    const missing = [];
    for (const mk of months) for (const e of monthEmployees(mk)) {
        if (e.percent > 0 && !pdfNames.has(spNormName(e.name)) && !missing.includes(e.name)) missing.push(e.name);
    }
    return { months, entries, unmapped, matched: matchedIds.size, otherPeople: otherPeople.size, missing };
}

function spFmtDays(days) {
    // 15,16,17,19 → „15.–17., 19.“
    const s = [...days].sort((a, b) => a - b), out = [];
    for (let i = 0; i < s.length; i++) {
        let j = i;
        while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
        out.push(j > i ? `${s[i]}.–${s[j]}.` : `${s[i]}.`);
        i = j;
    }
    return out.join(', ');
}

function spRenderPreview() {
    const p = spImportPreview, box = document.getElementById('spImportResult');
    if (!p) { box.innerHTML = ''; return; }
    const monthName = mk => { const [y, m] = mk.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
    // Gruppieren: Mitarbeiter → Monat → Wunsch → Tage
    const groups = {};
    for (const e of p.entries) {
        const g = (groups[e.name] ||= {});
        const k = `${e.mk}|${e.wish}`;
        (g[k] ||= []).push(e.d);
    }
    const changes = p.entries.filter(e => e.existing !== e.wish);
    const overwrites = p.entries.filter(e => e.existing && e.existing !== e.wish);
    let html = `<div class="info-box">📄 ${p.months.map(monthName).join(', ')} · ${p.matched} Mitarbeiter erkannt · ${p.entries.length} Einträge (${changes.length} neu/geändert)${p.otherPeople ? ` · ${p.otherPeople} weitere Personen im PDF (nicht im Team, ignoriert)` : ''}</div>`;
    html += Object.keys(groups).sort().map(name => `<div class="rule-item"><div><div class="rule-name">${esc(name)}</div><div class="rule-details">${
        Object.entries(groups[name]).map(([k, days]) => { const [mk, wish] = k.split('|'); return `${label(wish)} ${monthName(mk)}: ${spFmtDays(days)}`; }).join('<br>')
    }</div></div></div>`).join('');
    if (!Object.keys(groups).length) html += '<div class="info-box">Keine übernehmbaren Einträge gefunden.</div>';
    if (p.missing.length) html += `<div class="info-box" style="color:#92400e">⚠️ Nicht im PDF gefunden: ${p.missing.map(esc).join('; ')} – Name genau wie in SP-Expert schreiben (z. B. „Nachname, Vorname“).</div>`;
    if (overwrites.length) html += `<div class="info-box" style="color:#92400e">⚠️ ${overwrites.length} vorhandene Wünsche werden ersetzt.</div>`;
    const um = Object.entries(p.unmapped);
    if (um.length) html += `<div class="info-box">Noch nicht zugeordnete Kürzel (werden nicht übernommen): ${um.map(([c, n]) => `${esc(c)} (${n})`).join(', ')}</div>`;
    if (changes.length) html += `<div style="display:flex;gap:10px"><button class="btn btn-primary" style="flex:1" onclick="spApplyImport()">✅ Übernehmen</button><button class="btn btn-secondary" style="flex:1" onclick="spImportPreview=null;spRenderPreview()">Abbrechen</button></div>`;
    box.innerHTML = html;
}

function spApplyImport() {
    const p = spImportPreview;
    if (!p) return;
    let n = 0;
    for (const e of p.entries) {
        const [y, m] = e.mk.split('-').map(Number);
        const dk = `${y}-${m}-${e.d}`;
        if (!data.wishes[dk]) data.wishes[dk] = {};
        if (data.wishes[dk][e.id] !== e.wish) { data.wishes[dk][e.id] = e.wish; n++; }
    }
    spImportPreview = null;
    saveData();
    renderWishes();
    document.getElementById('spImportResult').innerHTML = `<div class="info-box">✅ ${n} Einträge übernommen.</div>`;
    showToast(`${n} Einträge aus SP-Expert übernommen`, 'success');
}
