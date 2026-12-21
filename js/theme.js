'use strict';
// Look: themes, animated backgrounds and motion. Only the appearance choice is kept in
// localStorage (it is needed on the lock screen before the vault is open; it holds no data).
// Backgrounds are Canvas 2D (no WebGL: works in iOS Lockdown Mode), drawn at low resolution
// and at most 30 fps, paused while hidden, under a map, or when motion is off.

const THEMES = {
  obsidian: { acc: '#d4af37', name: 'Obsidian', bg: '#070605', glow: ['#d4af37', '#8a6a1f', '#4a3a16'], light: false, fx: 'silk', bar: '#0b0a08' },
  glass: { acc: '#0a84ff', name: 'Liquid Glass', bg: '#05061a', glow: ['#5e5ce6', '#0a84ff', '#bf5af2'], light: false, fx: 'aurora', bar: '#0a0b22' },
  midnight: { acc: '#30d5c8', name: 'Midnight Aurora', bg: '#020b14', glow: ['#30d5c8', '#34c759', '#5e5ce6'], light: false, fx: 'stars', bar: '#06121c' },
  pearl: { acc: '#a8823a', name: 'Pearl', bg: '#f3f1ec', glow: ['#e9d6b1', '#c9d6ea', '#efd3dc'], light: true, fx: 'gradient', bar: '#f3f1ec' },
  term: { acc: '#33ff77', name: 'Terminal · Phosphor', short: 'Phosphor', bg: '#010a04', glow: ['#33ff77', '#0f7a35', '#063d1a'], light: false, fx: 'term', bar: '#010a04', term: true },
  'term-amber': { acc: '#ffb000', name: 'Terminal · Amber', short: 'Amber', bg: '#0a0600', glow: ['#ffb000', '#8a5a00', '#3d2800'], light: false, fx: 'term', bar: '#0a0600', term: true },
  'term-ice': { acc: '#00e5ff', name: 'Terminal · Ice', short: 'Ice', bg: '#00070c', glow: ['#00e5ff', '#00708a', '#00303d'], light: false, fx: 'term', bar: '#00070c', term: true },
  'term-mono': { acc: '#f2f2f2', name: 'Terminal · Mono', short: 'Mono', bg: '#000000', glow: ['#ffffff', '#6a6a6a', '#2a2a2a'], light: false, fx: 'term', bar: '#000000', term: true }
};
const ACCENTS = [['', 'Theme'], ['#d4af37', 'Gold'], ['#0a84ff', 'Blue'], ['#30d5c8', 'Teal'], ['#ff375f', 'Rose'], ['#bf5af2', 'Violet'], ['#ff9f0a', 'Amber'], ['#34c759', 'Green'], ['#e5e5ea', 'Silver']];
const BACKGROUNDS = { auto: 'Theme default', aurora: 'Aurora', stars: 'Starfield', silk: 'Silk', term: 'Terminal grid', gradient: 'Gradient', none: 'Plain' };

const Look = {
  s: { theme: 'obsidian', bg: 'auto', motion: true, accent: '', font: 'system', size: 'm', privacy: false, start: 'home', hide: [] },
  load() {
    try { Object.assign(this.s, JSON.parse(localStorage.getItem('cx-look') || '{}')); } catch (e) { }
    if (!THEMES[this.s.theme]) this.s.theme = 'obsidian';
    if (!BACKGROUNDS[this.s.bg]) this.s.bg = 'auto';
  },
  set(patch) {
    Object.assign(this.s, patch);
    try { localStorage.setItem('cx-look', JSON.stringify(this.s)); } catch (e) { }
    this.apply();
  },
  theme() { return THEMES[this.s.theme]; },
  isTerm() { return !!this.theme().term; },
  fx() { return this.s.bg === 'auto' ? this.theme().fx : this.s.bg; },
  motion() { return this.s.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches; },
  apply() {
    const t = this.theme(), root = document.documentElement;
    root.dataset.look = this.s.theme;
    if (t.term) root.dataset.term = '1'; else delete root.dataset.term;
    root.classList.toggle('nomotion', !this.motion());
    root.classList.toggle('privacy', !!this.s.privacy);
    root.dataset.font = this.s.font; root.dataset.size = this.s.size;
    const a = /^#[0-9a-f]{6}$/i.test(this.s.accent) ? this.s.accent : '';
    if (a) {
      const v = parseInt(a.slice(1), 16), lum = (.299 * (v >> 16 & 255) + .587 * (v >> 8 & 255) + .114 * (v & 255)) / 255;
      root.style.setProperty('--acc', a); root.style.setProperty('--accsoft', a + '2e'); root.style.setProperty('--acc-ink', lum > .6 ? '#141414' : '#fff');
    } else ['--acc', '--accsoft', '--acc-ink'].forEach(k => root.style.removeProperty(k));
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t.bg;
    Bg.restart();
  }
};

// ---------- background engine ----------
const Bg = {
  cv: null, ctx: null, W: 0, H: 0, raf: 0, t: 0, last: 0, parts: null, kind: '',
  init() {
    if (this.cv) return;
    const cv = document.createElement('canvas'); cv.id = 'bgfx'; cv.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(cv, document.body.firstChild);
    this.cv = cv; this.ctx = cv.getContext('2d');
    addEventListener('resize', () => this.size());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.kick(); });
    this.size();
  },
  size() {
    if (!this.cv) return;
    // Soft backgrounds need no retina pixels: half resolution is invisible and saves battery.
    const s = .5; this.W = Math.max(1, Math.round(innerWidth * s)); this.H = Math.max(1, Math.round(innerHeight * s));
    this.cv.width = this.W; this.cv.height = this.H;
    this.parts = null; this.draw(0);
  },
  restart() { if (!this.cv) return; this.kind = Look.fx(); this.parts = null; this.cv.hidden = this.kind === 'none'; this.draw(0); this.kick(); },
  kick() { if (!this.raf && this.cv && !this.cv.hidden) this.raf = requestAnimationFrame(n => this.loop(n)); },
  loop(now) {
    this.raf = 0;
    const paused = document.hidden || !Look.motion() || this.kind === 'gradient' || document.querySelector('.mapwrap,#lock.min:not([hidden])');
    if (paused) return;
    if (now - this.last >= 33) { this.t += Math.min(.05, (now - this.last) / 1000 || .033); this.last = now; this.draw(this.t); }
    this.raf = requestAnimationFrame(n => this.loop(n));
  },
  rgb(h) { const v = parseInt(h.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; },
  draw(t) {
    const c = this.ctx; if (!c) return;
    const th = Look.theme(), W = this.W, H = this.H, g = th.glow.map(x => this.rgb(x));
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.fillStyle = th.bg; c.fillRect(0, 0, W, H);
    const k = this.kind || Look.fx(), a = th.light ? .55 : 1;
    const blob = (x, y, r, col, al) => { const gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${col},${al})`); gr.addColorStop(1, `rgba(${col},0)`); c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2); };
    if (k === 'aurora' || k === 'gradient') {
      const sp = k === 'aurora' ? 1 : 0;
      c.globalCompositeOperation = th.light ? 'multiply' : 'screen';
      const R = Math.max(W, H);
      blob(W * (.2 + .12 * Math.sin(t * .11 * sp)), H * (.18 + .08 * Math.cos(t * .09 * sp)), R * .62, g[0], .42 * a);
      blob(W * (.85 + .1 * Math.cos(t * .07 * sp)), H * (.38 + .12 * Math.sin(t * .1 * sp)), R * .55, g[1], .36 * a);
      blob(W * (.35 + .15 * Math.sin(t * .05 * sp + 2)), H * (.9 + .06 * Math.cos(t * .08 * sp)), R * .6, g[2], .34 * a);
      if (k === 'aurora') for (let i = 0; i < 3; i++) {
        c.globalAlpha = .18 * a; c.strokeStyle = `rgb(${g[i]})`; c.lineWidth = H * .07; c.beginPath();
        for (let x = -20; x <= W + 20; x += 12) { const y = H * (.28 + i * .07) + Math.sin(x / W * 5 + t * .35 + i * 1.7) * H * .05 + Math.sin(x / W * 11 - t * .2) * H * .015; x < 0 ? c.moveTo(x, y) : c.lineTo(x, y); }
        c.stroke();
      }
    } else if (k === 'stars') {
      if (!this.parts) { this.parts = []; let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 160; i++) this.parts.push([r(), r(), r(), r() * 6.28]); }
      c.globalCompositeOperation = 'screen'; blob(W * .8, H * .05, Math.max(W, H) * .7, g[2], .22 * a); blob(W * .1, H * 1, Math.max(W, H) * .6, g[0], .16 * a);
      c.globalCompositeOperation = 'source-over';
      for (const [x, y, z, ph] of this.parts) {
        const px = (x * W + t * (2 + z * 6)) % W, py = y * H, tw = .45 + .55 * Math.sin(t * (.6 + z) + ph) ** 2;
        c.globalAlpha = (th.light ? .25 : .9) * tw * (.35 + z * .65); c.fillStyle = th.light ? '#7a6a4a' : '#fff';
        const s = .5 + z * 1.1; c.fillRect(px, py, s, s);
      }
    } else if (k === 'term') {
      // phosphor grid, a slow scan band and sparse falling glyphs
      const col = g[0], st = 14;
      c.strokeStyle = `rgba(${col},${th.light ? .08 : .055})`; c.lineWidth = 1; c.beginPath();
      for (let x = (t * 2) % st; x < W; x += st) { c.moveTo(x, 0); c.lineTo(x, H); }
      for (let y = 0; y < H; y += st) { c.moveTo(0, y); c.lineTo(W, y); }
      c.stroke();
      c.globalCompositeOperation = 'screen';
      blob(W * .5, -H * .1, Math.max(W, H) * .8, col, .13);
      blob(W * .5, H * 1.1, Math.max(W, H) * .6, g[1], .1);
      const sy = (t * 16) % (H + 80) - 40, gr = c.createLinearGradient(0, sy - 36, 0, sy + 36);
      gr.addColorStop(0, `rgba(${col},0)`); gr.addColorStop(.5, `rgba(${col},.07)`); gr.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = gr; c.fillRect(0, sy - 36, W, 72);
      if (!this.parts) { this.parts = []; let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 18; i++) this.parts.push([r(), .4 + r() * .9, r() * 50, Math.floor(r() * 1e6)]); }
      const G = '01<>/{}[]#$%&*+=;:アカサタナ', fs = 7; c.font = fs + 'px ui-monospace,Menlo,monospace'; c.globalCompositeOperation = 'source-over';
      for (const [x, sp, off, seed] of this.parts) {
        const head = ((t * sp * 9 + off) % (H / fs + 14)), px = Math.round(x * W / fs) * fs;
        for (let j = 0; j < 9; j++) { const row = Math.floor(head) - j; if (row < 0) continue; c.globalAlpha = (j ? .16 * (1 - j / 9) : .42); c.fillStyle = `rgb(${col})`; c.fillText(G[(seed + row * 7 + Math.floor(t * (j ? 0 : 3))) % G.length], px, row * fs); }
      }
    } else if (k === 'silk') {
      c.globalCompositeOperation = th.light ? 'multiply' : 'screen';
      blob(W * .5, H * .45, Math.max(W, H) * .7, g[2], .35 * a);
      for (let i = 0; i < 22; i++) {
        const col = g[i % 2 ? 1 : 0]; c.globalAlpha = (.05 + (i % 5) * .012) * a; c.strokeStyle = `rgb(${col})`; c.lineWidth = 1.2; c.beginPath();
        for (let x = -10; x <= W + 10; x += 8) { const u = x / W, y = H * (.3 + i * .018) + Math.sin(u * 3.2 + t * .25 + i * .22) * H * .12 + Math.sin(u * 7 - t * .15 + i * .1) * H * .025; x < 0 ? c.moveTo(x, y) : c.lineTo(x, y); }
        c.stroke();
      }
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
};

// ---------- terminal typing ----------
let typeTok = 0;
function typeOut(el, text) {
  const tok = ++typeTok;
  if (!Look.motion()) { el.textContent = text; return; }
  let i = 0; el.textContent = '';
  const step = () => { if (tok !== typeTok) return; el.textContent = text.slice(0, ++i); if (i < text.length) setTimeout(step, 38 + Math.random() * 40); };
  setTimeout(step, 60);
}

// ---------- count-up numbers ----------
// <span data-count="12345">: animates cents from 0 to the value with the money formatter.
function countUp(root, fmt) {
  const els = (root || document).querySelectorAll('[data-count]');
  if (!Look.motion()) return;
  els.forEach(el => {
    const to = +el.dataset.count; if (!isFinite(to) || !to) return;
    const t0 = performance.now(), d = 900;
    const step = now => { const p = Math.min(1, (now - t0) / d), e = 1 - (1 - p) ** 3; el.textContent = fmt(Math.round(to * e)); if (p < 1) requestAnimationFrame(step); };
    el.textContent = fmt(0); requestAnimationFrame(step);
  });
}

Look.load();
document.documentElement.dataset.look = Look.s.theme;
document.addEventListener('DOMContentLoaded', () => { Bg.init(); Look.apply(); });
if (document.readyState !== 'loading') { Bg.init(); Look.apply(); }
