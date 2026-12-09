"""
Gemeinsame Hilfen für die automatischen Tests.

Voraussetzungen (einmalig):
    pip install playwright
    python -m playwright install chromium      # oder Umgebungsvariable CHROME=/pfad/zu/chrome

Alle Tests laufen gegen dist/dienstplaner.html (vorher: python3 tools/build.py).
Kein Internet nötig – GitHub wird simuliert (MOCK).
"""
import os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "dist" / "dienstplaner.html").as_uri()
TESTS = Path(__file__).resolve().parent

def launch(p):
    exe = os.environ.get("CHROME")
    if not exe:
        for c in ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"]:
            if os.path.exists(c): exe = c; break
    return p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()

def offline(page_or_ctx):
    """Alle Internet-Anfragen blockieren (Test läuft komplett lokal)."""
    page_or_ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())

results = []
def check(name, cond, detail=""):
    results.append(bool(cond)); print(("✅" if cond else "❌"), name, detail)

def finish():
    ok = sum(results); print("UKUPNO:", ok, "/", len(results))
    sys.exit(0 if ok == len(results) else 1)

# Simulierter GitHub-Server (im localStorage des Test-Browsers)
MOCK = r"""
(() => {
  const S = () => JSON.parse(localStorage.getItem('MOCK') || '{"file":null,"sha":0,"puts":0,"conflictOnce":false}');
  const W = s => localStorage.setItem('MOCK', JSON.stringify(s));
  window.fetch = async (url, opt={}) => {
    const s = S(); const auth = (opt.headers||{})['Authorization'];
    const R = (status, body) => ({ status, ok: status<300, json: async()=>body });
    if (auth !== 'Bearer TESTTOKEN') return R(401, {});
    if (url.includes('/contents/')) {
      if ((opt.method||'GET') === 'GET') return s.file ? R(200, {content: s.file, sha: 'sha'+s.sha}) : R(404, {});
      const body = JSON.parse(opt.body);
      if (s.conflictOnce) { s.conflictOnce=false; s.sha++; W(s); return R(409, {}); }
      if (s.file && body.sha !== 'sha'+s.sha) return R(409, {});
      s.file = body.content; s.sha++; s.puts++; W(s); return R(200, {content:{sha:'sha'+s.sha}});
    }
    return R(200, {});
  };
})();
"""
