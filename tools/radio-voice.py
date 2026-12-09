# Radio-process raw voice lines: band-limit, light drive, faint static, squelch clicks.
# usage: python tools/radio-voice.py <indir> <outdir>
import sys, os, wave, numpy as np
from scipy.signal import butter, lfilter
src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
rng = np.random.default_rng(7)
for f in sorted(os.listdir(src)):
    if not f.endswith('.wav'): continue
    w = wave.open(os.path.join(src, f)); sr = w.getframerate()
    x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    w.close()
    nz = np.nonzero(np.abs(x) > 0.01)[0]
    if len(nz): x = x[max(0, nz[0] - 300): nz[-1] + 1200]          # trim silence
    b, a = butter(4, [320 / (sr / 2), 3100 / (sr / 2)], btype='band'); x = lfilter(b, a, x)
    x = x / (np.max(np.abs(x)) + 1e-6)
    x = np.tanh(x * 2.2) / np.tanh(2.2)                               # radio drive
    x = x * 0.85 + rng.normal(0, 0.012, len(x))                       # static
    click = lambda n: rng.normal(0, 0.35, n) * np.linspace(1, 0, n)
    x = np.concatenate([click(220), np.zeros(400), x, np.zeros(300), click(300)])
    out = (np.clip(x, -1, 1) * 32767 * 0.9).astype(np.int16)
    o = wave.open(os.path.join(dst, f), 'wb'); o.setnchannels(1); o.setsampwidth(2); o.setframerate(sr); o.writeframes(out.tobytes()); o.close()
    print(f, round(len(out) / sr, 2), 's')
