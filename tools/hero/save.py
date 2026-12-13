# Pulls the PNG data URLs out of the dumped hero page and writes one file per image.
import base64, html, os, re, sys
dom = open(sys.argv[1], encoding='utf-8').read()
out = sys.argv[2]
if 'id="status">done' not in dom:
    sys.exit('render page did not finish')
for name, data in re.findall(r'<pre data-id="([^"]+)">([^<]*)</pre>', dom):
    data = html.unescape(data)
    if not data.startswith('data:image/png;base64,'):
        print('skipped', name); continue
    b = base64.b64decode(data.split(',', 1)[1])
    open(os.path.join(out, name + '.png'), 'wb').write(b)
    print(f'{name}: {len(b) // 1024} KB')
