// ---------- product-anatomy effects: x-ray, heat/highlight, cutaway, particles, airflow, puffs ----------
// All "set" functions take a progress value (0..1) and set the look completely, so they can be called every frame
// from update(t) with values computed from t: no state is carried between frames.
import * as THREE from 'three';
import { clamp, lerp } from './anim.js';
import { glowTexture, rng } from './textures.js';

const meshes = g => { const out = []; g.traverse(o => { if (o.isMesh) out.push(o); }); return out; };
function base(m) {   // remember a mesh's own material once
  if (!m.userData.baseMat) m.userData.baseMat = m.material;
  return m.userData.baseMat;
}

// ---------- x-ray: the shell turns into a glassy ghost so the inside shows ----------
const GHOST_V = `varying vec3 vN; varying vec3 vV;
  void main(){ vec4 w = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-w.xyz); gl_Position = projectionMatrix*w; }`;
const GHOST_F = `uniform vec3 uCol; uniform float uK, uFill; varying vec3 vN; varying vec3 vV;
  void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
    gl_FragColor = vec4(uCol, (uFill + f * 0.85) * uK); }`;
export function ghostMaterial(color = 0xfff1dc, fill = 0.06) {
  return new THREE.ShaderMaterial({ uniforms: { uCol: { value: new THREE.Color(color) }, uK: { value: 1 }, uFill: { value: fill } },
    vertexShader: GHOST_V, fragmentShader: GHOST_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending });
}
// k = 0 solid, 1 fully x-ray. glass: how bright the glass edges are (lower for inner layers). Works on a mesh or a group.
export function xray(obj, k, color = 0xfff1dc, glass = 1) {
  k = clamp(k);
  for (const m of meshes(obj)) {
    if (m.userData.isGhost) continue;
    const b = base(m);
    if (!m.userData.ghost) {
      const g = new THREE.Mesh(m.geometry, ghostMaterial(color)); g.userData.isGhost = true; g.renderOrder = 5;
      g.castShadow = false; m.add(g); m.userData.ghost = g;
      m.userData.fade = b.clone(); m.userData.fade.transparent = true;
    }
    m.userData.ghost.visible = k > 0.001;
    m.userData.ghost.material.uniforms.uK.value = k * glass;
    if (k <= 0.001) { m.material = b; m.castShadow = m.userData.cast ?? m.castShadow; continue; }
    const f = m.userData.fade;
    f.opacity = (b.opacity ?? 1) * (1 - k); f.depthWrite = k < 0.5;
    m.material = f;
    if (m.userData.cast == null) m.userData.cast = m.castShadow;
    m.castShadow = k < 0.5 && m.userData.cast;
  }
}

// ---------- heat / highlight: tint toward a colour and glow (bloom picks it up) ----------
export function glowTint(obj, k, color = 0xff6a2a, glow = 0.9) {
  k = clamp(k);
  const c = new THREE.Color(color);
  for (const m of meshes(obj)) {
    if (m.userData.isGhost) continue;
    const b = base(m);
    if (!b.color) continue;
    if (!m.userData.tint) { m.userData.tint = b.clone(); }
    const t = m.userData.tint;
    if (k <= 0.001) { if (m.material === t) m.material = b; continue; }
    t.color.copy(b.color).lerp(c, k * 0.85);
    if (t.emissive) { t.emissive.copy(c); t.emissiveIntensity = k * glow; }
    m.material = t;
  }
}
export const heat = (obj, k) => glowTint(obj, k, 0xff6a2a, 0.9);
export const highlight = (obj, k, color = 0x6fe3c4) => glowTint(obj, k, color, 0.7);

// ---------- cutaway: slice an object with a plane (normal points to the part that stays) ----------
// needs renderer.localClippingEnabled (main.js sets it). offset moves the plane along its normal.
export function cutaway(obj, normal, offset) {
  const p = obj.userData.cutPlane || (obj.userData.cutPlane = new THREE.Plane(new THREE.Vector3(...normal).normalize(), 0));
  p.normal.set(...normal).normalize(); p.constant = offset;
  for (const m of meshes(obj)) {
    if (m.userData.isGhost) continue;
    for (const mat of [base(m), m.userData.fade, m.userData.tint]) if (mat) { mat.clippingPlanes = [p]; mat.side = THREE.DoubleSide; mat.clipShadows = true; }
  }
  return p;
}

// ---------- particles: dust, pollen, bacteria, droplets ----------
// box: [x0, y0, z0, x1, y1, z1]. update(t, { pull, to, clean }) moves every particle as a pure function of t:
//   drift: a slow wander inside the box; pull (0..1): how far along the way to `to` (e.g. a purifier intake);
//   clean (0..1): the share of particles that are gone.
export function particles({ count = 300, box = [-2, 0, -2, 2, 2.5, 2], size = 0.03, color = 0xb59a78, opacity = 0.85, seed = 1, glow = false } = {}) {
  const R = rng(seed);
  const home = new Float32Array(count * 3), ph = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    home[i * 3] = lerp(box[0], box[3], R()); home[i * 3 + 1] = lerp(box[1], box[4], R()); home[i * 3 + 2] = lerp(box[2], box[5], R());
    ph[i * 4] = R() * 6.28; ph[i * 4 + 1] = 0.3 + R() * 0.7; ph[i * 4 + 2] = R(); ph[i * 4 + 3] = R();
  }
  const mat = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: !glow });
  if (glow) mat.color.multiplyScalar(1.6);   // brighter than white after tone mapping -> bloom sparkle
  const pts = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(size / 2, 1), mat, count);
  pts.frustumCulled = false; pts.castShadow = false;
  const M4 = new THREE.Matrix4(), pos = { set: (i, x, y, z) => { M4.makeTranslation(x, y, z); pts.setMatrixAt(i, M4); } };
  const amp = [(box[3] - box[0]) * .06, (box[4] - box[1]) * .06, (box[5] - box[2]) * .06];
  function update(t, { pull = 0, to = null, clean = 0, swirl = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = ph[i * 4], s = ph[i * 4 + 1], order = ph[i * 4 + 2];
      let x = home[i * 3] + Math.sin(t * .31 * s + a) * amp[0] + Math.sin(t * .13 + a * 2) * amp[0] * .5;
      let y = home[i * 3 + 1] + Math.sin(t * .23 * s + a * 1.7) * amp[1] - ((t * .02 * s) % 0.4);
      let z = home[i * 3 + 2] + Math.cos(t * .27 * s + a) * amp[2];
      if (to && pull > 0) {
        // particles leave in order: each has its own start along pull, then accelerates into the target with a spiral
        const k = clamp((pull - order * 0.6) / 0.4); const e = k * k;
        const sw = swirl * (1 - e) * e * 0.6;
        x = lerp(x, to[0] + Math.cos(a + k * 9) * sw, e); y = lerp(y, to[1], e); z = lerp(z, to[2] + Math.sin(a + k * 9) * sw, e);
      }
      const gone = order < clean || (to && pull > 0 && clamp((pull - order * 0.6) / 0.4) >= 1);
      pos.set(i, gone ? 1e5 : x, y, z);
    }
    pts.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return { points: pts, update, material: mat };
}

// ---------- airflow: glowing dashes running along a path (dirty air in, clean air out) ----------
// paths: arrays of [x, y, z] points (several streams). speed: path lengths per second.
export function airflow(paths, { color = 0x8fe8cf, count = 14, size = 0.05, speed = 0.35, opacity = 0.9, seed = 3 } = {}) {
  const R = rng(seed);
  const curves = paths.map(p => new THREE.CatmullRomCurve3(p.map(v => new THREE.Vector3(...v))));
  const n = curves.length * count;
  const off = [];
  for (let i = 0; i < n; i++) off.push(R());
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, toneMapped: false });
  mat.color.multiplyScalar(1.4);
  const pts = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(size / 2, 1), mat, n);
  pts.frustumCulled = false; pts.castShadow = false;
  const M4 = new THREE.Matrix4(), RM = new THREE.Matrix4(), Q = new THREE.Quaternion(), SC = new THREE.Vector3(), TAN = new THREE.Vector3();
  const ZERO = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), XUP = new THREE.Vector3(1, 0, 0);
  const tmp = new THREE.Vector3();
  function update(t, { amount = 1 } = {}) {
    let i = 0;
    for (const c of curves) for (let k = 0; k < count; k++, i++) {
      const u = (((t * speed + off[i]) % 1) + 1) % 1;
      const vis = off[i] < amount && amount > 0;
      c.getPointAt(u, tmp);
      // each dash is a short streak along the path
      const tan = c.getTangentAt(u, TAN), sc = vis ? 1 : 0;
      Q.setFromRotationMatrix(RM.lookAt(ZERO, tan, Math.abs(tan.y) > 0.95 ? XUP : UP));
      M4.compose(vis ? tmp : tmp.set(1e5, 0, 0), Q, SC.set(sc, sc, sc * 3.2));
      pts.setMatrixAt(i, M4);
    }
    pts.instanceMatrix.needsUpdate = true;
    mat.opacity = opacity * clamp(amount * 3);
  }
  update(0);
  return { points: pts, update, material: mat };
}

// ---------- puffs: steam, mist, smoke, a sneeze cloud ----------
export function puffs({ origin = [0, 0, 0], count = 18, rise = 0.6, spread = 0.25, size = 0.35, color = 0xffffff, opacity = 0.5, life = 2.2, seed = 5, dir = [0, 1, 0] } = {}) {
  const R = rng(seed), g = new THREE.Group(), items = [];
  const tex = glowTexture('rgba(255,255,255,0.9)');
  for (let i = 0; i < count; i++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, opacity: 0 }));
    g.add(m); items.push({ m, ph: R(), a: R() * 6.28, s: 0.6 + R() * 0.8, side: [R() - .5, R() - .5, R() - .5] });
  }
  function update(t, { amount = 1 } = {}) {
    for (const it of items) {
      const u = ((((t / life) + it.ph) % 1) + 1) % 1;
      const p = origin.map((o, j) => o + dir[j] * rise * u + it.side[j] * spread * (0.4 + u) + (j === 0 ? Math.sin(t + it.a) * 0.03 : 0));
      it.m.position.set(...p);
      const s = size * it.s * (0.4 + u * 1.2); it.m.scale.set(s, s, s);
      it.m.material.opacity = opacity * amount * Math.sin(u * Math.PI);
    }
  }
  update(0);
  return { group: g, update };
}

// ---------- light shaft (a sunbeam through a window), for dust to sparkle in ----------
export function lightShaft(from, to, radius = 0.6, color = 0xffe2b0, opacity = 0.12) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), len = a.distanceTo(b);
  const geo = new THREE.CylinderGeometry(radius * 0.7, radius, len, 32, 1, true);
  geo.translate(0, -len / 2, 0);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(a); m.lookAt(b); m.rotateX(-Math.PI / 2);
  return m;
}
