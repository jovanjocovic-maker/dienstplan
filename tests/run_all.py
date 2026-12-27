"""
Alle Tests nacheinander ausführen:
    python3 tools/build.py && python3 tests/run_all.py          # schnell (ohne Stresstest)
    python3 tests/run_all.py --stress                            # inkl. Stresstest (ca. 2–3 Min.)
"""
import subprocess, sys, time
from pathlib import Path
T = Path(__file__).resolve().parent
TESTS = ["algo_test.py", "carry_test.py", "month_test.py", "profile_test.py", "fair_test.py", "rth_test.py",
         "feature_test.py", "lock_test.py", "conflict_test.py", "team_keep_test.py", "sp_import_test.py", "sp_codes_test.py", "absence_test.py", "shift_wish_test.py", "nef_test.py", "vacation_weekend_test.py", "pull_test.py", "worktime_test.py", "edit_warning_test.py", "late_absence_test.py", "upgrade_test.py", "stress_ui.py"]
if "--stress" in sys.argv:
    TESTS += ["stress_algorithm.py 2026", "stress_algorithm.py 7", "stress_algorithm.py 99", "year_stress.py 1 2027", "year_stress.py 3 2027"]
failed = []
t0 = time.time()
for t in TESTS:
    parts = t.split()
    r = subprocess.run([sys.executable, str(T / parts[0]), *parts[1:]], cwd=T, capture_output=True, text=True)
    last = [l for l in r.stdout.splitlines() if l.startswith("UKUPNO")]
    status = "OK " if r.returncode == 0 else "FEHLER"
    print(f"{status} {t:28s} {last[-1] if last else ''}")
    if r.returncode != 0:
        failed.append(t)
        for l in r.stdout.splitlines():
            if l.startswith("❌"): print("      ", l[:200])
        if r.stderr.strip(): print("      ", r.stderr.strip().splitlines()[-1][:200])
print(f"\n{len(TESTS) - len(failed)}/{len(TESTS)} Testdateien OK ({round(time.time() - t0)} s)")
sys.exit(1 if failed else 0)
