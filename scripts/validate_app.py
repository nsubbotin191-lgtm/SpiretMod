#!/usr/bin/env python3
"""Static safety checks for the single-file SpiretMod web app."""
from html.parser import HTMLParser
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
HTML = ROOT / "index.html"
source = HTML.read_text(encoding="utf-8")

class ScriptParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.scripts = []
        self.current = None
    def handle_starttag(self, tag, attrs):
        if tag.lower() == "script":
            attrs = dict(attrs)
            self.current = {"attrs": attrs, "parts": []}
    def handle_data(self, data):
        if self.current is not None:
            self.current["parts"].append(data)
    def handle_endtag(self, tag):
        if tag.lower() == "script" and self.current is not None:
            self.scripts.append(self.current)
            self.current = None

parser = ScriptParser()
parser.feed(source)
parser.close()

inline = [
    "".join(s["parts"])
    for s in parser.scripts
    if not s["attrs"].get("src")
    and s["attrs"].get("type", "").lower() not in ("application/json", "application/ld+json", "importmap")
]
if not inline:
    raise SystemExit("FAIL: no inline JavaScript found")

with tempfile.TemporaryDirectory() as tmp:
    for index, code in enumerate(inline):
        path = Path(tmp) / f"inline-{index}.js"
        path.write_text(code, encoding="utf-8")
        result = subprocess.run(["node", "--check", str(path)], text=True, capture_output=True)
        if result.returncode:
            print(f"FAIL: inline script {index} has a JavaScript syntax error")
            print(result.stderr)
            raise SystemExit(result.returncode)

# Also syntax-check the standalone E2EE browser modules. They are loaded as
# deferred scripts and are not covered by the inline-script parser above.
external_js = [
    "assets/spiret-e2ee-vault.js",
    "assets/spiret-e2ee-settings.js",
    "assets/spiret-e2ee-policy.js",
    "assets/spiret-e2ee-device-store.js",
]
for relative in external_js:
    path = ROOT / relative
    if not path.is_file():
        raise SystemExit(f"FAIL: required JavaScript module missing: {relative}")
    result = subprocess.run(["node", "--check", str(path)], text=True, capture_output=True)
    if result.returncode:
        print(f"FAIL: JavaScript module {relative} has a syntax error")
        print(result.stderr)
        raise SystemExit(result.returncode)

required = [
    'id="startupSplash"',
    'id="auth"',
    'async function startApp()',
    'async function enterApp()',
    "supabaseClient.auth.getSession()",
    "document.addEventListener('DOMContentLoaded'",
]
for token in required:
    if token not in source:
        raise SystemExit(f"FAIL: required startup marker missing: {token}")

# The splash must not disappear on a timer independently of successful app/auth startup.
style_blocks = re.findall(r"<style\b[^>]*>(.*?)</style>", source, re.I | re.S)
if any(re.search(r"#startupSplash\s*\{[^}]*animation\s*:\s*splashFailsafe", css, re.S) for css in style_blocks):
    raise SystemExit("FAIL: independent CSS splash failsafe detected")

# Reject accidental literal backslash-n text at script boundaries (a previous regression).
if re.search(r"\\n\s*</script>", source):
    raise SystemExit("FAIL: literal \\n immediately before script close")

print(f"PASS: {len(inline)} inline scripts passed node --check")
print("PASS: startup markers and splash safety invariants present")
