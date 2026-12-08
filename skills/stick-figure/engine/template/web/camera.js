// ---------- cinematic camera for stick-figure-cinematic ----------
// Everything here is a pure function of time: no state is carried from frame to frame, so any frame
// (and any shot rendered in a separate process) gets exactly the same camera.
//
// cam = { x, y, z, r, lens, orb, ox, oy }
//   x, y : world point placed at the frame anchor (the look-at point), in world px at depth 1
//   z    : dolly. Scales with depth (far layers grow less than near ones) -> real parallax push-in
//   r    : roll in radians (scaled by depth like the original engine)
//   lens : uniform zoom applied to every layer (no parallax change). Used by punch(). Default 1
//   orb  : simulated orbit in px. The subject plane (depth 1) stays put, layers behind slide the
//          other way, layers in front (depth > 1) slide with it. Default 0
//   ox,oy: screen offset of the anchor from the frame centre (framing a subject off-centre). Default 0
// With lens, orb, ox, oy left out, applyCam() gives exactly the original engine's transform.

const CAM = { last: null, subject: null, limits: { zMin: .55, zMax: 2.8 }, SAFE: [100, 220, 980, 1500] };

// overrides env.js applyCam (this file is loaded after env.js); same arguments, backward compatible
function applyCam(ctx, cam, depth = 1) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const z = Math.max(.05, 1 + (cam.z - 1) * depth) * (cam.lens || 1);
  ctx.translate(W / 2 + (cam.ox || 0), H / 2 + (cam.oy || 0));
  if (cam.r) ctx.rotate(cam.r * depth);
  ctx.scale(z, z);
  ctx.translate(-(540 + (cam.x - 540) * depth + (cam.orb || 0) * (depth - 1)), -(960 + (cam.y - 960) * depth));
  if (depth === 1) CAM.last = cam;
}

// draw a stack of parallax layers: list = [[depth, ctx => {...}], ...] from far to near.
// depth < 1 background, 1 = the subject plane, > 1 foreground passing in front of the camera.
function layers(ctx, cam, list) {
  for (const [d, fn] of list) { applyCam(ctx, cam, d); fn(ctx); }
  applyCam(ctx, cam, 1);
}

// ---------- continuous camera paths ----------
// keys: [{ t, x, y, z, r?, lens?, ox?, oy?, orb?, cut?, stop? }, ...] in voiceover seconds (the t a shot's draw() gets).
//   cut: true  -> a deliberate reset: a new path segment starts at this key (use on a new scene).
//   stop: true -> the camera comes to rest at this key (zero velocity); otherwise it keeps moving through it.
// Between keys: monotone cubic Hermite per channel (no overshoot, continuous velocity), so the camera keeps
// its momentum through keys and across shot cuts that are not marked cut.
const CAM_CH = ['x', 'y', 'z', 'r', 'lens', 'ox', 'oy', 'orb'];
const CAM_DEF = { x: 540, y: 960, z: 1, r: 0, lens: 1, ox: 0, oy: 0, orb: 0 };
function camPath(keys) {
  keys = keys.slice().sort((a, b) => a.t - b.t);
  const segs = [];
  for (const k of keys) { if (!segs.length || k.cut) segs.push([]); segs[segs.length - 1].push(k); }
  const pre = segs.map(seg => {
    const T = seg.map(k => k.t);
    const ch = {};
    for (const c of CAM_CH) {
      const v = seg.map((k, i) => k[c] != null ? k[c] : (i ? null : CAM_DEF[c]));
      for (let i = 1; i < v.length; i++) if (v[i] == null) v[i] = v[i - 1];   // missing values hold the previous one
      ch[c] = { v, m: monoTangents(T, v, seg) };
    }
    return { t0: T[0], t1: T[T.length - 1], T, ch };
  });
  const f = t => {
    let s = pre[0];
    for (const p of pre) if (t >= p.t0) s = p;
    const out = {};
    for (const c of CAM_CH) out[c] = hermite(s.T, s.ch[c].v, s.ch[c].m, t);
    return out;
  };
  f.keys = keys;
  return f;
}
function monoTangents(T, v, seg) {
  const n = v.length, d = [], m = new Array(n).fill(0);
  if (n < 2) return m;
  for (let i = 0; i < n - 1; i++) d.push((v[i + 1] - v[i]) / Math.max(1e-6, T[i + 1] - T[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];                          // ends keep moving (momentum) unless stop
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {                         // Fritsch-Carlson: no overshoot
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

// ---------- modifiers (all pure) ----------
const camWith = (cam, patch) => Object.assign({}, cam, patch);
function camMix(a, b, k) { const o = {}; for (const c of CAM_CH) { const va = a[c] != null ? a[c] : CAM_DEF[c], vb = b[c] != null ? b[c] : CAM_DEF[c]; o[c] = lerp(va, vb, k); } return o; }

// smooth look-at: move the anchor toward target [x, y] by k (0..1); axes 'xy', 'x' or 'y'
function lookAt(cam, target, k = 1, axes = 'xy') {
  const o = Object.assign({}, cam);
  if (axes.includes('x')) o.x = lerp(cam.x, target[0], k);
  if (axes.includes('y')) o.y = lerp(cam.y, target[1], k);
  return o;
}

// subject tracking with a cameraman's lag, without state: a weighted average of where the subject was over
// the last `lag` seconds. subjectAt(t) -> [x, y]. Deterministic for any t; costs n calls of subjectAt.
function track(t, subjectAt, lag = .35, n = 8) {
  let sx = 0, sy = 0, sw = 0;
  for (let k = 0; k < n; k++) {
    const u = k / (n - 1), w = Math.exp(-u * 2.5), p = subjectAt(t - u * lag);
    sx += p[0] * w; sy += p[1] * w; sw += w;
  }
  return [sx / sw, sy / sw];
}

// camera punch for impacts: returns a lens multiplier, e.g. cam.lens = punch(t, 4.2) (fast in, smooth decay)
function punch(t, t0, amt = .08, dur = .45) {
  const d = t - t0; if (d < 0 || d > dur * 4) return 1;
  const att = .06, a = d < att ? Math.sin(d / att * Math.PI / 2) : Math.exp(-(d - att) / dur * 2.2);
  return 1 + amt * a;
}

// slow organic drift (handheld feel without jitter): returns [dx, dy, dr]
function drift(t, amp = 5, seed = 0) {
  const n = (a, b, c) => Math.sin(t * a + seed) * .5 + Math.sin(t * b + seed * 1.7 + 1.3) * .3 + Math.sin(t * c + seed * 2.9 + 2.1) * .2;
  return [n(.53, 1.17, 2.03) * amp, n(.61, 1.31, 1.87) * amp * .7, n(.37, .83, 1.51) * amp * .0006];
}

// simulated orbit: an eased orb offset between t0 and t1 (px). Combine with a small x drift for a full arc.
function orbit(t, t0, t1, from = -220, to = 220, fn = ease) { return lerp(from, to, fn(inv(t0, t1, t))); }

// keep a world box [x0, y0, x1, y1] (depth 1) inside the safe area, nudging the anchor (rotation ignored).
// Also clamps the zoom to CAM.limits. Records the box for the camera QC log.
function frameSubject(cam, box, margin = 0) {
  const o = Object.assign({}, cam);
  o.z = clamp(o.z, CAM.limits.zMin, CAM.limits.zMax);
  const Z = o.z * (o.lens || 1), cx = W / 2 + (o.ox || 0), cy = H / 2 + (o.oy || 0);
  const [L, T, R, B] = CAM.SAFE;
  const fit = (v, lo, hi) => lo > hi ? (lo + hi) / 2 : clamp(v, lo, hi);
  o.x = fit(o.x, box[2] - (R - margin - cx) / Z, box[0] + (cx - L - margin) / Z);
  o.y = fit(o.y, box[3] - (B - margin - cy) / Z, box[1] + (cy - T - margin) / Z);
  CAM.subject = box;
  return o;
}
// record a subject box for QC without moving the camera
function camSubject(box) { CAM.subject = box; }
