# Build the "mech falls over" sounds (sfx2/fall_1..3.wav) by layering the game's own SFX:
# a deep ground slam, pitched-down metal crash, secondary limb thuds, debris rattle and rumble.
# usage: python tools/make-fall-sfx.py   (metal clatter sources live in tools/sfx-src/metal_*.wav)
import os, wave, numpy as np
from scipy.signal import butter, sosfilt, resample_poly
D = 'public/assets/sfx2/'
SR = 32000

def load(name):
    w = wave.open('tools/sfx-src/' + name + '.wav' if name.startswith('metal') else D + name + '.wav'); sr, ch = w.getframerate(), w.getnchannels()
    a = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, ch).mean(1) / 32768.0
    if sr != SR: a = resample_poly(a, SR, sr)
    return a / (np.max(np.abs(a)) + 1e-9)

def pitch(a, f):  # f < 1 lowers pitch (and stretches)
    up, down = 100, int(round(100 * f))
    return resample_poly(a, up, down)

def lp(a, hz, order=4): return sosfilt(butter(order, hz / (SR / 2), 'low', output='sos'), a)
def hp(a, hz, order=2): return sosfilt(butter(order, hz / (SR / 2), 'high', output='sos'), a)

def place(buf, a, t, g):
    i = int(t * SR); n = min(len(a), len(buf) - i)
    if n > 0: buf[i:i + n] += a[:n] * g

def sub_slam(f0=48, dur=0.9):
    t = np.arange(int(dur * SR)) / SR
    f = f0 * (1 + 1.6 * np.exp(-t * 18))            # pitch drops on impact
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.tanh(2.5 * np.sin(ph)) / np.tanh(2.5)      # growl: harmonics so phone speakers carry it
    return x * np.exp(-t * 6.5) * np.minimum(1, t * 400)

rng = np.random.default_rng(11)
metal = [load('metal_1'), load('metal_2'), load('metal_3')]
stomp, expL, boom, bang = load('stomp_1'), load('expL_1'), load('boom_3'), load('boom_1')
hits = [load('hit_%d' % i) for i in range(1, 7)]

def build(seed, variant):
    r = np.random.default_rng(seed)
    out = np.zeros(int(2.4 * SR))
    # 1. main impact: sub slam + pitched-down stomp + low explosion body
    place(out, sub_slam(44 + 6 * variant), 0.0, 0.75)
    place(out, lp(pitch(stomp, 0.62), 900), 0.0, 0.9)
    place(out, lp(pitch(expL, 0.8), 400) * np.exp(-np.arange(len(pitch(expL, 0.8))) / SR * 2.5), 0.0, 0.6)
    place(out, hp(pitch(bang, 0.85), 120), 0.0, 0.8)             # the bang
    # 2. heavy metal crash: originals pitched way down, slightly staggered
    m = metal[variant % 2]
    place(out, lp(pitch(m, 0.55), 5000), 0.012, 1.0)
    place(out, hp(pitch(metal[(variant + 1) % 2], 0.7), 300), 0.05, 0.35)
    place(out, lp(pitch(boom, 0.7), 2500), 0.02, 0.45)
    # 3. secondary impacts: arm / shoulder / head hitting the ground after the torso
    t = 0.0
    for k in range(3):
        t += r.uniform(0.14, 0.3)
        g = 0.6 * (0.6 ** k)
        place(out, sub_slam(60 + r.uniform(-8, 12), 0.4) , t, g)
        place(out, lp(pitch(stomp, r.uniform(0.75, 0.95)), 1400), t, g * 0.8)
        place(out, pitch(metal[2], r.uniform(0.45, 0.6)), t + 0.005, g * 0.5)
    # 4. debris rattle: small metal hits scattered, pitched down, fading
    for k in range(22):
        tt = r.uniform(0.08, 1.6) ** 1.3
        place(out, hp(pitch(hits[r.integers(6)], r.uniform(0.5, 0.85)), 250), tt, 0.28 * np.exp(-tt * 1.6) * r.uniform(0.5, 1))
    # 5. ground rumble tail
    n = len(out); tt = np.arange(n) / SR
    rumble = lp(r.normal(0, 1, n), 140, 4); rumble /= np.max(np.abs(rumble))
    out += rumble * 0.4 * np.exp(-tt * 3.0) * np.minimum(1, tt * 60)
    # glue: gentle saturation, fade, normalise
    out = np.tanh(out * 1.3) * np.exp(-np.maximum(0, tt - 0.25) * 1.2)   # settle down after the impact
    fade = int(0.4 * SR); out[-fade:] *= np.linspace(1, 0, fade)
    return out / np.max(np.abs(out)) * 0.95

for v in range(3):
    y = build(100 + v, v)
    o = wave.open(D + 'fall_%d.wav' % (v + 1), 'wb'); o.setnchannels(1); o.setsampwidth(2); o.setframerate(SR)
    o.writeframes((y * 32767).astype(np.int16).tobytes()); o.close()
    print('fall_%d' % (v + 1), round(len(y) / SR, 2), 's')
