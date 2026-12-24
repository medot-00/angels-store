#!/usr/bin/env python3
"""Give every page file a new version mark (?v=...) so phones load the new code right away
instead of a copy cached for up to 10 minutes. Run before each push:  python3 tools/stamp.py"""
import pathlib, re, time
root = pathlib.Path(__file__).resolve().parent.parent
v = time.strftime('%Y%m%d%H%M%S')
spec = re.compile(r"""(['"])((?:\./|\.\./)[^'"]+?\.js)(?:\?v=[0-9]+)?\1""")
for f in list((root / 'js').rglob('*.js')):
    s = f.read_text(encoding='utf-8')
    n = spec.sub(lambda m: f"{m[1]}{m[2]}?v={v}{m[1]}", s)
    if n != s: f.write_text(n, encoding='utf-8')
for f in [root / 'index.html', root / 'demo' / 'index.html']:
    if not f.exists(): continue
    s = f.read_text(encoding='utf-8')
    n = re.sub(r"""((?:src|href)=")((?:js|css)/[^"?]+\.(?:js|css)|config\.js|demo/demo-config\.js|demo-config\.js)(?:\?v=[0-9]+)?(")""",
               lambda m: f"{m[1]}{m[2]}?v={v}{m[3]}", s)
    if n != s: f.write_text(n, encoding='utf-8')
print('stamped', v)
