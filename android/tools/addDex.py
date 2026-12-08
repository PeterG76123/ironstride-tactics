# Rewrites the aapt2 APK into a clean zip with classes.dex added. Keeps each
# entry's compression (resources.arsc and media must stay stored).
import sys, zipfile
src, dex, out = sys.argv[1:4]
with zipfile.ZipFile(src) as zi, zipfile.ZipFile(out, 'w') as zo:
    for info in zi.infolist():
        ni = zipfile.ZipInfo(info.filename, date_time=(2026, 1, 1, 0, 0, 0))
        ni.compress_type = info.compress_type
        ni.external_attr = info.external_attr
        zo.writestr(ni, zi.read(info.filename))
    ni = zipfile.ZipInfo('classes.dex', date_time=(2026, 1, 1, 0, 0, 0))
    ni.compress_type = zipfile.ZIP_DEFLATED
    with open(dex, 'rb') as f:
        zo.writestr(ni, f.read())
