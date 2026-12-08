# Camera API (`engine/template/web/camera.js`)

Every function is a pure function of time: no state is kept between frames, so any frame, rendered in any
process and in any order (`make.sh` renders shots in parallel), gets exactly the same camera.
`camera.js` is loaded after `env.js` and replaces its `applyCam` with a backward-compatible version:
old shot code renders pixel-identically (verified on the pirate template).

## The camera object
```js
cam = { x, y, z, r, lens, orb, ox, oy }
```
| field | meaning | default |
|---|---|---|
| `x`, `y` | world point (depth-1 px) placed at the frame anchor: the look-at point | 540, 960 |
| `z` | dolly: zoom that scales with depth, so far layers grow less than near ones (true parallax push-in) | 1 |
| `r` | roll (radians), scaled by depth | 0 |
| `lens` | uniform zoom for every layer (no parallax change); `punch()` uses it | 1 |
| `orb` | simulated orbit (px): depth-1 plane stays still, layers behind slide one way, layers in front the other | 0 |
| `ox`, `oy` | screen offset of the anchor from the frame centre (framing, lead room) | 0 |

## Drawing
- `applyCam(ctx, cam, depth = 1)`: set the transform for one layer. `depth` < 1 background, 1 subject plane, > 1 foreground.
- `layers(ctx, cam, [[depth, ctx => draw], ...])`: draw several layers far to near; leaves the transform at depth 1.

## Paths (continuity)
```js
const CAMERA = camPath([
  { t: 0,    x: 540,  y: 1360, z: 1.0 },              // moving from frame 1
  { t: 6.4,  x: 1330, y: 1090, z: 2.5, cut: true },   // deliberate reset: new scene
  { t: 9.4,  x: 1120, y: 1290, z: 0.8, stop: true },  // settles here
]);
const cam = CAMERA(t);   // in a shot's draw(ctx, lt, t): use the voiceover time t, not lt
```
- Keys use voiceover seconds. Missing fields hold the previous key's value.
- Between keys: monotone cubic Hermite per field: continuous velocity, no overshoot, no wobble.
- The camera keeps its momentum through keys (and through shot cuts that are not `cut`). `stop: true` brings it to rest.
- `cut: true` starts a new segment: use it for a new scene; leave it out for a match cut.

## Modifiers (return new values; combine freely)
| function | use |
|---|---|
| `track(t, subjectAt, lag = .35, n = 8)` | where a lagging cameraman would aim: weighted average of `subjectAt(s)` over the last `lag` s. Returns `[x, y]` |
| `lookAt(cam, [x, y], k = 1, axes = 'xy')` | move the anchor toward a target by `k` (smooth hand-over with `k = smooth(...)`) |
| `punch(t, t0, amt = .08, dur = .45)` | lens multiplier for an impact at `t0`: `cam.lens = punch(t, 4.2)` |
| `drift(t, amp = 5, seed)` | slow organic handheld `[dx, dy, dr]` (no jitter) |
| `orbit(t, t0, t1, from = -220, to = 220, ease)` | eased `orb` value for a simulated orbit |
| `frameSubject(cam, [x0, y0, x1, y1], margin)` | nudge the anchor so the subject box stays in the safe area, clamp zoom; records the box for QC |
| `camSubject(box)` | record the subject box for QC without moving the camera |
| `camWith(cam, patch)`, `camMix(a, b, k)` | copy with changes / blend two cameras |

## Transitions (`tr` on a shot, in `main.js`)
`'cut'` plain cut, `'match'` cut where the camera path continues, `'whip'`/`'whipL'`, `'whipR'`, `'whipU'`, `'whipD'`
(0.4 s screen whip with directional blur; only during the whip, so no cost elsewhere).

## Example: tracking with lead room, parallax and a punch
```js
SHOTS.push({ start: 3.2, end: 6.4, tr: 'match', draw(ctx, lt, t) {
  let cam = CAMERA(t);
  const hero = s => [walkX(s), 1560];                       // where the subject is at any time
  cam = lookAt(cam, track(t, hero), ease(inv(3.2, 3.8, t)), 'x');
  cam.ox = -140;                                             // keep space ahead of him
  cam.lens = punch(t, 5.1);                                  // the bump on "boom"
  cam = frameSubject(cam, [walkX(t) - 195, 940, walkX(t) + 195, 1580]);
  layers(ctx, cam, [[.08, c => drawSky(c)], [.3, c => drawPillars(c, 760)], [.45, c => drawSea(c, 760, t)]]);
  applyCam(ctx, cam, 1);   /* deck, props, drawStick(...) */
  applyCam(ctx, cam, 1.6); /* foreground posts passing the lens */
} });
```

## Tools
- `node engine/tools/render.js camlog cam.json` logs every frame's camera and subject (no screenshots, about 20 s for 17 s of video).
- `python3 engine/tools/camcheck.py cam.json` reports per shot: static %, max speed, zoom range, subject entering / leaving the frame,
  jumps, unstable speed, and the camera change at every cut (match cuts must be continuous). Exit code 1 on failure.
- `PREVIEW=0.5 node engine/tools/render.js video preview.mp4` low-resolution preview (540x960).
