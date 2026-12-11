# Pulls the WebP data URLs out of the dumped render page and writes one file per mech.
import base64, html, os, re, sys
dom = open(sys.argv[1], encoding='utf-8').read()
out = sys.argv[2]
if 'id="status">done' not in dom:
    sys.exit('render page did not finish')
n = 0
for mid, data in re.findall(r'<pre data-id="([^"]+)">([^<]*)</pre>', dom):
    data = html.unescape(data)
    if not data.startswith('data:image/webp;base64,'):
        print('skipped', mid); continue
    b = base64.b64decode(data.split(',', 1)[1])
    open(os.path.join(out, mid + '.webp'), 'wb').write(b)
    n += 1
    print(f'{mid}: {len(b) // 1024} KB')
print(n, 'sheets written')
