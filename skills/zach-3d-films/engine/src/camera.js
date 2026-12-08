// ---------- cinematic 3D camera: one continuous camera path for the whole reel ----------
// Everything is a pure function of time (no state between frames), so any frame can be rendered on its own,
// in any order, in any process (make.sh renders parts of the reel in parallel).
//
// A camera state is { pos: [x, y, z], look: [x, y, z], fov, roll }.
//   pos  : where the camera is (world metres)
//   look : the point it aims at (look-at target)
//   fov  : vertical field of view in degrees (smaller = longer lens, flatter, more background blur)
//   roll : radians
import * as THREE from 'three';
import { clamp, lerp, smooth } from './anim.js';

const CH = ['px', 'py', 'pz', 'lx', 'ly', 'lz', 'fov', 'roll'];
const flat = k => ({ px: k.pos?.[0], py: k.pos?.[1], pz: k.pos?.[2], lx: k.look?.[0], ly: k.look?.[1], lz: k.look?.[2], fov: k.fov, roll: k.roll });
const DEF = { px: 0, py: 1.6, pz: 4, lx: 0, ly: 1, lz: 0, fov: 34, roll: 0 };

// keys: [{ t, pos, look, fov?, roll?, cut?, stop? }, ...] in voiceover seconds.
//   Missing fields hold the previous key's value.
//   Between keys each channel is a monotone cubic Hermite curve: velocity is continuous, no overshoot, no wobble,
//   and the camera keeps its momentum through keys (and through shot boundaries).
//   stop: true -> the camera comes to rest at this key.  cut: true -> a deliberate new segment (a real cut).
export function camPath(keys) {
  keys = keys.slice().sort((a, b) => a.t - b.t);
  const segs = [];
  for (const k of keys) { if (!segs.length || k.cut) segs.push([]); segs[segs.length - 1].push(k); }
  const pre = segs.map(seg => {
    const T = seg.map(k => k.t), F = seg.map(flat), ch = {};
    for (const c of CH) {
      const v = F.map((f, i) => f[c] != null ? f[c] : (i ? null : DEF[c]));
      for (let i = 1; i < v.length; i++) if (v[i] == null) v[i] = v[i - 1];
      ch[c] = { v, m: tangents(T, v, seg) };
    }
    return { t0: T[0], T, ch };
  });
  const f = t => {
    let s = pre[0];
    for (const p of pre) if (t >= p.t0) s = p;
    const o = {};
    for (const c of CH) o[c] = hermite(s.T, s.ch[c].v, s.ch[c].m, t);
    return { pos: [o.px, o.py, o.pz], look: [o.lx, o.ly, o.lz], fov: o.fov, roll: o.roll };
  };
  f.keys = keys;
  f.cuts = keys.filter(k => k.cut).map(k => k.t);
  return f;
}
function tangents(T, v, seg) {
  const n = v.length, d = [], m = new Array(n).fill(0);
  if (n < 2) return m;
  for (let i = 0; i < n - 1; i++) d.push((v[i + 1] - v[i]) / Math.max(1e-6, T[i + 1] - T[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  for (let i = 0; i < n; i++) if (seg[i].stop) m[i] = 0;
  return m;
}
function hermite(T, v, m, t) {
  const n = T.length;
  if (n === 1 || t <= T[0]) return v[0];
  if (t >= T[n - 1]) return v[n - 1];
  let i = 0, j = n - 1;
  while (j - i > 1) { const k = (i + j) >> 1; if (T[k] <= t) i = k; else j = k; }
  const h = T[j] - T[i], s = (t - T[i]) / h, s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * v[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * v[j] + (s3 - s2) * h * m[j];
}

// ---------- modifiers (pure: return a new state) ----------
// orbit: a point on a circle around `center`: azimuth az (radians, 0 = +z), elevation el (radians), distance r
export function orbitPos(center, r, az, el = 0.2) {
  return [center[0] + r * Math.cos(el) * Math.sin(az), center[1] + r * Math.sin(el), center[2] + r * Math.cos(el) * Math.cos(az)];
}
// smooth look-at hand-over: aim part-way (k 0..1) from the path's look point to another target
export function lookAt(state, target, k = 1) {
  return { ...state, look: state.look.map((v, i) => lerp(v, target[i], clamp(k))) };
}
// slow organic handheld (no jitter): offsets pos and look by a few millimetres / centimetres
export function handheld(state, t, amp = 1, seed = 0) {
  const n = (a, b, c, s) => Math.sin(t * a + seed + s) * .5 + Math.sin(t * b + seed * 1.7 + s) * .3 + Math.sin(t * c + seed * 2.9 + s) * .2;
  const d = Math.hypot(...state.pos.map((v, i) => v - state.look[i]));
  const a = 0.004 * amp * Math.max(0.3, d);
  return {
    ...state,
    pos: state.pos.map((v, i) => v + n(.53 + i * .11, 1.17, 2.03, i) * a * .3),
    look: state.look.map((v, i) => v + n(.61 + i * .07, 1.31, 1.87, i + 3) * a),
    roll: (state.roll || 0) + n(.37, .83, 1.51, 9) * 0.004 * amp,
  };
}
// impact punch: a quick lens push for a beat (returns a fov multiplier)
export function punch(t, t0, amt = 0.06, dur = 0.4) {
  const d = t - t0; if (d < 0 || d > dur * 4) return 1;
  const a = d < 0.05 ? Math.sin(d / 0.05 * Math.PI / 2) : Math.exp(-(d - 0.05) / dur * 2.2);
  return 1 - amt * a;
}
// blend two states (k 0..1)
export function camMix(a, b, k) {
  return { pos: a.pos.map((v, i) => lerp(v, b.pos[i], k)), look: a.look.map((v, i) => lerp(v, b.look[i], k)),
    fov: lerp(a.fov, b.fov, k), roll: lerp(a.roll || 0, b.roll || 0, k) };
}

// apply a state to a THREE.PerspectiveCamera
export function applyCam(camera, s) {
  camera.position.set(...s.pos);
  const r = s.roll || 0;
  camera.up.set(Math.sin(r), Math.cos(r), 0);
  camera.lookAt(...s.look);
  camera.fov = s.fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  camera.userData.state = s;
  return camera;
}

// focus distance for depth of field: distance from the camera to the look point
export const focusDist = s => Math.hypot(...s.pos.map((v, i) => v - s.look[i]));

// ---------- screen-space motion for the motion-blur pass ----------
const _v = new THREE.Vector3(), _a = new THREE.PerspectiveCamera(), _b = new THREE.PerspectiveCamera();
// how the image moves between two camera states, at the look point: [dx, dy] in UV units and a zoom rate
export function screenMotion(s0, s1, aspect) {
  for (const [c, s] of [[_a, s0], [_b, s1]]) { c.aspect = aspect; applyCam(c, s); }
  const f = focusDist(s1);
  // a point the camera is looking at, and points to its side: how far do they move on screen?
  const P = new THREE.Vector3(...s1.look);
  const p0 = P.clone().project(_a), p1 = P.clone().project(_b);
  let dx = (p1.x - p0.x) / 2, dy = (p1.y - p0.y) / 2;
  // camera rotation without translation also moves the image: measure with a far point straight ahead
  _v.set(0, 0, -f * 8).applyMatrix4(_b.matrixWorld);
  const q0 = _v.clone().project(_a), q1 = _v.clone().project(_b);
  dx = (dx + (q1.x - q0.x) / 2) / 2; dy = (dy + (q1.y - q0.y) / 2) / 2;
  // forward speed relative to the focus distance -> radial zoom blur
  const fwd = new THREE.Vector3(...s1.pos).sub(new THREE.Vector3(...s0.pos));
  const dir = new THREE.Vector3(...s1.look).sub(new THREE.Vector3(...s1.pos)).normalize();
  const zoom = fwd.dot(dir) / Math.max(0.05, f) + (s0.fov - s1.fov) / Math.max(1, s1.fov);
  return [dx, dy, zoom];
}
export { smooth };
