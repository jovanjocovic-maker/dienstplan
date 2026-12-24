// Import aus SP-Expert (PDF-Ausdruck „Dienstplan …“, z. B. über „Microsoft Print to PDF“)
//
// Aufbau des PDFs (pro Seite): oben Monat („Februar 2027“) und die Tage 1–31,
// links Nachname und darunter Vorname, rechts pro Tag ein Kürzel („/“ = nichts).
// Die Kürzel werden über ihre Position dem richtigen Tag zugeordnet.
//
// Namen werden flexibel verglichen: Reihenfolge egal („Karl Dames“ = „Dames, Karl Christian“),
// zweite Vornamen dürfen fehlen, Bindestrich = Leerzeichen, im PDF abgeschnittene Namen
// werden über den Anfang erkannt – aber nur, wenn das Ergebnis eindeutig ist.
// Was trotzdem nicht erkannt wird, kann von Hand zugeordnet werden (wird gemerkt: employee.spName).
//
// Das PDF wird nur im Browser gelesen und nirgendwohin geschickt.

// Welche SP-Expert-Kürzel als welcher Wunsch übernommen werden (weitere folgen)
const SP_CODE_MAP = {
    'U': 'Urlaub', 'ZU': 'ZU', 'K': 'K', 'KK': 'K', 'WB': 'WB', 'RRTH': 'RRTH', 'NEF': 'NEF',
    'RTH': 'RTH',
    // Freier Tag mit Minusstunden: FZA = AZV, KD = kein Dienst
    'AZV': 'FREI', 'FZA': 'FREI', 'KD': 'FREI',
    // IMC-Schichten als Schichtwunsch (HG-Varianten = gleiche Schicht, HG wird ignoriert)
    'ICF': 'Frueh', 'ICFH': 'Frueh', 'ICFK': 'Frueh',
    'ICFL': 'Frueh', 'ICFLH': 'Frueh', 'ICFLK': 'Frueh',   // Wochenende/Feiertag → Tagdienst
    'ICS': 'Spaet',
    'ICN': 'Nacht'
};

const SP_MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

// Titel werden beim Vergleich ignoriert (auf dem Bildschirm steht z. B. „…, Dr. med.“, im PDF nicht)
const SP_TITLES = new Set(['dr', 'med', 'prof', 'pd', 'dipl', 'mult', 'rer', 'nat', 'phil', 'univ', 'habil']);
function spNormName(s) {
    return String(s || '').toLowerCase().replace(/[,.\-–]/g, ' ').replace(/…/g, '').split(/\s+/)
        .filter(w => w && !SP_TITLES.has(w)).join(' ');
}
function spTokens(s) { const n = spNormName(s); return n ? n.split(' ') : []; }

// Namensteile, die allein nichts über die Person sagen
const SP_PARTICLES = new Set(['da', 'de', 'do', 'dos', 'das', 'di', 'del', 'della', 'van', 'von', 'der', 'den', 'zu', 'la', 'le', 'el', 'al', 'y', 'e']);

// Passen die PDF-Teile (Nachname bzw. Vorname) zu den Namensteilen aus dem Team?
// Das letzte PDF-Wort darf abgeschnitten sein (dann reicht der Anfang, mind. 3 Buchstaben).
function spPartMatches(pdfToks, appToks) {
    let toks = pdfToks;
    if (toks.length > 1 && toks[toks.length - 1].length < 3) toks = toks.slice(0, -1); // „…Oliveira Co“
    const hit = (t, last) => appToks.some(a => a === t || (last && t.length >= 3 && a.startsWith(t)));
    return toks.map((t, i) => hit(t, i === toks.length - 1));
}

function spFlexMatch(row, emp) {
    const app = spTokens(emp.name);
    const sur = spTokens(row.surname), first = spTokens(row.first);
    if (!sur.length || !app.length) return false;
    // Nachname: alle (sichtbaren) Teile müssen vorkommen, mind. ein „echter“ Teil (kein da/von …)
    const s = spPartMatches(sur, app);
    if (!s.every(Boolean)) return false;
    if (!sur.some(t => t.length >= 3 && !SP_PARTICLES.has(t))) return false;
    // Vorname: mindestens ein Vorname muss vorkommen (zweite Vornamen dürfen im Team fehlen)
    if (first.length && !spPartMatches(first, app).some(Boolean)) return false;
    return true;
}

// Mitarbeiter zu einer PDF-Zeile finden: gemerkte Zuordnung, dann genau, dann flexibel – nur wenn eindeutig.
function spFindEmployee(row, emps) {
    const full = spNormName(row.name);
    const assigned = emps.filter(e => { const b = findEmployee(e.id); return b && b.spName && spNormName(b.spName) === full; });
    if (assigned.length === 1) return assigned[0];
    const exact = emps.filter(e => spNormName(e.name) === full);
    if (exact.length === 1) return exact[0];
    const flex = emps.filter(e => spFlexMatch(row, e));
    return flex.length === 1 ? flex[0] : null;
}

// PDF lesen → { exportDate: '2026-12-09', rows: [{ name, surname, first, mk: '2027-02', codes: { 15: 'U', … }, days: [1, 2, …] }] }
// days = Tage, die auf der Seite gedruckt sind (z. B. nur der 1. März am Ende eines Februar-Ausdrucks)
async function spParsePdf(arrayBuffer) {
    if (typeof pdfjsLib === 'undefined') throw new Error('PDF-Bibliothek fehlt');
    // Sicherheit: keine Ausführung von Code aus Schriften im PDF
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer, isEvalSupported: false, disableFontFace: true }).promise;
    const rows = [];
    let exportDate = null;
    for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const H = page.getViewport({ scale: 1 }).height;
        const tc = await page.getTextContent();
        const items = tc.items
            .filter(i => i.str && i.str.trim())
            .map(i => ({ s: i.str.trim(), x: i.transform[4], top: H - i.transform[5], w: i.width || 0 }))
            // SP-Expert zeichnet Text teils doppelt (fett) – gleiche Texte an fast gleicher Stelle nur einmal
            .filter((it, idx, arr) => !arr.slice(0, idx).some(o => o.s === it.s && Math.abs(o.x - it.x) < 2 && Math.abs(o.top - it.top) < 2));

        // Exportdatum („Datum:09.12.2026“ im Kopf)
        if (!exportDate) {
            const dm = items.map(i => i.s).join(' ').match(/Datum:?\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/);
            if (dm) exportDate = `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}`;
        }

        // Monat und Jahr
        let mk = null, monthTop = 0;
        for (const it of items) {
            const m = it.s.match(new RegExp(`^(${SP_MONTHS.join('|')})\\s+(\\d{4})$`));
            if (m) { mk = `${m[2]}-${String(SP_MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}`; monthTop = it.top; break; }
        }
        if (!mk) continue;

        // Kopf: Tageszahlen 1–31 auf Höhe des Monats, direkt darunter die Wochentage; danach beginnen die Daten
        const wdTops = items.filter(i => /^(Mon|Die|Mit|Don|Fre|Sam|Son)$/.test(i.s) && i.top > monthTop && i.top < monthTop + 30).map(i => i.top);
        if (!wdTops.length) continue;
        const dataTop = Math.min(...wdTops) + 4;
        const dayHeads = items.filter(i => /^\d{1,2}$/.test(i.s) && Math.abs(i.top - monthTop) <= 5 && +i.s >= 1 && +i.s <= 31);
        const dayX = new Map();
        for (const it of dayHeads) if (!dayX.has(+it.s)) dayX.set(+it.s, it.x + it.w / 2);
        if (!dayX.size) continue;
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
            rows.push({ name: `${ln.label}${first ? ', ' + first : ''}`, surname: ln.label, first, mk, codes, days: [...dayX.keys()] });
        }
    }
    return { exportDate, rows };
}

// ---------- Abgleich ----------
// data.spWishes[dk][id] = Wunsch, der aus SP-Expert stammt (zur Erkennung entfallener Einträge)
// data.spImports[mk]   = Exportdatum des zuletzt übernommenen PDFs für diesen Monat
// data.spLastReport    = Änderungen des letzten Imports (nur IDs, keine Namen)

let spImportPreview = null;

function spFmtDate(iso) { if (!iso) return '?'; const [y, m, d] = iso.split('-'); return `${d}.${m}.${y}`; }
function spMonthName(mk) { const [y, m] = mk.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; }

async function spImportFile(input) {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    const box = document.getElementById('spImportResult');
    box.innerHTML = '<div class="info-box">⏳ PDF wird gelesen…</div>';
    try {
        const parsed = await spParsePdf(await file.arrayBuffer());
        if (!parsed.rows.length) throw new Error('Kein SP-Expert-Dienstplan erkannt');
        spImportPreview = spBuildPreview(parsed);
        spRenderPreview();
    } catch (err) {
        spImportPreview = null;
        box.innerHTML = `<div class="info-box" style="color:var(--danger)">⚠️ PDF konnte nicht gelesen werden: ${esc(err.message)}</div>`;
    }
}

function spBuildPreview(parsed) {
    const { exportDate } = parsed;
    // Nur vollständig gedruckte Monate übernehmen (z. B. nicht den einzelnen 1. März am Ende eines Februar-Ausdrucks)
    const printed = {};         // mk → gedruckte Tage
    for (const r of parsed.rows) for (const d of r.days) (printed[r.mk] ||= new Set()).add(d);
    const partial = {};         // { '2027-03': [1] } → wird nicht übernommen
    for (const [mk, days] of Object.entries(printed)) {
        const [y, m] = mk.split('-').map(Number);
        if (days.size < getDaysInMonth(y, m)) partial[mk] = [...days];
    }
    const rows = parsed.rows.filter(r => !partial[r.mk]);
    const months = [...new Set(rows.map(r => r.mk))].sort();
    const changes = [];          // { id, mk, d, type: 'neu'|'geändert'|'entfällt', from, to }
    const unmapped = {};
    const matched = new Set();
    const others = new Map();   // nicht erkannte PDF-Namen: normiert → wie im PDF
    const desiredByEmpMonth = new Map();   // `${id}|${mk}` → Map(d → wish)

    for (const r of rows) {
        if (isMonthLocked(r.mk)) continue;   // abgeschlossener Monat: Wünsche bleiben unverändert
        const emp = spFindEmployee(r, monthEmployees(r.mk));
        if (!emp) { others.set(spNormName(r.name), r.name); continue; }
        matched.add(emp.id);
        const key = `${emp.id}|${r.mk}`;
        if (!desiredByEmpMonth.has(key)) desiredByEmpMonth.set(key, new Map());
        const want = desiredByEmpMonth.get(key);
        for (const [d, code] of Object.entries(r.codes)) {
            const wish = SP_CODE_MAP[code];
            if (!wish) { unmapped[code] = (unmapped[code] || 0) + 1; continue; }
            want.set(+d, wish);
        }
    }

    for (const [key, want] of desiredByEmpMonth) {
        const [id, mk] = key.split('|');
        const [y, m] = mk.split('-').map(Number);
        // neu / geändert
        for (const [d, wish] of want) {
            const cur = data.wishes[`${y}-${m}-${d}`]?.[id] || null;
            if (cur !== wish) changes.push({ id, mk, d, type: cur ? 'geändert' : 'neu', from: cur, to: wish });
        }
        // entfällt: früher aus SP-Expert übernommen, jetzt nicht mehr im PDF
        for (let d = 1; d <= getDaysInMonth(y, m); d++) {
            const dk = `${y}-${m}-${d}`;
            const prev = data.spWishes?.[dk]?.[id];
            if (prev && !want.has(d) && data.wishes[dk]?.[id] === prev) changes.push({ id, mk, d, type: 'entfällt', from: prev, to: null });
        }
    }

    // Exportdatum gegenüber dem zuletzt übernommenen
    const older = months.filter(mk => !isMonthLocked(mk) && exportDate && data.spImports?.[mk] && exportDate < data.spImports[mk]);
    const missing = [];   // IDs
    for (const mk of months) if (!isMonthLocked(mk)) for (const e of monthEmployees(mk)) {
        if (e.percent > 0 && !matched.has(e.id) && !missing.includes(e.id)) missing.push(e.id);
    }
    const locked = months.filter(mk => isMonthLocked(mk));
    return { parsed, exportDate, months, changes, unmapped, matched: matched.size, others: others.size,
             otherNames: [...others.values()].sort((a, b) => a.localeCompare(b)), missing, older, locked, partial };
}

// Von Hand zuordnen: Teammitglied ↔ Name im PDF (wird beim Mitarbeiter gemerkt, verschlüsselt gespeichert)
function spAssign(id, pdfName) {
    const e = findEmployee(id);
    if (!e || !spImportPreview) return;
    if (pdfName) e.spName = pdfName; else delete e.spName;
    saveData();
    spImportPreview = spBuildPreview(spImportPreview.parsed);
    spRenderPreview();
    if (pdfName) showToast(`Zugeordnet – wird beim nächsten Import automatisch erkannt`, 'success');
}

// Wahrscheinlichste PDF-Namen zuerst (gemeinsame Namensteile)
function spGuessOrder(id, names) {
    const app = spTokens(nameOf(id)).filter(t => t.length >= 3 && !SP_PARTICLES.has(t));
    const score = n => spTokens(n).filter(t => app.some(a => a === t || (t.length >= 3 && a.startsWith(t)))).length;
    return [...names].sort((a, b) => score(b) - score(a) || a.localeCompare(b));
}

function spMissingHtml(p) {
    const rows = p.missing.map(id => {
        const opts = spGuessOrder(id, p.otherNames).map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
        return `<div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap">
            <b style="flex:1;min-width:140px">${esc(nameOf(id))}</b>
            <select class="form-input" style="flex:1;min-width:160px" onchange="spAssign('${esc(id)}', this.value)">
                <option value="">— im PDF auswählen —</option>${opts}</select></div>`;
    }).join('');
    return `<div class="info-box" style="color:#92400e">⚠️ Nicht im PDF erkannt – bitte den passenden Namen aus dem PDF auswählen (wird gemerkt):${rows}</div>`;
}

// Tage zusammenfassen: 15,16,17,19 → „15.–17., 19.“
function spFmtDays(days) {
    const s = [...days].sort((a, b) => a - b), out = [];
    for (let i = 0; i < s.length; i++) {
        let j = i;
        while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
        out.push(j > i ? `${s[i]}.–${s[j]}.` : `${s[i]}.`);
        i = j;
    }
    return out.join(', ');
}

// Änderungen pro Person gruppiert als HTML
function spChangesHtml(changes) {
    const byPerson = {};
    for (const c of changes) (byPerson[c.id] ||= []).push(c);
    const ids = Object.keys(byPerson).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    return ids.map(id => {
        const groups = {};
        for (const c of byPerson[id]) {
            const k = c.type === 'geändert' ? `${c.type}|${c.mk}|${c.from}|${c.to}` : `${c.type}|${c.mk}|${c.from || c.to}`;
            (groups[k] ||= []).push(c.d);
        }
        const lines = Object.entries(groups).map(([k, days]) => {
            const [type, mk, a, b] = k.split('|');
            const icon = type === 'neu' ? '➕' : type === 'entfällt' ? '➖' : '✏️';
            const what = type === 'geändert' ? `${label(a)} → ${label(b)}` : label(a);
            const t = type === 'neu' ? 'neu' : type === 'entfällt' ? 'entfällt' : 'geändert';
            return `${icon} ${what} ${spMonthName(mk)}: ${spFmtDays(days)} <span style="color:var(--text-muted)">(${t})</span>`;
        });
        return `<div class="rule-item"><div><div class="rule-name">${esc(nameOf(id))}</div><div class="rule-details">${lines.join('<br>')}</div></div></div>`;
    }).join('');
}

// Konflikte: Abwesenheit (Urlaub, ZU, K, WB, RRTH) laut Import, aber im vorhandenen Plan ein Dienst
function spPlanConflicts(changes) {
    const out = [];
    for (const c of changes) {
        if (!isOffWish(c.to)) continue;
        const plan = data.plans?.[c.mk]?.plan;
        if (!plan) continue;
        const shift = Object.keys(SHIFT_TYPES).find(s => plan[`${c.d}_${s}`] === c.id) || (plan[`${c.d}_RTH_${c.id}`] ? 'RTH' : null);
        if (shift) out.push({ ...c, shift });
    }
    return out;
}

// RTH/Frei laut Import, aber im vorhandenen Plan steht an dem Tag ein anderer Dienst (Plan wird nicht geändert)
function spPlanHints(changes) {
    const out = [];
    for (const c of changes) {
        if (c.to !== 'RTH' && c.to !== 'FREI') continue;
        const plan = data.plans?.[c.mk]?.plan;
        if (!plan) continue;
        const shift = Object.keys(SHIFT_TYPES).find(s => plan[`${c.d}_${s}`] === c.id) || (c.to === 'FREI' && plan[`${c.d}_RTH_${c.id}`] ? 'RTH' : null);
        if (shift) out.push({ ...c, shift });
    }
    return out;
}

function spRenderPreview() {
    const p = spImportPreview, box = document.getElementById('spImportResult');
    if (!p) { box.innerHTML = spLastReportHtml(); return; }
    let html = `<div class="info-box">📄 Export vom <b>${spFmtDate(p.exportDate)}</b> · ${p.months.map(spMonthName).join(', ') || 'kein vollständiger Monat'} · ${p.matched} Mitarbeiter erkannt${p.others ? ` · ${p.others} weitere Personen im PDF (ignoriert)` : ''}</div>`;
    if (p.older.length) {
        html += `<div class="info-box" style="color:var(--danger)">⚠️ Dieser Export ist <b>älter</b> als der zuletzt übernommene (${p.older.map(mk => `${spMonthName(mk)}: ${spFmtDate(data.spImports[mk])}`).join(', ')}). Normalerweise nicht übernehmen.</div>`;
    }
    const part = Object.keys(p.partial).sort();
    if (part.length) html += `<div class="info-box">ℹ️ ${part.map(mk => `${spMonthName(mk)} (nur ${spFmtDays(p.partial[mk])})`).join(', ')} unvollständig im PDF – wird nicht übernommen.</div>`;
    if (p.locked.length) html += `<div class="info-box" style="color:#92400e">🔒 ${p.locked.map(spMonthName).join(', ')} abgeschlossen – übersprungen, Wünsche und Plan bleiben unverändert.</div>`;
    if (p.changes.length) {
        const n = t => p.changes.filter(c => c.type === t).length;
        html += `<div class="info-box"><b>Änderungen:</b> ➕ ${n('neu')} neu · ✏️ ${n('geändert')} geändert · ➖ ${n('entfällt')} entfallen</div>`;
        html += spChangesHtml(p.changes);
        const conf = spPlanConflicts(p.changes);
        if (conf.length) html += `<div class="info-box" style="color:#92400e">⚠️ Abwesend (Urlaub/ZU/K/WB/RRTH/NEF) – wird beim Übernehmen aus dem Plan ausgetragen, Dienst bleibt offen:<br>${conf.map(c => `${esc(nameOf(c.id))}: ${c.d}. ${spMonthName(c.mk)} – ${label(c.shift)}`).join('<br>')}<br>Plan neu generieren oder diese Tage von Hand ändern.</div>`;
        const hints = spPlanHints(p.changes);
        if (hints.length) html += `<div class="info-box" style="color:#92400e">⚠️ RTH/Frei, aber im vorhandenen Plan eingeteilt – der Plan ändert sich dadurch nicht:<br>${hints.map(c => `${esc(nameOf(c.id))}: ${c.d}. ${spMonthName(c.mk)} – ${label(c.to)}, im Plan ${label(c.shift)}`).join('<br>')}<br>Plan neu generieren oder diese Tage von Hand ändern.</div>`;
    } else {
        html += `<div class="info-box">✅ Keine Änderungen – alles ist schon auf dem Stand dieses Exports.</div>`;
    }
    if (p.missing.length) html += spMissingHtml(p);
    const um = Object.entries(p.unmapped);
    if (um.length) html += `<div class="info-box">Noch nicht zugeordnete Kürzel (werden nicht übernommen): ${um.map(([c, n]) => `${esc(c)} (${n})`).join(', ')}</div>`;
    const btn = p.older.length ? '⚠️ Trotzdem übernehmen' : '✅ Übernehmen';
    html += `<div style="display:flex;gap:10px"><button class="btn ${p.older.length ? 'btn-danger' : 'btn-primary'}" style="flex:1" onclick="spApplyImport()">${btn}</button><button class="btn btn-secondary" style="flex:1" onclick="spImportPreview=null;spRenderPreview()">Abbrechen</button></div>`;
    box.innerHTML = html;
}

function spApplyImport() {
    const p = spImportPreview;
    if (!p) return;
    if (!data.spWishes) data.spWishes = {};
    if (!data.spImports) data.spImports = {};
    for (const c of p.changes) {
        const [y, m] = c.mk.split('-').map(Number);
        const dk = `${y}-${m}-${c.d}`;
        if (c.type === 'entfällt') {
            if (data.wishes[dk]) { delete data.wishes[dk][c.id]; if (!Object.keys(data.wishes[dk]).length) delete data.wishes[dk]; }
            if (data.spWishes[dk]) { delete data.spWishes[dk][c.id]; if (!Object.keys(data.spWishes[dk]).length) delete data.spWishes[dk]; }
        } else {
            (data.wishes[dk] ||= {})[c.id] = c.to;
            (data.spWishes[dk] ||= {})[c.id] = c.to;
        }
    }
    for (const mk of p.months) if (!isMonthLocked(mk) && p.exportDate && (!data.spImports[mk] || p.exportDate >= data.spImports[mk] || p.older.includes(mk))) data.spImports[mk] = p.exportDate;
    data.spLastReport = { exportDate: p.exportDate, at: new Date().toISOString(), months: p.months, changes: p.changes, conflicts: spPlanConflicts(p.changes) };
    spImportPreview = null;
    applyAbsencesToPlans();
    saveData();
    renderWishes();
    spRenderPreview();
    showToast(`${p.changes.length} Änderungen aus SP-Expert übernommen`, 'success');
}

// Bericht des letzten Imports (bleibt sichtbar)
function spLastReportHtml() {
    const r = data.spLastReport;
    if (!r) return '';
    const at = new Date(r.at);
    let html = `<div class="info-box">✅ Letzter Import: Export vom <b>${spFmtDate(r.exportDate)}</b> (${r.months.map(spMonthName).join(', ')}), übernommen am ${at.toLocaleDateString('de-DE')} ${at.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} · ${r.changes.length} Änderungen</div>`;
    if (r.changes.length) html += `<details><summary style="cursor:pointer;font-size:13px;margin-bottom:8px">Geänderte Wünsche anzeigen</summary>${spChangesHtml(r.changes)}</details>`;
    if (r.conflicts && r.conflicts.length) html += `<div class="info-box" style="color:#92400e">⚠️ Abwesend – aus dem Plan ausgetragen, Dienst ist offen:<br>${r.conflicts.map(c => `${esc(nameOf(c.id))}: ${c.d}. ${spMonthName(c.mk)} – ${label(c.shift)}`).join('<br>')}</div>`;
    return html;
}
