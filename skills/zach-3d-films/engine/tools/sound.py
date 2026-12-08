#!/usr/bin/env python3
"""Music bed + sound effects + voiceover mix, synthesised with numpy only. From the project folder:

    node render.mjs cues audio/cues.json && python3 tools/sound.py

Reads audio/cues.json (SFX from src/shots.js: whoosh, pop, tick, hit) and audio/vo.wav if it exists.
Writes audio/mix.wav (48 kHz stereo): a warm, quiet plucked underscore ducked under the voice, SFX under the voice.
MUSIC=0 leaves the music out; SFX_GAIN / MUSIC_GAIN scale them.
"""
import json, os, subprocess, numpy as np

SR = 48000
cues = json.load(open('audio/cues.json')) if os.path.exists('audio/cues.json') else {'duration': 30, 'sfx': []}
DUR = float(cues['duration']); N = int(DUR * SR)
rng = np.random.default_rng(7)
T = lambda n: np.arange(n) / SR


def fft_filter(x, lo=None, hi=None, order=2):
    n = len(x); m = 1 << int(np.ceil(np.log2(n + 1024))); f = np.maximum(np.fft.rfftfreq(m, 1 / SR), 1e-6)
    h = np.ones_like(f)
    if lo: h *= 1 / np.sqrt(1 + (lo / f) ** (2 * order))
    if hi: h *= 1 / np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(np.fft.rfft(x, m) * h, m)[:n]


def env(n, a=0.005, d=0.2):
    t = T(n); return np.minimum(1, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) / max(d, 1e-4))


def whoosh(d=0.55):
    n = int(d * SR); x = rng.standard_normal(n); t = T(n)
    # a band of noise sweeping up then down, swelling to the middle
    out = np.zeros(n)
    for k, (lo, hi) in enumerate([(300, 900), (700, 2200), (1500, 4500)]):
        w = np.sin(np.pi * np.clip(t / d - k * 0.08, 0, 1)) ** 2
        out += fft_filter(x, lo, hi) * w
    return out / (np.max(np.abs(out)) + 1e-9) * 0.7


def pop():
    n = int(0.12 * SR); t = T(n); f = 900 * np.exp(-t * 18) + 280
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.002, 0.04) * 0.6


def tick():
    n = int(0.07 * SR); t = T(n)
    return (np.sin(2 * np.pi * 2400 * t) * 0.5 + np.sin(2 * np.pi * 3600 * t) * 0.3) * env(n, 0.001, 0.012) * 0.4


def hit():
    n = int(0.6 * SR); t = T(n); f = 120 * np.exp(-t * 8) + 48
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.003, 0.22)
    air = fft_filter(rng.standard_normal(n), 2000, 9000) * env(n, 0.001, 0.05) * 0.25
    return (body + air) * 0.7


SFX = {'whoosh': whoosh, 'pop': pop, 'tick': tick, 'hit': hit}
sfx = np.zeros(N)
for c in cues['sfx']:
    x = SFX.get(c['kind'], tick)() * c.get('gain', 1.0)
    i = int(max(0, c['t'] - (0.25 if c['kind'] == 'whoosh' else 0)) * SR); j = min(N, i + len(x))
    if i < N: sfx[i:j] += x[:j - i]

# music: soft plucks and a warm pad, Cmaj7 - Am7 - Fmaj7 - G6, 92 bpm
music = np.zeros(N)
if os.environ.get('MUSIC', '1') != '0':
    beat = 60 / 92
    chords = [[48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 52, 59]]
    hz = lambda m: 440 * 2 ** ((m - 69) / 12)
    def pluck(m, d=1.2, g=0.18):
        n = int(d * SR); t = T(n); f = hz(m)
        return (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) + 0.12 * np.sin(6 * np.pi * f * t)) * env(n, 0.004, 0.35) * g
    def pad(ms, d):
        n = int(d * SR); t = T(n); a = np.minimum(1, t / 0.6) * np.minimum(1, (d - t) / 0.6)
        return sum(np.sin(2 * np.pi * hz(m) * t + np.sin(t * 0.7 + m) * 0.4) for m in ms) * a * 0.035
    bar, k = 4 * beat, 0
    while k * bar < DUR:
        ch = chords[k % 4]; t0 = k * bar
        p = pad([m + 12 for m in ch], bar + 0.6); i = int(t0 * SR); j = min(N, i + len(p)); music[i:j] += p[:j - i]
        for b, m in enumerate([ch[0] + 12, ch[2] + 12, ch[1] + 24, ch[3] + 12, ch[2] + 24, ch[1] + 12, ch[3] + 24, ch[2] + 12]):
            x = pluck(m, g=0.13 if b % 2 else 0.17); i = int((t0 + b * beat / 2) * SR); j = min(N, i + len(x))
            if i < N: music[i:j] += x[:j - i]
        k += 1
    music = fft_filter(music, 60, 7000)

vo = np.zeros(N)
if os.path.exists('audio/vo.wav'):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'audio/vo.wav', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    v = np.frombuffer(raw, np.float32).astype(np.float64)
    v = fft_filter(v, 80) ; v = v / (np.max(np.abs(v)) + 1e-9) * 0.9
    vo[:min(N, len(v))] = v[:N]
# duck the music under the voice
venv = fft_filter(np.abs(vo), None, 4); duck = 1 - 0.6 * np.clip(venv / 0.05, 0, 1)
fade = np.minimum(1, np.minimum(T(N) / 1.0, (DUR - T(N)) / 0.8).clip(0))
mix = vo + music * float(os.environ.get('MUSIC_GAIN', 0.5)) * duck * fade + sfx * float(os.environ.get('SFX_GAIN', 0.38))
out = np.stack([mix, mix], 1); out = out / (np.max(np.abs(out)) + 1e-9) * 0.89
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'pcm_s16le', 'audio/mix.wav'], input=out.astype(np.float32).tobytes(), check=True)
print('mix', round(DUR, 2), 's,', len(cues['sfx']), 'sfx,', 'voice' if vo.any() else 'no voice')
