---
name: zach-3d-films
description: Makes a cinematic 3D product-anatomy short (9:16) entirely in code with three.js - the "bedah produk" / how-it-works style used for affiliate videos and ads. One continuous camera glides through a warm, soft 3D scene (no hard cuts), pushes into the product, turns its shell to glass (x-ray), lights up each inner part as it is named, shows dust, airflow, steam or heat, then pulls back to the result and a call to action. Shallow depth of field, motion blur on fast moves, warm grade, karaoke captions with the spoken word highlighted, a hook headline, part labels with leader lines, info cards, a gauge, a "SIMPAN INI" summary card and a CTA card, plus whooshes and a soft music bed. Timed to the user's own voiceover; nothing is downloaded. Use when the user runs /zach-3d-films or asks for a 3D product explainer, an anatomy / cutaway / x-ray video of a product, or a 3D affiliate or ad video for smart home, health, gadgets or kitchen products. For the original cartoon "what if" style use /zach-d-films.
---

# /zach-3d-films

```
┌──────────────────────┐
│ Hook headline   [tag]│  warm clay-like 3D, soft light, depth of field
│      ┌────┐  ┌─────┐ │  the product turns to glass; the part being named glows orange
│ label├░░░░┤  │ 109 │ │  labels pinned to parts, a gauge, info cards
│      │▓▓▓▓│  └─────┘ │  one continuous camera: push-in, orbit, crane, pull-back
│   ┌──────────────┐   │
│   │kata [aktif] ini│  │  karaoke captions: the spoken word on a yellow chip
└──────────────────────┘
```

A worked example comes with it: `engine/` is a finished 36 s affiliate reel, "Debu di rumah kamu lebih bahaya dari kelihatannya":
a sunbeam full of dust, a macro on PM2.5, a person sneezing on the sofa, then a tower air purifier that turns to glass,
its pre-filter, HEPA and carbon layers lighting up one by one as dirty air is pulled in and clean air rises out, a PM2.5 gauge
falling from 150 to 12, a summary card and "Cek keranjang kuning". One camera path, no cuts. It ships without a voice.

## First use
`SKILL_DIR` is this skill's folder (the "Base directory" Claude Code shows).
Needs only ffmpeg, Node with Playwright and python3 with numpy: three.js and the fonts are inside `engine/`, Playwright is found in
`kit/node_modules` or the global install. **Do not run setup.sh or install anything.** Rendering uses the GPU on Mac/Windows and
software WebGL on Linux machines without one (cloud sessions): about 0.75 s a frame there, around 6 to 8 minutes for 36 s.

## The engine (`engine/`)
| File | What |
|---|---|
| `script.json` | the voiceover, one sentence per entry |
| `src/words.js` | word times (`WORDS`, `DURATION`), written by `tools/words.py` |
| `src/shots.js` | **the edit**: the set, the product, `CAMERA` (one `camPath` for the reel), `LOOK`, `OVERLAYS`, `SFX` and one `build()` whose `update(lt, t)` sets everything from `t`. Times are words: `W('bersin')`, `S(4)` (start of sentence 4), so a new recording re-times the whole edit |
| `src/camera.js` | `camPath(keys)` (smooth monotone curves through `{t, pos, look, fov, roll, stop?, cut?}`, momentum through keys), `orbitPos(center, r, az, el)`, `lookAt`, `handheld`, `punch`, `applyCam` |
| `src/fx.js` | `xray(obj, k)` glass shell, `heat(obj, k)` orange glow, `highlight(obj, k, colour)`, `cutaway(obj, normal, offset)` section plane, `particles({...}).update(t, {pull, to, clean, swirl})` dust/pollen/droplets, `airflow(paths).update(t, {amount})` streaming air, `puffs({...})` steam/mist/sneeze, `lightShaft(from, to)` |
| `src/product.js` | warm `PAL` palette, `clay(colour)` material, `rboxGeo` rounded boxes, `latheGeo` turned shapes, `pleatedGeo` filters, `patternTexture('dots'/'slots'/'grid')` grilles; sets `livingRoom()` and `studio()`; the example `airPurifier()` with `parts` and `anchors`; `worldOf(group, local)` |
| `src/overlay.js` | captions and graphics: `header`, `badge`, `tag`, `label` (pinned to a 3D point), `card`, `meter`, `list`, `cta` |
| `src/human.js` | a poseable person: `makeHuman('casual', {shirt, pants, shoe})`, `setPose`, `lerpPose`, `setMouth` |
| `src/main.js` | renderer, warm environment light, depth of field, bloom, camera motion blur, warm grade, `renderAt(t)`, `camAt(t)` |
| `tools/words.py` · `tools/camcheck.py` · `tools/sound.py` · `make.sh` · `render.mjs` | timings · camera check · music + SFX + voice mix · full build · stills / video / camlog / cues |

## Steps
1. **Script** (affiliate / ad format, 80 to 110 words for 30 to 40 s, the user's language). Hook on a visible problem ("Debu yang kelihatan…"),
   make it relatable (symptoms, cost, daily annoyance), introduce the product as the answer, **show how it works inside** (one sentence
   per part), the result (a number that changes), a summary, then the call to action. Show it to the user before animating.
   Claims must be true for the product: no medical promises, use "ILUSTRASI" tags for exaggerated scale, no other brands' names or logos.
2. **Project.** `cp -R "$SKILL_DIR/engine" <project>` (a new folder). Write `<project>/script.json`.
3. **Voice.** The user's recording: `bash make.sh` takes it in step 9; for editing now, put it in place and time the words:
   `ffmpeg -i <take> -ac 1 -ar 48000 <project>/audio/vo.wav`, then from the project `python3 tools/words.py audio/vo.wav`
   (estimated from the pauses, any language) or `python3 tools/words.py audio/vo.wav --words <timings.json>` (exact, e.g. an
   ElevenLabs export). No voice yet: `python3 tools/words.py` (steady pace).
4. **Product and set.** Build the user's product in `src/product.js` from the blocks (rounded boxes, lathe profiles, pleats, grilles,
   fans, LEDs), returning `{group, parts, anchors, set}` like `airPurifier()`. Model the parts the script names, the shell around them
   and a few details that sell it (buttons, a display, a light ring). Pick a set: `livingRoom()`, `studio()`, or a new one (desk,
   kitchen counter, bathroom) built the same way. Keep the warm palette (`PAL`) and soft materials (`clay`).
5. **Camera plan, then `CAMERA`.** Write the script as camera beats (table below), then one `camPath` with a key per beat, times as
   words. One continuous take: no `cut` unless the story jumps place or time. In 9:16 the frame is narrow (fov 36 shows ~0.6 m wide at
   1.6 m): frame the whole product with fov 34 to 40, macro beats with fov 24 to 30.
6. **Edit `update(lt, t)`.** Everything as a function of `t`: `xray` the shell when the camera goes inside; `heat` the part being named
   (`on(S(5), S(6))`); peel outer layers to glass as you go deeper; particles pulled into the intake; `airflow` in and out; the result
   (LED colour, a gauge, the room clearing). Return `{dof}` for shallower focus on macro beats.
7. **Graphics and sound.** `OVERLAYS`: the hook `header` all reel, a `label` per named part (pinned to `worldOf(product, anchor)`),
   `card`/`meter` for numbers, `list` (SIMPAN INI) near the end, `cta` last (it sits at the top, clear of TikTok's bottom UI). `SFX`:
   a whoosh on every fast camera move, a tick on each label, a hit on the CTA. Set `HANDLE` for a badge.
8. **Check.** From the project:
   - `node render.mjs camlog cam.json && python3 tools/camcheck.py cam.json`: fix every jump and jerk (stretch the move or ease
     into it with a key that keeps creeping); no window may be mostly static.
   - `node render.mjs stills 1,6.3,9.5,16,22,29,33 stills`: look at every beat (labels on screen, nothing cropped, product framed).
   - `PREVIEW=1 bash make.sh <project>` (no depth of field / motion blur, about 5 minutes) and watch it as a video: pull frame
     strips around every big move (`ffmpeg -ss <t> -i <name>.mp4 -vf "select='not(mod(n,4))',scale=150:-1,tile=8x1" -frames:v 1 -update 1 s.jpg`)
     for objects crossing the lens, empty frames, popping.
9. **Build.** `bash make.sh <project> <recording> [timings.json]` (or `keep` to reuse `audio/vo.wav`): word times, camera check,
   sound, parallel render, `<project>/<name>.mp4` at 1080x1920. Hand it over.

## Camera choreography
| Beat | Move | How |
|---|---|---|
| hook (frame 1) | already moving: a slow push into the problem | keys without `stop`, fov 38 to 40 |
| "it is tiny / hidden" | macro push to the detail, keep creeping | fov 24 to 26, close `pos`, label |
| a person feels it | swift pan across the set onto them (motion blur), whoosh | 1.2 to 1.5 s between keys, ease in with a creeping key |
| product appears | swing / orbit onto it | `orbitPos(center, r, az, el)` keys |
| how it works | go inside: x-ray, keep orbiting slowly while each part glows | `az` +0.35 per sentence, `r` shrinking a little |
| result | crane up with the output, then pull back to the whole set | `el` up, then a wide key |
| summary + CTA | slow hero orbit that comes to rest | last key `stop: true` |
Rules: one continuous camera; every second moves (camcheck static 0 %); never the same move twice in a row; turns under ~3° a frame
except deliberate whip-pans (≤ 2 per reel); the product whole in frame when introduced; labels and cards out of the caption band
(y 790 to 900) and the CTA above it.

## Style
- Warm, soft, slightly sepia light; clay-like materials; the named part glows orange, clean air / good results mint.
- Captions: 3 to 4 words per phrase, Poppins on a dark pill, the spoken word on a yellow chip; header in Inter Tight 800 with one red accent.
- Motion blur only when the camera moves fast; shallow depth of field on macro beats, deeper on wide ones.
