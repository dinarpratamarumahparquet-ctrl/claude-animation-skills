// ---------- camera test reel: the seven camera moves of stick-figure-cinematic ----------
// 1 slow push-in, 2 character tracking, 3 pull-back reveal, 4 foreground/background parallax,
// 5 simulated orbit, 6 whip transition, 7 continuous camera across a cut ('match').
// Doubles as the reference for writing camera work in web/shots.js.
const HERO = { cols: PAL.red, hat: 'bandana', hatCol: '#d8312b', dotCol: '#fff' };
const MATE = { cols: PAL.blue, hat: 'sailor', belt: false };
const C = (base, extra) => Object.assign({}, base, extra);
const walkLegs = (t, sp = 9, amp = .55) => ({ L: [Math.sin(t * sp) * amp + .05, -Math.max(0, Math.sin(t * sp + 1)) * .7], R: [-Math.sin(t * sp) * amp + .05, -Math.max(0, -Math.sin(t * sp + 1)) * .7] });
const walkArms = (t, sp = 9, amp = .6) => ({ L: [.3 - Math.sin(t * sp) * amp, -.3], R: [.3 + Math.sin(t * sp) * amp, -.3] });

const FLOOR = 1560, S = 650;                       // the hero's feet line and size (world px, depth 1)
const heroBox = (x, y = FLOOR, s = S) => [x - .3 * s, y - .95 * s, x + .3 * s, y + .03 * s];

// one continuous camera path for the whole reel (voiceover seconds). cut: true = a deliberate new scene.
const CAMERA = camPath([
  { t: 0, x: 540, y: 1360, z: 1.0 },                         // 1: slow push-in...
  { t: 3.2, x: 540, y: 1340, z: 1.2 },
  { t: 6.4, x: 540, y: 1330, z: 1.26 },                      // ...that keeps creeping while we track
  { t: 6.4, x: 1330, y: 1090, z: 2.5, cut: true },           // 3: new angle, tight on the face...
  { t: 9.4, x: 1120, y: 1290, z: .8, stop: true },           // ...pull back to reveal the crew and the ship
  { t: 9.4, x: 900, y: 1350, z: 1.18, cut: true },           // 5: orbit around the hero
  { t: 12.0, x: 900, y: 1340, z: 1.26 },
  { t: 12.0, x: 150, y: 1360, z: 1.05, cut: true },          // 4: lateral dolly along the rail (after the whip)...
  { t: 14.4, x: 950, y: 1340, z: 1.08 },                     // 7: ...no key reset at the match cut: momentum carries on
  { t: 17.0, x: 1420, y: 1230, z: 1.32, stop: true },
]);

// ---- set pieces ----
function seaAndSky(ctx, cam, t, o = {}) {
  const hz = o.horizon || 760;
  layers(ctx, cam, [
    [.08, c => drawSky(c)],
    [.1, c => drawSun(c, 900, 200, 80, t, 1)],
    [.14, c => { drawCloud(c, 160 + t * 6, 260, 120, 1); drawCloud(c, 760 + t * 4, 150, 90, 2); drawCloud(c, 1350 + t * 5, 380, 80, 3, .9); drawCloud(c, -300 + t * 5, 480, 90, 4, .9); }],
    [.3, c => { drawPillars(c, hz, 'A'); c.save(); c.translate(1500, 0); drawPillars(c, hz, 'B'); c.restore(); }],
    [.45, c => { drawSea(c, hz, t); if (o.farShip) drawShip(c, o.farShip[0], hz + 40, o.farShip[1], t, { skull: true, flag: '#1b1820', hull: '#3d2a2a', ph: 1 }); }],
  ]);
}
function deck(ctx, back = 1000) {
  drawBulwark(ctx, back, 140, -1800, 3800);
  drawDeckFloor(ctx, back, 540, -1100, -1800, 3800, 3600);
}
// foreground (depth > 1): dark rigging posts and a barrel passing close to the lens
function foreground(ctx, cam, d, xs) {
  applyCam(ctx, cam, d);
  for (const x of xs) {
    rrect(ctx, x - 40, 300, 80, 2400, 10); fillStroke(ctx, '#3a2016', 8);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x + 8, 300, 26, 2400);
    line(ctx, x, 420, x + 520, 2400, 10, '#5b3a22');
  }
}

const SHOTS = [];
// 1 + 2: slow push-in, then he walks and the camera tracks him with lag and lead room
const walkX = t => { const u = t - 3.2; return u <= 0 ? 540 : u < .5 ? 540 + 270 * u * u : 540 + 270 * (u - .25); };   // eases into 270 px/s
SHOTS.push({ start: 0, end: 6.4, tr: 'cut', draw(ctx, lt, t) {
  let cam = CAMERA(t);
  const k = smooth01(inv(2.9, 3.9, t));
  const follow = track(t, s => [walkX(s), FLOOR]);
  cam = lookAt(cam, [follow[0], cam.y], k, 'x');
  cam.ox = -140 * k;                                         // lead room: hero left of centre, space ahead
  const dr = drift(t, 5, 1); cam.x += dr[0]; cam.y += dr[1]; cam.r = dr[2];
  const x = walkX(t), walking = t > 3.2;
  cam = frameSubject(cam, heroBox(x));
  seaAndSky(ctx, cam, t, { farShip: [1500, .5] });
  applyCam(ctx, cam, 1); deck(ctx);
  drawBarrel(ctx, 140, 1270, 1.3); drawCannon(ctx, 1040, 1250, 1.1, -.05, -1); drawCrate(ctx, 1900, 1300, 200, 160, 0, 'RUM'); drawBarrel(ctx, 2300, 1280, 1.2);
  drawStick(ctx, C(HERO, { x, y: FLOOR, s: S, bob: walking ? Math.abs(Math.sin(t * 9)) * -.01 : Math.sin(t * 2.2) * .004,
    legs: walking ? walkLegs(t, 9) : POSE.idle.legs, arms: walking ? walkArms(t, 9) : POSE.idle.arms,
    face: { eyes: 'normal', mouth: walking ? 'smile' : 'smirk', look: walking ? [.6, 0] : [0, 0] } }));
  foreground(ctx, cam, 1.8, [1300, 2600]);   // crosses the frame mid-walk, clear of him at the cut
} });
const smooth01 = u => u * u * (3 - 2 * u);

// 3: pull-back reveal: from his face out to the crew and the ship behind him
SHOTS.push({ start: 6.4, end: 9.4, tr: 'cut', draw(ctx, lt, t) {
  let cam = CAMERA(t);
  const dr = drift(t, 4, 2); cam.x += dr[0]; cam.y += dr[1];
  cam = frameSubject(cam, heroBox(1330));
  seaAndSky(ctx, cam, t, { farShip: [900, .75] });
  applyCam(ctx, cam, 1); deck(ctx);
  drawMast(ctx, 420, -900, 1060, 70);
  [[620, 1500, -1], [860, 1540, 1], [1700, 1520, -1]].forEach(([x, y, f], i) =>
    drawStick(ctx, C(MATE, { x, y, s: 560, flip: f, arms: i === 1 ? { L: [.3, -.1], R: [2.5, .3] } : POSE.idle.arms, face: { eyes: 'wide', mouth: 'o', look: [f * -.5, 0] } })));
  drawStick(ctx, C(HERO, { x: 1330, y: FLOOR, s: S, headTilt: Math.sin(t * 1.5) * .03, face: { eyes: 'wide', mouth: 'o', look: [-.7, -.1], browAng: .2 } }));
  foreground(ctx, cam, 1.4, [-250, 2450]);
} });

// he turns as the camera passes his side: flip eases through 0 instead of mirroring in one frame
const turn = t => { const v = lerp(1, -1, smooth01(inv(10.55, 10.85, t))); return Math.sign(v || 1) * Math.max(.06, Math.abs(v)); };
// 5: simulated orbit: the hero stays put, the world slides behind and in front of him; he turns as we pass
SHOTS.push({ start: 9.4, end: 12.0, tr: 'whip', draw(ctx, lt, t) {
  let cam = CAMERA(t);
  cam.orb = orbit(t, 9.4, 12.0, -300, 300);
  const dr = drift(t, 3, 3); cam.y += dr[1];
  cam = frameSubject(cam, heroBox(900));
  seaAndSky(ctx, cam, t, { farShip: [300, .5] });
  applyCam(ctx, cam, .75); drawBarrel(ctx, 300, 1180, 1.0); drawBarrel(ctx, 1500, 1180, 1.0);
  applyCam(ctx, cam, 1); deck(ctx);
  drawStick(ctx, C(HERO, { x: 900, y: FLOOR, s: S, flip: turn(t), arms: POSE.idle.arms,
    face: { eyes: 'normal', mouth: 'smile', look: [cam.orb < 0 ? .5 : .5, 0] }, headTilt: Math.sin(t * 2) * .03 }));
  applyCam(ctx, cam, 1.5); drawBarrel(ctx, 380, 2080, 1.7); drawBarrel(ctx, 1500, 2100, 1.8);
} });

// 4: lateral dolly along the rail: six depths moving at six speeds; the hero comes into frame and we arrive on him
SHOTS.push({ start: 12.0, end: 14.4, tr: 'match', draw(ctx, lt, t) {
  let cam = CAMERA(t);
  const dr = drift(t, 3, 4); cam.y += dr[1];
  seaAndSky(ctx, cam, t, { farShip: [800, .45] });
  applyCam(ctx, cam, 1); deck(ctx);
  drawBarrel(ctx, -100, 1270, 1.3); drawCrate(ctx, 420, 1300, 200, 160, 0, 'TEA'); drawBarrel(ctx, 760, 1290, 1.2);
  drawStick(ctx, C(HERO, { x: 1080, y: FLOOR, s: S, flip: -1, arms: { L: [.3, -.1], R: [2.4, .6] }, face: { eyes: 'normal', mouth: 'grin', look: [-.4, 0] } }));
  camSubject(heroBox(1080));
  foreground(ctx, cam, 1.6, [200, 900, 1600]);
} });

// 7: match cut to his point of view: the camera keeps the same drift to the right and settles on the ship
SHOTS.push({ start: 14.4, end: 17.0, tr: 'cut', draw(ctx, lt, t) {
  let cam = CAMERA(t);
  const dr = drift(t, 3, 5); cam.y += dr[1];
  const hz = 1000;
  layers(ctx, cam, [
    [.08, c => drawSky(c, '#3ea6ee', '#d9f2fb', -200, 1200)],
    [.1, c => drawSun(c, 1300, 300, 90, t, 1.2)],
    [.14, c => { drawCloud(c, 600 + t * 6, 380, 120, 5); drawCloud(c, 1500 + t * 4, 260, 100, 6); }],
    [.35, c => { drawPillars(c, hz, 'B'); }],
    [.5, c => { drawSea(c, hz, t); drawShip(c, 1500, hz + 70, .9, t, { skull: true, flag: '#1b1820', hull: '#3d2a2a', ph: 2 }); }],
    [.8, c => drawShip(c, 400, hz + 260, .6, t, { flag: '#d8312b', ph: 3 })],
  ]);
  applyCam(ctx, cam, 1.25); drawBulwark(ctx, 4200, 2300, -1800, 3800);   // POV shot: no subject on the depth-1 plane
} });
