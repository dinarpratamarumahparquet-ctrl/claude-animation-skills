// ---------- on-screen graphics (DOM over the 3D canvas; captured in every frame) ----------
// Everything is drawn from scratch for time t, so any frame can be rendered on its own.
//
// OVERLAYS (exported from shots.js) is a list of timed items { type, t0, t1, ... }:
//   header  { text }                         hook line, top left, all reel long. *word* = accent colour, \n = new line
//   badge   { text }                         your handle / brand pill, top right
//   tag     { text }                         small mono note under the badge, e.g. 'ILUSTRASI · filter diperbesar'
//   label   { text, at, dx?, dy? }           pill pinned to a 3D point (at: [x,y,z] or t => [x,y,z]) with a leader line
//   card    { x, y, small, big, tone? }      info card at a screen position; big may be a function of t (count-ups)
//   meter   { x, y, label, value, text, tone? }  arc gauge; value(t) 0..1, text(t) string
//   list    { title, items }                 summary card ("SIMPAN INI"); items reveal one by one
//   cta     { title, sub, price? }           product / call-to-action card, bottom
// tone: 'warn' (orange), 'good' (mint), 'info' (cream). x, y are stage pixels (720 x 1280).
import * as THREE from 'three';

const W = 720, H = 1280;
const el = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const md = s => esc(s).replace(/\*(.+?)\*/g, '<b class="acc">$1</b>').replace(/\n/g, '<br>');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const val = (v, t) => typeof v === 'function' ? v(t) : v;

// entrance / exit: returns [opacity, scale]
function life(t, t0, t1, inT = 0.28, outT = 0.2) {
  if (t < t0 || t >= t1) return [0, 0.9];
  const a = clamp((t - t0) / inT), b = clamp((t1 - t) / outT), k = Math.min(a, b);
  const pop = 1 - (1 - a) ** 3, back = a < 1 ? 1 + Math.sin(a * Math.PI) * 0.06 : 1;
  return [k, (0.86 + 0.14 * pop) * back];
}

// ---------- captions: phrases of up to 4 words, the spoken word highlighted ----------
export function phrases(words, max = 4) {
  const out = []; let cur = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i], prev = words[i - 1];
    if (cur.length && (cur.length >= max || /[.,!?;:]$/.test(prev.w) || w.s - prev.e > 0.4)) { out.push(cur); cur = []; }
    cur.push(w);
  }
  if (cur.length) out.push(cur);
  return out.map((ws, i) => ({ ws, s: ws[0].s, e: ws[ws.length - 1].e }));
}
const capText = w => w.replace(/[—–]/g, ' ').replace(/[.,;:]+$/, '');
function captionHTML(P, t) {
  let i = -1;
  for (let k = 0; k < P.length; k++) if (t >= P[k].s - 0.06) i = k;
  if (i < 0) return '';
  const p = P[i], next = P[i + 1];
  if (t > (next ? next.s - 0.06 : p.e + 0.8) || t > p.e + 1.2) return '';
  const k = clamp((t - p.s + 0.06) / 0.14);
  const spans = p.ws.map((w, j) => {
    const nx = p.ws[j + 1];
    const on = t >= w.s - 0.03 && (nx ? t < nx.s - 0.03 : t < p.e + 0.25);
    return `<span class="${on ? 'w on' : 'w'}">${esc(capText(w.w))}</span>`;
  }).join(' ');
  return `<div class="capbox" style="opacity:${k};transform:translateY(${(1 - k) * 8}px) scale(${0.96 + 0.04 * k})">${spans}</div>`;
}

// ---------- the items ----------
const v3 = new THREE.Vector3();
function project(at, camera) {
  v3.set(...at).project(camera);
  return { x: (v3.x + 1) / 2 * W, y: (1 - v3.y) / 2 * H, behind: v3.z > 1 };
}
function itemHTML(o, t, camera, svg) {
  const [op, sc] = life(t, o.t0 ?? 0, o.t1 ?? 1e9);
  if (op <= 0) return '';
  const tone = o.tone || 'info';
  const st = (x, y, origin = 'center') => `left:${x}px;top:${y}px;opacity:${op};transform:translate(-50%,-50%) scale(${sc});transform-origin:${origin}`;
  switch (o.type) {
    case 'header': return `<div class="header" style="opacity:${op}">${md(o.text)}</div>`;
    case 'badge': return `<div class="badge" style="opacity:${op}">${md(o.text)}</div>`;
    case 'tag': return `<div class="tag" style="opacity:${op}">${esc(o.text)}</div>`;
    case 'label': {
      const p = project(val(o.at, t), camera);
      if (p.behind) return '';
      const dx0 = o.dx ?? 0, dy0 = o.dy ?? -70, hw = String(o.text).replace(/\*/g, '').length * 4.9 + 14;
      // keep the pill inside the frame (and out of the caption band); the leader line follows it
      const lx = clamp(p.x + dx0, hw + 14, W - hw - 14), ly = clamp(p.y + dy0, 190, 760), dx = lx - p.x, dy = ly - p.y;
      const grow = clamp((t - o.t0) / 0.3);
      svg.push(`<line x1="${p.x}" y1="${p.y}" x2="${p.x + dx * grow}" y2="${p.y + dy * grow}" stroke="rgba(255,255,255,${0.9 * op})" stroke-width="2"/>`,
        `<circle cx="${p.x}" cy="${p.y}" r="${4.5 * op}" fill="#fff" stroke="rgba(0,0,0,.35)" stroke-width="1.5"/>`);
      return `<div class="label ${tone}" style="${st(lx, ly)}">${md(o.text)}</div>`;
    }
    case 'card': return `<div class="card ${tone}" style="${st(o.x, o.y)}"><div class="sm">${md(val(o.small, t) || '')}</div><div class="big">${md(val(o.big, t))}</div></div>`;
    case 'meter': {
      const v = clamp(val(o.value, t)), a0 = -210, a1 = 30, a = a0 + (a1 - a0) * v, R = 46;
      const pt = d => [60 + R * Math.cos(d * Math.PI / 180), 60 + R * Math.sin(d * Math.PI / 180)];
      const [sx, sy] = pt(a0), [ex, ey] = pt(a1), [nx, ny] = pt(a);
      const col = { warn: '#ff7a3d', good: '#5fdcb9', info: '#f3e7cf' }[val(o.tone, t) || tone];
      return `<div class="meter" style="${st(o.x, o.y)}"><svg width="120" height="104" viewBox="0 0 120 104">
        <path d="M${sx} ${sy} A${R} ${R} 0 1 1 ${ex} ${ey}" stroke="rgba(255,255,255,.18)" stroke-width="9" fill="none" stroke-linecap="round"/>
        <path d="M${sx} ${sy} A${R} ${R} 0 ${a - a0 > 180 ? 1 : 0} 1 ${nx} ${ny}" stroke="${col}" stroke-width="9" fill="none" stroke-linecap="round"/>
        <text x="60" y="66" text-anchor="middle" class="mv">${esc(val(o.text, t))}</text></svg><div class="ml">${md(o.label || '')}</div></div>`;
    }
    case 'list': {
      const items = o.items.map((s, i) => { const k = clamp((t - o.t0 - 0.35 - i * 0.45) / 0.25); return `<li style="opacity:${k};transform:translateX(${(1 - k) * -10}px)">${md(s)}</li>`; }).join('');
      return `<div class="list" style="${st(o.x ?? 360, o.y ?? 300)}"><div class="lt">${esc(o.title || 'SIMPAN INI')}</div><ul>${items}</ul></div>`;
    }
    case 'cta': return `<div class="cta" style="${st(o.x ?? 360, o.y ?? 1040)}"><div class="ct">${md(o.title)}</div>${o.sub ? `<div class="cs">${md(o.sub)}</div>` : ''}${o.price ? `<div class="cp">${md(o.price)}</div>` : ''}</div>`;
  }
  return '';
}

let P = null;
export function drawOverlay(t, camera, { WORDS = [], OVERLAYS = [] } = {}) {
  if (!P) P = phrases(WORDS);
  const svg = [];
  const html = OVERLAYS.map(o => itemHTML(o, t, camera, svg)).join('');
  el('ov').innerHTML = `<svg class="lines" width="${W}" height="${H}">${svg.join('')}</svg>${html}`;
  el('cap').innerHTML = captionHTML(P, t);
}
