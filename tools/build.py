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

html = read("index.html")

# <link rel="stylesheet" href="css/...">  ->  <style>...</style>
def inline_css(m):
    return "<style>\n" + read(m.group(1)) + "</style>"
html = re.sub(r'<link rel="stylesheet" href="(css/[^"]+)">', inline_css, html)

# <script src="js/..."></script>  ->  <script>...</script>
def inline_js(m):
    return "<script>\n" + read(m.group(1)) + "</script>"
html = re.sub(r'<script src="((?:js|vendor)/[^"]+)"></script>', inline_js, html)

os.makedirs(os.path.join(ROOT, "dist"), exist_ok=True)
out = os.path.join(ROOT, "dist", "dienstplaner.html")
with open(out, "w", encoding="utf-8") as f:
    f.write(html)
print("Fertig:", os.path.relpath(out, ROOT))
