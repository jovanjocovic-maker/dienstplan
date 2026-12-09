// Cuvanje u localStorage + Backup/Restore (JSON)
function saveData() { localStorage.setItem('dienstplaner_v15', JSON.stringify(data)); }

// ========== BACKUP / RESTORE ==========
function exportBackup() {
    const dataStr = JSON.stringify(data);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Dienstplan_Backup_${data.currentYear}.json`;
    a.click();
    showToast('Backup preuzet!', 'success');
}

function importBackup(e) {
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const imported = JSON.parse(e.target.result);
            data = {...data, ...imported};
            saveData();
            renderAll();
            showToast('Backup uspešno učitan!', 'success');
        } catch(err) {
            showToast('Greška pri učitavanju!', 'error');
        }
    };
    reader.readAsText(file);
    e.target.value = ''; // Reset input
}
