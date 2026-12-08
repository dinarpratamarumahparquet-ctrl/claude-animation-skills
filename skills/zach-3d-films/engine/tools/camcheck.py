#!/usr/bin/env python3
"""Camera check for a zach-3d-films reel (standard library only). From the project folder:

    node render.mjs camlog cam.json && python3 tools/camcheck.py cam.json

Per 2-second window and for the whole reel:
  turn    how fast the view direction turns (degrees per frame); > 2.5 is a whip-pan (motion blur shows), > 6 a jump
  move    how far the camera travels per frame, relative to the distance to what it looks at; > 0.12 is a jump
  zoom    field-of-view change per frame (%); > 4 is a jump
  shake   sudden change of turning speed (> 0.8 deg/frame^2) or of travel (> 0.03): the camera jerks
  static  frames where nothing moves (a parked camera)
Shot boundaries marked as cuts (camPath key with cut: true) are not counted as jumps. Exit code 1 on failure.
"""
import json, math, sys

d = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'cam.json'))
F, fps = d['frames'], d['fps']
sub = lambda a, b: [x - y for x, y in zip(a, b)]
norm = lambda v: math.sqrt(sum(x * x for x in v)) or 1e-9
unit = lambda v: [x / norm(v) for x in v]
rows, fails, prev, win = [], [], None, {}
for i in range(1, len(F)):
    a, b = F[i - 1], F[i]
    da, db = unit(sub(a['look'], a['pos'])), unit(sub(b['look'], b['pos']))
    turn = math.degrees(math.acos(max(-1, min(1, sum(x * y for x, y in zip(da, db))))))
    dist = norm(sub(b['look'], b['pos']))
    move = norm(sub(b['pos'], a['pos'])) / max(0.05, dist)
    zoom = abs(b['fov'] / a['fov'] - 1) * 100
    cut = b.get('cut') or a['shot'] != b['shot'] and b.get('tr') == 'cut'
    w = win.setdefault(int(b['t'] // 2) * 2, {'n': 0, 'turn': 0, 'move': 0, 'zoom': 0, 'static': 0, 'whip': 0, 'jump': [], 'shake': []})
    w['n'] += 1; w['turn'] = max(w['turn'], turn); w['move'] = max(w['move'], move); w['zoom'] = max(w['zoom'], zoom)
    if turn < 0.02 and move < 0.0008 and zoom < 0.05: w['static'] += 1
    if turn > 2.5: w['whip'] += 1
    if not cut and (turn > 6 or move > 0.12 or zoom > 4): w['jump'].append(f"{b['t']:.2f}s")
    if prev and not cut and (abs(turn - prev[0]) > 0.8 or abs(move - prev[1]) > 0.03): w['shake'].append(f"{b['t']:.2f}s")
    prev = (turn, move)
print(f"{'window':>8} {'static%':>7} {'max turn':>8} {'max move':>8} {'max zoom':>8} {'whip f':>6}  issues")
total_static = total = 0
for k in sorted(win):
    w = win[k]; st = 100 * w['static'] / max(1, w['n']); total_static += w['static']; total += w['n']
    iss = []
    if w['jump']: iss.append('jump ' + ', '.join(w['jump'][:3]))
    if w['shake']: iss.append('jerk ' + ', '.join(w['shake'][:3]))
    if st > 20: iss.append('mostly static')
    print(f"{k:>5}-{k + 2:<2} {st:>7.0f} {w['turn']:>7.2f}° {w['move']:>8.3f} {w['zoom']:>7.2f}% {w['whip']:>6}  {'; '.join(iss) or 'ok'}")
    fails += [f'{k}-{k + 2}s: {x}' for x in iss]
print(f"\nwhole reel: {total} frames, static {100 * total_static / max(1, total):.1f}%")
print('RESULT:', 'PASS' if not fails else 'FAIL')
for f in fails: print('  -', f)
sys.exit(1 if fails else 0)
