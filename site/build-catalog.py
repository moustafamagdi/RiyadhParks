#!/usr/bin/env python3
"""Derive both catalogs from the same reviewed checkout used for the site build."""
import json, re, sys
from pathlib import Path
root=Path(__file__).resolve().parent.parent
source=Path(sys.argv[1]).read_text()
parks=json.loads(re.search(r'const INITIAL_PARKS = (\[.*?\]);\n',source,re.S)[1])
safety=json.loads(re.search(r'const VERIFIED_SAFETY_META = (\{.*?\});\n',source,re.S)[1])
ids=[p['id'] for p in parks]
assert len(ids)==len(set(ids)) and all(re.fullmatch(r'[a-z0-9][a-z0-9-]{1,80}',i) for i in ids)
for p in parks:
    for k in ('rating','reviews','liveReviews'): p.pop(k,None)
    meta=safety.get(p['id'],{})
    for k in ('fenced','surface'): p[k]=meta.get(k)
    for key,flag in [('fenced',p['fenced'] is True),('rubber',p['surface']=='rubber')]:
        if flag and key not in p['features']: p['features'].append(key)
compact=lambda x: json.dumps(x,ensure_ascii=False,separators=(',',':'))
(root/'worker/base-ids.js').write_text('export default '+compact(sorted(ids))+';\n')
(root/'worker/base-ids.json').write_text(compact(sorted(ids)))
(root/'admin/parks-base.json').write_text(compact(parks))
print(f'Canonical catalog: {len(ids)} parks')
