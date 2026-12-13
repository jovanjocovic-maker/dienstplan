#!/usr/bin/env python3
"""
Spaja sve fajlove (css/ + js/) u JEDAN html fajl: dist/dienstplaner.html

Zasto: iPad/iPhone cesto ne ucitava dodatne fajlove kad se index.html otvori
direktno iz aplikacije Fajlovi. Jedan fajl radi svuda.

Pokretanje (iz glavnog foldera projekta):
    python3 tools/build.py
"""
import os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def read(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
        return f.read()

# Version aus js/core/config.js in index.html übernehmen (Anzeige + ?v=… gegen alten Browser-Cache)
ver = re.search(r"const APP_VERSION = '([^']+)'", read("js/core/config.js")).group(1)
idx = read("index.html")
idx2 = re.sub(r'(<script src="(?:js|vendor)/[^"?]+)(?:\?v=[^"]*)?"', lambda m: f'{m.group(1)}?v={ver}"', idx)
idx2 = re.sub(r'(<link rel="stylesheet" href="css/[^"?]+)(?:\?v=[^"]*)?"', lambda m: f'{m.group(1)}?v={ver}"', idx2)
idx2 = re.sub(r'(<span id="appVersion" class="app-version">)v[^<]*(</span>)', lambda m: f'{m.group(1)}v{ver}{m.group(2)}', idx2)
if idx2 != idx:
    with open(os.path.join(ROOT, "index.html"), "w", encoding="utf-8") as f:
        f.write(idx2)
    print("index.html auf Version", ver, "gesetzt")

html = read("index.html")

# <link rel="stylesheet" href="css/...">  ->  <style>...</style>
def inline_css(m):
    return "<style>\n" + read(m.group(1).split("?")[0]) + "</style>"
html = re.sub(r'<link rel="stylesheet" href="(css/[^"]+)">', inline_css, html)

# <script src="js/..."></script>  ->  <script>...</script>
def inline_js(m):
    return "<script>\n" + read(m.group(1).split("?")[0]) + "</script>"
html = re.sub(r'<script src="((?:js|vendor)/[^"]+)"></script>', inline_js, html)

os.makedirs(os.path.join(ROOT, "dist"), exist_ok=True)
out = os.path.join(ROOT, "dist", "dienstplaner.html")
with open(out, "w", encoding="utf-8") as f:
    f.write(html)
print("Fertig:", os.path.relpath(out, ROOT))
