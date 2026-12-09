# Radio-process raw voice lines to match the game's original radio chatter:
# 1450 Hz key-up beep, squelch burst, light hiss under a clear 400 Hz-4.5 kHz voice,
# squelch tail on release, peak-normalised to 0.92.
# usage: python tools/radio-voice.py <indir> <outdir>
import sys, os, wave, numpy as np
from scipy.signal import butter, lfilter
src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
rng = np.random.default_rng(7)

def hiss(n, sr):
    b, a = butter(2, [300 / (sr / 2), 6000 / (sr / 2)], btype='band')
    x = lfilter(b, a, rng.normal(0, 1, n))
    return x / (np.sqrt(np.mean(x * x)) + 1e-9)

for f in sorted(os.listdir(src)):
    if not f.endswith('.wav'): continue
    w = wave.open(os.path.join(src, f)); sr = w.getframerate()
    x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768.0
    w.close()
    nz = np.nonzero(np.abs(x) > 0.01)[0]
    if len(nz): x = x[max(0, nz[0] - 100): nz[-1] + 200]              # trim silence
    b, a = butter(4, 400 / (sr / 2), btype="high"); x = lfilter(b, a, x)
    b, a = butter(2, 4500 / (sr / 2), btype='low'); x = lfilter(b, a, x)
    x = x / (np.max(np.abs(x)) + 1e-9)
    x = np.tanh(x * 1.4) / np.tanh(1.4)                                # light drive
    ms = lambda t: int(t * sr / 1000)
    # key-up: beep (sine-windowed), squelch burst, short gap
    nb = ms(45); t = np.arange(nb) / sr
    beep = 0.20 * np.sin(2 * np.pi * 1450 * t) * np.sin(np.pi * t / t[-1])
    nq = ms(55); burst = 0.30 * hiss(nq, sr) * np.exp(-np.linspace(0, 1.8, nq))
    gap1, gap2 = np.zeros(ms(70)), np.zeros(ms(60))
    # release: squelch tail
    nt = ms(140); tail = 0.32 * hiss(nt, sr) * np.exp(-np.linspace(0, 3.5, nt))
    y = np.concatenate([beep, burst, gap1, x, gap2, tail])
    bed = 0.028 * hiss(len(y), sr)                                     # static under everything
    bed[:nb] *= np.linspace(0, 1, nb)
    bed[-ms(20):] *= np.linspace(1, 0, ms(20))
    y = y + bed
    y = y / np.max(np.abs(y)) * 0.92
    out = (y * 32767).astype(np.int16)
    o = wave.open(os.path.join(dst, f), 'wb'); o.setnchannels(1); o.setsampwidth(2); o.setframerate(sr); o.writeframes(out.tobytes()); o.close()
    print(f, round(len(out) / sr, 2), 's')
