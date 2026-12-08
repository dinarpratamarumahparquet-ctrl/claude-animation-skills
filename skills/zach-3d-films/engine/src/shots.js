// ---------- THE EDIT: example "air purifier" product-anatomy reel (about 36 s, one continuous camera) ----------
// Timing comes from the voiceover: src/words.js (tools/words.py). Every time below is written as a word of the script
// (W('bersin') = when "bersin" is said), so a new recording re-times the whole edit, camera included.
import * as THREE from 'three';
import { kf, clamp, range, smooth, easeInOut, lerp } from './anim.js';
import { camPath, applyCam, handheld, orbitPos, lookAt } from './camera.js';
import { makeHuman, lerpPose } from './human.js';
import { livingRoom, airPurifier, worldOf, PAL } from './product.js';
import { xray, heat, highlight, particles, airflow, puffs, lightShaft } from './fx.js';
import { WORDS, DURATION } from './words.js';
export { WORDS, DURATION };

// ---------- word times ----------
const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
// W('word', n): start of the n-th time (1-based) the word is said; W(i) for the i-th word of the script
export function W(word, n = 1, end = false) {
  if (typeof word === 'number') { const w = WORDS[Math.min(word, WORDS.length - 1)]; return end ? w.e : w.s; }
  let k = 0;
  for (const w of WORDS) if (norm(w.w) === norm(word) && ++k === n) return end ? w.e : w.s;
  throw new Error(`word not in the script: ${word} (${n})`);
}
const SENT = []; { let i = 0; for (const s of JSON.parse(JSON.stringify(WORDS))) { if (i === 0 || /[.!?]$/.test(WORDS[i - 1].w)) SENT.push(s.s); i++; } }
// S(i): start of sentence i (0-based)
export const S = i => SENT[Math.min(i, SENT.length - 1)];
const END = DURATION;

// ---------- the set: one room, one product, one camera for the whole reel ----------
const ROOM = livingRoom();
const PUR = airPurifier();
const P0 = ROOM.anchors.floorSpot;                  // where the purifier stands
const PM = [P0[0], 0.32, P0[2]];                    // purifier middle
const BEAM = { from: [-3.15, 2.05, 0.15], to: [-1.1, 0.0, 0.1] };
const beamAt = u => BEAM.from.map((v, i) => lerp(v, BEAM.to[i], u));
const SOFA = [0.15, 0, -1.55];

// camera keys in voiceover seconds. No `cut`: the camera never jumps; it glides from idea to idea.
export const CAMERA = camPath([
  { t: 0, pos: [-0.2, 1.5, 2.1], look: [-1.7, 1.0, -0.3], fov: 40 },                      // hook: the room, a sunbeam full of dust
  { t: S(1), pos: [-0.9, 1.3, 1.0], look: [-1.88, 1.1, -0.38], fov: 32 },                // push in to the specks
  { t: S(1) + 2.0, pos: [-1.45, 1.17, 0.05], look: [-1.86, 1.12, -0.38], fov: 26 },      // macro: PM2.5
  { t: S(2) - 1.2, pos: [-1.55, 1.155, -0.07], look: [-1.88, 1.12, -0.41], fov: 24 },    // ...keeps creeping in
  { t: S(2) + 0.25, pos: [-0.7, 1.3, 0.75], look: [-0.85, 0.95, -1.7], fov: 30 },       // pull out and turn: a swift pan across the room
  { t: S(2) + 1.1, pos: [0.85, 1.3, 0.35], look: [0.12, 1.05, -1.5], fov: 32 },        // ...lands on him
  { t: S(3) - 0.3, pos: [1.55, 1.1, -0.05], look: [0.55, 0.82, -1.45], fov: 32 },
  { t: S(3) + 1.2, pos: orbitPos(PM, 1.75, 0.35, 0.25), look: PM, fov: 36 },             // swing to the purifier
  { t: S(4), pos: orbitPos([P0[0], 0.26, P0[2]], 1.45, 0.6, 0.14), look: [P0[0], 0.28, P0[2]], fov: 38 },  // the intake
  { t: S(5), pos: orbitPos([P0[0], 0.26, P0[2]], 1.3, 1.0, 0.18), look: [P0[0], 0.27, P0[2]], fov: 37 },   // inside: pre-filter
  { t: S(6), pos: orbitPos([P0[0], 0.24, P0[2]], 1.15, 1.35, 0.22), look: [P0[0], 0.25, P0[2]], fov: 36 }, // HEPA
  { t: S(7), pos: orbitPos([P0[0], 0.22, P0[2]], 1.05, 1.7, 0.26), look: [P0[0], 0.24, P0[2]], fov: 35 },  // carbon core
  { t: S(8), pos: orbitPos([P0[0], 0.6, P0[2]], 1.3, 2.1, 0.45), look: [P0[0], 0.68, P0[2]], fov: 36 },    // crane up: clean air out
  { t: S(8) + 2.4, pos: [3.3, 1.75, 1.5], look: [1.0, 0.62, -1.35], fov: 38 },          // pull back: the whole room breathes
  { t: S(9), pos: orbitPos(PM, 1.9, 0.9, 0.22), look: [P0[0], 0.42, P0[2]], fov: 36 },
  { t: END, pos: orbitPos(PM, 1.65, 0.45, 0.2), look: [P0[0], 0.42, P0[2]], fov: 35, stop: true },   // slow hero orbit
]);


// ---------- look ----------
export const LOOK = { warm: 0.38, vignette: 0.34, aperture: 0.0026, maxblur: 0.010, bloom: 0.4, motionBlur: 0.5, exposure: 1.0 };

// ---------- graphics ----------
const HANDLE = '';                                  // your handle, e.g. '@namaakun' (empty = no badge)
const PURw = local => () => worldOf(PUR.group, local);
export const OVERLAYS = [
  { type: 'header', t0: 0, t1: END, text: 'Debu di rumah kamu\n*lebih bahaya* dari kelihatannya' },
  ...(HANDLE ? [{ type: 'badge', t0: 0, t1: END, text: HANDLE }] : []),
  { type: 'label', t0: S(1) + 1.3, t1: S(2) - 0.8, text: 'PM2.5 · 30x lebih kecil dari rambut', at: [-1.86, 1.12, -0.38], dx: 30, dy: -170, tone: 'warn' },
  { type: 'card', t0: S(2) + 0.5, t1: S(3), x: 520, y: 560, small: 'gejala', big: 'bersin · gatal' , tone: 'warn' },
  { type: 'tag', t0: S(4), t1: S(8) + 1.5, text: 'ILUSTRASI · bagian dalam' },
  { type: 'label', t0: S(4) + 0.4, t1: S(5), text: 'udara kotor masuk', at: PURw([0, 0.12, 0.14]), dx: -120, dy: -120 },
  { type: 'label', t0: S(5) + 0.2, t1: S(6), text: 'pre-filter', at: PURw(PUR.anchors.pre), dx: -150, dy: -110, tone: 'warn' },
  { type: 'label', t0: S(6) + 0.2, t1: S(7), text: 'HEPA · 0,3 mikron', at: PURw(PUR.anchors.hepa), dx: -170, dy: -140, tone: 'warn' },
  { type: 'label', t0: S(7) + 0.2, t1: S(8), text: 'karbon aktif', at: PURw(PUR.anchors.carbon), dx: -150, dy: -120, tone: 'warn' },
  { type: 'label', t0: S(8) + 0.2, t1: S(8) + 2.2, text: 'udara bersih', at: PURw([0, 0.75, 0]), dx: 120, dy: -60, tone: 'good' },
  { type: 'meter', t0: S(8) + 1.6, t1: S(9) - 0.5, x: 600, y: 330, label: 'PM2.5 µg/m³',
    value: t => 1 - smooth(range(t, S(8) + 1.8, S(9) - 0.2)) * 0.9, text: t => String(Math.round(lerp(150, 12, smooth(range(t, S(8) + 1.8, S(9) - 0.2))))),
    tone: t => t > S(9) - 0.6 ? 'good' : 'warn' },
  { type: 'list', t0: S(9) - 0.6, t1: S(9) + 1.9, x: 360, y: 330, title: 'SIMPAN INI', items: ['pre-filter: debu kasar & bulu', 'HEPA: partikel *0,3 mikron*', 'karbon: bau asap & masakan'] },
  { type: 'cta', t0: S(9) + 1.8, t1: END, y: 330, title: 'Cek *keranjang kuning*', sub: 'air purifier HEPA 3 lapis' },
];

// sound cues (tools/sound.py): whoosh on big camera moves, pops on labels, a soft hit on the punchline
export const SFX = [
  { t: S(2) - 0.3, kind: 'whoosh' }, { t: S(3) + 0.3, kind: 'whoosh' }, { t: S(4) - 0.2, kind: 'whoosh', gain: 0.6 },
  { t: S(8) - 0.15, kind: 'whoosh' }, { t: W('bersin'), kind: 'pop' },
  ...OVERLAYS.filter(o => o.type === 'label' || o.type === 'card' || o.type === 'meter').map(o => ({ t: o.t0, kind: 'tick' })),
  { t: S(9) + 1.8, kind: 'hit' },
];

// ---------- the person on the sofa ----------
const SIT = {
  lHip: [-1.45, 0, 0.1], rHip: [-1.45, 0, -0.1], lKn: [1.45, 0, 0], rKn: [1.45, 0, 0],
  lSh: [-0.35, 0, 0.18], rSh: [-0.35, 0, -0.18], lEl: [-0.9, 0, 0], rEl: [-0.9, 0, 0], drop: -0.42,
  spine: [-0.08, 0, 0], chest: [0.02, 0, 0],
};
const SNEEZE = { ...SIT, spine: [0.1, 0, 0], chest: [0.16, 0, 0], neck: [0.12, 0, 0], head: [0.22, 0, 0],
  rSh: [-1.9, 0, -0.35], rEl: [-1.7, 0, 0] };
const RELAX = { ...SIT, spine: [-0.18, 0, 0], head: [-0.12, 0.1, 0], lSh: [-0.2, 0, 0.35], rSh: [-0.2, 0, -0.35] };

function build({ makeStage }) {
  const scene = makeStage({ sky: false, ground: false, sunDir: [-6, 5.5, 0.6], sun: 2.6, shadowSize: 4, hemi: 0.55, envI: 0.7 });
  scene.background = new THREE.Color(0x2a2119);
  scene.add(ROOM.group);
  const key = scene.userData.key; key.target.position.set(0, 0, -0.5);
  // warm window light + a soft lamp glow
  const lampL = new THREE.PointLight(0xffb36b, 1.2, 4, 2); lampL.position.set(-1.6, 1.55, -2.0); scene.add(lampL);
  PUR.group.position.set(...P0); PUR.group.rotation.y = 0.5; scene.add(PUR.group);
  const shaft = lightShaft(BEAM.from, BEAM.to, 0.55, 0xffdca6, 0.22); scene.add(shaft);
  // dust: a dense cloud in the beam (big, sparkly) + fine particles all over the room
  const beamDust = particles({ count: 260, box: [-3.0, 0.4, -0.5, -1.2, 2.0, 0.8], size: 0.008, color: 0xffe3b5, opacity: 1, seed: 4, glow: true });
  const roomDust = particles({ count: 420, box: [-2.8, 0.15, -2.3, 2.6, 2.4, 1.2], size: 0.006, color: 0xd9c4a3, opacity: 1, seed: 8, glow: true });
  const bigPM = particles({ count: 40, box: [-1.97, 1.04, -0.48, -1.76, 1.2, -0.28], size: 0.004, color: 0xff8a4f, opacity: 1, seed: 12, glow: true });
  scene.add(beamDust.points, roomDust.points, bigPM.points);
  // the person
  const guy = makeHuman('casual', { shirt: 0x6f8fa8, pants: 0x4a4038 });
  guy.root.position.set(...SOFA); guy.root.rotation.y = 0.15; scene.add(guy.root);
  const sneeze = puffs({ origin: [0.22, 1.16, -1.32], count: 12, rise: 0.2, spread: 0.18, size: 0.16, color: 0xf6efe4, opacity: 0.35, life: 1.4, dir: [0.1, 0.25, 1] });
  scene.add(sneeze.group);
  // air: dirty air into the intake, clean air out of the top
  const base = PUR.group, wp = p => worldOf(base, p);
  const inPaths = [0, 1, 2, 3, 4, 5].map(i => { const a = i / 6 * Math.PI * 2 + 0.3; return [
    wp([Math.cos(a) * 0.55, 0.05 + (i % 2) * 0.08, Math.sin(a) * 0.55]), wp([Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3]),
    wp([Math.cos(a) * 0.15, 0.16, Math.sin(a) * 0.15]), wp([Math.cos(a) * 0.06, 0.22, Math.sin(a) * 0.06])]; });
  const outPaths = [0, 1, 2, 3, 4].map(i => { const a = i / 5 * Math.PI * 2; return [
    wp([Math.cos(a) * 0.04, 0.5, Math.sin(a) * 0.04]), wp([Math.cos(a) * 0.08, 0.68, Math.sin(a) * 0.08]),
    wp([Math.cos(a) * 0.14, 0.9, Math.sin(a) * 0.14]), wp([Math.cos(a) * 0.3, 1.1, Math.sin(a) * 0.3])]; });
  const dirty = airflow(inPaths, { color: 0xc9a37a, count: 10, size: 0.012, speed: 0.45, opacity: 0.9, seed: 21 });
  const clean = airflow(outPaths, { color: 0x7ff0d0, count: 9, size: 0.009, speed: 0.4, opacity: 0.95, seed: 22 });
  scene.add(dirty.points, clean.points);
  const camera = new THREE.PerspectiveCamera(34, 720 / 1280, 0.01, 60);

  return {
    scene, camera,
    update(lt, t) {
      // ---- camera: the path, a look hand-over while we track him, a little handheld life ----
      let c = CAMERA(t);
      c = handheld(c, t, 0.8, 2);
      applyCam(camera, c);
      // ---- the person: sits, sneezes on "bersin", relaxes once the air is clean ----
      const sz = W('bersin');
      let pose = lerpPose(SIT, SNEEZE, smooth(range(t, sz - 0.35, sz - 0.05)) * (1 - smooth(range(t, sz + 0.25, sz + 0.9))));
      pose = lerpPose(pose, RELAX, smooth(range(t, S(8) + 2.0, S(8) + 3.2)));
      guy.setPose(pose);
      guy.setMouth(range(t, sz - 0.35, sz - 0.1) * (1 - range(t, sz + 0.1, sz + 0.5)));
      sneeze.update(t - sz, { amount: t > sz - 0.05 ? (1 - range(t, sz + 0.3, sz + 1.6)) : 0 });
      // ---- dust: drifts; pulled into the purifier while it works; the room clears at the end ----
      const work = range(t, S(4) - 0.5, S(9)), clearK = smooth(range(t, S(8) + 1.6, S(9) - 0.2));
      const intake = worldOf(PUR.group, [0, 0.16, 0]);
      beamDust.update(t, { pull: work * 0.8, to: intake, swirl: 0.4, clean: clearK });
      roomDust.update(t, { pull: work * 0.7, to: intake, swirl: 0.6, clean: clearK });
      bigPM.update(t, { clean: range(t, S(2), S(2) + 0.6) });
      shaft.material.opacity = 0.22 * (1 - 0.5 * clearK);
      // ---- the purifier: x-ray to see inside, each layer glows when it is named ----
      // peel the layers: each filter turns to glass once the next one inside is being explained
      const peel = (a) => smooth(range(t, a - 0.2, a + 0.3)) * (1 - smooth(range(t, S(8) + 1.4, S(8) + 2.4)));
      xray(PUR.parts.pre, peel(S(6)), 0xfff1dc, 0.35);
      xray(PUR.parts.hepa, peel(S(7)), 0xfff1dc, 0.35);
      xray(PUR.parts.shell, smooth(range(t, S(4) - 0.2, S(4) + 0.6)) * (1 - smooth(range(t, S(8) + 2.4, S(9)))));
      xray(PUR.parts.intake, smooth(range(t, S(4) + 0.4, S(5))) * (1 - smooth(range(t, S(8) + 2.4, S(9)))) * 0.85);
      const on = (a, b) => smooth(range(t, a, a + 0.35)) * (1 - smooth(range(t, b - 0.1, b + 0.25)));
      heat(PUR.parts.pre, on(S(5), S(6)));
      heat(PUR.parts.hepa, on(S(6), S(7)));
      heat(PUR.parts.carbon, on(S(7), S(8)));
      highlight(PUR.parts.fan, on(S(8), S(8) + 2.2));
      PUR.set({ spin: t * (6 + 12 * work), led: new THREE.Color(0xff7a3d).lerp(new THREE.Color(0x4fa3ff), clearK).getHex() });
      dirty.update(t, { amount: smooth(range(t, S(4), S(4) + 0.8)) * (1 - smooth(range(t, S(8) + 1.4, S(9)))) });
      clean.update(t, { amount: smooth(range(t, S(8) - 0.3, S(8) + 0.6)) * (1 - 0.8 * smooth(range(t, S(8) + 1.2, S(8) + 2.6))) });
      // depth of field: deeper (sharper) on wide moves, shallow on the macro beats
      const macro = Math.max(on(S(1) + 1.0, S(2)), on(S(4) + 0.3, S(8)));
      return { dof: { aperture: lerp(0.0016, 0.0042, macro), maxblur: lerp(0.008, 0.013, macro) }, bloom: 0.35 + 0.25 * macro };
    },
  };
}

export const SHOTS = [{ start: 0, end: END, build }];
export const FADES = [[END - 0.35, END, END + 1, END + 1]];
