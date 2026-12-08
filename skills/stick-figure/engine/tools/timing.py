#!/usr/bin/env python3
"""Word timings without any speech model (standard library + ffmpeg). Run from the reel folder.

    python3 timing.py [audio/vo.wav] [--words timings.json] [--wps 2.9]

Writes the same files as align.py: audio/words_new.json, audio/warp.json, web/words.js, web/warp.js.

  --words FILE  exact word times you already have: ElevenLabs ({"segments": [{"words": [{"text", "start_time",
                "end_time"}]}]} or {"words": [...]}), or a list of {"w"/"word"/"text", "s"/"start", "e"/"end"}.
                They are matched to script.json word by word, so the captions keep the script's spelling.
  otherwise     ffmpeg silencedetect finds the speech, the script's sentences are laid over it in order and the
                words inside each sentence are spread by their length. Works for any language. An estimate: check
                the stills around key words and nudge times in shots.js if a beat must land exactly.
  no voice      a steady pace of --wps words a second.
"""
import difflib, json, os, re, shutil, subprocess, sys

a = sys.argv[1:]
opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d  # noqa: E731
wps = float(opt('--wps', 2.9))
given = opt('--words')
vo = next((x for i, x in enumerate(a) if not x.startswith('--') and (i == 0 or not a[i - 1].startswith('--'))), None)
vo = vo if vo and os.path.exists(vo) else None

REPL = json.load(open('captions.json', encoding='utf-8')) if os.path.exists('captions.json') else {}
lines = []
for L in json.load(open('script.json', encoding='utf-8')):
    for k, v in REPL.items():
        L = L.replace(k, v)
    lines.append(L.split())
script = [(w, li) for li, l in enumerate(lines) for w in l]


def duration(path):
    r = subprocess.run(['ffmpeg', '-i', path, '-f', 'null', '-'], capture_output=True, text=True).stderr
    h, m, s = re.search(r'Duration: (\d+):(\d+):([\d.]+)', r).groups()
    return int(h) * 3600 + int(m) * 60 + float(s)


def speech_spans(path):
    r = subprocess.run(['ffmpeg', '-i', path, '-af', 'silencedetect=noise=-38dB:d=0.18', '-f', 'null', '-'],
                       capture_output=True, text=True).stderr
    dur = duration(path)
    st = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', r)]
    en = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', r)]
    sp, cur = [], 0.0
    for s0, s1 in zip(st, en + [dur] * (len(st) - len(en))):
        if s0 - cur > 0.05: sp.append([cur, s0])
        cur = s1
    if dur - cur > 0.05: sp.append([cur, dur])
    return dur, sp or [[0.0, dur]]


weight = lambda w: len(re.sub(r'\W', '', w)) + 2 + (3 if re.search(r'[.,?!;:]$', w) else 0)  # noqa: E731


def estimate():
    if vo:
        dur, sp = speech_spans(vo)
        total = sum(weight(w) for w, _ in script); voiced = sum(e - s for s, e in sp)

        def clock(v):
            for s, e in sp:
                if v <= e - s: return s + v
                v -= e - s
            return sp[-1][1]
        spans, v = [], 0.0
        for l in lines:
            n = sum(weight(w) for w in l) / total * voiced
            spans.append([clock(v + 1e-3), clock(v + n)]); v += n
    else:
        spans, t = [], 0.0
        for l in lines:
            spans.append([t, t + len(l) / wps]); t += len(l) / wps + .25
        dur = t
    out = []
    for li, (l, (s, e)) in enumerate(zip(lines, spans)):
        W = [weight(w) for w in l]; t = s
        for w, k in zip(l, W):
            out.append(t); t += (e - s) * k / sum(W)
    return out, dur


def load_given(path):
    d = json.load(open(path, encoding='utf-8'))
    if isinstance(d, dict):
        d = [w for seg in d['segments'] for w in seg.get('words', [])] if 'segments' in d else d.get('words', [])
    out = []
    for w in d:
        txt = w.get('w', w.get('word', w.get('text', '')))
        s = w.get('s', w.get('start', w.get('start_time')))
        e = w.get('e', w.get('end', w.get('end_time', s)))
        if txt.strip() and s is not None: out.append((txt.strip(), float(s), float(e)))
    return out


def from_given(path):
    heard = load_given(path)
    norm = lambda w: re.sub(r'[^\w]', '', w.lower())  # noqa: E731
    sm = difflib.SequenceMatcher(a=[norm(w) for w, _ in script], b=[norm(h[0]) for h in heard], autojunk=False)
    start = [None] * len(script)
    for blk in sm.get_matching_blocks():
        for k in range(blk.size): start[blk.a + k] = heard[blk.b + k][1]
    for i in range(len(script)):   # words spelled differently: spread between the matched neighbours
        if start[i] is None:
            lo = next((j for j in range(i - 1, -1, -1) if start[j] is not None), None)
            hi = next((j for j in range(i + 1, len(script)) if start[j] is not None), None)
            start[i] = (start[lo] + (start[hi] - start[lo]) * (i - lo) / (hi - lo) if lo is not None and hi is not None
                        else start[lo] + .3 if lo is not None else 0.0)
    matched = sum(b.size for b in sm.get_matching_blocks())
    print(f'matched {matched} of {len(script)} script words to {os.path.basename(path)}')
    dur = duration(vo) if vo else (heard[-1][2] if heard else 0) + .3
    return start, dur


start, dur = from_given(given) if given else estimate()
words = []
for i, (w, li) in enumerate(script):
    e = start[i + 1] if i + 1 < len(script) else dur
    words.append({'w': w, 's': round(start[i], 3), 'e': round(min(e, start[i] + 1.2), 3), 'line': li})

os.makedirs('audio', exist_ok=True)
json.dump(words, open('audio/words_new.json', 'w'), indent=0)
if not os.path.exists('audio/words_ref.json'):
    shutil.copy('audio/words_new.json', 'audio/words_ref.json')  # new reel: this voice becomes the timing reference
old = json.load(open('audio/words_ref.json'))
if len(old) != len(words):
    sys.exit(f'script changed since the animation was timed ({len(old)} vs {len(words)} words): '
             're-time shots.js or delete audio/words_ref.json')
clean = [[old[0]['s'], words[0]['s']]]
for o, n in zip(old[1:], words[1:]):
    if o['s'] > clean[-1][0] + 1e-3 and n['s'] > clean[-1][1] + 1e-3: clean.append([o['s'], n['s']])
warp = {'anchors': clean, 'old_end': old[-1]['e'], 'new_end': dur}
json.dump(warp, open('audio/warp.json', 'w'))
open('web/words.js', 'w').write('const WORDS=' + json.dumps(words) + ';')
open('web/warp.js', 'w').write('window.WARP=' + json.dumps(warp) + ';')
print('words', len(words), 'dur', round(dur, 2), '(' + ('given timings' if given else 'estimated from the audio' if vo else 'steady pace') + ')')
print(' '.join(f"{w['w']}@{w['s']:.2f}" for w in words[:20]))
