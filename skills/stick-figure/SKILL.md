---
name: stick-figure
description: Makes a code-animated stick-figure explainer reel (9:16, 30 to 45 s) from a question or topic. A bright cartoon world with thick outlines, stick people with big white heads and faces, a cinematic, continuously moving camera (slow push-ins, character tracking, pull-back reveals, deep parallax, simulated orbits, match cuts), whip transitions, 1 to 2 word captions, a playful underscore and cartoon sound effects, all generated in code and timed to the voiceover word by word. Use when the user runs /stick-figure or asks for a stick-figure, stickman or cartoon "what if" explainer.
---

# /stick-figure

```
┌──────────────────────┐
│   ☀      ☁           │  bright sky, sea, props drawn in code
│      ◯   ◯           │  stick people with big white heads, expressive faces
│     /|\ /|\          │
│     / \ / \  🛢       │
│     eye patch        │  1-2 word captions, lowercase, ~70% down
└──────────────────────┘
```

A worked example comes with it: `engine/template` is a finished 37 s reel, "What if pirate eye patches had nothing to do with missing eyes?"

## First use
This skill's folder is the "Base directory" Claude Code shows when it loads it.
```bash
SKILL_DIR="<base directory of this skill>"
ENGINE="$SKILL_DIR/engine"
KIT=$(python3 -c 'import os,sys;print(os.path.realpath(os.path.join(sys.argv[1],"..","..","kit")))' "$SKILL_DIR")
PY="$KIT/.venv/bin/python"; [ -x "$PY" ] || PY=python3
export NODE_PATH="$KIT/node_modules${NODE_PATH:+:$NODE_PATH}" PYTHONPATH="$ENGINE/tools"
```
**With the user's own recording (the usual case) nothing is downloaded or installed**: it needs only ffmpeg, Node with Playwright (kit/node_modules or a global install) and python3 with numpy. Do not run `setup.sh` for it.
Only the generated voices (Kokoro, ElevenLabs) need the ~1 GB voice models: `bash "$KIT/setup.sh" --voice`, once, and only when the user asks for one of those voices.
Needs ffmpeg, Node and Python 3.9+. To see the example: `cp -r "$ENGINE/template" ~/reels/pirate && bash "$ENGINE/make.sh" ~/reels/pirate`.

## How it fits together
A reel is one folder:
- `script.json`: the voiceover, one sentence per entry.
- `captions.json`: optional text swaps for captions (`{"twenty five": "25"}`).
- `web/shots.js`: the shot list. Each shot is `SHOTS.push({start, end, tr, draw(ctx, lt, t)})` in seconds of the voiceover; `lt` is time inside the shot, `tr` is the transition out (`'whip'` or `'cut'`).
- `web/lib.js` (easing, keyframes `kf`, shapes, text), `web/chars.js` (the stick rig `drawStick`, hats, faces, arm IK, the eye patch), `web/env.js` (sky, clouds, sea, ships, deck, barrels, cannon, lantern, below deck), `web/main.js` (whip blur, vignette, grain, captions). Add new props to `env.js` or a new `env2.js` (list it in `web/index.html`).
- `web/camera.js`: the cinematic camera (full API in `CAMERA.md` next to this file). One `CAMERA = camPath([...])` for the whole reel, plus `track`, `lookAt`, `punch`, `drift`, `orbit`, `layers`, `frameSubject`. Transitions: `'cut'`, `'match'` (camera path continues), `'whip'`/`'whipL'`/`'whipR'`/`'whipU'`/`'whipD'`. Old shot code renders exactly as before.
- `audio.py`: music and SFX, all synthesised in code and placed in voiceover seconds.

`make.sh` takes the voice (the user's recording needs no setup), times every word (`audio/words_new.json`), mixes the sound, renders the shots in parallel and writes `<folder>/<folder name>.mp4`.

**Timing:** `audio/words_ref.json` is the voice the shots were timed against. When the voice changes but the words don't, `make.sh` warps the shots onto the new take, so a new recording needs no edits. If the script changes, delete `audio/words_ref.json` (the next take becomes the reference) and re-time `shots.js`.

## Steps
1. **Script.** About 110 to 120 words for 38 to 40 seconds, one idea per sentence: a "what if" hook, the common belief, a turn on "But", examples that build, one shot that shows the mechanism, and a payoff that answers the hook. Show it to the user before animating.
2. **Facts.** Check every claim with sources. Hedge theories ("scientists think").
3. **Folder.** `cp -r "$ENGINE/template" <reel>`, then empty its `audio/` and replace `script.json` (and `captions.json`).
4. **Voice.** Usually the user's own recording: `ffmpeg -i <take> -ac 1 -ar 44100 audio/vo.wav`, then word times without any model:
   - the user gave a word-timing JSON (an ElevenLabs export, or a list of `{w, s, e}`): `python3 "$ENGINE/tools/timing.py" audio/vo.wav --words <file.json>` (exact; matched word by word to `script.json`);
   - otherwise `python3 "$ENGINE/tools/timing.py" audio/vo.wav` (estimated from the pauses in the audio, any language, typically within about 0.3 s: check stills at key words).
   Read the times in `audio/words_new.json`. Generated voices only if asked (they need the voice models): Kokoro `"$PY" "$ENGINE/tools/tts_kokoro.py"`, ElevenLabs with `ELEVENLABS_API_KEY` `"$PY" "$ENGINE/tools/tts_elevenlabs.py" audio/vo_el.mp3`; `"$PY" "$ENGINE/tools/align.py" audio/vo.wav` aligns English takes with the model.
5. **Camera plan.** Before drawing, write the shot list as camera beats (table below) and one `camPath` for the reel. `engine/camtest/web/shots.js` is the reference shot code (see it run: `bash "$ENGINE/camtest/make_camtest.sh" /tmp/camtest`).
6. **Shots.** Rewrite `web/shots.js`: about 10 to 12 setups, most 2 to 4 s, the explainer shot longer. A new idea gets a new setup. Start the hook in action on frame 1. Keep faces and key props out of the caption band (y about 1250 to 1420) and inside Instagram's safe area (x 100 to 980, y 220 to 1500).
   Draw every setup through `layers()` with at least 3 depths (background < 1, subject plane 1, a foreground > 1) and wrap the subject with `frameSubject(cam, box)`.
7. **Camera QC.** From the folder: `node "$ENGINE/tools/render.js" camlog cam.json && python3 "$ENGINE/tools/camcheck.py" cam.json`. Fix every FAIL (jumps, unstable speed, zoom out of range, subject leaving frame, static shots, broken match cuts).
8. **Preview.** `PREVIEW=0.5 node "$ENGINE/tools/render.js" video preview.mp4` (540x960, fast). Check it as a video: pull consecutive frames around every cut and big move (`ffmpeg -ss <t> -i preview.mp4 -vf "select='not(mod(n,2))',scale=180:-1,tile=8x1" -frames:v 1 -update 1 seq.jpg`) and look for foreground props parked on faces, popping, layer gaps. Use `stills` (`node "$ENGINE/tools/render.js" stills 1.5,4.2`) for single moments.
9. **Sound.** Edit the cues in `audio.py` against the word times.
10. **Build.** `bash "$ENGINE/make.sh" <reel> [recording] [word-timings.json]` (keeps `audio/vo.wav`; pass the user's file, plus their timing JSON if there is one; `kokoro` / `elevenlabs` need the voice models). With the models installed, `ALIGN=estimate` skips the English-only Parakeet aligner for other languages. `WORKERS=8` on a machine with more cores. `AUDIO_ONLY=1` remixes the sound without re-rendering.
11. **Hand over** `<reel>/<name>.mp4`.

## Camera choreography
The camera is an observer that moves with the story; it is never parked.
| Beat in the script | Camera move | API |
|---|---|---|
| hook / first frame | already moving: slow push-in or drift | `camPath` keys without `stop` at the start |
| a character acts or walks | follow with lag and lead room | `track()` + `lookAt()` + `ox` |
| a new place / the bigger picture | pull-back reveal from a detail to the wide | keys `z 2.2-2.6 -> 0.8-1.0`, `stop` at the end |
| explanation / a moment to sit with | slow push-in, 10-25 % over the shot | `z` keys |
| showing scale, passing along a scene | lateral dolly, foreground crossing | `x` keys + `layers()` with a 1.4-1.8 foreground |
| a character realises / turns | simulated orbit | `orbit()` -> `cam.orb`, ease their `flip` through 0 |
| impact, punchline | punch, one per beat | `punch()` into `cam.lens` |
| next idea, same direction | match cut, path continues | `tr: 'match'`, no `cut` key |
| new scene / time jump | deliberate reset | `cut: true` key + `tr: 'cut'` |
| big topic change (1-2 per reel at most) | whip in the direction of motion | `tr: 'whipL'/'whipR'/'whipU'/'whipD'` |

Rules: every frame moves (camcheck static% 0); pans under ~15 px/frame; no random zooms; never the same move three times in a row; `stop: true` only where the camera should settle; effective zoom 0.55-2.8; foreground props pass through, never park on a face; no motion blur or subframes (`drift()` instead of noisy shake).

## Style
- Captions: Poppins Bold, white with a dark outline, 1 to 2 words, lowercase, no punctuation (`capText()` in `main.js` does it; digits and `%` stay). No em dashes anywhere on screen.
- Bright saturated palette, ink outlines (`#221c22`), soft contact shadows, slow push-ins with handheld drift, whip transitions with motion blur. An impact is a burst, a shake and a flash.
- SFX sit under the voice (gain about 0.38). The music is a quiet plucked underscore, ducked under the voice, never a loud loop at the start.
