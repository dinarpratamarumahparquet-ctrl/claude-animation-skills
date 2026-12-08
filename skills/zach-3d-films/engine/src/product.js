// ---------- product-anatomy building blocks, sets and an example product ----------
// Units are metres. Every builder returns a THREE.Group; products also return named `parts` (for x-ray, heat,
// highlight, cutaway, labels) and `anchors` (local points for labels and airflow).
import * as THREE from 'three';
import { woodTexture, fabricTexture, rng } from './textures.js';

// ---------- warm, soft "clay" palette (the look of a premium 3D explainer) ----------
export const PAL = {
  cream: 0xece4d6, paper: 0xf4eee4, sand: 0xd8c6a8, wall: 0xd9c8ae, wallDark: 0xb9a587, wood: 0x8a6646,
  ink: 0x2a2420, charcoal: 0x3a3532, sage: 0x8d9a83, clay: 0xc98f6a, rust: 0xb5633a,
  heat: 0xff6a2a, mint: 0x6fe3c4, sky: 0x9cc8e8, dust: 0x9c8466,
};
export function clay(color, { rough = 0.62, metal = 0, sheen = 0, emissive = 0, map = null, bump = null } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, sheen, sheenColor: new THREE.Color(0xffffff), map, bumpMap: bump, bumpScale: bump ? 1 : 0 });
  if (emissive) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = 1; }
  return m;
}
const shadow = o => { o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); return o; };
const mesh = (geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = null) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); if (s) m.scale.set(...s); return m;
};

// ---------- geometry helpers ----------
// rounded box centred on the origin: corner radius r on every edge
export function rboxGeo(w, h, d, r = 0.02, seg = 4) {
  r = Math.max(1e-4, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
  const b = r * 0.6, W = w - 2 * b, H = h - 2 * b, q = Math.max(1e-4, Math.min(r - b, W / 2, H / 2) + 1e-4), x = -W / 2, y = -H / 2;
  const s = new THREE.Shape();
  s.moveTo(x + q, y); s.lineTo(x + W - q, y); s.absarc(x + W - q, y + q, q, -Math.PI / 2, 0);
  s.lineTo(x + W, y + H - q); s.absarc(x + W - q, y + H - q, q, 0, Math.PI / 2);
  s.lineTo(x + q, y + H); s.absarc(x + q, y + H - q, q, Math.PI / 2, Math.PI);
  s.lineTo(x, y + q); s.absarc(x + q, y + q, q, Math.PI, Math.PI * 1.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-4, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: seg, curveSegments: seg * 2 });
  g.translate(0, 0, -(d - 2 * b) / 2);
  g.computeVertexNormals();
  return g;
}
export const rbox = (w, h, d, r, mat, p, rot) => mesh(rboxGeo(w, h, d, r), mat, p, rot);
// solid of revolution from a profile [[radius, y], ...] (bottom to top)
export function latheGeo(profile, seg = 64) { return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg); }
// a pleated cylinder (HEPA filter, paper filter): `pleats` folds of depth `depth` (fraction of the radius)
export function pleatedGeo(radius, height, pleats = 48, depth = 0.08, seg = 4) {
  const g = new THREE.CylinderGeometry(radius, radius, height, pleats * seg, 1, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x);
    const tri = Math.abs(((a / (2 * Math.PI)) * pleats % 1 + 1) % 1 - 0.5) * 2;   // 0..1 triangle wave
    const k = 1 - depth * tri;
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  g.computeVertexNormals();
  return g;
}
// a canvas texture of holes / slots for grilles (dark pattern on transparent -> use as map on a light material)
export function patternTexture(kind = 'dots', { rx = 24, ry = 8, bg = '#e9e1d3', fg = '#3a3230' } = {}) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 512, 256); g.fillStyle = fg;
  const cw = 512 / rx, ch = 256 / ry;
  for (let j = 0; j < ry; j++) for (let i = 0; i < rx; i++) {
    const x = (i + (kind === 'dots' && j % 2 ? 0.5 : 0) + 0.5) * cw, y = (j + 0.5) * ch;
    g.beginPath();
    if (kind === 'dots') g.arc(x, y, Math.min(cw, ch) * 0.3, 0, 7);
    else if (kind === 'slots') g.roundRect(x - cw * 0.18, y - ch * 0.42, cw * 0.36, ch * 0.84, cw * 0.18);
    else { g.rect(i * cw, 0, 2, 256); g.rect(0, j * ch, 512, 2); }
    g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

// ---------- sets ----------
// a seamless warm studio backdrop: for product hero shots in any niche
export function studio({ color = PAL.sand, floor = PAL.cream, radius = 6 } = {}) {
  const g = new THREE.Group();
  const cyc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 8, 64, 1, true, Math.PI * 0.6, Math.PI * 0.8), clay(color, { rough: 0.95 }));
  cyc.material.side = THREE.BackSide; cyc.position.y = 4; g.add(cyc);
  const f = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), clay(floor, { rough: 0.9 })); f.rotation.x = -Math.PI / 2; f.receiveShadow = true; g.add(f);
  return g;
}

// a cosy living room (about 6 x 5 m). Returns { group, anchors } with useful points: sofa, window, floorSpot
export function livingRoom({ seed = 2 } = {}) {
  const R = rng(seed), g = new THREE.Group();
  const wood = woodTexture(13); wood.repeat.set(6, 1.5); wood.rotation = Math.PI / 2;
  const floor = mesh(new THREE.PlaneGeometry(9, 8), new THREE.MeshPhysicalMaterial({ map: wood, color: 0xb08660, roughness: 0.55, clearcoat: 0.15 }), [0, 0, 0], [-Math.PI / 2, 0, 0]);
  floor.receiveShadow = true; g.add(floor);
  const wallM = clay(PAL.wall, { rough: 0.95 });
  const back = mesh(new THREE.PlaneGeometry(9, 3.2), wallM, [0, 1.6, -2.6]); back.receiveShadow = true; g.add(back);
  // left wall with a window opening (four panels around the hole)
  const L = -3.2, wm = wallM;
  const lw = (w, h, z, y) => { const m = mesh(new THREE.PlaneGeometry(w, h), wm, [L, y, z], [0, Math.PI / 2, 0]); m.receiveShadow = true; g.add(m); };
  lw(1.6, 3.2, -1.8, 1.6); lw(4, 3.2, 2.6, 1.6); lw(2.4, 0.9, 0.4, 0.45); lw(2.4, 0.8, 0.4, 2.8);
  // window frame + glass + bright outside
  const frameM = clay(PAL.paper, { rough: 0.5 });
  for (const [w, h, y, z] of [[0.08, 1.5, 1.65, -0.8], [0.08, 1.5, 1.65, 1.6], [2.4, 0.08, 0.9, 0.4], [2.4, 0.08, 2.4, 0.4], [0.05, 1.5, 1.65, 0.4]])
    g.add(mesh(new THREE.BoxGeometry(0.1, h, w === 0.08 || w === 0.05 ? w : w), frameM, [L + 0.02, y, z], [0, 0, 0], [1, 1, 1]));
  const out = mesh(new THREE.PlaneGeometry(3, 1.6), new THREE.MeshBasicMaterial({ color: 0xfff1d6 }), [L - 0.3, 1.65, 0.4], [0, Math.PI / 2, 0]); g.add(out);
  // skirting
  g.add(mesh(new THREE.BoxGeometry(9, 0.1, 0.03), frameM, [0, 0.05, -2.58]));
  // rug
  const rug = mesh(new THREE.CircleGeometry(1.5, 48), new THREE.MeshStandardMaterial({ color: 0xc9b08c, roughness: 1, bumpMap: fabricTexture(4), bumpScale: 2 }), [0.3, 0.005, -0.2], [-Math.PI / 2, 0, 0], [1.3, 1, 1]);
  rug.receiveShadow = true; g.add(rug);
  // sofa
  const sofaM = clay(PAL.sage, { rough: 0.9, sheen: 0.5, bump: fabricTexture(9) });
  const sofa = new THREE.Group(); sofa.position.set(0.3, 0, -1.9);
  sofa.add(rbox(2.3, 0.42, 0.95, 0.1, sofaM, [0, 0.21, 0]));
  sofa.add(rbox(2.3, 0.6, 0.25, 0.1, sofaM, [0, 0.62, -0.38]));
  for (const s of [-1, 1]) sofa.add(rbox(0.25, 0.62, 0.95, 0.1, sofaM, [s * 1.05, 0.31, 0]));
  for (const s of [-0.52, 0.52]) sofa.add(rbox(1.0, 0.18, 0.75, 0.08, sofaM, [s, 0.5, 0.06]));
  sofa.add(rbox(0.4, 0.38, 0.14, 0.07, clay(PAL.clay, { rough: 0.9 }), [-0.75, 0.72, -0.2], [0.2, 0.3, 0.1]));
  g.add(sofa);
  // coffee table
  const table = new THREE.Group(); table.position.set(0.3, 0, -0.35);
  table.add(rbox(1.1, 0.06, 0.6, 0.025, new THREE.MeshPhysicalMaterial({ map: woodTexture(5), color: 0xc8a07a, roughness: 0.45, clearcoat: 0.3 }), [0, 0.42, 0]));
  for (const [x, z] of [[-0.48, -0.24], [0.48, -0.24], [-0.48, 0.24], [0.48, 0.24]]) table.add(mesh(new THREE.CylinderGeometry(0.02, 0.018, 0.4, 12), clay(PAL.charcoal), [x, 0.2, z]));
  table.add(mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 24), clay(PAL.paper), [0.25, 0.5, 0.05]));
  table.add(rbox(0.3, 0.03, 0.22, 0.01, clay(PAL.rust), [-0.2, 0.465, 0]));
  g.add(table);
  // plant
  const plant = new THREE.Group(); plant.position.set(-2.5, 0, -2.0);
  plant.add(mesh(latheGeo([[0.001, 0], [0.18, 0.01], [0.22, 0.38], [0.2, 0.4]]), clay(PAL.clay, { rough: 0.8 })));
  const leafM = clay(0x5f7a52, { rough: 0.7 });
  for (let i = 0; i < 14; i++) {
    const a = R() * 6.28, h = 0.6 + R() * 0.9;
    const leaf = mesh(new THREE.SphereGeometry(0.12, 12, 8), leafM, [Math.cos(a) * 0.15, 0.4 + h, Math.sin(a) * 0.15], [R(), a, 0.6], [0.6, 0.12, 1.5]);
    plant.add(leaf);
    plant.add(mesh(new THREE.CylinderGeometry(0.006, 0.008, h, 6), leafM, [Math.cos(a) * 0.07, 0.4 + h / 2, Math.sin(a) * 0.07], [Math.sin(a) * 0.15, 0, Math.cos(a) * 0.15]));
  }
  g.add(plant);
  // shelf with books and a frame
  const shelf = new THREE.Group(); shelf.position.set(2.2, 1.45, -2.45);
  shelf.add(rbox(1.3, 0.04, 0.25, 0.01, clay(PAL.paper), [0, 0, 0]));
  const bookC = [PAL.rust, PAL.sage, PAL.cream, PAL.charcoal, PAL.clay, 0x6f7f95];
  for (let i = 0; i < 9; i++) { const h = 0.2 + R() * 0.1; shelf.add(rbox(0.05, h, 0.18, 0.006, clay(bookC[i % 6], { rough: 0.8 }), [-0.5 + i * 0.065, 0.02 + h / 2, 0])); }
  shelf.add(rbox(0.3, 0.38, 0.03, 0.01, clay(PAL.charcoal), [0.42, 0.22, 0.02]));
  shelf.add(mesh(new THREE.PlaneGeometry(0.24, 0.32), clay(0xe4b98e), [0.42, 0.22, 0.036]));
  g.add(shelf);
  // floor lamp
  const lamp = new THREE.Group(); lamp.position.set(-1.6, 0, -2.1);
  lamp.add(mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.03, 32), clay(PAL.charcoal), [0, 0.015, 0]));
  lamp.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.5, 12), clay(PAL.charcoal), [0, 0.76, 0]));
  lamp.add(mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.3, 32, 1, true), clay(PAL.paper, { emissive: 0x6a4a20 }), [0, 1.6, 0]));
  g.add(lamp);
  shadow(g);
  out.castShadow = false;
  return { group: g, anchors: { sofaSeat: [0.3, 0.55, -1.75], window: [L, 1.65, 0.4], floorSpot: [1.75, 0, -1.25], table: [0.3, 0.46, -0.35] } };
}

// ---------- example product: a tower air purifier (about 0.62 m tall) ----------
// parts: shell, intake, outlet, panel, led, pre, hepa, carbon, fan, motor   anchors: intake, outlet, hepa, carbon, pre, fan, led
export function airPurifier({ body = PAL.paper, accent = PAL.charcoal } = {}) {
  const g = new THREE.Group(), parts = {};
  const shellM = clay(body, { rough: 0.38, sheen: 0.2 });
  const R0 = 0.14, Hh = 0.62;
  // outer shell: a soft rounded column (open band around the intake so it reads as perforated)
  parts.shell = new THREE.Group();
  parts.shell.add(mesh(latheGeo([[0.0, 0.0], [R0 - 0.02, 0.0], [R0, 0.02], [R0, 0.05]], 72), shellM));
  parts.shell.add(mesh(latheGeo([[R0, 0.27], [R0, Hh - 0.04], [R0 - 0.015, Hh - 0.008], [R0 - 0.03, Hh]], 72), shellM));
  // intake band: perforated ring
  const dots = patternTexture('dots', { rx: 64, ry: 12, bg: '#efe8dc', fg: '#4a403a' }); dots.repeat.set(1, 1);
  parts.intake = mesh(new THREE.CylinderGeometry(R0, R0, 0.22, 72, 1, true), clay(0xffffff, { rough: 0.5, map: dots }), [0, 0.16, 0]);
  // top outlet grille
  const slots = patternTexture('slots', { rx: 40, ry: 3, bg: '#e8e0d2', fg: '#3c3430' });
  parts.outlet = mesh(new THREE.CircleGeometry(R0 - 0.03, 64), clay(0xffffff, { rough: 0.5, map: slots }), [0, Hh + 0.001, 0], [-Math.PI / 2, 0, 0]);
  // control panel + LED ring (air-quality light)
  parts.panel = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.006, 40), clay(accent, { rough: 0.3 }), [0, Hh + 0.004, 0.06]);
  parts.led = mesh(new THREE.TorusGeometry(R0 - 0.022, 0.004, 8, 96), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0x4fa3ff, emissiveIntensity: 2 }), [0, Hh + 0.002, 0], [Math.PI / 2, 0, 0]);
  g.add(parts.shell, parts.intake, parts.outlet, parts.panel, parts.led);
  // ---- inside ----
  const grid = patternTexture('grid', { rx: 30, ry: 14, bg: '#d9d4cc', fg: '#9a948a' });
  parts.pre = mesh(new THREE.CylinderGeometry(0.122, 0.122, 0.3, 64, 1, true), clay(0xffffff, { rough: 0.8, map: grid }), [0, 0.2, 0]);
  parts.pre.material.side = THREE.DoubleSide;
  parts.hepa = mesh(pleatedGeo(0.11, 0.3, 54, 0.14), clay(0xf3ecdc, { rough: 0.85 }), [0, 0.2, 0]);
  parts.hepa.material.side = THREE.DoubleSide;
  parts.carbon = new THREE.Group();
  parts.carbon.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.3, 48, 1, true), clay(0x2c2724, { rough: 0.95, bump: fabricTexture(17) }), [0, 0.2, 0]));
  for (const y of [0.05, 0.35]) parts.carbon.add(mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.012, 64), clay(0xcfc7ba), [0, y, 0]));
  parts.carbon.children[0].material.side = THREE.DoubleSide;
  parts.motor = mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 32), clay(0x8d8a86, { metal: 0.6, rough: 0.35 }), [0, 0.41, 0]);
  // centrifugal fan: a cage of curved vanes between two rings, around a hub
  parts.fan = new THREE.Group(); parts.fan.position.set(0, 0.48, 0);
  const vaneM = clay(0xd8d2c8, { rough: 0.4 });
  parts.fan.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 24), clay(accent)));
  for (const y of [-0.026, 0.026]) parts.fan.add(mesh(new THREE.RingGeometry(0.05, 0.1, 48), vaneM, [0, y, 0], [-Math.PI / 2, 0, 0]));
  parts.fan.children.slice(1).forEach(r => { r.material = vaneM.clone(); r.material.side = THREE.DoubleSide; });
  for (let i = 0; i < 16; i++) {
    const piv = new THREE.Group(); piv.rotation.y = i / 16 * Math.PI * 2;
    const v = mesh(new THREE.BoxGeometry(0.045, 0.05, 0.004), vaneM, [0.075, 0, 0], [0, 0.55, 0]); piv.add(v); parts.fan.add(piv);
  }
  g.add(parts.pre, parts.hepa, parts.carbon, parts.motor, parts.fan);
  shadow(g);
  for (const k of ['pre', 'hepa', 'carbon', 'motor', 'fan']) parts[k].traverse(o => { if (o.isMesh) o.castShadow = false; });
  const anchors = { intake: [0, 0.16, R0], outlet: [0, Hh + 0.02, 0], pre: [0.122, 0.3, 0.02], hepa: [0.1, 0.24, 0.04], carbon: [0.07, 0.14, 0.03], fan: [0.09, 0.48, 0.02], led: [0, Hh + 0.005, R0 - 0.02], top: [0, Hh, 0] };
  // spin the fan / set the LED colour: call every frame
  const ledM = parts.led.material;
  const set = ({ spin = 0, led = null } = {}) => { parts.fan.rotation.y = spin; if (led != null) ledM.emissive.set(led); };
  return { group: g, parts, anchors, set, height: Hh, radius: R0 };
}

// world position of a product anchor (after the product group has been placed)
export function worldOf(group, local) {
  group.updateMatrixWorld(true);
  return group.localToWorld(new THREE.Vector3(...local)).toArray();
}
