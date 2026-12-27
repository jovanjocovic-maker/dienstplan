// Runs inside the page. window.__stress(scenarios) -> results
window.__checkPlan = function(mk) {
  const e = data.plans[mk]; if (!e || !e.plan) return { error: 'kein Plan' };
  const P = e.plan; const [y, m] = mk.split('-').map(Number);
  const H = getHolidays(y); const days = getDaysInMonth(y, m);
  const wk = d => { const dt = new Date(y, m-1, d); const iso = `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`; return dt.getDay()===0||dt.getDay()===6||H.has(iso); };
  const emps = monthEmployees(mk); const act = new Set(emps.filter(x=>x.percent>0).map(x=>x.id));
  const role = id => emps.find(x=>x.id===id)?.role;
  const SH = Object.keys(SHIFT_TYPES);
  const sl = (d,id) => SH.filter(s => P[`${d}_${s}`]===id).concat(P[`${d}_RTH_${id}`] ? ['RTH'] : []);
  const early = ['Frueh','Frueh2','WE_Tag','RTH'], dayS = ['Frueh','Frueh2','Spaet','WE_Tag','RTH'], nightS = ['Nacht','WE_Nacht'];
  const v = []; const add = (t, msg) => v.push(t + ': ' + msg);
  // keys
  for (const k of Object.keys(P)) {
    const d = parseInt(k); if (!(d>=1 && d<=days)) add('KEY', k);
    const val = P[k]; if (typeof val === 'string' && !act.has(val)) add('ID', `${k}=${val} nicht aktiv`);
    const mm = k.match(/^(\d+)_(AZV|Urlaub)_(.+)$/); if (mm && !act.has(mm[3])) add('ID', k);
  }
  // prev month carry
  const pk = addMonths(mk, -1); const prev = data.plans[pk]?.plan; let pl = 0;
  if (prev) { const [py, pm] = pk.split('-').map(Number); pl = getDaysInMonth(py, pm); }
  const prevSl = (d,id) => prev ? SH.filter(s => prev[`${d}_${s}`]===id).concat(prev[`${d}_RTH_${id}`] ? ['RTH'] : []) : [];
  let gaps = 0, faMiss = 0, maxNightRun = 0, maxWorkRun = 0;
  for (let d = 1; d <= days; d++) {
    const we = wk(d);
    const req = we ? REQUIRED_WEEKEND : REQUIRED_WEEKDAY;
    for (const s of req) if (!P[`${d}_${s}`]) gaps++;
    for (const s of (we ? REQUIRED_WEEKDAY : REQUIRED_WEEKEND)) if (P[`${d}_${s}`]) add('SLOT', `Tag ${d} ${s} am falschen Tagtyp`);
    if (!we && (P[`${d}_Frueh`]||P[`${d}_Frueh2`]) && !['Frueh','Frueh2'].some(s=>role(P[`${d}_${s}`])==='FA')) {
      const faAvail = emps.some(x=>x.role==='FA'&&x.percent>0);
      if (faAvail) faMiss++;
    }
    if (P[`${d}_Frueh`] && P[`${d}_Frueh`] === P[`${d}_Frueh2`]) add('DOPPELT', `Tag ${d} gleiche Person Früh+Früh2`);
    for (const x of emps) {
      const s = sl(d, x.id); const azv = !!P[`${d}_AZV_${x.id}`];
      if (s.length > 1) add('DOPPELT', `Tag ${d} ${x.name} ${s}`);
      if (s.length && azv) add('DOPPELT', `Tag ${d} ${x.name} Dienst + AZV`);
      const w = data.wishes[`${y}-${m}-${d}`]?.[x.id] || '';
      if ((w==='Urlaub'||w==='FREI') && s.length) add('WUNSCH', `Tag ${d} ${x.name} ${w} aber ${s}`);
      if (w==='KEIN_Frueh' && s.some(q=>early.includes(q))) add('WUNSCH', `Tag ${d} ${x.name} KEIN_Frueh`);
      if (w==='KEIN_Spaet' && s.includes('Spaet')) add('WUNSCH', `Tag ${d} ${x.name} KEIN_Spaet`);
      if (w==='KEIN_Nacht' && s.some(q=>nightS.includes(q))) add('WUNSCH', `Tag ${d} ${x.name} KEIN_Nacht`);
      if (w==='KEIN_WE' && s.some(q=>q.startsWith('WE_'))) add('WUNSCH', `Tag ${d} ${x.name} KEIN_WE`);
      if (w==='RTH' && !(s.length===1 && s[0]==='RTH')) add('RTH', `Tag ${d} ${x.name} RTH-Wunsch aber ${s}`);
      // permanent rules
      const wd = (new Date(y, m-1, d).getDay()+6)%7;
      const rules = data.permanentRules.filter(r=>r.employee===x.id && r.weekdays.includes(wd));
      if (rules.length && s.length && SHIFT_TYPES[s[0]]) { const t = {F:'Frueh',S:'Spaet',N:'Nacht'}[SHIFT_TYPES[s[0]].type]; if (!rules.some(r=>r.allowedShifts.includes(t))) add('REGEL', `Tag ${d} ${x.name} ${s[0]}`); }
      // rest rules (within month and from previous month)
      const yS = d>1 ? sl(d-1, x.id) : prevSl(pl, x.id);
      const y2 = d>2 ? sl(d-2, x.id) : (d===2 ? prevSl(pl, x.id) : prevSl(pl-1, x.id));
      if (yS.includes('Spaet') && s.some(q=>early.includes(q))) add('RUHE', `Tag ${d} ${x.name} Früh nach Spät`);
      if (yS.some(q=>nightS.includes(q)) && s.some(q=>dayS.includes(q))) add('RUHE', `Tag ${d} ${x.name} Tagdienst nach Nacht`);
    }
  }
  for (const x of emps) {
    let nr = 0, wr = 0;
    if (prev) { for (let d = pl; d >= 1 && prevSl(d, x.id).length; d--) wr++; for (let d = pl; d >= 1 && prevSl(d, x.id).some(q=>nightS.includes(q)); d--) nr++; }
    for (let d = 1; d <= days; d++) {
      const s = sl(d, x.id);
      nr = s.some(q=>nightS.includes(q)) ? nr+1 : 0; maxNightRun = Math.max(maxNightRun, nr);
      if (nr > MAX_NIGHTS_IN_ROW) { add('NACHT', `${x.name} ${nr} Nächte am Stück bis Tag ${d}`); nr = -999; }
      wr = s.length ? wr+1 : 0; maxWorkRun = Math.max(maxWorkRun, wr);
      if (wr > MAX_CONSECUTIVE_WORKDAYS_FALLBACK) { add('SERIE', `${x.name} ${wr} Tage am Stück bis Tag ${d}`); wr = -999; }
    }
  }
  // Mind. 2 freie Tage in jedem 14-Tage-Zeitraum (auch über die Monatsgrenze)
  for (const x of emps) {
    const w = d => d >= 1 ? sl(d, x.id).length > 0 : prevSl(pl + d, x.id).length > 0;
    for (let s = prev ? -12 : 1; s + 13 <= days; s++) { let n = 0; for (let q = s; q < s + 14; q++) if (w(q)) n++; if (n > 12) { add('14TAGE', `${x.name} ${n} Arbeitstage ab ${s}`); break; } }
  }
  const st = e.stats || {}; const diffs = emps.filter(x=>x.percent>0 && st[x.id]).map(x=>st[x.id].actual - st[x.id].target);
  return { violations: v, gaps, faMiss, maxNightRun, maxWorkRun, minDiff: Math.min(...diffs), maxDiff: Math.max(...diffs) };
};

window.__generateSync = function(n = 150) {
  let best = null;
  for (let i = 0; i < n; i++) { const r = simulate(); if (r && (!best || r.score < best.score)) best = r; }
  if (best) { data.currentPlan = best.plan; data.currentStats = best.stats; saveData(); }
  return !!best;
};
