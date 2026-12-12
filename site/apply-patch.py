#!/usr/bin/env python3
"""Apply the community-layer integration to a copy of RiyadhParks index.html.

Usage: python3 apply-patch.py <index.html> <output.html> [api-base]
Every patch is an exact-match replacement; the script fails loudly if the
source file no longer matches what it expects.
"""
import sys, json, re, hashlib

src_path, out_path = sys.argv[1], sys.argv[2]
api_base = sys.argv[3] if len(sys.argv) > 3 else ''
sitekey = sys.argv[4] if len(sys.argv) > 4 else ''
privacy_url = sys.argv[5] if len(sys.argv) > 5 else ''
if api_base and not re.fullmatch(r'https://[A-Za-z0-9.-]+/[A-Za-z0-9/_-]+[.]html',privacy_url): sys.exit('Approved HTTPS privacy notice required')
if api_base and (not re.fullmatch(r'https://[a-z0-9.-]+', api_base) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', sitekey)):
    sys.exit('Expected HTTPS API origin and Turnstile site key')
src = open(src_path, encoding='utf-8').read()
if api_base and hashlib.sha256(src.encode()).hexdigest() != open(__file__.replace('apply-patch.py','base-index.sha256')).read().strip():
    sys.exit('Base source changed. Re-review before building for launch.')

# Build only from the checked production editor release. Keep its escaping and
# embedded park data; community.js replaces the read-only overlay loader.
loader='  <script src="park-editor-overlay.js"></script>\n'
if src.count(loader)!=1: sys.exit('Expected the verified editor overlay')
src=src.replace(loader,'',1)
patches = []

# 1) Header: "شارك معلومة" button before the locate button
old = '''      <button id="locateBtn" type="button"'''
new = '''      <button id="communityBtn" type="button" class="inline-flex items-center gap-1.5 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 text-xs sm:text-sm font-semibold px-3 py-2 rounded-xl shadow-sm transition cursor-pointer">
        <i data-lucide="message-square-plus" class="w-4 h-4"></i>
        <span>شارك معلومة</span>
      </button>

      <button id="locateBtn" type="button"'''
patches.append(('header community button', old, new))

# 2) Popup: suggest-correction action
old = '''            <div class="flex gap-1.5 mt-2">
              <a href="${rpMapUrl(park)}" target="_blank" rel="noopener noreferrer" style="color:#ffffff !important;" class="flex-1 text-center bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold py-1.5 px-2 rounded-lg shadow-sm">خرائط جوجل</a>
            </div>'''
new = '''            ${park.visitorRating ? `<div class="text-xs text-teal-700">تقييمات زوار الدليل: ★ ${Number(park.visitorRating.avg)} (${Number(park.visitorRating.count)}) <button type="button" data-rp-action="read" data-park-id="${park.id}">قراءة</button></div>` : ''}
            <div class="flex gap-1.5 mt-2">
              <a href="${rpMapUrl(park)}" target="_blank" rel="noopener noreferrer" style="color:#ffffff !important;" class="flex-1 text-center bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold py-1.5 px-2 rounded-lg shadow-sm">خرائط جوجل</a>
              <button type="button" data-rp-action="correction" data-park-id="${park.id}" class="text-[11px] font-semibold text-slate-500 hover:text-emerald-700 border border-slate-200 hover:border-emerald-300 px-2 rounded-lg bg-white">اقترح تعديل</button>
            </div>'''
new += '\n            <button type="button" class="text-xs font-bold text-teal-700" data-rp-action="review" data-park-id="${park.id}">قيّم الحديقة</button>'
patches.append(('popup community actions', old, new))

# 3) Load community module before </body>
old = '''</body>'''
new = '''  <script>window.RP_API_BASE = ''' + json.dumps(api_base) + '; window.RP_SITE_KEY = ' + json.dumps(sitekey) + '; window.RP_PRIVACY_URL = ' + json.dumps(privacy_url) + ''';</script>
  <script src="community.js"></script>
</body>'''
patches.append(('community script tag', old, new))

for name, old, new in patches:
    count = src.count(old)
    if count != 1:
        print(f'FAIL: patch "{name}" matched {count} times (expected 1)')
        sys.exit(1)
    src = src.replace(old, new, 1)
    print(f'applied: {name}')

src=src.replace('data-park-id="${park.id}"','data-park-id="${rpEscape(park.id)}"')
open(out_path, 'w', encoding='utf-8').write(src)
print('wrote', out_path)
