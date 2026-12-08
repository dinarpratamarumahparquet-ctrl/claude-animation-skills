#!/usr/bin/env python3
"""Word timings for the captions and the edit, without any speech model (standard library + ffmpeg).
Run from the project folder:

    python3 tools/words.py [audio/vo.wav] [--words timings.json] [--wps 2.8]

Writes src/words.js: `export const WORDS = [{w, s, e}, ...]` and `export const DURATION`.
  --words FILE  exact times you already have: an ElevenLabs export ({"segments": [{"words": [...]}]}), or a list of
                {"w"/"word"/"text", "s"/"start"/"start_time", "e"/"end"/"end_time"}; matched to script.json word by word.
  a recording   speech is found with ffmpeg's silencedetect and the script's sentences are laid over it, the words
                spread by their length (any language; usually within about 0.3 s).
  nothing       a steady pace of --wps words a second (for drafts and previews before the voice exists).
"""
import difflib, json, os, re, subprocess, sys

a = sys.argv[1:]
opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d  # noqa: E731
wps, given = float(opt('--wps', 2.8)), opt('--words')
vo = next((x for i, x in enumerate(a) if not x.startswith('--') and (i == 0 or not a[i - 1].startswith('--'))), None)
vo = vo if vo and os.path.exists(vo) else None
lines = [s.split() for s in json.load(open('script.json', encoding='utf-8'))]
script = [w for l in lines for w in l]
weight = lambda w: len(re.sub(r'\W', '', w)) + 2 + (3 if re.search(r'[.,?!;:]$', w) else 0)  # noqa: E731


def ff(path, af):
    return subprocess.run(['ffmpeg', '-i', path, '-af', af, '-f', 'null', '-'], capture_output=True, text=True).stderr


def duration(path):
    h, m, s = re.search(r'Duration: (\d+):(\d+):([\d.]+)', ff(path, 'anull')).groups()
    return int(h) * 3600 + int(m) * 60 + float(s)


def estimate():
    if not vo:
        out, t = [], 0.3
        for l in lines:
            for w in l:
                out.append(t); t += weight(w) / (sum(map(weight, script)) / len(script)) / wps
            t += 0.3
        return out, t + 0.2
    r = ff(vo, 'silencedetect=noise=-38dB:d=0.18'); dur = duration(vo)
    st = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', r)]; en = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', r)]
    sp, cur = [], 0.0
    for s0, s1 in zip(st, en + [dur] * (len(st) - len(en))):
        if s0 - cur > 0.05: sp.append([cur, s0])
        cur = s1
    if dur - cur > 0.05: sp.append([cur, dur])
    sp = sp or [[0, dur]]
    voiced, total = sum(e - s for s, e in sp), sum(map(weight, script))

    def clock(v):
        for s, e in sp:
            if v <= e - s: return s + v
            v -= e - s
        return sp[-1][1]
    out, v = [], 0.0
    for l in lines:
        n = sum(map(weight, l)) / total * voiced; s0, s1 = clock(v + 1e-3), clock(v + n); v += n; t = s0
        for w in l:
            out.append(t); t += (s1 - s0) * weight(w) / sum(map(weight, l))
    return out, dur


def from_given():
    d = json.load(open(given, encoding='utf-8'))
    if isinstance(d, dict):
        d = [w for g in d['segments'] for w in g.get('words', [])] if 'segments' in d else d.get('words', [])
    heard = [(w.get('w', w.get('word', w.get('text', ''))).strip(), float(w.get('s', w.get('start', w.get('start_time'))))) for w in d]
    heard = [h for h in heard if h[0]]
    norm = lambda w: re.sub(r'[^\w]', '', w.lower())  # noqa: E731
    sm = difflib.SequenceMatcher(a=[norm(w) for w in script], b=[norm(h[0]) for h in heard], autojunk=False)
    st = [None] * len(script)
    for b in sm.get_matching_blocks():
        for k in range(b.size): st[b.a + k] = heard[b.b + k][1]
    for i in range(len(st)):
        if st[i] is None:
            lo = next((j for j in range(i - 1, -1, -1) if st[j] is not None), None)
            hi = next((j for j in range(i + 1, len(st)) if st[j] is not None), None)
            st[i] = st[lo] + (st[hi] - st[lo]) * (i - lo) / (hi - lo) if lo is not None and hi is not None else (st[lo] + .3 if lo is not None else 0.0)
    print(f'matched {sum(b.size for b in sm.get_matching_blocks())} of {len(script)} script words')
    return st, duration(vo) if vo else st[-1] + 0.8


start, dur = from_given() if given else estimate()
words = [{'w': w, 's': round(start[i], 3), 'e': round(min(start[i + 1] if i + 1 < len(start) else dur, start[i] + 1.2), 3)} for i, w in enumerate(script)]
os.makedirs('src', exist_ok=True)
with open('src/words.js', 'w', encoding='utf-8') as f:
    f.write('// written by tools/words.py: word times of the voiceover (seconds)\n')
    f.write('export const WORDS = ' + json.dumps(words, ensure_ascii=False) + ';\n')
    f.write(f'export const DURATION = {round(dur + 0.9, 2)};\n')
print('words', len(words), 'voice', round(dur, 2), 's ->', 'given times' if given else 'estimated from the audio' if vo else f'steady pace {wps} w/s')
