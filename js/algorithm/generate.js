// Plan erzeugen (150 Simulationen, die beste gewinnt)
// ==========================================
// ========== JOVANS ALGORITHMUS ==========
// ==========================================

function generatePlan() {
    if (data.currentPlan) {
        askConfirm('Plan neu erstellen?', `Für ${MONTHS[data.currentMonth - 1]} ${data.currentYear} gibt es schon einen Plan. Neu generieren? Manuelle Änderungen gehen verloren.`, 'Neu generieren', runGeneratePlan);
        return;
    }
    runGeneratePlan();
}

function runGeneratePlan() {
    showToast('Generiere...');
    setTimeout(() => {
        let best = null;
        for (let i = 0; i < 150; i++) {
            const r = simulate();
            if (r && (!best || r.score < best.score)) best = r;
        }
        if (best) {
            data.currentPlan = best.plan;
            data.currentStats = best.stats;
            saveData(); renderPlan();
            showToast(`Fertig!`, 'success');
        } else {
            showToast('Fehler!', 'error');
        }
    }, 50);
}
