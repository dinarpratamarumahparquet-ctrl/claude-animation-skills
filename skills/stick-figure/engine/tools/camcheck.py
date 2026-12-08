#!/usr/bin/env python3
"""Camera quality check for a stick-figure-cinematic reel (standard library only).

    node <engine>/tools/render.js camlog cam.json      # from the reel folder: logs the camera of every frame
    python3 <engine>/tools/camcheck.py cam.json        # prints a report, exit code 1 if a check fails

Checks, per shot and across cuts:
  jump      screen motion of the frame anchor in one frame > 40 px, or zoom step > 3 %   (whip frames excluded)
  unstable  sudden change of camera speed (acceleration) > 9 px/frame^2 or zoom accel > 1 %/frame^2
  zoom      effective zoom (z * lens) outside 0.55 .. 2.8
  frame     the subject box (frameSubject/camSubject) leaves the frame after it has been in it ('enter' frames,
            where a subject walks or is revealed into frame at the start of a shot, are reported, not failed);
            'unsafe' counts frames partly outside the Instagram safe area (normal for close-ups)
  static    share of frames where the camera does not move at all
  cut       camera change at each shot boundary: 'match' cuts must be continuous, 'cut' may reset, whips are skipped
"""
import json, math, sys

W, H = 1080, 1920
SAFE = (100, 220, 980, 1500)
JUMP_PX, JUMP_Z, ACC_PX, ACC_Z = 40.0, 0.03, 9.0, 0.01


def g(c, k, d):
    v = c.get(k) if c else None
    return d if v is None else v


def anchor(c):
    """screen-space state of a camera: zoom and the world point under the frame centre"""
    Z = g(c, 'z', 1) * g(c, 'lens', 1)
    cx = g(c, 'x', 540) - g(c, 'ox', 0) / Z
    cy = g(c, 'y', 960) - g(c, 'oy', 0) / Z
    return Z, cx, cy


def step(a, b):
    Za, xa, ya = anchor(a)
    Zb, xb, yb = anchor(b)
    Z = (Za + Zb) / 2
    return math.hypot((xb - xa) * Z, (yb - ya) * Z), abs(math.log(Zb / Za))


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    d = json.load(open(sys.argv[1]))
    fr, tr = d['frames'], d['tr']
    fails, notes = [], []
    per = {}
    prev_v = prev_z = None
    for i in range(1, len(fr)):
        a, b = fr[i - 1], fr[i]
        if not a['cam'] or not b['cam']:
            continue
        s = b['shot']
        P = per.setdefault(s, {'n': 0, 'static': 0, 'vmax': 0, 'zmin': 9, 'zmax': 0, 'jumps': [], 'acc': [], 'out': 0, 'enter': 0, 'seen': False, 'safe': 0})
        Z = anchor(b['cam'])[0]
        P['zmin'] = min(P['zmin'], Z); P['zmax'] = max(P['zmax'], Z)
        sub = b.get('subject')
        if sub:
            ox, oy = W / 2 + g(b['cam'], 'ox', 0), H / 2 + g(b['cam'], 'oy', 0)
            x0 = ox + (sub[0] - b['cam']['x']) * Z; x1 = ox + (sub[2] - b['cam']['x']) * Z
            y0 = oy + (sub[1] - b['cam']['y']) * Z; y1 = oy + (sub[3] - b['cam']['y']) * Z
            outside = x0 < 0 or x1 > W or y0 < 0 or y1 > H
            if outside: P['out' if P['seen'] else 'enter'] += 1
            else: P['seen'] = True
            if x0 < SAFE[0] or x1 > SAFE[2] or y0 < SAFE[1] or y1 > SAFE[3]: P['safe'] += 1
        v, dz = step(a['cam'], b['cam'])
        orb = abs(g(b['cam'], 'orb', 0) - g(a['cam'], 'orb', 0)) * anchor(b['cam'])[0]   # orbit slides the layers, not the anchor
        if a['shot'] != s:                         # shot boundary
            kind = tr[a['shot']]
            msg = f"cut {a['shot']}->{s} at {b['t']:.2f}s [{kind}]: anchor moves {v:.1f}px, zoom step {dz * 100:.1f}%"
            if kind == 'match' and (v > JUMP_PX or dz > JUMP_Z):
                fails.append(msg + '  <- a match cut should keep the camera continuous')
            else:
                notes.append(msg)
            prev_v = prev_z = None
            continue
        if a.get('whip') or b.get('whip'):
            prev_v = prev_z = None
            continue
        P['n'] += 1
        P['vmax'] = max(P['vmax'], v)
        if v < 0.25 and dz < 0.0004 and orb < 0.25: P['static'] += 1
        if v > JUMP_PX or dz > JUMP_Z: P['jumps'].append(f"{b['t']:.2f}s ({v:.0f}px, {dz * 100:.1f}%)")
        if prev_v is not None and (abs(v - prev_v) > ACC_PX or abs(dz - prev_z) > ACC_Z):
            P['acc'].append(f"{b['t']:.2f}s")
        prev_v, prev_z = v, dz
    print(f"{'shot':>4} {'frames':>6} {'static%':>7} {'max px/f':>8} {'zoom':>11} {'enter':>5} {'out':>4} {'unsafe':>6}  issues")
    for s in sorted(per):
        P = per[s]
        st = 100 * P['static'] / max(1, P['n'])
        iss = []
        if P['jumps']: iss.append('jump ' + ', '.join(P['jumps'][:4]))
        if P['acc']: iss.append('unstable ' + ', '.join(P['acc'][:4]))
        if P['zmin'] < 0.55 or P['zmax'] > 2.8: iss.append('zoom out of range')
        if P['out']: iss.append(f"subject leaves frame in {P['out']} frames")
        if st > 20: iss.append('mostly static')
        print(f"{s:>4} {P['n']:>6} {st:>7.0f} {P['vmax']:>8.1f} {P['zmin']:>5.2f}-{P['zmax']:<5.2f} {P['enter']:>5} {P['out']:>4} {P['safe']:>6}  {'; '.join(iss) or 'ok'}")
        if iss: fails.extend(f'shot {s}: {x}' for x in iss)
    for n in notes: print(n)
    print('\nRESULT:', 'PASS' if not fails else 'FAIL')
    for f in fails: print('  -', f)
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
