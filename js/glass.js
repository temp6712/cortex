'use strict';
// Liquid-glass tab bar: a glass drop that springs between tabs (and stretches while it
// moves), a press highlight that follows the finger, dragging across the bar, and a bar
// that shrinks to a small pill while scrolling down. Plain DOM + rAF, no WebGL.

const Glass = {
  el: null, blob: null, x: null, w: 0, vx: 0, vw: 0, tx: 0, tw: 0, raf: 0, last: 0,
  drag: null, mini: false, cur: '', lift: 0, liftT: 0,
  init() {
    this.el = document.getElementById('tabs'); if (!this.el) return;
    this.blob = this.el.querySelector('.blob');
    const el = this.el;
    el.addEventListener('pointerdown', e => this.down(e));
    el.addEventListener('pointermove', e => this.move(e));
    el.addEventListener('pointerup', e => this.up(e));
    el.addEventListener('pointercancel', () => this.cancel());
    el.addEventListener('click', e => {
      if (this.eat) { this.eat = false; e.stopPropagation(); e.preventDefault(); return; }
      if (this.mini) { this.setMini(false); e.stopPropagation(); e.preventDefault(); }
    }, true);
    if (window.ResizeObserver) new ResizeObserver(() => this.sync(true)).observe(el);
    addEventListener('resize', () => this.sync(true));
    let lastY = scrollY;
    addEventListener('scroll', () => {
      const y = scrollY, d = y - lastY;
      if (y < 60) { this.setMini(false); lastY = y; return; }
      if (Math.abs(d) < 10) return;
      this.setMini(d > 0 && y > 140); lastY = y;
    }, { passive: true });
  },
  target() {
    const b = this.el.querySelector('button.on:not([hidden])');
    return b ? { x: b.offsetLeft, w: b.offsetWidth, b } : null;
  },
  sync(quiet) {
    if (!this.el) return;
    const t = this.target();
    if (!t) { this.blob.style.opacity = '0'; return; }
    this.blob.style.opacity = '1';
    const tab = t.b.dataset.tab;
    if (!quiet && tab !== this.cur) {
      if (this.cur) { t.b.classList.remove('pop'); void t.b.offsetWidth; t.b.classList.add('pop'); }
      this.cur = tab; this.setMini(false);
    }
    if (this.drag && this.drag.on) return;
    this.tx = t.x; this.tw = t.w;
    if (this.x == null || !Look.motion()) { this.x = t.x; this.w = t.w; this.vx = this.vw = 0; this.apply(); return; }
    this.run();
  },
  run() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(n => this.step(n)); } },
  step(now) {
    this.raf = 0;
    const dt = Math.min(.032, (now - this.last) / 1000 || .016); this.last = now;
    const k = this.drag && this.drag.on ? 900 : 380, c = this.drag && this.drag.on ? 48 : 26;
    this.vx += (k * (this.tx - this.x) - c * this.vx) * dt; this.x += this.vx * dt;
    this.vw += (520 * (this.tw - this.w) - 32 * this.vw) * dt; this.w += this.vw * dt;
    this.lift += (this.liftT - this.lift) * Math.min(1, dt * 14);
    this.apply();
    const settled = Math.abs(this.tx - this.x) < .3 && Math.abs(this.vx) < 4 && Math.abs(this.tw - this.w) < .3 && Math.abs(this.vw) < 4 && Math.abs(this.liftT - this.lift) < .005;
    if (settled) { this.x = this.tx; this.w = this.tw; this.vx = this.vw = 0; this.lift = this.liftT; this.apply(); return; }
    this.raf = requestAnimationFrame(n => this.step(n));
  },
  apply() {
    const st = Math.min(.3, Math.abs(this.vx) / 2400), l = this.lift;
    this.blob.style.width = Math.max(10, this.w) + 'px';
    this.blob.style.transform = `translateX(${this.x.toFixed(2)}px) scale(${(1 + st + l * .12).toFixed(3)},${(1 - st * .5 + l * .14).toFixed(3)})`;
  },
  setMini(on) {
    if (!this.el || on === this.mini) return;
    if (on && (document.querySelector('.mapwrap') || !$('#sheet').hidden)) return;
    this.mini = on; this.el.classList.toggle('mini', on);
  },
  hl(e) {
    const r = this.el.getBoundingClientRect();
    this.el.style.setProperty('--hx', (e.clientX - r.left) + 'px');
    this.el.style.setProperty('--hy', (e.clientY - r.top) + 'px');
  },
  down(e) {
    if (e.button > 0) return;
    this.hl(e); this.el.classList.add('press');
    if (this.mini) return;
    this.drag = { x0: e.clientX, id: e.pointerId, on: false };
  },
  move(e) {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    this.hl(e);
    if (!this.drag.on) {
      if (Math.abs(e.clientX - this.drag.x0) < 8) return;
      this.drag.on = true; this.el.classList.add('drag');
      try { this.el.setPointerCapture(e.pointerId); } catch (_) { }
      this.liftT = 1;
    }
    const r = this.el.getBoundingClientRect(), w = this.tw || 60;
    this.tx = Math.max(4, Math.min(r.width - w - 4, e.clientX - r.left - w / 2));
    const b = this.nearest(e.clientX);
    this.el.querySelectorAll('button').forEach(x => x.classList.toggle('hov', x === b));
    if (b) this.tw = b.offsetWidth;
    this.run();
  },
  nearest(cx) {
    let best = null, bd = 1e9;
    this.el.querySelectorAll('button[data-tab]:not([hidden])').forEach(b => { const r = b.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - cx); if (d < bd) { bd = d; best = b; } });
    return best;
  },
  up(e) {
    this.el.classList.remove('press');
    const d = this.drag; this.drag = null;
    if (!d || !d.on) return;
    this.el.classList.remove('drag'); this.liftT = 0;
    this.el.querySelectorAll('button').forEach(x => x.classList.remove('hov'));
    this.eat = true; setTimeout(() => { this.eat = false; }, 400);
    const b = this.nearest(e.clientX);
    if (b && !b.classList.contains('on')) { closeMapView(); ACT.tab(b); }
    else this.sync(true);
  },
  cancel() {
    this.el.classList.remove('press', 'drag'); this.liftT = 0;
    this.el.querySelectorAll('button').forEach(x => x.classList.remove('hov'));
    this.drag = null; this.sync(true);
  }
};
Glass.init();
