// Excel-Export (xlsx-js-style = SheetJS 0.18.5 mit Formatierung)
//
// Blatt „Dienstplan“: eine Zeile pro Mitarbeiter, eine Spalte pro Tag, farbig:
//   Wochenende/Feiertag grau · Urlaub grün · Nacht blau · AZV gelb · RTH orange
//   Namen- und Kopfzeilen bleiben beim Scrollen stehen.
// Blatt „Statistik“: Soll, Ist, Differenz, Übertrag, Saldo, Dienste pro Mitarbeiter.

const XL_COLORS = {
    weekend: 'D9D9D9', U: 'C6EFCE', N: 'BDD7EE', AZV: 'FFEB9C', RTH: 'F8CBAD', head: '1E3A5F'
};
const XL_BORDER = { style: 'thin', color: { rgb: 'A6A6A6' } };
const XL_BORDERS = { top: XL_BORDER, bottom: XL_BORDER, left: XL_BORDER, right: XL_BORDER };

function xlCell(v, opt = {}) {
    const s = { border: XL_BORDERS, alignment: { horizontal: opt.align || 'center', vertical: 'center' }, font: { sz: 10, bold: !!opt.bold } };
    if (opt.fill) s.fill = { patternType: 'solid', fgColor: { rgb: opt.fill } };
    if (opt.color) s.font.color = { rgb: opt.color };
    const c = { v: v === null || v === undefined ? '' : v, t: typeof v === 'number' ? 'n' : 's', s };
    if (opt.fmt) { c.z = opt.fmt; s.numFmt = opt.fmt; }
    return c;
}

// Code eines Mitarbeiters an einem Tag (wie bisher)
function xlCode(empId, d, isWE) {
    const P = data.currentPlan;
    const wish = data.wishes[`${data.currentYear}-${data.currentMonth}-${d}`]?.[empId];
    if (wish === 'Urlaub') return 'U';
    if (isOffWish(wish)) return wish;
    if (P[`${d}_AZV_${empId}`]) return 'AZV';
    if (P[`${d}_RTH_${empId}`]) return 'RTH';
    if (isWE) {
        if (P[`${d}_WE_Tag`] === empId) return 'F';
        if (P[`${d}_WE_Nacht`] === empId) return 'N';
    } else {
        if (P[`${d}_Frueh`] === empId || P[`${d}_Frueh2`] === empId) return 'F';
        if (P[`${d}_Spaet`] === empId) return 'S';
        if (P[`${d}_Nacht`] === empId) return 'N';
    }
    return '';
}

function xlFill(code, isWE) {
    if (code === 'U' || code === 'N' || code === 'AZV' || code === 'RTH') return XL_COLORS[code];
    if (code === 'RRTH' || code === 'NEF') return XL_COLORS.RTH;
    if (isAbsence(code)) return XL_COLORS.U;
    return isWE ? XL_COLORS.weekend : null;
}

function buildPlanSheet() {
    const days = getDaysInMonth(data.currentYear, data.currentMonth);
    const holidays = getHolidays(data.currentYear);
    const active = monthEmployees().filter(e => e.percent > 0);
    const weDays = []; for (let d = 1; d <= days; d++) weDays[d] = isWEorHoliday(d, holidays);
    const head = { bold: true, fill: XL_COLORS.head, color: 'FFFFFF' };
    const rows = [];

    // Zeile 1: Titel
    rows.push([xlCell(`Dienstplan ${MONTHS[data.currentMonth - 1]} ${data.currentYear}`, { bold: true, align: 'left' })]);
    // Zeile 2: Tage, Zeile 3: Wochentage
    const r2 = [xlCell('Mitarbeiter', { ...head, align: 'left' }), xlCell('%', head)];
    const r3 = [xlCell('', head), xlCell('', head)];
    for (let d = 1; d <= days; d++) {
        const dt = new Date(data.currentYear, data.currentMonth - 1, d);
        const opt = weDays[d] ? { bold: true, fill: '7F7F7F', color: 'FFFFFF' } : head;
        r2.push(xlCell(d, opt));
        r3.push(xlCell(DAYS[dt.getDay() === 0 ? 6 : dt.getDay() - 1], opt));
    }
    rows.push(r2, r3);

    // Mitarbeiter
    for (const emp of active) {
        const row = [xlCell(emp.name, { align: 'left', bold: true }), xlCell(emp.percent)];
        for (let d = 1; d <= days; d++) {
            const code = xlCode(emp.id, d, weDays[d]);
            row.push(xlCell(code, { fill: xlFill(code, weDays[d]), bold: code === 'N' }));
        }
        rows.push(row);
    }
    rows.push([]);

    // Zähler pro Tag
    const P = data.currentPlan;
    const counters = [{ label: 'FD', slots: ['Frueh', 'Frueh2', 'WE_Tag'] }, { label: 'SD', slots: ['Spaet'] }, { label: 'ND', slots: ['Nacht', 'WE_Nacht'] }];
    for (const c of counters) {
        const row = [xlCell(c.label, { bold: true, align: 'left' }), xlCell('')];
        for (let d = 1; d <= days; d++) {
            const n = c.slots.filter(s => P[`${d}_${s}`] && active.some(e => e.id === P[`${d}_${s}`])).length;
            row.push(xlCell(n || '', { fill: weDays[d] ? XL_COLORS.weekend : null }));
        }
        rows.push(row);
    }
    // Feiertage
    const hol = [xlCell('Feiertage', { bold: true, align: 'left' }), xlCell('')];
    for (let d = 1; d <= days; d++) {
        const iso = `${data.currentYear}-${String(data.currentMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        hol.push(xlCell(holidays.get(iso) || '', { fill: weDays[d] ? XL_COLORS.weekend : null }));
    }
    rows.push(hol);
    rows.push([]);
    // Legende
    rows.push([xlCell('Legende', { bold: true, align: 'left' }), xlCell(''),
        xlCell('F', {}), xlCell('Früh/Tag', { align: 'left' }), xlCell(''), xlCell('S', {}), xlCell('Spät', { align: 'left' }), xlCell(''),
        xlCell('N', { fill: XL_COLORS.N, bold: true }), xlCell('Nacht', { align: 'left' }), xlCell(''),
        xlCell('U', { fill: XL_COLORS.U }), xlCell('Urlaub', { align: 'left' }), xlCell(''),
        xlCell('AZV', { fill: XL_COLORS.AZV }), xlCell('AZV', { align: 'left' }), xlCell(''),
        xlCell('RTH', { fill: XL_COLORS.RTH }), xlCell('RTH', { align: 'left' }), xlCell(''),
        xlCell('ZU', { fill: XL_COLORS.U }), xlCell('Zusatzurlaub', { align: 'left' }), xlCell(''),
        xlCell('K', { fill: XL_COLORS.U }), xlCell('Krank', { align: 'left' }), xlCell(''),
        xlCell('WB', { fill: XL_COLORS.U }), xlCell('Weiterbildung', { align: 'left' }), xlCell(''),
        xlCell('RRTH', { fill: XL_COLORS.RTH }), xlCell('Redundanz-RTH', { align: 'left' }), xlCell(''),
        xlCell('NEF', { fill: XL_COLORS.RTH }), xlCell('Notarzt', { align: 'left' }), xlCell(''),
        xlCell('', { fill: XL_COLORS.weekend }), xlCell('WE/Feiertag', { align: 'left' })]);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const nameWidth = Math.max(14, ...active.map(e => String(e.name).length + 2));
    ws['!cols'] = [{ wch: nameWidth }, { wch: 5 }, ...Array.from({ length: days }, () => ({ wch: 4.5 }))];
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: Math.min(days + 1, 12) } }];
    return ws;
}

function buildStatsSheet() {
    const mk = monthKey();
    const active = monthEmployees().filter(e => e.percent > 0);
    const head = { bold: true, fill: XL_COLORS.head, color: 'FFFFFF' };
    const cols = ['Mitarbeiter', '%', 'Rolle', 'Soll (h)', 'Ist (h)', 'Differenz (h)', 'Übertrag Vormonat (h)', 'Saldo Monatsende (h)',
        'Früh', 'Spät', 'Nacht', 'Wochenende', 'AZV', 'Urlaub', 'RTH'];
    const rows = [[xlCell(`Statistik ${MONTHS[data.currentMonth - 1]} ${data.currentYear}`, { bold: true, align: 'left' })],
        cols.map((c, i) => xlCell(c, { ...head, align: i === 0 ? 'left' : 'center' }))];
    const r1 = v => Math.round(v * 10) / 10;
    const num = (v, signed) => xlCell(r1(v), { fmt: signed ? '+0.0;-0.0;0' : '0.0', color: signed && v < 0 ? 'C00000' : undefined });
    for (const emp of active) {
        const s = computeMonthStats(emp.id, mk) || {};
        const full = findEmployee(emp.id);
        let carry = 0;
        try { carry = full ? overtimeCarry(full, mk).value || 0 : 0; } catch (e) { carry = 0; }
        const diff = (s.actual || 0) - (s.target || 0);
        rows.push([xlCell(emp.name, { align: 'left', bold: true }), xlCell(emp.percent), xlCell(emp.role || ''),
            num(s.target || 0), num(s.actual || 0), num(diff, true), num(carry, true), num(carry + diff, true),
            xlCell(s.early || 0), xlCell(s.late || 0), xlCell(s.night || 0), xlCell(s.weekend || 0),
            xlCell(s.azv || 0), xlCell(s.vacation || 0), xlCell(s.rth || 0)]);
    }
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const nameWidth = Math.max(14, ...active.map(e => String(e.name).length + 2));
    ws['!cols'] = cols.map((c, i) => ({ wch: i === 0 ? nameWidth : Math.max(7, c.length + 2) }));
    return ws;
}

// SheetJS kann keine fixierten Zeilen/Spalten schreiben → in der fertigen Datei nachtragen
function xlFreeze(bytes, sheetNo, xSplit, ySplit, topLeft) {
    try {
        const cfb = XLSX.CFB.read(new Uint8Array(bytes), { type: 'array' });
        const idx = cfb.FullPaths.findIndex(p => p.endsWith(`xl/worksheets/sheet${sheetNo}.xml`));
        const f = idx >= 0 ? cfb.FileIndex[idx] : null;
        if (!f || !f.content) return bytes;
        let xml = new TextDecoder().decode(new Uint8Array(f.content));
        const pane = `<sheetView workbookViewId="0"><pane xSplit="${xSplit}" ySplit="${ySplit}" topLeftCell="${topLeft}" activePane="bottomRight" state="frozen"/></sheetView>`;
        xml = xml.replace(/<sheetView workbookViewId="0"\s*\/>/, pane);
        f.content = new TextEncoder().encode(xml);
        f.size = f.content.length;
        return XLSX.CFB.write(cfb, { fileType: 'zip', type: 'array' });
    } catch (e) {
        console.warn('Fixieren nicht möglich', e);
        return bytes;
    }
}

function buildWorkbookBytes() {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, buildPlanSheet(), 'Dienstplan');
    XLSX.utils.book_append_sheet(wb, buildStatsSheet(), 'Statistik');
    let bytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array', cellStyles: true });
    bytes = xlFreeze(bytes, 1, 2, 3, 'C4');
    bytes = xlFreeze(bytes, 2, 1, 2, 'B3');
    return bytes;
}

function exportExcel() {
    if (!data.currentPlan) { showToast('Kein Plan!', 'error'); return; }
    const bytes = buildWorkbookBytes();
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Dienstplan_${MONTHS[data.currentMonth - 1]}_${data.currentYear}.xlsx`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    showToast('Excel-Datei erstellt!', 'success');
    offerLockAfterExport();
}

// Nach dem Export: Monat gleich abschließen?
function offerLockAfterExport() {
    if (isMonthLocked() || !data.currentPlan) return;
    const name = `${MONTHS[data.currentMonth - 1]} ${data.currentYear}`;
    askConfirm('Monat jetzt abschließen?', `${name} ist exportiert. Jetzt abschließen 🔒? Danach können Plan und Wünsche nicht mehr geändert werden (Freigeben ist jederzeit möglich).`, 'Abschließen', () => {
        if (!data.lockedMonths) data.lockedMonths = {};
        data.lockedMonths[monthKey()] = true;
        saveData(); renderPlan(); showToast('Monat abgeschlossen 🔒', 'success');
    });
}
