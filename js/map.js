'use strict';
// Neuron mind map on Canvas 2D (no WebGL, works in iOS Lockdown Mode).
// data = { title, root:{t,n}, areas:[{ t, c:'#hex', n, seq?, axon?, k:[[title,text],...] }] }
// opts = { onPick(sel), badge(a,k) -> number }  sel: null (core) | {a} | {a,k}

function MapView(host, data, opts) {
  opts = opts || {};
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  host.innerHTML = '<canvas class="mv-cv"></canvas><div class="mv-labels"></div>';
  const cv = host.querySelector('canvas'), ctx = cv.getContext('2d'), labels = host.querySelector('.mv-labels');
  const AREAS = (data.areas || []).filter(a => a && a.t).map(a => Object.assign({}, a, { k: (a.k || []).filter(f => f && f[0]) }));
  const hex = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); const v = m ? m[1] : '9fb0c4'; return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)]; };
  let seed = 7; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const gs = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  // ---- build neuron ----
  const NC = AREAS.length, P = [], segs = [], facts = [], pills = [], hot = [];
  const addP = (c, p, b, h) => { P.push({ c, p, b, h: h ? 1 : 0 }); return P.length - 1; };
  const dendCount = Math.max(1, AREAS.filter(a => !a.axon).length);
  let di = 0;
  AREAS.forEach((d, c) => {
    d.rgb = hex(d.c);
    if (d.axon) {
      const trunk = []; for (let k = 0; k <= 8; k++) { const y = -.9 - k * 1.15; trunk.push([Math.sin(y * .55) * .45, y, Math.cos(y * .45) * .3]); }
      for (let k = 0; k < 8; k++) segs.push({ c, a: trunk[k], b: trunk[k + 1], d: 0, ph: rnd() });
      for (let k = 0; k < 150; k++) { const t = rnd() * 8, i = Math.floor(t), f = t - i, a = trunk[i], b = trunk[i + 1]; addP(c, [a[0] + (b[0] - a[0]) * f + gs() * .16, a[1] + (b[1] - a[1]) * f + gs() * .1, a[2] + (b[2] - a[2]) * f + gs() * .16], .35 + rnd() * .3); }
      const end = trunk[8], n = Math.max(1, d.k.length);
      d.k.forEach((k, j) => {
        const dir = nrm([(j - (n - 1) / 2) * .62, -1, gs() * .5]), tip = add(end, mul(dir, 2.4));
        segs.push({ c, a: end, b: tip, d: 1, ph: rnd() });
        for (let m = 0; m < 20; m++) { const t = rnd(); addP(c, add(add(end, mul(dir, 2.4 * t)), [gs() * .12, gs() * .12, gs() * .12]), .5 + t * .5); }
        for (let m = 0; m < 12; m++) addP(c, add(tip, [gs() * .35, gs() * .3, gs() * .35]), 1);
        const ai = addP(c, tip, 1, 1); facts.push({ c, j, t: k[0], a: ai }); hot.push(ai);
      });
      pills[c] = addP(c, add(end, [0, -3.6, 0]), 0, 1);
    } else {
      const span = dendCount > 1 ? 236 / (dendCount - 1) : 0;
      const th = (-28 + di * span) * Math.PI / 180; di++;
      const dir0 = nrm([Math.cos(th), Math.sin(th), gs() * .35]), tips = [];
      const branch = (s, dir, L, dp) => {
        const e = add(s, mul(dir, L)); segs.push({ c, a: s, b: e, d: dp, ph: rnd() });
        const n = Math.round(L * (6.5 - dp));
        for (let k = 0; k < n; k++) { const t = rnd(), j = .1 + dp * .05; addP(c, [s[0] + dir[0] * L * t + gs() * j, s[1] + dir[1] * L * t + gs() * j, s[2] + dir[2] * L * t + gs() * j], .4 + dp * .12 + rnd() * .15); }
        if (dp < 3) { const kids = dp === 0 ? 3 : 2; for (let k = 0; k < kids; k++) branch(e, nrm(add(mul(dir, 1.5), [gs() * .95, gs() * .95, gs() * .7])), L * .7, dp + 1); }
        else { tips.push(e); for (let k = 0; k < 4; k++) addP(c, add(e, [gs() * .22, gs() * .22, gs() * .22]), 1); }
      };
      branch(mul(dir0, .7), dir0, 4.1, 0);
      tips.sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
      const n = Math.max(1, d.k.length);
      d.k.forEach((k, j) => { const tip = tips[Math.floor((j + .5) * tips.length / n) % tips.length]; facts.push({ c, j, t: k[0], a: addP(c, tip, 1, 1) }); });
      pills[c] = addP(c, mul(dir0, 11.4), 0, 1);
    }
  });
  const N = P.length;
  const catIdx = AREAS.map((_, c) => P.map((p, i) => p.c === c ? i : -1).filter(i => i >= 0));
  const del = new Float32Array(N); for (let i = 0; i < N; i++) del[i] = rnd();

  // ---- camera / projection ----
  let W = 0, H = 0, F = 1, CX = 0, CY = 0, padB = 0, padT = 0;
  const cam = { yaw: 0, pitch: .12, dist: 26, t: [0, 0, 0] };
  let ca = 1, sa = 0, cb = 1, sb = 0;
  const sx = new Float32Array(N), sy = new Float32Array(N), ss = new Float32Array(N), sd = new Float32Array(N);
  const o = [0, 0, 0, 0], o2 = [0, 0, 0, 0];
  function size() {
    const r = Math.min(window.devicePixelRatio || 1, 2);
    W = host.clientWidth; H = host.clientHeight;
    cv.width = Math.round(W * r); cv.height = Math.round(H * r); cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(r, 0, 0, r, 0, 0);
    const avail = H - padT - padB;
    F = Math.min(W, avail + 80) * .95; CX = W / 2; CY = padT + avail / 2;
  }
  const homeDist = () => W < 600 ? 29 : 26;
  const prep = () => { ca = Math.cos(cam.yaw); sa = Math.sin(cam.yaw); cb = Math.cos(cam.pitch); sb = Math.sin(cam.pitch); };
  function projPt(x, y, z, out) {
    x -= cam.t[0]; y -= cam.t[1]; z -= cam.t[2];
    const x1 = x * ca + z * sa, z1 = -x * sa + z * ca, y2 = y * cb - z1 * sb, z2 = y * sb + z1 * cb, d = cam.dist - z2;
    if (d < .4) return false; const s = F / d; out[0] = CX + x1 * s; out[1] = CY - y2 * s; out[2] = d; out[3] = s; return true;
  }
  const sprites = {};
  function sprite(rgb, core) {
    const k = rgb.join() + core; if (sprites[k]) return sprites[k];
    const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d'), g = x.createRadialGradient(48, 48, 0, 48, 48, 48);
    g.addColorStop(0, core ? 'rgba(255,255,255,1)' : `rgba(${rgb},.9)`); g.addColorStop(.18, `rgba(${rgb},.55)`); g.addColorStop(.5, `rgba(${rgb},.12)`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 96, 96); return sprites[k] = c;
  }

  // ---- state ----
  let sel = null, focusCat = -1, time = 0, idle = 0, fly = null, sway = 0, alive = true, raf = 0;
  const fog = d => Math.max(0, Math.min(.8, (d - cam.dist * .8) / (cam.dist * 1.3)));

  // ---- labels ----
  AREAS.forEach((d, c) => {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'mv-pill';
    el.innerHTML = `<i style="background:${esc(d.c || '#9fb0c4')}"></i>${esc(d.t)}<em>${d.k.length}</em>`;
    el.addEventListener('click', () => pickSel({ a: c })); labels.appendChild(el); d.el = el;
  });
  facts.forEach(f => {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'mv-fl'; el.textContent = f.t;
    el.addEventListener('click', () => pickSel({ a: f.c, k: f.j })); labels.appendChild(el); f.el = el;
  });
  function pickSel(s) { setSel(s); if (opts.onPick) opts.onPick(s); }

  function frame(dt) {
    prep();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#07070b'; ctx.fillRect(0, 0, W, H);
    const wob = reduce ? 0 : .06;
    for (let i = 0; i < N; i++) {
      let [x, y, z] = P[i].p; if (wob) { const ph = del[i] * 40; x += Math.sin(time * 1.1 + ph) * wob; y += Math.cos(time * .9 + ph) * wob; }
      if (projPt(x, y, z, o)) { sx[i] = o[0]; sy[i] = o[1]; sd[i] = o[2]; ss[i] = o[3]; } else sd[i] = -1;
    }
    ctx.lineWidth = 1;
    for (let c = 0; c < NC; c++) {
      const d = AREAS[c], on = focusCat === c; ctx.strokeStyle = `rgba(${d.rgb},${on ? .55 : .2})`; ctx.beginPath();
      for (const s of segs) { if (s.c !== c) continue; if (projPt(s.a[0], s.a[1], s.a[2], o) && projPt(s.b[0], s.b[1], s.b[2], o2)) { ctx.moveTo(o[0], o[1]); ctx.lineTo(o2[0], o2[1]); } }
      ctx.stroke();
    }
    for (let c = 0; c < NC; c++) {
      const ids = catIdx[c], dim = focusCat >= 0 && focusCat !== c ? .35 : 1; ctx.fillStyle = `rgb(${AREAS[c].rgb})`;
      for (let lv = 0; lv < 3; lv++) {
        ctx.globalAlpha = [.35, .6, .95][lv] * dim; ctx.beginPath();
        for (const i of ids) { if (P[i].h || sd[i] < 0) continue; const b = P[i].b * (1 - fog(sd[i])); const L2 = b > .75 ? 2 : b > .5 ? 1 : 0; if (L2 !== lv) continue; const r = Math.max(.7, Math.min(3, ss[i] * .055)) * (lv === 2 ? 1.35 : 1); ctx.rect(sx[i] - r / 2, sy[i] - r / 2, r, r); }
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'lighter';
    if (projPt(0, 0, 0, o)) { const r = o[3] * 2.2; ctx.drawImage(sprite([255, 255, 255], 1), o[0] - r, o[1] - r, r * 2, r * 2); const r2 = o[3] * 5; ctx.globalAlpha = .35; ctx.drawImage(sprite([160, 170, 255], 0), o[0] - r2, o[1] - r2, r2 * 2, r2 * 2); ctx.globalAlpha = 1; }
    if (!reduce) for (const s of segs) { if (s.d > 1) continue; const t = (s.ph + time * .32) % 1; if (projPt(s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t, s.a[2] + (s.b[2] - s.a[2]) * t, o)) { const r = Math.max(4, o[3] * .4); ctx.globalAlpha = .9; ctx.drawImage(sprite(AREAS[s.c].rgb, 1), o[0] - r, o[1] - r, r * 2, r * 2); } }
    for (const i of hot) { if (sd[i] < 0) continue; const r = ss[i] * (1.6 + (reduce ? 0 : Math.sin(time * 3 + i) * .25)); ctx.globalAlpha = .85; ctx.drawImage(sprite([255, 170, 60], 1), sx[i] - r, sy[i] - r, r * 2, r * 2); }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    for (const f of facts) {
      const i = f.a; f.vis = false; if (sd[i] < 0) continue;
      const isSel = sel && sel.k === f.j && sel.a === f.c, on = isSel || focusCat === f.c; if (!on) continue; f.vis = true;
      const r = Math.max(4, Math.min(10, ss[i] * .2)) * (isSel ? 1.5 : 1), nb = opts.badge ? opts.badge(f.c, f.j) : 0;
      ctx.strokeStyle = isSel ? '#fff' : nb ? '#4fc1c6' : 'rgba(255,255,255,.75)'; ctx.lineWidth = isSel || nb ? 2 : 1.2;
      ctx.beginPath(); ctx.arc(sx[i], sy[i], r, 0, 7); ctx.stroke();
      ctx.fillStyle = `rgb(${AREAS[f.c].rgb})`; ctx.beginPath(); ctx.arc(sx[i], sy[i], Math.max(1.6, r * .3), 0, 7); ctx.fill(); f.r = r;
    }
    for (let c = 0; c < NC; c++) {
      const el = AREAS[c].el, i = pills[c]; if (sd[i] < 0) { el.style.display = 'none'; continue; }
      el.style.display = 'flex'; el.style.transform = `translate(${sx[i]}px,${sy[i]}px) translate(-50%,-50%)`;
      el.style.opacity = focusCat < 0 || focusCat === c ? 1 : .45; el.style.zIndex = String(3000 - Math.round(sd[i] * 10));
      el.classList.toggle('on', focusCat === c);
    }
    const placed = [], shown = [];
    if (focusCat >= 0 && sd[pills[focusCat]] > 0) { const pe = AREAS[focusCat].el, pw = pe.offsetWidth || 90, pi = pills[focusCat]; placed.push({ x: sx[pi] - pw / 2 - 4, y: sy[pi] - 14, w: pw + 8 }); }
    for (const f of facts) {
      if (!f.vis) { f.el.style.display = 'none'; continue; }
      if (!f.w) { f.el.style.display = 'block'; f.w = f.el.offsetWidth || 80; } shown.push(f);
    }
    shown.sort((a, b) => sy[a.a] - sy[b.a]);
    for (const f of shown) {
      const i = f.a, x = sx[i] + (f.r || 5) + 4, w = f.w, h = 22; let y = sy[i] - h / 2, g = 0;
      while (g++ < 12 && placed.some(p => x < p.x + p.w && p.x < x + w && y < p.y + h && p.y < y + h)) y += h;
      placed.push({ x, y, w });
      f.el.style.display = 'block'; f.el.style.transform = `translate(${x}px,${y}px)`; f.el.style.zIndex = String(4000 - Math.round(sd[i] * 10));
      f.el.classList.toggle('on', !!(sel && sel.a === f.c && sel.k === f.j));
    }
  }

  // ---- flights ----
  const ease = t => t < .5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
  function posOf(s) {
    if (!s) return [0, 0, 0];
    if (s.k == null) { let a = [0, 0, 0], n = 0; for (const i of catIdx[s.a]) { if (P[i].h) continue; a = add(a, P[i].p); n++; } return mul(a, 1 / Math.max(1, n)); }
    const f = facts.find(f => f.c === s.a && f.j === s.k); return f ? P[f.a].p : [0, 0, 0];
  }
  function flyTo(s) {
    const to = !s ? { yaw: cam.yaw, pitch: .12, dist: homeDist(), t: [0, 0, 0] }
      : { yaw: Math.atan2(Math.sin(cam.yaw), Math.cos(cam.yaw)) * .4, pitch: .1, dist: s.k == null ? (W < 600 ? 18.5 : 17) : (W < 600 ? 11 : 9), t: posOf(s) };
    const dy = Math.atan2(Math.sin(to.yaw - cam.yaw), Math.cos(to.yaw - cam.yaw)); to.yaw = cam.yaw + dy;
    if (reduce) { Object.assign(cam, to); return; }
    fly = { k: 0, f: { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, t: cam.t.slice() }, to };
  }
  function setSel(s) { sel = s; focusCat = s ? s.a : -1; flyTo(s); }

  // ---- input ----
  const ptr = new Map(); let downAt = null, moved = 0, pinch = 0;
  function pick(x, y) {
    let best = null, bd = 1e9;
    for (const f of facts) { const i = f.a; if (!f.vis || sd[i] < 0) continue; if (Math.hypot(sx[i] - x, sy[i] - y) < Math.max(16, (f.r || 5) + 8) && sd[i] < bd) { bd = sd[i]; best = { a: f.c, k: f.j }; } }
    if (best) return best;
    if (projPt(0, 0, 0, o) && Math.hypot(o[0] - x, o[1] - y) < Math.max(22, o[3] * 1.2)) return 'core';
    let bc = -1, bdd = 18; for (let i = 0; i < N; i++) { if (sd[i] < 0) continue; const dd = Math.hypot(sx[i] - x, sy[i] - y); if (dd < bdd) { bdd = dd; bc = P[i].c; } }
    return bc >= 0 ? { a: bc } : null;
  }
  const rect = () => cv.getBoundingClientRect();
  cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch (_) { } ptr.set(e.pointerId, [e.clientX, e.clientY]); fly = null; idle = 0; if (ptr.size === 1) { downAt = [e.clientX, e.clientY]; moved = 0; } if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  cv.addEventListener('pointermove', e => {
    if (!ptr.has(e.pointerId)) { if (e.pointerType === 'mouse') { const r = rect(); cv.style.cursor = pick(e.clientX - r.left, e.clientY - r.top) ? 'pointer' : 'grab'; } return; }
    const l = ptr.get(e.pointerId), dx = e.clientX - l[0], dy = e.clientY - l[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]); idle = 0;
    if (ptr.size === 1) { moved += Math.abs(dx) + Math.abs(dy); cam.yaw -= dx * .0065; cam.pitch = Math.max(-1.35, Math.min(1.35, cam.pitch + dy * .0065)); }
    else if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch && d) cam.dist = Math.max(3, Math.min(80, cam.dist * pinch / d)); pinch = d; moved = 99; }
  });
  const up = e => {
    if (!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); if (ptr.size < 2) pinch = 0;
    if (ptr.size === 0 && downAt && moved < 8) { const r = rect(), s = pick(e.clientX - r.left, e.clientY - r.top); if (s) pickSel(s === 'core' ? null : s); }
    if (ptr.size === 0) downAt = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); fly = null; idle = 0; cam.dist = Math.max(3, Math.min(80, cam.dist * (1 + e.deltaY * .0012))); }, { passive: false });
  const ro = new ResizeObserver(() => size()); ro.observe(host);

  let last = performance.now();
  function loop(now) {
    if (!alive) return;
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now; time += dt; idle += dt;
    if (fly) { fly.k = Math.min(1, fly.k + dt / 1.2); const e = ease(fly.k), f = fly.f, t = fly.to; cam.yaw = f.yaw + (t.yaw - f.yaw) * e; cam.pitch = f.pitch + (t.pitch - f.pitch) * e; cam.dist = f.dist + (t.dist - f.dist) * e; cam.t = f.t.map((v, i) => v + (t.t[i] - v) * e); if (fly.k >= 1) fly = null; }
    if (!reduce && !sel && !fly && !ptr.size && idle > 3) { sway += dt; const base = Math.round(cam.yaw / (Math.PI * 2)) * Math.PI * 2, tgt = base + Math.sin(sway * .25) * .55; cam.yaw += (tgt - cam.yaw) * Math.min(1, dt * .8); }
    if (W > 0 && H > 0) frame(dt);
    raf = requestAnimationFrame(loop);
  }
  size(); cam.dist = homeDist(); raf = requestAnimationFrame(loop);

  return {
    focus(s) { setSel(s); },
    setPad(top, bottom) { padT = top || 0; padB = bottom || 0; size(); },
    destroy() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); host.innerHTML = ''; },
    areas: AREAS
  };
}
