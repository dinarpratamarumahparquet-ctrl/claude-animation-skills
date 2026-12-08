import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import * as EDIT from './shots.js';
import { drawOverlay } from './overlay.js';
import { focusDist, screenMotion } from './camera.js';

const { SHOTS, DURATION, FADES = [], WORDS = [], OVERLAYS = [], SFX = [], LOOK = {} } = EDIT;
const W = 720, H = 1280, FPS = 30;
const qs = new URLSearchParams(location.search);
const FX = qs.get('fx') !== '0';                      // fx=0: no depth of field / motion blur (fast previews)
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;                 // fx.cutaway()
document.getElementById('stage').prepend(renderer.domElement);

// ---------- warm studio environment (soft reflections, the "premium explainer" light) ----------
const SKY_FRAG = `
  uniform vec3 top, mid, horizon, floorC; varying vec3 vDir;
  void main(){
    vec3 d = normalize(vDir); float y = d.y;
    vec3 c = y > 0.0 ? mix(mix(horizon, mid, smoothstep(0.0,0.15,y)), top, smoothstep(0.1,0.8,y))
                     : mix(horizon, floorC, smoothstep(0.0,-0.1,y));
    gl_FragColor = vec4(c,1.0);
    #include <colorspace_fragment>
  }`;
export function skyMaterial(c = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      top: { value: new THREE.Color(c.top ?? 0x6f5a46) }, mid: { value: new THREE.Color(c.mid ?? 0xa88d70) },
      horizon: { value: new THREE.Color(c.horizon ?? 0xdcc4a2) }, floorC: { value: new THREE.Color(c.floor ?? 0x8a7258) },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = (modelMatrix*vec4(position,1.)).xyz - cameraPosition; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z = gl_Position.w; }`,
    fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, toneMapped: false,
  });
}
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
{
  const s = new THREE.Mesh(new THREE.SphereGeometry(20, 64, 32), skyMaterial({ top: 0xb8a48c, mid: 0xcbb79c, horizon: 0xeadbc4, floor: 0x6e5c4a }));
  s.material.toneMapped = true; envScene.add(s);
  const panel = (w, h, pos, col) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); envScene.add(m);
  };
  panel(8, 4, [-6, 8, 6], new THREE.Color(3.0, 2.7, 2.3));   // warm key softbox
  panel(4, 10, [9, 3, -2], new THREE.Color(1.3, 1.3, 1.35));  // cool rim strip
  panel(10, 3, [0, 4, -9], new THREE.Color(0.9, 0.8, 0.7));
}
const envTex = pmrem.fromScene(envScene, 0.03).texture;

// makeStage: a scene with environment light, a warm key light with soft shadows, fill and rim.
//   sky: colours for the backdrop sphere ({top, mid, horizon, floor}) or false (inside a room)
//   ground: a shadow-catcher floor (false when the set has its own floor)
export function makeStage({ shadowSize = 3, sunDir = [-3, 6, 4], sun = 2.4, sky = {}, ground = true, hemi = 0.7, rim = 1.0, envI = 0.9 } = {}) {
  const scene = new THREE.Scene();
  scene.environment = envTex;
  scene.environmentIntensity = envI;
  const skyM = new THREE.Mesh(new THREE.SphereGeometry(80, 48, 24), skyMaterial(sky || {}));
  skyM.frustumCulled = false; skyM.renderOrder = -10; skyM.visible = sky !== false;
  scene.add(skyM); scene.userData.sky = skyM;
  if (ground) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: 0x3a2412, opacity: 0.3 }));
    g.rotation.x = -Math.PI / 2; g.receiveShadow = true; scene.add(g);
  }
  scene.add(new THREE.HemisphereLight(0xfff0dc, 0x8a7258, hemi));
  const key = new THREE.DirectionalLight(0xffe6c8, sun);
  key.position.set(...sunDir); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const c = key.shadow.camera; c.left = c.bottom = -shadowSize; c.right = c.top = shadowSize; c.near = 0.2; c.far = 40;
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 5;
  scene.add(key, key.target);
  const r = new THREE.DirectionalLight(0xdfe8ff, rim); r.position.set(4, 3, -5); scene.add(r);
  scene.userData.key = key;
  return scene;
}

// ---------- post: depth of field, bloom, motion blur, warm grade ----------
const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
const composer = new EffectComposer(renderer, rt);
const dummyScene = new THREE.Scene(), dummyCam = new THREE.PerspectiveCamera();
const renderPass = new RenderPass(dummyScene, dummyCam);
const bokeh = new BokehPass(dummyScene, dummyCam, { focus: 2, aperture: 0.002, maxblur: 0.01 });
const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.25, 0.5, 0.85);
// camera motion blur: blurs along the image motion of this frame (pan + zoom); off when the camera is slow
const mblur = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uVel: { value: new THREE.Vector2() }, uZoom: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uVel; uniform float uZoom; varying vec2 vUv;
    void main(){ vec2 d = uVel + (vUv - 0.5) * uZoom; vec4 c = vec4(0.0);
      for (int i = 0; i < 12; i++) { float k = float(i) / 11.0 - 0.5; c += texture2D(tDiffuse, clamp(vUv - d * k, 0.001, 0.999)); }
      gl_FragColor = c / 12.0; }`,
});
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.32 }, uWarm: { value: 0.35 }, uGrain: { value: 0.02 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uVig, uWarm, uGrain; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + uTime*7.13) * 43758.5453); }
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(.299,.587,.114));
      vec3 sep = vec3(l*1.07+.02, l*.97+.01, l*.84);               // warm sepia
      c.rgb = mix(c.rgb, sep, uWarm * .55);
      c.rgb = mix(c.rgb, c.rgb * vec3(1.04, 1.0, .9), uWarm);       // warm highlights, softer blues
      c.rgb = clamp((c.rgb - .5) * 1.1 + .5, 0.0, 1.0) * .97 + .02;   // a little contrast, softly lifted blacks
      vec2 q = vUv - 0.5; q.x *= 0.5625;
      c.rgb *= 1.0 - uVig * smoothstep(0.16, 0.62, length(q));
      c.rgb += (h(vUv*1280.0) - 0.5) * uGrain;
      gl_FragColor = c; }`,
});
composer.addPass(renderPass);
composer.addPass(bokeh);
composer.addPass(bloom);
composer.addPass(mblur);
composer.addPass(new OutputPass());
composer.addPass(grade);

// ---------- timeline ----------
const fadeEl = document.getElementById('fade');
const hud = document.getElementById('hud');
const built = new Map();
function getShot(i) {
  if (!built.has(i)) built.set(i, SHOTS[i].build({ makeStage, W, H }));
  return built.get(i);
}
const shotIndex = t => { let i = SHOTS.findIndex(s => t >= s.start && t < s.end); return i < 0 ? SHOTS.length - 1 : i; };
// run a shot's update for time t and return its camera state ({pos, look, fov, roll})
function step(i, t) {
  const sh = getShot(i), r = sh.update(t - SHOTS[i].start, t) || {};
  const cam = sh.camera; cam.aspect = W / H; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const s = cam.userData.state || { pos: cam.position.toArray(), look: cam.getWorldDirection(new THREE.Vector3()).add(cam.position).toArray(), fov: cam.fov, roll: 0 };
  return { sh, r, s };
}
const cutsIn = (a, b) => (EDIT.CAMERA?.cuts || []).some(c => c > a && c <= b) || shotIndex(a) !== shotIndex(b) && SHOTS[shotIndex(b)].cut;

window.DURATION = DURATION;
window.SFX = SFX;
// camera only, no rendering: used by `render.mjs camlog` for the camera check
window.camAt = t => { const i = shotIndex(t), { s } = step(i, t); return { t, shot: i, ...s, tr: SHOTS[i].tr || null }; };

window.renderAt = (t) => {
  const idx = shotIndex(t);
  // motion: where the camera was a fraction of a frame ago (180° shutter); forward-looking right after a cut
  let vel = [0, 0, 0];
  const MB = FX ? (LOOK.motionBlur ?? 0.5) : 0;
  if (MB > 0) {
    const dt = MB / FPS;
    const a = (t - dt < 0 || cutsIn(t - dt, t)) ? t : t - dt, b = a === t ? t + dt : t;
    const i0 = shotIndex(a) === shotIndex(b) ? shotIndex(a) : idx;
    const s0 = step(i0, a).s, s1 = step(i0, b).s;
    vel = screenMotion(s0, s1, W / H);
  }
  const { sh, r, s } = step(idx, t);
  const cam = sh.camera;
  sh.scene.userData.sky.position.copy(cam.position);
  renderPass.scene = bokeh.scene = sh.scene;
  renderPass.camera = bokeh.camera = cam;
  // depth of field: focus on the look point unless the shot says otherwise
  const ap = r.dof?.aperture ?? (LOOK.aperture ?? 0.0022);
  bokeh.enabled = FX && ap > 0;
  bokeh.uniforms.focus.value = r.dof?.focus ?? focusDist(s);
  bokeh.uniforms.aperture.value = ap;
  bokeh.uniforms.maxblur.value = r.dof?.maxblur ?? (LOOK.maxblur ?? 0.009);
  bokeh.uniforms.nearClip.value = cam.near; bokeh.uniforms.farClip.value = cam.far;
  // blur only when the image really moves (fly-throughs, whips); limited so it never smears the frame
  const len = Math.hypot(vel[0], vel[1]), cap = 0.06, k = len > cap ? cap / len : 1;
  mblur.uniforms.uVel.value.set(vel[0] * k, vel[1] * k);
  mblur.uniforms.uZoom.value = Math.max(-0.12, Math.min(0.12, vel[2] * 0.35));
  mblur.enabled = MB > 0 && (len > 0.0025 || Math.abs(vel[2]) > 0.01);
  bloom.strength = (r.bloom ?? LOOK.bloom ?? 0.35) * 0.6;
  renderer.toneMappingExposure = r.exposure ?? LOOK.exposure ?? 1.0;
  grade.uniforms.uTime.value = t;
  grade.uniforms.uWarm.value = LOOK.warm ?? 0.35;
  grade.uniforms.uVig.value = LOOK.vignette ?? 0.32;
  composer.render();
  drawOverlay(t, cam, { WORDS, OVERLAYS });
  let f = 0;
  for (const [a, b, c2, d] of FADES) if (t >= a && t < d) f = Math.max(f, t < b ? (t - a) / (b - a) : t < c2 ? 1 : (d - t) / (d - c2));
  fadeEl.style.opacity = f;
  hud.textContent = `t=${t.toFixed(2)} shot ${idx} blur ${len.toFixed(3)}`;
  return idx;
};

// interactive preview: ?t=12.3 for a still, otherwise realtime playback
window.ready = Promise.all(['600 33px Cap', '800 30px Head', '500 13px Mono'].map(f => document.fonts.load(f))).then(() => document.fonts.ready).then(() => true);
if (qs.has('t')) window.ready.then(() => window.renderAt(parseFloat(qs.get('t'))));
else if (!qs.has('render')) {
  const audio = new Audio('./audio/vo.wav');
  let t0 = null;
  document.body.addEventListener('click', () => { audio.currentTime = 0; audio.play().catch(() => {}); t0 = performance.now(); });
  const loop = () => { const t = t0 ? ((performance.now() - t0) / 1000) % DURATION : 0; window.renderAt(t); requestAnimationFrame(loop); };
  window.ready.then(loop);
}
