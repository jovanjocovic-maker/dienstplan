// Pokretanje generisanja (150 simulacija, najbolja pobedjuje)
// ==========================================
// ========== JOVANS ALGORITHMUS ==========
// ==========================================

function generatePlan() {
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
