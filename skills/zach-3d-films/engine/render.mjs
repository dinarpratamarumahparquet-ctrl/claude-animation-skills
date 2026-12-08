// Usage (from the project folder):
//   node render.mjs stills 0.5,3,7.2 out_dir        -> PNG stills
//   node render.mjs video out.mp4 [fps] [from] [to] -> frames piped to ffmpeg (no audio); PREVIEW=1 skips DOF + motion blur
//   node render.mjs camlog cam.json [fps]           -> the camera of every frame (no rendering), for tools/camcheck.py
//   node render.mjs cues cues.json                  -> the sound cues (SFX) of the edit, for tools/sound.py
// Playwright: kit/node_modules, a project node_modules link, or a global install. three.js is in vendor/ (no download).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.dirname(fileURLToPath(import.meta.url)); // decodes %20 etc., so paths with spaces work
const req = createRequire(path.join(ROOT, 'package.json'));
let pw;
for (const p of ['playwright', path.join(ROOT, '..', '..', '..', 'kit', 'node_modules', 'playwright')]) { try { pw = req(p); break; } catch {} }
if (!pw) pw = req(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const { chromium } = pw;

const types = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.m4a': 'audio/mp4' };
const server = http.createServer((q, res) => {
  let p;
  try { p = path.resolve(ROOT, '.' + path.posix.normalize('/' + decodeURIComponent(q.url.split('?')[0]))); } catch { res.writeHead(400); res.end(); return; }
  if (p.includes('\0') || (p !== ROOT && !p.startsWith(ROOT + path.sep))) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
}).listen(0, '127.0.0.1');
if (!server.listening) await new Promise((ok, fail) => { server.once('listening', ok); server.once('error', fail); });
const port = server.address().port;

// GL=gpu | swiftshader. Default: the GPU on Mac and Windows, software WebGL on Linux without /dev/dri (cloud machines)
const useSW = process.env.GL ? process.env.GL === 'swiftshader' : (process.platform === 'linux' && !fs.existsSync('/dev/dri'));
const GL = useSW ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu'];
const BR = process.env.ANIM_BROWSER || (process.platform === 'win32' ? 'chrome' : 'bundled');
const launch = br => chromium.launch({ ...(br === 'bundled' ? {} : { channel: br }), args: [...GL, '--ignore-gpu-blocklist', '--no-proxy-server'] });
const browser = await launch(BR).catch(e => {
  if (process.env.ANIM_BROWSER || BR === 'bundled') throw e;
  console.log(`[render] could not start ${BR}; using Playwright's Chromium`);
  return launch('bundled');
});
const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text()); });
page.on('pageerror', e => console.log('[pageerror]', e.message));
const fx = process.env.PREVIEW === '1' ? '&fx=0' : '';
await page.goto(`http://127.0.0.1:${port}/index.html?render=1${fx}`);
for (let i = 0; i < 600 && !(await page.evaluate(() => !!(window.renderAt && window.ready)).catch(() => false)); i++) await new Promise(r => setTimeout(r, 100));
await page.evaluate(() => window.ready.then(() => true));
const shot = (type = 'png') => page.screenshot({ clip: { x: 0, y: 0, width: 720, height: 1280 }, type, ...(type === 'jpeg' ? { quality: 93 } : {}) });

const [mode, a, b, c, d] = process.argv.slice(2);
if (mode === 'stills') {
  fs.mkdirSync(b || 'stills', { recursive: true });
  for (const t of a.split(',').map(Number)) {
    const t0 = Date.now();
    await page.evaluate(t => window.renderAt(t), t);
    fs.writeFileSync(path.join(b || 'stills', `t_${t.toFixed(2)}.png`), await shot());
    console.log('still', t, Date.now() - t0, 'ms');
  }
} else if (mode === 'camlog') {
  const fps = Number(b || 30), dur = await page.evaluate(() => window.DURATION);
  const frames = await page.evaluate(([dur, fps]) => { const o = []; for (let n = 0; n < Math.floor(dur * fps); n++) o.push(window.camAt(n / fps)); return o; }, [dur, fps]);
  fs.writeFileSync(a || 'cam.json', JSON.stringify({ fps, frames }));
  console.log('camlog', frames.length, 'frames');
} else if (mode === 'cues') {
  fs.writeFileSync(a || 'audio/cues.json', JSON.stringify(await page.evaluate(() => ({ duration: window.DURATION, sfx: window.SFX }))));
  console.log('cues written');
} else {
  const fps = Number(b || 30), dur = await page.evaluate(() => window.DURATION);
  const from = Number(c || 0), to = Math.min(Number(d || dur), dur);
  const n0 = Math.round(from * fps), n1 = Math.round(to * fps);
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', a], { stdio: ['pipe', 'inherit', 'inherit'] });
  const T0 = Date.now();
  for (let n = n0; n < n1; n++) {
    await page.evaluate(t => window.renderAt(t), n / fps);
    const buf = await shot('jpeg');
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (n % 30 === 0) console.log(`frame ${n}/${n1} ${((Date.now() - T0) / (n - n0 + 1)).toFixed(0)} ms/frame`);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
}
await browser.close();
server.close();
