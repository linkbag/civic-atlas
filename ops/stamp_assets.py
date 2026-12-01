"""Stamp local module and stylesheet URLs so browsers fetch one coherent UI revision."""
import argparse
import hashlib
import json
import re
from pathlib import Path

DIST = Path(__file__).resolve().parents[1] / "dist"

def stamped_html():
    html = (DIST / "index.html").read_text(encoding="utf-8")
    assets = sorted([*DIST.glob("*.js"), *DIST.glob("*.css")])
    # Normalize platform line endings so a clean checkout always reproduces the stamp.
    digest = hashlib.sha256()
    for path in assets:
        digest.update(path.name.encode() + b"\0" + path.read_text(encoding="utf-8").encode() + b"\0")
    tag = digest.hexdigest()[:14]
    imports = {"./"+p.name: "./"+p.name+"?v="+tag for p in assets if p.suffix==".js"}
    html = re.sub(r'<script type="importmap".*?</script>\s*', "", html, flags=re.S)
    html = re.sub(r'((?:src|href)="[\w-]+\.(?:js|css))(?:\?v=[a-f0-9]+)?"', r'\1?v='+tag+'"',html)
    return html.replace('<script type="module"', '<script type="importmap">'+json.dumps({"imports":imports},separators=(",",":"))+'</script>\n<script type="module"')

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check",action="store_true")
    args=p.parse_args()
    path=DIST/"index.html"
    wanted=stamped_html()
    if args.check:
        if path.read_text(encoding="utf-8")!=wanted: raise SystemExit("Run python ops/stamp_assets.py to refresh UI asset URLs.")
    else:
        path.write_text(wanted,encoding="utf-8")

