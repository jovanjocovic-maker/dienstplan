// Plan erzeugen (150 Simulationen, die beste gewinnt)
// ==========================================
// ========== JOVANS ALGORITHMUS ==========
// ==========================================

// Der Plan wird immer für den Monat erstellt, der beim Klick angezeigt war.
// Während der Erstellung sind Monatswechsel und „Generieren“ gesperrt.
let generatingMonth = null;

function generatePlan() {
    if (generatingMonth) return;
    if (guardLocked()) return;
    if (guardMonthOrder()) return;
    const target = { y: data.currentYear, m: data.currentMonth };
    if (data.currentPlan) {
        askConfirm('Plan neu erstellen?', `Für ${MONTHS[target.m - 1]} ${target.y} gibt es schon einen Plan. Neu generieren? Manuelle Änderungen gehen verloren.`, 'Neu generieren', () => runGeneratePlan(target));
        return;
    }
    runGeneratePlan(target);
}

function setGenerating(target) {
    generatingMonth = target ? monthKey(target.y, target.m) : null;
    document.querySelectorAll('.month-nav button, .btn-generate').forEach(b => { b.disabled = !!target; b.style.opacity = target ? 0.4 : ''; });
}

function runGeneratePlan(target = { y: data.currentYear, m: data.currentMonth }) {
    if (generatingMonth) return;
    // Zum Zielmonat wechseln, falls inzwischen ein anderer angezeigt wird
    if (data.currentYear !== target.y || data.currentMonth !== target.m) {
        storeCurrentPlan();
        data.currentYear = target.y; data.currentMonth = target.m;
        loadCurrentPlan(); updateMonthLabel(); renderAll();
    }
    const label = `${MONTHS[target.m - 1]} ${target.y}`;
    setGenerating(target);
    showToast(`⏳ Erstelle Plan für ${label}…`);
    setTimeout(() => {
        try {
            let best = null;
            for (let i = 0; i < 150; i++) {
                const r = simulate();
                if (r && (!best || r.score < best.score)) best = r;
            }
            if (best) {
                data.currentPlan = best.plan;
                data.currentStats = best.stats;
                // Wann und mit welcher Version erstellt (Anzeige über dem Plan)
                (data.planInfo ||= {})[monthKey(target.y, target.m)] = { at: new Date().toISOString(), v: APP_VERSION };
                saveData(); renderPlan();
                showToast(`Fertig! Plan für ${label} erstellt`, 'success');
            } else {
                showToast('Fehler!', 'error');
            }
        } finally {
            setGenerating(null);
        }
    }, 50);
}
