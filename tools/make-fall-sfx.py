# Build the "mech falls over" sounds by layering the game's own SFX, one set per weight class:
#   grind<Class>_1..2.wav : straining, grinding steel while the mech teeters and topples (~1.3 s)
#   fall<Class>_1..3.wav  : the crash when it hits the ground (bigger, deeper and longer for heavier classes)
# Timing matches units.animateFall: teeter 0-0.55 s, topple 0.55-1.1 s, impact at 1.1 s (normal speed).
# usage: python tools/make-fall-sfx.py   (metal clatter sources live in tools/sfx-src/metal_*.wav)
import wave, numpy as np
from scipy.signal import butter, sosfilt, resample_poly, lfilter, fftconvolve
D = 'public/assets/sfx2/'
SR = 32000

def load(name):
    w = wave.open('tools/sfx-src/' + name + '.wav' if name.startswith('metal') else D + name + '.wav')
    sr, ch = w.getframerate(), w.getnchannels()
    a = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, ch).mean(1) / 32768.0
    if sr != SR: a = resample_poly(a, SR, sr)
    return a / (np.max(np.abs(a)) + 1e-9)

def pitch(a, f):  # f < 1 lowers pitch (and stretches)
    return resample_poly(a, 100, int(round(100 * f)))

def lp(a, hz, order=4): return sosfilt(butter(order, min(hz, SR / 2 - 100) / (SR / 2), 'low', output='sos'), a)
def hp(a, hz, order=2): return sosfilt(butter(order, hz / (SR / 2), 'high', output='sos'), a)
def bp(a, lo, hi, order=2): return sosfilt(butter(order, [lo / (SR / 2), hi / (SR / 2)], 'band', output='sos'), a)

def place(buf, a, t, g):
    i = int(t * SR); n = min(len(a), len(buf) - i)
    if n > 0 and i >= 0: buf[i:i + n] += a[:n] * g

def decay(a, rate): return a * np.exp(-np.arange(len(a)) / SR * rate)

def sub_slam(f0=48, dur=0.9, rate=6.5):
    t = np.arange(int(dur * SR)) / SR
    f = f0 * (1 + 1.6 * np.exp(-t * 18))            # pitch drops on impact
    x = np.tanh(2.5 * np.sin(2 * np.pi * np.cumsum(f) / SR)) / np.tanh(2.5)   # growl: harmonics for phone speakers
    return x * np.exp(-t * rate) * np.minimum(1, t * 400)

def resonate(x, freqs, q=60):
    out = np.zeros_like(x)
    for i, f in enumerate(freqs):
        if f >= SR / 2 - 200: continue
        r = np.exp(-np.pi * f / q / SR); th = 2 * np.pi * f / SR
        out += lfilter([1 - r], [1, -2 * r * np.cos(th), r * r], x) * (0.8 ** i)
    return out

metal = [load('metal_1'), load('metal_2'), load('metal_3')]
stomp, expL, boom, bang = load('stomp_1'), load('expL_1'), load('boom_3'), load('boom_1')
hits = [load('hit_%d' % i) for i in range(1, 7)]
stand, servo = load('stand_1'), [load('servo_%d' % i) for i in (1, 2, 3)]

# per class: pitch factor, length, sub-bass Hz, secondary thuds, debris pieces, rumble decay
CLASSES = {
    # deliberately far apart: a light mech clatters, an assault mech is a building coming down
    'Light':   dict(p=1.30, dur=1.3, f0=72, thuds=1, debris=8,  rum=6.0, big=-1, drive=1.0, verb=0.0),
    'Medium':  dict(p=0.95, dur=2.2, f0=52, thuds=2, debris=16, rum=3.5, big=0,  drive=1.3, verb=0.6),
    'Heavy':   dict(p=0.68, dur=3.4, f0=38, thuds=3, debris=32, rum=2.0, big=1,  drive=1.8, verb=1.1),
    'Assault': dict(p=0.48, dur=4.8, f0=28, thuds=5, debris=50, rum=1.2, big=2,  drive=2.4, verb=1.8),
}

def crash(c, seed):
    r = np.random.default_rng(seed); p = c['p']
    out = np.zeros(int(c['dur'] * SR)); tt = np.arange(len(out)) / SR
    # 1. main impact
    place(out, sub_slam(c['f0'] + r.uniform(-3, 3), max(0.35, 0.6 + 1.5 * (1 - p)), 6.5 * p), 0.0, 0.45 if c['big'] < 0 else 0.75)
    place(out, lp(pitch(stomp, 0.62 * p), 900), 0.0, 0.9)
    if c['big'] >= 0: e = pitch(expL, 0.8 * p); place(out, decay(lp(e, 400), 2.5 * p), 0.0, 0.6 + 0.2 * c['big'])
    place(out, hp(pitch(bang, 0.85 * p), 100), 0.0, 0.8)
    # 2. heavy metal crash, pitched down further for bigger mechs
    v = seed % 2
    place(out, lp(pitch(metal[v], 0.55 * p), 5000), 0.012, 1.0)
    place(out, hp(pitch(metal[1 - v], 0.7 * p), 250), 0.05, 0.4)
    place(out, lp(pitch(boom, 0.7 * p), 2500), 0.02, 0.45)
    if c['big'] >= 1:   # heavies: armour plates buckling a beat later
        place(out, lp(pitch(metal[1 - v], 0.45 * p), 3000), 0.09, 0.7)
        place(out, sub_slam(c['f0'] * 1.15, 0.7, 5), 0.38, 0.55)          # and the torso bounces once
        place(out, lp(pitch(stomp, 0.6 * p), 800), 0.38, 0.6)
    if c['big'] >= 2:   # assaults: third slam as the hull rolls and settles, then steel groaning under its own weight
        place(out, sub_slam(c['f0'] * 1.05, 0.9, 4), 0.85, 0.7)
        place(out, lp(pitch(stomp, 0.5 * p), 700), 0.85, 0.8)
        place(out, lp(pitch(metal[2], 0.35), 2000), 0.86, 0.7)
        place(out, lp(pitch(bang, 0.6 * p), 1500), 0.85, 0.5)
        g = lp(pitch(metal[v], 0.28), 1200); g = g * np.linspace(0, 1, len(g)) ** 0.5 * np.exp(-np.arange(len(g)) / SR * 1.2)
        place(out, g, 1.3, 0.8)
    # 3. secondary impacts: arm / shoulder / head hitting the ground after the torso
    t = 0.02 * c['big']
    for k in range(c['thuds']):
        t += r.uniform(0.14, 0.3) / p ** 0.5
        g = 0.6 * (0.62 ** k)
        place(out, sub_slam(c['f0'] * 1.3 + r.uniform(-8, 12), 0.4), t, g)
        place(out, lp(pitch(stomp, r.uniform(0.75, 0.95) * p), 1400), t, g * 0.8)
        place(out, pitch(metal[2], r.uniform(0.45, 0.6) * p), t + 0.005, g * 0.5)
    # 4. debris rattle: small metal pieces scattering and settling
    span = c['dur'] * 0.65
    for k in range(c['debris']):
        td = r.uniform(0.0, 1.0) ** 1.4 * span + 0.06
        place(out, hp(pitch(hits[r.integers(6)], r.uniform(0.5, 0.85) * (0.6 + 0.4 * p)), 220), td, 0.28 * np.exp(-td * 2.8 / c['dur']) * r.uniform(0.5, 1))
    # 5. ground rumble tail
    rumble = lp(r.normal(0, 1, len(out)), 140, 4); rumble /= np.max(np.abs(rumble))
    out += rumble * (0.25 + 0.15 * (c['big'] + 1)) * np.exp(-tt * c['rum']) * np.minimum(1, tt * 60)
    # size of the space: bigger crashes ring on longer
    if c['verb']:
        ir = r.normal(0, 1, int(c['verb'] * SR)) * np.exp(-np.arange(int(c['verb'] * SR)) / SR * (5 / c['verb']))
        wet = fftconvolve(lp(out, 2500), ir)[:len(out)]; out = out + wet / (np.max(np.abs(wet)) + 1e-9) * np.max(np.abs(out)) * 0.35
    # glue: saturation, settle, fade, normalise
    out = out / np.max(np.abs(out))
    out = np.tanh(out * c['drive'] * 1.6) * np.exp(-np.maximum(0, tt - 0.25) * 1.2 * (2.4 / c['dur']))
    fade = int(0.45 * SR); out[-fade:] *= np.linspace(1, 0, fade)
    return out / np.max(np.abs(out)) * 0.95

def grind(c, seed):
    """Straining, grinding steel: creaking joints while it teeters, then scraping and groaning as it topples."""
    r = np.random.default_rng(seed); p = c['p']
    n = int(1.35 * SR); out = np.zeros(n); tt = np.arange(n) / SR
    # stick-slip creak: impulse train whose rate wanders and speeds up, ringing metal modes
    modes = np.array([310, 742, 1230, 1905, 2640, 3480]) * p * r.uniform(0.92, 1.08)
    imp = np.zeros(n); t = 0.02
    while t < 1.12:
        rate = (14 + 30 * (t / 1.1) ** 2) * (0.7 + 0.6 * r.random())
        imp[int(t * SR)] = r.uniform(0.4, 1.0) * (0.5 + 0.5 * t / 1.1)
        t += 1 / rate
    creak = resonate(imp, modes, q=45); creak /= np.max(np.abs(creak)) + 1e-9
    out += creak * 0.7
    # metal groan: low, unstable tone bending downward (steel under load)
    wob = np.cumsum(r.normal(0, 1, n)); wob = lp(wob - wob.mean(), 4, 2); wob /= np.max(np.abs(wob)) + 1e-9
    f = (130 * p) * (1 - 0.3 * tt / 1.35) * (1 + 0.03 * np.sin(2 * np.pi * 5.3 * tt) + 0.06 * wob)
    groan = np.tanh(3 * np.sin(2 * np.pi * np.cumsum(f) / SR))
    groan = bp(groan, 80, 1800) * (0.3 + 0.7 * np.minimum(1, tt / 0.5))
    out += groan * 0.25
    # strained hydraulics: the standing-up sound slowed right down
    h = pitch(stand, 0.55 * p); place(out, bp(h, 120, 2500) * np.linspace(1, 0.4, len(h)), 0.0, 0.45)
    place(out, pitch(servo[seed % 3], 0.5 * p), 0.05, 0.4)
    # the "give": a snap as it passes the tipping point, then scraping grind as it goes over
    place(out, hp(pitch(hits[seed % 6], 0.7 * p), 300), 0.55, 0.7)
    place(out, lp(pitch(metal[2], 0.8 * p), 4000), 0.56, 0.35)
    scrape = bp(r.normal(0, 1, n), 700 * p, 3200 * p, 2)
    rough = np.abs(lp(r.normal(0, 1, n), 35, 2)); rough /= rough.max()
    env = np.clip((tt - 0.5) / 0.6, 0, 1) ** 1.5
    out += scrape / np.max(np.abs(scrape)) * rough * env * 0.7
    # overall: swell toward the impact, quick fade after it (the crash takes over)
    out *= (0.45 + 0.55 * np.minimum(1, tt / 1.1)) * np.where(tt > 1.12, np.exp(-(tt - 1.12) * 18), 1)
    out = np.tanh(out * 1.6)
    out[:int(0.01 * SR)] *= np.linspace(0, 1, int(0.01 * SR))
    return out / np.max(np.abs(out)) * 0.8

def save(name, y):
    o = wave.open(D + name + '.wav', 'wb'); o.setnchannels(1); o.setsampwidth(2); o.setframerate(SR)
    o.writeframes((y * 32767).astype(np.int16).tobytes()); o.close()
    print(name, round(len(y) / SR, 2), 's')

for ci, (cls, c) in enumerate(CLASSES.items()):
    for v in range(3): save('fall%s_%d' % (cls, v + 1), crash(c, 100 + 10 * ci + v))
    for v in range(2): save('grind%s_%d' % (cls, v + 1), grind(c, 200 + 10 * ci + v))
