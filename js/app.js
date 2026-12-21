'use strict';
// Cortex app: views and interactions. All data comes from Store (decrypted in memory while unlocked).
const APP_VERSION = '1.4.0';
const $ = s => document.querySelector(s);
const view = $('#view');
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const ymOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1);
const today = () => ymd(new Date());
const curMonth = () => ymOf(new Date());
const dateObj = s => new Date(s + 'T00:00:00');
const fmtDay = (s, o) => dateObj(s).toLocaleDateString('en-US', o || { weekday: 'short', month: 'short', day: 'numeric' });
const fmtMonth = m => dateObj(m + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const daysIn = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };
const nextMonth = m => { let [y, mo] = m.split('-').map(Number); mo++; if (mo > 12) { mo = 1; y++; } return y + '-' + pad(mo); };
const prevMonth = m => { let [y, mo] = m.split('-').map(Number); mo--; if (mo < 1) { mo = 12; y--; } return y + '-' + pad(mo); };
const EUR = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'EUR' });
const money = c => EUR.format((c || 0) / 100);
function parseMoney(s) {
  s = String(s || '').trim().replace(/[\s€]/g, '');
  if (!s) return NaN;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  const v = Math.round(parseFloat(s) * 100);
  return isFinite(v) ? v : NaN;
}
const ago = t => { if (!t) return 'never'; const s = (Date.now() - t) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
const PALETTE = ['#e0294a', '#4fc1c6', '#7d8cff', '#ff7a59', '#4f9dff', '#5cc8ff', '#ff8fab', '#f2e6c9', '#9fb0c4', '#b9f27c', '#c79bff', '#ffb347'];

const S = { tab: 'home', nq: '', nb: 'All', tag: null, calMonth: curMonth(), calSel: today(), mtab: 'overview', mmonth: curMonth(), map: null, swReg: null, lockedAt: 0 };

// ---------- toast, sheet, copy ----------
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }
function openSheet(html, full) { $('#sheetBody').innerHTML = html; $('#sheet').classList.toggle('full', !!full); $('#sheet').hidden = false; const f = $('#sheetBody [autofocus]'); if (f) setTimeout(() => f.focus(), 50); }
function closeSheet() { S.kBack = null; $('#sheet').hidden = true; $('#sheetBody').innerHTML = ''; }
const sheetOpen = () => !$('#sheet').hidden;
const head = (title, extra) => `<div class="sheethead"><button type="button" class="ib" data-act="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button><h2>${esc(title)}</h2>${extra || ''}</div>`;
async function copyText(s) {
  try { await navigator.clipboard.writeText(s); toast('Copied'); }
  catch (e) { const ta = document.createElement('textarea'); ta.value = s; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('Copied'); } catch (_) { toast('Copy failed'); } ta.remove(); }
}
function download(name, text, type) {
  const blob = new Blob([text], { type: type || 'application/octet-stream' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// ---------- data helpers ----------
const notesSorted = () => Store.list('note').sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updated || 0) - (a.updated || 0));
const evSort = (a, b) => (a.date + (a.allDay ? '' : a.start || '')).localeCompare(b.date + (b.allDay ? '' : b.start || ''));
function occurs(e, d) {
  if (!e.date || d < e.date) return false;
  if (!e.repeat) return d === e.date;
  if (e.until && d > e.until) return false;
  if (e.repeat === 'daily') return true;
  if (e.repeat === 'weekly') return dateObj(d).getDay() === dateObj(e.date).getDay();
  if (e.repeat === 'monthly') return d.slice(8) === e.date.slice(8);
  if (e.repeat === 'yearly') return d.slice(5) === e.date.slice(5);
  return false;
}
// occurrences carry the day they fall on; the id still opens the series
const calOf = e => e.cal === 'business' ? 'business' : 'personal';
const eventsOn = (d, cal) => Store.list('event').filter(e => occurs(e, d)).map(e => e.date === d ? e : Object.assign({}, e, { date: d })).concat(typeof vEventsOn === 'function' ? vEventsOn(d) : []).filter(e => !cal || cal === 'all' || calOf(e) === cal).sort(evSort);
function upcoming(days, cal) { const out = []; const t0 = dateObj(today()).getTime(); for (let i = 0; i <= days; i++) out.push(...eventsOn(ymd(new Date(t0 + i * 864e5)), cal)); return out; }
const REPEATS = [['', 'Never'], ['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['yearly', 'Every year (birthdays)']];
const EVCOLORS = ['', '#ff375f', '#ff9f0a', '#ffd60a', '#34c759', '#30d5c8', '#0a84ff', '#bf5af2', '#8e8e93'];
const acctName = id => (Store.get(id) || {}).name || '—';
const accounts = () => Store.list('account').sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name));
const catOf = id => Store.get(id) || { name: 'Uncategorized', color: '#55525f' };
function balances(upTo) {
  const b = new Map(); for (const a of Store.list('account')) b.set(a.id, a.opening || 0);
  for (const t of Store.list('txn')) {
    if (upTo && t.date > upTo) continue;
    if (t.kind === 'income') b.set(t.account, (b.get(t.account) || 0) + t.amount);
    else if (t.kind === 'expense') b.set(t.account, (b.get(t.account) || 0) - t.amount);
    else if (t.kind === 'transfer') { b.set(t.account, (b.get(t.account) || 0) - t.amount); b.set(t.to, (b.get(t.to) || 0) + t.amount); }
  }
  return b;
}
function monthStats(m) {
  let inc = 0, exp = 0; const byCat = new Map();
  for (const t of Store.list('txn')) {
    if (!t.date || t.date.slice(0, 7) !== m) continue;
    if (t.kind === 'income') inc += t.amount;
    else if (t.kind === 'expense') { exp += t.amount; byCat.set(t.category || '', (byCat.get(t.category || '') || 0) + t.amount); }
  }
  return { inc, exp, byCat };
}
const noteLinks = n => Array.isArray(n.links) ? n.links : [];
function linkedNotes(m, a, k) { return Store.list('note').filter(n => noteLinks(n).some(l => l.m === m && l.a === a && (k === undefined ? true : (l.k || null) === (k == null ? null : k)))); }
function noteTitle(n) { return n.title || (String(n.body || '').split('\n').find(l => l.trim()) || 'Untitled').replace(/^#+\s*/, '').slice(0, 80); }
async function markRead(r) { if (r && r.unread) { delete r.unread; await Store.put(r, true); } }

// ---------- recurring payments ----------
async function runRecurring() {
  const cur = curMonth(), t = today();
  for (const r of Store.list('recurring')) {
    if (r.active === false || !r.amount || !r.account) continue;
    let m = r.last ? nextMonth(r.last) : (r.start || cur), changed = false, guard = 0;
    while (m <= cur && guard++ < 120) {
      const d = m + '-' + pad(Math.min(r.day || 1, daysIn(m)));
      if (d > t) break;
      await Store.put({ id: 'r_' + r.id + '_' + m, type: 'txn', kind: r.kind || 'expense', amount: r.amount, date: d, account: r.account, category: r.category || '', note: r.name, recurring: r.id });
      r.last = m; changed = true; m = nextMonth(m);
    }
    if (changed) await Store.put(r);
  }
}

// ---------- rendering ----------
const TITLES = { home: 'Today', notes: 'Notes', maps: 'Maps', cal: 'Calendar', money: 'Money', work: 'Work' };
function render() {
  if (!Vault.dek) return;
  const off = new Set(Look.s.hide || []);
  document.querySelectorAll('#tabs button[data-tab]').forEach(b => { b.classList.toggle('on', b.dataset.tab === S.tab); b.hidden = b.dataset.tab !== 'home' && off.has(b.dataset.tab) && b.dataset.tab !== S.tab; });
  const tt = $('#title'); if (tt.dataset.t !== TITLES[S.tab] || !Look.isTerm()) { tt.dataset.t = TITLES[S.tab]; Look.isTerm() ? typeOut(tt, TITLES[S.tab].toLowerCase()) : (tt.textContent = TITLES[S.tab]); }
  const fab = { notes: 'newNote', maps: 'newMap', cal: 'newEvent', money: 'newTxn', home: 'quickAdd', work: 'workAdd' }[S.tab];
  $('#fab').hidden = !fab; $('#fab').dataset.act = fab || '';
  view.innerHTML = ({ home: vHome, notes: vNotes, maps: vMaps, cal: vCal, money: vMoney, work: vWork })[S.tab]();
  if (typeof Glass !== 'undefined') Glass.sync();
}
function noteItem(n) {
  const [d, t] = mdChecks(n.body), tags = mdTags(n.body).slice(0, 3);
  return `<button type="button" class="item" data-act="openNote" data-id="${esc(n.id)}"><div class="t">${n.pinned ? '<span aria-label="Pinned">📌</span>' : ''}${esc(noteTitle(n))}</div>
  <div class="s">${esc(mdPlain(n.body).slice(0, 160))}</div>
  <div class="meta"><span class="pill">${esc(n.nb || 'Daily')}</span>${t ? `<span class="pill">☑ ${d}/${t}</span>` : ''}${tags.map(x => `<span class="pill">#${esc(x)}</span>`).join('')}${n.src === 'claude' ? '<span class="pill claude">from Claude</span>' : ''}${n.unread ? '<span class="pill new">new</span>' : ''}<span>${ago(n.updated)}</span></div></button>`;
}
function evItem(e, showDate) {
  const col = e.color || (calOf(e) === 'business' ? '#5e9bff' : '');
  return `<button type="button" class="item ${calOf(e) === 'business' ? 'biz' : ''}" ${e.vid ? `data-act="openK" data-id="${esc(e.vid)}"` : `data-act="openEvent" data-id="${esc(e.id)}"`}><div class="t">${col ? `<span class="evdot" style="background:${esc(col)}"></span>` : ''}<span class="time">${e.allDay || !e.start ? 'all day' : esc(e.start)}</span>${esc(e.title || 'Event')}${e.repeat ? ' <span class="mute" aria-label="repeats">↻</span>' : ''}</div>${showDate || e.loc ? `<div class="meta">${showDate ? `<span>${esc(fmtDay(e.date))}</span>` : ''}${e.loc ? `<span>📍 ${esc(e.loc)}</span>` : ''}${calOf(e) === 'business' ? '<span class="pill bizp">Work</span>' : ''}${e.unread ? '<span class="pill new">new</span>' : ''}</div>` : ''}</button>`;
}

function vHome() {
  const now = new Date(), h = now.getHours();
  const greet = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  let s = `<div class="hello"><h2>${greet}</h2><p>${esc(now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }))}</p></div>`;
  const bal = balances(today()), assets = assetsTotal(); let net = assets; for (const v of bal.values()) net += v;
  const st = monthStats(curMonth());
  const ms = []; let mm = curMonth(); for (let i = 0; i < 6; i++) { ms.unshift(mm); mm = prevMonth(mm); }
  const pts = ms.map(x => { let v = assets; for (const b of balances(x === curMonth() ? today() : x + '-' + pad(daysIn(x))).values()) v += b; return v; });
  const lo = Math.min(...pts), hi = Math.max(...pts), sp = hi - lo || 1;
  const xy = pts.map((v, i) => `${(i * 20).toFixed(1)},${(26 - (v - lo) / sp * 22).toFixed(1)}`).join(' ');
  const spark = `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,30 ${xy} 100,30" fill="var(--accsoft)" stroke="none"/><polyline points="${xy}" fill="none" stroke="var(--acc)" vector-effect="non-scaling-stroke"/></svg>`;
  s += `<div class="wgrid">`;
  s += `<button type="button" class="w span" data-act="tab" data-tab="money"><span class="glow"></span><span class="k"><i></i>Net worth</span><span class="hv ${net < 0 ? 'neg' : ''}" data-count="${net}">${money(net)}</span>${spark}<span class="row2"><span><b class="pos">${money(st.inc)}</b><span>In · ${esc(fmtMonth(curMonth()).split(' ')[0])}</span></span><span><b class="neg">${money(st.exp)}</b><span>Out</span></span></span></button>`;
  const nx = upcoming(30)[0];
  s += `<button type="button" class="w" ${nx ? `data-act="openEvent" data-id="${esc(nx.id)}"` : 'data-act="newEvent"'}><span class="k"><i style="background:var(--teal)"></i>Up next</span>${nx ? `<span class="t1">${esc(nx.title || 'Event')}</span><span class="sub">${esc(fmtDay(nx.date))} · ${nx.allDay || !nx.start ? 'all day' : esc(nx.start)}</span>` : '<span class="t1">Nothing planned</span><span class="sub">Tap to add an appointment</span>'}</button>`;
  let done = 0, total = 0; for (const n of Store.list('note')) { const [d, t] = mdChecks(n.body); done += d; total += t; }
  const r = 26, C = 2 * Math.PI * r, fr = total ? done / total : 0;
  s += `<button type="button" class="w" data-act="tab" data-tab="notes"><span class="k"><i style="background:var(--ok)"></i>Tasks</span><span class="ringw"><svg viewBox="0 0 64 64" aria-hidden="true"><circle class="bg" cx="32" cy="32" r="${r}"/><circle class="fg" cx="32" cy="32" r="${r}" style="--c:${C.toFixed(1)};stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C * (1 - fr)).toFixed(1)}"/></svg><span><b>${total - done}</b><span class="sub">open of ${total}</span></span></span></button>`;
  s += `</div>`;
  s += headsUpHTML();
  const hs = habits(), td = today();
  s += `<h3 class="sec">Habits <button type="button" data-act="habits">${hs.length ? 'Edit' : 'Add'}</button></h3><div class="habits">${hs.map(h => { const on = (h.done || []).includes(td), st = streak(h); return `<button type="button" class="habit ${on ? 'done' : ''}" data-act="habitTog" data-id="${esc(h.id)}" aria-pressed="${on}"><span class="e">${esc(h.emoji || '•')}</span><span class="hn">${esc(h.name)}</span><span class="st">${st ? '🔥 ' + st + (st === 1 ? ' day' : ' days') : 'Tap when done'}</span></button>`; }).join('')}<button type="button" class="habit add" data-act="editHabit">+ Habit</button></div>`;
  const unread = [...Store.recs.values()].filter(r => r.unread);
  if (unread.length) {
    s += `<h3 class="sec">New from Claude <button type="button" data-act="readAll">Mark all read</button></h3><div class="list">`;
    for (const r of unread.slice(0, 8)) {
      if (r.type === 'note') s += noteItem(r);
      else if (r.type === 'event') s += evItem(r, true);
      else if (r.type === 'map') s += `<button type="button" class="item" data-act="openMap" data-id="${esc(r.id)}"><div class="t">🧠 ${esc(r.title || 'Map')}</div><div class="meta"><span class="pill new">new map</span></div></button>`;
      else if (KINDS[r.type] && r.type !== 'biz' || r.type === 'invoice') s += kItem(r);
      else s += `<button type="button" class="item" data-act="readOne" data-id="${esc(r.id)}"><div class="t">${esc(r.name || r.note || r.title || r.type)}</div><div class="meta"><span class="pill">${esc(r.type)}</span><span class="pill new">new</span></div></button>`;
    }
    s += '</div>';
  }
  const evs = upcoming(7);
  if (evs.length > 1) s += `<h3 class="sec">Next 7 days <button type="button" data-act="newEvent">Add</button></h3><div class="list">${evs.slice(0, 6).map(e => evItem(e, true)).join('')}</div>`;
  s += lifeTiles();
  const tasks = [];
  for (const n of notesSorted()) for (const it of mdOpenItems(n.body)) tasks.push({ n, it });
  if (tasks.length) s += `<h3 class="sec">Open tasks <span class="mute" style="text-transform:none">${tasks.length}</span></h3><div class="card md"><ul class="checks" style="margin:0">${tasks.slice(0, 8).map(({ n, it }) => `<li class="chk"><button type="button" class="box" data-act="homeChk" data-id="${esc(n.id)}" data-line="${it.line}" aria-label="Mark as done"></button><span>${mdInline(it.text)} <button type="button" class="tag" style="border:0;background:none;padding:0;font-size:13px" data-act="openNote" data-id="${esc(n.id)}">· ${esc(noteTitle(n))}</button></span></li>`).join('')}</ul></div>`;
  const pinned = notesSorted().filter(n => n.pinned).slice(0, 5);
  if (pinned.length) s += `<h3 class="sec">Pinned</h3><div class="list">${pinned.map(noteItem).join('')}</div>`;
  const cats = Store.list('category').filter(c => c.budget > 0), over = cats.filter(c => (st.byCat.get(c.id) || 0) > c.budget);
  if (over.length) s += `<div class="card" style="margin-top:14px"><p class="err" style="margin:0">Over budget: ${over.map(c => esc(c.name)).join(', ')}</p></div>`;
  const sys = Store.sys();
  s += `<p class="mute" style="font-size:13px;margin:18px 4px">Last sync ${esc(ago(sys.lastSync))} · <button type="button" class="tag" style="border:0;background:none;padding:0" data-act="sync">Sync now</button></p>`;
  return s;
}
function vNotes() {
  const nbs = ['All'].concat(Store.sys().notebooks || []);
  let list = notesSorted();
  if (S.nsort === 'az') list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || noteTitle(a).localeCompare(noteTitle(b)));
  else if (S.nsort === 'old') list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (a.created || 0) - (b.created || 0));
  if (S.nb !== 'All') list = list.filter(n => (n.nb || 'Daily') === S.nb);
  if (S.tag) list = list.filter(n => mdTags(n.body).includes(S.tag));
  const q = S.nq.trim().toLowerCase();
  if (q) list = list.filter(n => (noteTitle(n) + ' ' + n.body).toLowerCase().includes(q));
  const tagCount = new Map(); for (const n of Store.list('note')) for (const t of mdTags(n.body)) tagCount.set(t, (tagCount.get(t) || 0) + 1);
  const tags = [...tagCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
  let s = `<input class="search" id="nq" type="search" placeholder="Search notes" value="${esc(S.nq)}" autocomplete="off">`;
  s += `<div class="chips">${nbs.map(n => `<button type="button" class="chip ${S.nb === n ? 'on' : ''}" data-act="nb" data-nb="${esc(n)}">${esc(n)}</button>`).join('')}<button type="button" class="chip" data-act="newNb">+ Notebook</button><button type="button" class="chip" data-act="nsort">↕ ${({ az: 'A–Z', old: 'Oldest' })[S.nsort] || 'Recent'}</button></div>`;
  if (tags.length) s += `<div class="chips">${tags.map(([t, c]) => `<button type="button" class="chip ${S.tag === t ? 'on' : ''}" data-act="tagf" data-tag="${esc(t)}">#${esc(t)} <span class="mute">${c}</span></button>`).join('')}</div>`;
  s += list.length ? `<div class="list">${list.map(noteItem).join('')}</div>` : `<div class="empty">${q || S.tag || S.nb !== 'All' ? 'No notes match.' : 'No notes yet. Tap + to write one.'}</div>`;
  return s;
}

function vMaps() {
  const maps = Store.list('map').sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  if (!maps.length) return '<div class="empty">No mind maps yet.<br>Claude sends maps to this app, or tap + to build your own.</div>';
  return `<div class="list">${maps.map(m => {
    const nA = (m.areas || []).length, nF = (m.areas || []).reduce((s, a) => s + (a.k || []).length, 0), nN = Store.list('note').filter(n => noteLinks(n).some(l => l.m === m.id)).length;
    return `<button type="button" class="item mapthumb" data-act="openMap" data-id="${esc(m.id)}"><span class="ic"></span><span style="flex:1"><span class="t">${esc(m.title || 'Map')}</span><span class="meta" style="margin-top:4px"><span>${nA} areas · ${nF} facts</span>${nN ? `<span class="pill">${nN} notes</span>` : ''}${m.src === 'claude' ? '<span class="pill claude">from Claude</span>' : ''}${m.unread ? '<span class="pill new">new</span>' : ''}</span></span></button>`;
  }).join('')}</div>`;
}

function vCal() {
  const m = S.calMonth, first = dateObj(m + '-01'), lead = (first.getDay() + 6) % 7, dim = daysIn(m), t = today();
  const cf = S.calF || 'all', evDays = new Map(); for (let d = 1; d <= daysIn(m); d++) { const ds = m + '-' + pad(d), l = eventsOn(ds, cf); if (l.length) evDays.set(ds, l); }
  let s = `<div class="seg" role="tablist">${[['all', 'All'], ['personal', 'Personal'], ['business', 'Business']].map(([k, l]) => `<button type="button" class="${cf === k ? 'on' : ''}" data-act="calF" data-k="${k}">${l}</button>`).join('')}</div><div class="calhead"><button type="button" class="ib" data-act="calPrev" aria-label="Previous month"><svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg></button><b>${esc(fmtMonth(m))}</b><button type="button" class="ib" data-act="calNext" aria-label="Next month"><svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button></div><div class="calgrid">`;
  s += ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < lead; i++) s += '<span></span>';
  for (let d = 1; d <= dim; d++) {
    const ds = m + '-' + pad(d), dl = evDays.get(ds) || [], n = dl.length;
    s += `<button type="button" class="${ds === t ? 'today' : ''} ${ds === S.calSel ? 'sel' : ''}" data-act="calDay" data-d="${ds}" aria-label="${esc(fmtDay(ds, { weekday: 'long', month: 'long', day: 'numeric' }))}${n ? ', ' + n + ' events' : ''}"><span>${d}</span><span class="ev">${dl.slice(0, 3).map(e => `<i class="${calOf(e) === 'business' ? 'b' : ''}"></i>`).join('')}</span></button>`;
  }
  s += '</div>';
  const day = eventsOn(S.calSel, cf);
  s += `<h3 class="sec">${esc(fmtDay(S.calSel, { weekday: 'long', month: 'long', day: 'numeric' }))} <button type="button" data-act="newEvent" data-d="${S.calSel}" data-cal="${cf === 'business' ? 'business' : ''}">Add</button></h3>`;
  s += day.length ? `<div class="list">${day.map(e => evItem(e)).join('')}</div>` : '<div class="card mute">Nothing planned.</div>';
  const up = upcoming(30, cf).filter(e => e.date > S.calSel).slice(0, 8);
  if (up.length) s += `<h3 class="sec">Coming up</h3><div class="list">${up.map(e => evItem(e, true)).join('')}</div>`;
  return s;
}

function vMoney() {
  const tabs = [['overview', 'Overview'], ['tx', 'Activity'], ['accounts', 'Accounts'], ['budgets', 'Budgets'], ['recurring', 'Fixed']];
  let s = `<div class="seg" role="tablist">${tabs.map(([k, l]) => `<button type="button" class="${S.mtab === k ? 'on' : ''}" data-act="mtab" data-k="${k}">${l}</button>`).join('')}</div>`;
  const accts = accounts();
  const bal = balances(today());
  const acard = a => cardHTML(a, bal.get(a.id) || 0, true);
  if (S.mtab === 'overview') {
    let cash = 0; for (const v of bal.values()) cash += v;
    const ast = assetsTotal(), net = cash + ast, m = S.mmonth, st = monthStats(m);
    s += `<div class="card"><div class="stat"><div class="k">Net worth</div><div class="big num ${net < 0 ? 'neg' : ''}" data-count="${net}">${money(net)}</div><div class="mute num" style="font-size:13px;margin-top:4px">Cash ${money(cash)} · Assets ${money(ast)}</div></div></div>`;
    s += `<h3 class="sec">Accounts <button type="button" data-act="editAcct">Add</button></h3>`;
    s += `<div class="acards">${accts.map(acard).join('')}<button type="button" class="acard add" data-act="editAcct">+ Add card</button></div>`;
    const as = KINDS.asset.sort(Store.list('asset'));
    s += `<h3 class="sec">Assets <span><button type="button" data-act="kList" data-type="asset">All</button> <button type="button" data-act="newK" data-type="asset">Add</button></span></h3>` + (as.length ? `<div class="list">${as.slice(0, 4).map(kItem).join('')}</div>` : '<div class="card mute">Add property, watches, cars, art or investments to see your full net worth.</div>');
    const gs = goals();
    s += `<h3 class="sec">Savings goals <button type="button" data-act="editGoal">Add</button></h3>` + (gs.length ? gs.map(goalHTML).join('') : '<div class="card mute">Save toward something: a watch, a trip, a safety cushion.</div>');
    s += `<h3 class="sec"><span>${esc(fmtMonth(m))}</span><span><button type="button" data-act="mPrev" aria-label="Previous month">‹</button><button type="button" data-act="mNext" aria-label="Next month">›</button></span></h3>`;
    s += `<div class="card"><div class="grid2"><div class="stat"><div class="k">Income</div><div class="v num pos">${money(st.inc)}</div></div><div class="stat"><div class="k">Spending</div><div class="v num neg">${money(st.exp)}</div></div></div><div class="stat" style="margin-top:10px"><div class="k">Left over</div><div class="v num ${st.inc - st.exp < 0 ? 'neg' : 'pos'}">${money(st.inc - st.exp)}</div></div></div>`;
    const cats = Store.list('category').filter(c => c.kind !== 'income').map(c => ({ c, spent: st.byCat.get(c.id) || 0 })).filter(x => x.spent || x.c.budget).sort((a, b) => b.spent - a.spent);
    const unc = st.byCat.get('') || 0;
    s += `<h3 class="sec">Budgets & spending</h3>`;
    if (!cats.length && !unc) s += '<div class="card mute">No spending this month.</div>';
    else s += `<div class="card">${cats.map(({ c, spent }) => budgetRow(c, spent)).join('')}${unc ? budgetRow({ name: 'Uncategorized', color: '#55525f' }, unc) : ''}</div>`;
    const due = Store.list('recurring').filter(r => r.active !== false && (!r.last || r.last < curMonth()) && m === curMonth());
    if (due.length) s += `<h3 class="sec">Still due this month</h3><div class="list">${due.map(r => `<button type="button" class="item" data-act="editRec" data-id="${esc(r.id)}"><div class="t" style="justify-content:space-between"><span>${esc(r.name)}</span><span class="num ${r.kind === 'income' ? 'pos' : 'neg'}">${money(r.amount)}</span></div><div class="meta"><span>on day ${r.day || 1}</span><span>${esc(acctName(r.account))}</span></div></button>`).join('')}</div>`;
  } else if (S.mtab === 'tx') {
    const m = S.mmonth, tx = Store.list('txn').filter(t => t.date && t.date.slice(0, 7) === m).sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
    s += `<div class="calhead"><button type="button" class="ib" data-act="mPrev" aria-label="Previous month"><svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg></button><b>${esc(fmtMonth(m))}</b><button type="button" class="ib" data-act="mNext" aria-label="Next month"><svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button></div>`;
    if (!tx.length) s += '<div class="empty">No transactions this month. Tap + to add one.</div>';
    let lastD = '';
    for (const t of tx) {
      if (t.date !== lastD) { if (lastD) s += '</div>'; s += `<h3 class="sec">${esc(fmtDay(t.date))}</h3><div class="list">`; lastD = t.date; }
      const c = catOf(t.category), sign = t.kind === 'income' ? '+' : t.kind === 'expense' ? '−' : '';
      s += `<button type="button" class="item" data-act="editTxn" data-id="${esc(t.id)}"><div class="t" style="justify-content:space-between"><span style="display:flex;gap:8px;align-items:center"><span class="dot" style="background:${esc(t.kind === 'transfer' ? '#8f8c99' : c.color || '#55525f')}"></span>${esc(t.note || (t.kind === 'transfer' ? 'Transfer' : c.name))}</span><span class="num ${t.kind === 'income' ? 'pos' : t.kind === 'expense' ? 'neg' : ''}">${sign}${money(t.amount)}</span></div><div class="meta"><span>${t.kind === 'transfer' ? esc(acctName(t.account)) + ' → ' + esc(acctName(t.to)) : esc(c.name) + ' · ' + esc(acctName(t.account))}</span>${t.recurring ? '<span class="pill">fixed</span>' : ''}${t.unread ? '<span class="pill new">new</span>' : ''}</div></button>`;
    }
    if (lastD) s += '</div>';
  } else if (S.mtab === 'accounts') {
    s += accts.length ? `<div class="list">${accts.map(a => `<button type="button" class="item" data-act="editAcct" data-id="${esc(a.id)}"><div class="t" style="justify-content:space-between"><span style="display:flex;gap:8px;align-items:center"><span class="dot" style="background:${esc(a.color || '#2b5cff')}"></span>${esc(a.name)}</span><span class="num ${(bal.get(a.id) || 0) < 0 ? 'neg' : ''}">${money(bal.get(a.id) || 0)}</span></div><div class="meta"><span>${esc(a.kind || '')}</span></div></button>`).join('')}</div>` : '';
    s += `<button type="button" class="btn wide" style="margin-top:12px" data-act="editAcct">Add account or card</button><p class="mute" style="font-size:13px;margin:10px 4px">Move money between accounts with a transfer: + → Transfer.</p>`;
  } else if (S.mtab === 'budgets') {
    const st = monthStats(curMonth());
    const cats = Store.list('category').sort((a, b) => (a.kind || '').localeCompare(b.kind || '') || a.name.localeCompare(b.name));
    s += `<div class="list">${cats.map(c => `<button type="button" class="item" data-act="editCat" data-id="${esc(c.id)}"><div class="t" style="justify-content:space-between"><span style="display:flex;gap:8px;align-items:center"><span class="dot" style="background:${esc(c.color || '#55525f')}"></span>${esc(c.name)}</span><span class="mute num" style="font-weight:500">${c.kind === 'income' ? 'income' : c.budget ? money(st.byCat.get(c.id) || 0) + ' / ' + money(c.budget) : 'no budget'}</span></div></button>`).join('')}</div><button type="button" class="btn wide" style="margin-top:12px" data-act="editCat">Add category</button>`;
  } else {
    const rec = Store.list('recurring').sort((a, b) => (a.day || 1) - (b.day || 1));
    let mon = 0; for (const r of rec) if (r.active !== false) mon += r.kind === 'income' ? r.amount : -r.amount;
    s += `<div class="card"><div class="stat"><div class="k">Fixed per month (net)</div><div class="v num ${mon < 0 ? 'neg' : 'pos'}">${money(mon)}</div></div></div><div class="list" style="margin-top:10px">${rec.map(r => `<button type="button" class="item" data-act="editRec" data-id="${esc(r.id)}"><div class="t" style="justify-content:space-between"><span>${esc(r.name)}${r.active === false ? ' <span class="pill">paused</span>' : ''}</span><span class="num ${r.kind === 'income' ? 'pos' : 'neg'}">${money(r.amount)}</span></div><div class="meta"><span>every month on day ${r.day || 1}</span><span>${esc(acctName(r.account))}</span><span>${esc(catOf(r.category).name)}</span></div></button>`).join('')}</div><button type="button" class="btn wide" style="margin-top:12px" data-act="editRec">Add fixed cost or subscription</button><p class="mute" style="font-size:13px;margin:10px 4px">Fixed costs are booked automatically on their day each month.</p>`;
  }
  return s;
}
function budgetRow(c, spent) {
  const b = c.budget || 0, pct = b ? Math.min(100, spent / b * 100) : 0, cls = b && spent > b ? 'over' : b && spent > b * .8 ? 'warn' : '';
  return `<div style="margin:0 0 12px"><div style="display:flex;justify-content:space-between;gap:8px;font-size:15px"><span style="display:flex;gap:8px;align-items:center"><span class="dot" style="background:${esc(c.color || '#55525f')}"></span>${esc(c.name)}</span><span class="num">${money(spent)}${b ? ` <span class="mute">/ ${money(b)}</span>` : ''}</span></div>${b ? `<div class="bar ${cls}"><i style="width:${pct.toFixed(1)}%"></i></div>${spent > b ? `<div class="err" style="font-size:12px;min-height:0">${money(spent - b)} over</div>` : `<div class="mute" style="font-size:12px">${money(b - spent)} left</div>`}` : ''}</div>`;
}


// ---------- habits ----------
const habits = () => Store.list('habit').sort((a, b) => (a.order || 0) - (b.order || 0) || (a.created || 0) - (b.created || 0));
function streak(h) {
  const set = new Set(h.done || []); let d = dateObj(today()), n = 0;
  if (!set.has(ymd(d))) d = new Date(d.getTime() - 864e5);
  while (set.has(ymd(d)) && n < 3660) { n++; d = new Date(d.getTime() - 864e5); }
  return n;
}
const last7 = () => { const t0 = dateObj(today()).getTime(); return [...Array(7)].map((_, i) => ymd(new Date(t0 - (6 - i) * 864e5))); };
function habitsSheet() {
  const hs = habits();
  openSheet(head('Habits', '<button type="button" class="btn sm pri" data-act="editHabit">New</button>') +
    (hs.length ? `<div class="list">${hs.map(h => { const set = new Set(h.done || []); return `<button type="button" class="item" data-act="editHabit" data-id="${esc(h.id)}"><div class="t" style="justify-content:space-between"><span>${esc(h.emoji || '•')} ${esc(h.name)}</span><span class="mute" style="font-weight:500">🔥 ${streak(h)}</span></div><div class="week">${last7().map(d => `<i class="${set.has(d) ? 'on' : ''}"></i>`).join('')}</div></button>`; }).join('')}</div>` : '<div class="empty">No habits yet. Small daily wins: water, a walk, reading.</div>'));
}
const HABIT_IDEAS = [['💧', 'Drink water'], ['🏃', 'Workout'], ['📖', 'Read'], ['🧘', 'Meditate'], ['💊', 'Vitamins'], ['🚶', '10k steps'], ['🛏️', 'Bed by 11'], ['📵', 'No phone in bed']];
function habitEdit(id) {
  const h = id ? Store.get(id) : { type: 'habit', name: '', emoji: '✨', done: [] };
  openSheet(head(id ? 'Habit' : 'New habit', '<button type="button" class="btn sm pri" data-act="saveHabit">Save</button>') +
    (id ? '' : `<div class="tpls">${HABIT_IDEAS.map(([e, n]) => `<button type="button" class="chip" data-act="habitIdea" data-e="${e}" data-n="${esc(n)}">${e} ${esc(n)}</button>`).join('')}</div>`) +
    `<form data-form="habit"><input type="hidden" name="id" value="${esc(id || '')}"><div class="row"><label class="field" style="flex:0 0 84px"><span>Icon</span><input name="emoji" value="${esc(h.emoji || '')}" maxlength="4" style="text-align:center;font-size:22px"></label><label class="field"><span>Name</span><input name="name" value="${esc(h.name)}" required ${id ? '' : 'autofocus'}></label></div></form>` +
    (id ? `<p class="mute" style="font-size:14px">Current streak: <b>${streak(h)} days</b> · done ${(h.done || []).length} times in total.</p><button type="button" class="btn danger wide" data-act="delRec" data-id="${esc(id)}">Delete habit</button>` : ''));
}

// ---------- savings goals ----------
const goals = () => Store.list('goal').sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
function goalHTML(g) {
  const pct = g.target ? Math.min(100, (g.saved || 0) / g.target * 100) : 0, left = Math.max(0, (g.target || 0) - (g.saved || 0));
  let plan = '';
  if (g.date && left > 0) { const now = new Date(), d = dateObj(g.date), months = Math.max(1, (d.getFullYear() - now.getFullYear()) * 12 + d.getMonth() - now.getMonth()); plan = `${money(Math.ceil(left / months))} per month to reach it by ${esc(dateObj(g.date).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }))}`; }
  else if (!left && g.target) plan = 'Reached. Well done.';
  return `<button type="button" class="goal card" data-act="editGoal" data-id="${esc(g.id)}" style="margin-bottom:10px"><span class="gt"><b>${esc(g.emoji || '🎯')} ${esc(g.name)}</b><span class="amt">${money(g.saved || 0)} / ${money(g.target || 0)}</span></span><span class="bar" style="display:block"><i style="width:${pct.toFixed(1)}%"></i></span><span class="gs" style="display:block">${Math.round(pct)}%${plan ? ' · ' + plan : ''}</span></button>`;
}
function goalEdit(id) {
  const g = id ? Store.get(id) : { type: 'goal', name: '', emoji: '🎯', target: 0, saved: 0, date: '' };
  openSheet(head(id ? 'Goal' : 'New savings goal', '<button type="button" class="btn sm pri" data-act="saveGoal">Save</button>') +
    `<form data-form="goal"><input type="hidden" name="id" value="${esc(id || '')}"><div class="row"><label class="field" style="flex:0 0 84px"><span>Icon</span><input name="emoji" value="${esc(g.emoji || '')}" maxlength="4" style="text-align:center;font-size:22px"></label><label class="field"><span>Name</span><input name="name" value="${esc(g.name)}" placeholder="e.g. Rolex, Porsche, Emergency fund" required ${id ? '' : 'autofocus'}></label></div>
    <div class="row"><label class="field"><span>Target (€)</span><input name="target" inputmode="decimal" value="${((g.target || 0) / 100).toFixed(2)}"></label><label class="field"><span>Saved so far (€)</span><input name="saved" inputmode="decimal" value="${((g.saved || 0) / 100).toFixed(2)}"></label></div>
    ${id ? '<label class="field"><span>Add to savings now (€) · optional</span><input name="add" inputmode="decimal" placeholder="0.00"></label>' : ''}
    <label class="field"><span>Reach by (optional)</span><input name="date" type="date" value="${esc(g.date || '')}"></label></form>` +
    (id ? `<button type="button" class="btn danger wide" data-act="delRec" data-id="${esc(id)}">Delete goal</button>` : ''));
}

// ---------- note templates ----------
const TEMPLATES = {
  journal: ['Journal', () => `## ${fmtDay(today(), { weekday: 'long', month: 'long', day: 'numeric' })}\n\n**Grateful for**\n- \n\n**Today's focus**\n- [ ] \n\n**Notes**\n\n#journal`],
  meeting: ['Meeting', () => `## Meeting · ${fmtDay(today())}\n\n**People:** \n\n**Agenda**\n- \n\n**Decisions**\n- \n\n**Action items**\n- [ ] \n\n#meeting`],
  shopping: ['Shopping', () => '- [ ] \n- [ ] \n- [ ] \n\n#shopping'],
  packing: ['Packing', () => '**Essentials**\n- [ ] Passport\n- [ ] Wallet & cards\n- [ ] Phone charger\n- [ ] Keys\n\n**Clothes**\n- [ ] \n\n**Toiletries**\n- [ ] \n\n#travel'],
  workout: ['Workout', () => `## Workout · ${fmtDay(today())}\n\n- [ ] Warm-up\n- [ ] \n- [ ] \n- [ ] Stretch\n\n#fitness`],
  weekly: ['Week plan', () => '## This week\n\n**Top 3**\n- [ ] \n- [ ] \n- [ ] \n\n**Mon**\n- \n**Tue**\n- \n**Wed**\n- \n**Thu**\n- \n**Fri**\n- \n\n#plan']
};

// ---------- premium cards ----------
const MOTIFS = [['color', 'Color'], ['black', 'Black'], ['obsidian', 'Obsidian'], ['metal', 'Titanium'], ['gold', 'Gold'], ['carbon', 'Carbon'], ['marble', 'Marble'], ['holo', 'Holo']];
const NFC = '<svg class="nfc" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 8a6 6 0 0 1 0 8M12 5.5a10 10 0 0 1 0 13M15.5 3a14 14 0 0 1 0 18"/></svg>';
const motifStyle = (m, c) => m === 'color' ? ` style="background:linear-gradient(135deg,${esc(c || '#2b5cff')},${esc(c || '#2b5cff')}99 55%,#0c0c10)"` : '';
function cardHTML(a, bal, act) {
  const m = MOTIFS.some(x => x[0] === a.motif) ? a.motif : 'color';
  return `<button type="button" class="acard m-${m}" ${act ? `data-act="editAcct" data-id="${esc(a.id)}"` : 'tabindex="-1" aria-hidden="true"'}${motifStyle(m, a.color)}><span class="top"><span class="k">${esc(a.kind || 'account')}</span>${NFC}</span><span class="chipic"></span><span class="bot"><span class="n">${esc(a.name || 'Account')}</span><span class="b num"${act && bal ? ` data-count="${bal}"` : ''}>${bal == null ? '' : money(bal)}</span></span></button>`;
}
function updateCardPrev() {
  const f = $('#sheetBody form[data-form="acct"]'), box = $('#cardPrev'); if (!f || !box) return;
  const fd = new FormData(f), id = fd.get('id');
  box.innerHTML = cardHTML({ name: fd.get('name'), kind: fd.get('kind'), color: fd.get('color'), motif: fd.get('motif') }, id ? (balances(today()).get(id) || 0) : null, false);
}
// tilt a card under the finger or pointer
document.addEventListener('pointermove', e => {
  const c = e.target.closest && e.target.closest('.acards .acard:not(.add)'); if (!c || !Look.motion()) return;
  const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
  c.style.transform = `rotateY(${(x * 10).toFixed(2)}deg) rotateX(${(-y * 8).toFixed(2)}deg)`;
});
['pointerleave', 'pointerout', 'pointercancel'].forEach(ev => document.addEventListener(ev, e => { const c = e.target.closest && e.target.closest('.acard'); if (c) c.style.transform = ''; }, true));

// ---------- view transitions ----------
let animT = 0;
function animateView() {
  view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter');
  countUp(view, money);
  clearTimeout(animT); animT = setTimeout(() => view.classList.remove('enter'), 1000);
}

// ---------- notes ----------
function noteView(id) {
  const n = Store.get(id); if (!n) return closeSheet();
  markRead(n);
  const links = noteLinks(n);
  openSheet(head(noteTitle(n), `<button type="button" class="ib" data-act="pinNote" data-id="${esc(n.id)}" aria-label="${n.pinned ? 'Unpin' : 'Pin'}">${n.pinned ? '📌' : '<svg viewBox="0 0 24 24"><path d="M9 4h6l-1 6 4 4H6l4-4zM12 14v7"/></svg>'}</button><button type="button" class="btn sm pri" data-act="editNote" data-id="${esc(n.id)}">Edit</button>`) +
    `<div class="meta" style="display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px"><span class="pill">${esc(n.nb || 'Daily')}</span>${n.src === 'claude' ? '<span class="pill claude">from Claude</span>' : ''}<span class="pill">edited ${esc(ago(n.updated))}</span><span class="pill">${(String(n.body || '').match(/\S+/g) || []).length} words</span></div>` +
    `<article class="md" data-note="${esc(n.id)}">${md(n.body) || '<p class="mute">Empty note.</p>'}</article>` +
    `<h3 class="sec">Mind map links <button type="button" data-act="linkNote" data-id="${esc(n.id)}">Link</button></h3>` +
    (links.length ? `<div class="chips" style="flex-wrap:wrap">${links.map((l, i) => { const m = Store.get(l.m); return `<button type="button" class="chip" data-act="openLink" data-id="${esc(n.id)}" data-i="${i}">🧠 ${esc((m && m.title) || 'Map')} › ${esc(l.a)}${l.k ? ' › ' + esc(l.k) : ''}</button>`; }).join('')}</div>` : '<p class="mute" style="font-size:14px;margin:0 4px">Not linked to a map yet.</p>') +
    `<div style="display:flex;gap:8px;margin-top:24px;flex-wrap:wrap"><button type="button" class="btn" data-act="copyNote" data-id="${esc(n.id)}">Copy text</button><button type="button" class="btn" data-act="dupNote" data-id="${esc(n.id)}">Duplicate</button><button type="button" class="btn danger" data-act="delNote" data-id="${esc(n.id)}">Delete</button></div>`, true);
}
function noteEdit(id, preset) {
  const n = id ? Store.get(id) : Object.assign({ type: 'note', title: '', body: '', nb: S.nb !== 'All' ? S.nb : 'Daily', links: [] }, preset || {});
  const nbs = Store.sys().notebooks || ['Daily'];
  if (n.nb && !nbs.includes(n.nb)) nbs.push(n.nb);
  openSheet(head(id ? 'Edit note' : 'New note', `<button type="button" class="btn sm pri" data-act="saveNote">Save</button>`) +
    (id ? '' : `<div class="tpls">${Object.entries(TEMPLATES).map(([k, [l]]) => `<button type="button" class="chip" data-act="tpl" data-k="${k}">${esc(l)}</button>`).join('')}</div>`) +
    `<form data-form="note"><input type="hidden" name="id" value="${esc(n.id || '')}"><input type="hidden" name="links" value="${esc(JSON.stringify(n.links || []))}">
     <label class="field"><span>Title</span><input name="title" value="${esc(n.title || '')}" placeholder="Optional" ${id ? '' : 'autofocus'}></label>
     <label class="field"><span>Notebook</span><select name="nb">${nbs.map(x => `<option ${x === n.nb ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
     <div class="toolbar" aria-label="Formatting"><button type="button" data-ins="- [ ] ">☑ Task</button><button type="button" data-ins="- ">• List</button><button type="button" data-ins="## ">H</button><button type="button" data-ins="**|**">B</button><button type="button" data-ins="\`|\`">code</button><button type="button" data-ins="\`\`\`sh\n|\n\`\`\`">block</button><button type="button" data-ins="#">#tag</button></div>
     <label class="field"><span>Text · Markdown: - [ ] task, \`\`\` code, #tag</span><textarea name="body" spellcheck="true">${esc(n.body || '')}</textarea></label></form>`, true);
}
function insertAt(ta, snippet) {
  const [a, b] = snippet.split('|'); const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
  const lineStart = /^(- |## |- \[ \] )$/.test(snippet) && s > 0 && v[s - 1] !== '\n' ? '\n' : '';
  const sel = v.slice(s, e);
  ta.value = v.slice(0, s) + lineStart + a + sel + (b || '') + v.slice(e);
  const pos = s + lineStart.length + a.length + sel.length; ta.focus(); ta.setSelectionRange(pos, pos);
}
async function saveNoteForm() {
  const f = $('#sheetBody form[data-form="note"]'); if (!f) return;
  const fd = new FormData(f), id = fd.get('id');
  const n = id ? Store.get(id) : { type: 'note' };
  n.title = String(fd.get('title') || '').trim(); n.body = String(fd.get('body') || ''); n.nb = String(fd.get('nb') || 'Daily');
  try { n.links = JSON.parse(fd.get('links') || '[]'); } catch (e) { n.links = n.links || []; }
  if (!n.title && !n.body.trim()) { toast('Empty note not saved'); closeSheet(); return; }
  await Store.put(n); toast('Saved'); noteView(n.id); render();
}
function linkPicker(noteId) {
  const maps = Store.list('map');
  if (!maps.length) { toast('No maps yet'); return; }
  const m0 = maps[0];
  openSheet(head('Link to mind map') + `<form data-form="link"><input type="hidden" name="note" value="${esc(noteId)}">
   <label class="field"><span>Map</span><select name="m" data-act-change="linkMap">${maps.map(m => `<option value="${esc(m.id)}">${esc(m.title || 'Map')}</option>`).join('')}</select></label>
   <div id="linkRest">${linkRest(m0, 0)}</div>
   <button type="submit" class="btn pri wide">Add link</button></form>`);
}
function linkRest(m, ai) {
  const areas = m.areas || [], a = areas[ai] || areas[0] || { k: [] };
  return `<label class="field"><span>Area</span><select name="a" data-act-change="linkArea">${areas.map((x, i) => `<option value="${i}" ${i === ai ? 'selected' : ''}>${esc(x.t)}</option>`).join('')}</select></label>
   <label class="field"><span>Fact (optional)</span><select name="k"><option value="">— whole area —</option>${(a.k || []).map((k, i) => `<option value="${i}">${esc(k[0])}</option>`).join('')}</select></label>`;
}

// ---------- maps ----------
function mapToText(m) {
  let s = 'Title: ' + (m.title || '') + '\n'; if (m.root && m.root.n) s += 'About: ' + m.root.n + '\n';
  for (const a of m.areas || []) { s += '\n# ' + a.t + (a.c ? ' | ' + a.c : '') + (a.axon ? ' | open' : '') + (a.seq ? ' | steps' : '') + '\n'; if (a.n) s += a.n + '\n'; for (const k of a.k || []) s += '- ' + k[0] + (k[1] ? ': ' + k[1] : '') + '\n'; }
  return s;
}
function textToMap(txt, base) {
  const m = Object.assign({ type: 'map', root: {} }, base || {}); m.areas = []; m.root = Object.assign({}, m.root);
  let a = null;
  for (const raw of String(txt).replace(/\r/g, '').split('\n')) {
    const l = raw.trim(); if (!l) continue; let x;
    if ((x = l.match(/^title:\s*(.*)$/i)) && !a) { m.title = x[1].trim(); continue; }
    if ((x = l.match(/^about:\s*(.*)$/i)) && !a) { m.root.n = x[1].trim(); continue; }
    if ((x = l.match(/^#\s+(.*)$/))) {
      const parts = x[1].split('|').map(p => p.trim());
      a = { t: parts[0], c: '', n: '', k: [] };
      for (const p of parts.slice(1)) { if (/^#[0-9a-f]{6}$/i.test(p)) a.c = p; else if (/^open$/i.test(p)) a.axon = 1; else if (/^steps$/i.test(p)) a.seq = 1; }
      if (!a.c) a.c = PALETTE[m.areas.length % PALETTE.length];
      m.areas.push(a); continue;
    }
    if ((x = l.match(/^[-*]\s+(.*)$/)) && a) { const i = x[1].indexOf(': '); a.k.push(i > 0 ? [x[1].slice(0, i).trim(), x[1].slice(i + 2).trim()] : [x[1].trim(), '']); continue; }
    if (a) a.n = (a.n ? a.n + ' ' : '') + l; else m.root.n = (m.root.n ? m.root.n + ' ' : '') + l;
  }
  m.title = m.title || 'Untitled map'; m.root.t = m.title;
  return m;
}
function mapEdit(id) {
  const m = id ? Store.get(id) : null;
  const sample = 'Title: My map\nAbout: What this map is about.\n\n# First area | #4fc1c6\nOne sentence about this area.\n- A fact: what it says\n- Another fact: more detail\n\n# Second area\n- Something: details\n\n# Plans | open\n- Next step: what is still open\n';
  openSheet(head(id ? 'Edit map' : 'New map', `<button type="button" class="btn sm pri" data-act="saveMap">Save</button>`) +
    `<form data-form="map"><input type="hidden" name="id" value="${esc(id || '')}"><p class="mute" style="font-size:14px;margin:0 0 10px">One area per “# Name” line. Facts are “- Title: text”. Add “| #hexcolor”, “| steps” (numbered) or “| open” (glowing plans) after a name.</p>
    <label class="field"><span>Map text</span><textarea name="txt" spellcheck="false">${esc(m ? mapToText(m) : sample)}</textarea></label></form>` +
    (id ? `<button type="button" class="btn danger" data-act="delMap" data-id="${esc(id)}">Delete map</button>` : ''), true);
}
function openMap(id) {
  const m = Store.get(id); if (!m) return;
  markRead(m); closeMapView();
  const wrap = document.createElement('div'); wrap.className = 'mapwrap';
  wrap.innerHTML = `<div class="mv"></div><div class="mapbar"><button type="button" class="ib" data-act="closeMap" aria-label="Back"><svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg></button><h2>${esc(m.title || 'Map')}</h2><button type="button" class="btn sm" data-act="editMap" data-id="${esc(m.id)}">Edit</button></div><div class="mapcard" hidden></div>`;
  document.body.appendChild(wrap);
  const mv = MapView(wrap.querySelector('.mv'), m, {
    onPick: sel => { S.map.sel = sel; mapCard(); },
    badge: (a, k) => { const A = (m.areas || [])[a]; if (!A || !A.k[k]) return 0; return linkedNotes(m.id, A.t, A.k[k][0]).length; }
  });
  S.map = { id, mv, wrap, sel: null };
  mv.setPad(70, 0);
}
function closeMapView() { if (S.map) { S.map.mv.destroy(); S.map.wrap.remove(); S.map = null; Bg.kick(); } }
function mapCard() {
  const M = S.map; if (!M) return; const m = Store.get(M.id), card = M.wrap.querySelector('.mapcard'), sel = M.sel;
  if (!sel) { card.hidden = true; M.mv.setPad(70, 0); return; }
  const A = (m.areas || [])[sel.a]; if (!A) return;
  let h = `<button type="button" class="ib x" data-act="mapBack" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
  if (sel.k == null) {
    const T = A.seq ? 'ol' : 'ul';
    h += `<div class="path">${esc(m.title)}</div><h2><span class="dot" style="background:${esc(A.c || '#9fb0c4')};width:11px;height:11px;margin-right:8px"></span>${esc(A.t)}</h2>${A.n ? `<p>${esc(A.n)}</p>` : ''}
    <${T} class="list" style="list-style:none;padding:0;margin:0">${(A.k || []).map((k, i) => { const c = linkedNotes(m.id, A.t, k[0]).length; return `<li><button type="button" class="item" data-act="mapFact" data-a="${sel.a}" data-k="${i}"><div class="t" style="justify-content:space-between"><span>${A.seq ? (i + 1) + '. ' : ''}${esc(k[0])}</span>${c ? `<span class="pill">${c} notes</span>` : ''}</div>${k[1] ? `<div class="s">${esc(k[1])}</div>` : ''}</button></li>`; }).join('')}</${T}>`;
    const an = linkedNotes(m.id, A.t, null);
    if (an.length) h += `<h3 class="sec">Notes on this area</h3><div class="list">${an.map(noteItem).join('')}</div>`;
    h += `<button type="button" class="btn wide" style="margin-top:12px" data-act="mapNewNote">New note on ${esc(A.t)}</button>`;
  } else {
    const k = A.k[sel.k]; if (!k) return;
    const ln = linkedNotes(m.id, A.t, k[0]);
    h += `<div class="path">${esc(m.title)} › ${esc(A.t)}</div><h2>${esc(k[0])}</h2>${k[1] ? `<p class="fact">${esc(k[1])}</p>` : ''}
    <h3 class="sec">Your notes <span class="mute" style="text-transform:none">${ln.length}</span></h3>${ln.length ? `<div class="list">${ln.map(noteItem).join('')}</div>` : ''}
    <button type="button" class="btn wide" style="margin-top:10px" data-act="mapNewNote">New note here</button>
    <button type="button" class="btn wide" style="margin-top:8px" data-act="mapSel" data-a="${sel.a}">Back to ${esc(A.t)}</button>`;
  }
  card.innerHTML = h; card.hidden = false; card.scrollTop = 0;
  const wide = innerWidth >= 760; M.mv.setPad(70, wide ? 0 : card.offsetHeight + 10);
}

// ---------- events ----------
function eventEdit(id, date, cal) {
  const e = id ? Store.get(id) : { type: 'event', title: '', date: date || S.calSel || today(), start: '09:00', end: '10:00', allDay: false, loc: '', notes: '', alarm: 30, cal: cal || (S.calF === 'business' ? 'business' : 'personal') };
  if (id) markRead(e);
  const alarms = [[-1, 'None'], [0, 'At start'], [10, '10 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before'], [1440, '1 day before']];
  openSheet(head(id ? 'Appointment' : 'New appointment', `<button type="button" class="btn sm pri" data-act="saveEvent">Save</button>`) +
    `<form data-form="event"><input type="hidden" name="id" value="${esc(id || '')}">
    <label class="field"><span>Title</span><input name="title" value="${esc(e.title)}" required ${id ? '' : 'autofocus'}></label>
    <div class="field"><span>Calendar</span><div class="seg" style="margin:0">${[['personal', 'Personal'], ['business', 'Business']].map(([k, l]) => `<button type="button" class="${calOf(e) === k ? 'on' : ''}" data-act="evCal" data-v="${k}">${l}</button>`).join('')}</div><input type="hidden" name="cal" value="${calOf(e)}"></div>
    <label class="field"><span>Date</span><input name="date" type="date" value="${esc(e.date)}" required></label>
    <label class="field" style="display:flex;gap:10px;align-items:center"><input name="allDay" type="checkbox" ${e.allDay ? 'checked' : ''} style="width:22px;height:22px;min-height:0"><span style="margin:0;font-size:15px;color:var(--ink)">All day</span></label>
    <div class="row"><label class="field"><span>Start</span><input name="start" type="time" value="${esc(e.start || '')}"></label><label class="field"><span>End</span><input name="end" type="time" value="${esc(e.end || '')}"></label></div>
    <div class="row"><label class="field"><span>Repeat</span><select name="repeat">${REPEATS.map(([v, l]) => `<option value="${v}" ${(e.repeat || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="field"><span>Until (optional)</span><input name="until" type="date" value="${esc(e.until || '')}"></label></div>
    <div class="field"><span>Color</span><div class="accents">${EVCOLORS.map(c => `<button type="button" class="${(e.color || '') === c ? 'on' : ''} ${c ? '' : 'def'}" data-act="evColor" data-v="${c}" style="${c ? 'background:' + c : ''}" aria-label="${c || 'Default'}"></button>`).join('')}</div><input type="hidden" name="color" value="${esc(e.color || '')}"></div>
    <label class="field"><span>Location</span><input name="loc" value="${esc(e.loc || '')}"></label>
    <label class="field"><span>Reminder (in iPhone Calendar)</span><select name="alarm">${alarms.map(([v, l]) => `<option value="${v}" ${+e.alarm === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="field"><span>Notes</span><textarea name="notes" style="min-height:90px;font-family:inherit">${esc(e.notes || '')}</textarea></label></form>
    ${id ? `<button type="button" class="btn wide" data-act="ics" data-id="${esc(id)}">Add to iPhone Calendar</button><button type="button" class="btn danger wide" style="margin-top:8px" data-act="delEvent" data-id="${esc(id)}">Delete</button>` : '<p class="mute" style="font-size:13px">After saving you can add it to the iPhone Calendar, which rings the reminder even offline.</p>'}`, true);
}
function icsEscape(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
function makeIcs(e) {
  const d = e.date.replace(/-/g, ''), stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cortex//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', 'UID:' + e.id + '@cortex', 'DTSTAMP:' + stamp];
  if (e.allDay || !e.start) { const nd = ymd(new Date(dateObj(e.date).getTime() + 864e5)).replace(/-/g, ''); L.push('DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + nd); }
  else { const st = e.start.replace(':', '') + '00'; let en = (e.end || e.start).replace(':', '') + '00'; if (en <= st) en = st; L.push('DTSTART:' + d + 'T' + st, 'DTEND:' + d + 'T' + en); }
  if (e.repeat) L.push('RRULE:FREQ=' + e.repeat.toUpperCase() + (e.until ? ';UNTIL=' + e.until.replace(/-/g, '') + 'T235959' : ''));
  L.push('SUMMARY:' + icsEscape(e.title));
  if (e.loc) L.push('LOCATION:' + icsEscape(e.loc));
  if (e.notes) L.push('DESCRIPTION:' + icsEscape(e.notes));
  if (+e.alarm >= 0) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape(e.title), 'TRIGGER:-PT' + (+e.alarm) + 'M', 'END:VALARM');
  L.push('END:VEVENT', 'END:VCALENDAR');
  return L.join('\r\n') + '\r\n';
}
async function shareIcs(e) {
  const text = makeIcs(e), name = (e.title || 'event').replace(/[^\w-]+/g, '_').slice(0, 40) + '.ics';
  try {
    const file = new File([text], name, { type: 'text/calendar' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
  } catch (err) { if (err && err.name === 'AbortError') return; }
  download(name, text, 'text/calendar');
}

// ---------- money forms ----------
const acctOpts = sel => accounts().map(a => `<option value="${esc(a.id)}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
const catOpts = (sel, kind) => '<option value="">Uncategorized</option>' + Store.list('category').filter(c => !kind || (kind === 'income' ? c.kind === 'income' : c.kind !== 'income')).sort((a, b) => a.name.localeCompare(b.name)).map(c => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
function txnEdit(id, kind, draft) {
  if (!Store.list('account').length) { toast('Add an account first'); S.tab = 'money'; S.mtab = 'accounts'; render(); return acctEdit(); }
  const base = id ? Store.get(id) : { type: 'txn', kind: 'expense', amount: 0, date: today(), account: (accounts()[0] || {}).id, category: '', note: '' };
  if (id && !draft) markRead(base);
  const t = Object.assign({}, base, draft || {}, kind ? { kind } : {});
  const k = t.kind;
  openSheet(head(id ? 'Transaction' : 'New transaction', `<button type="button" class="btn sm pri" data-act="saveTxn">Save</button>`) +
    `<div class="seg">${[['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer']].map(([v, l]) => `<button type="button" class="${k === v ? 'on' : ''}" data-act="txnKind" data-k="${v}" data-id="${esc(id || '')}">${l}</button>`).join('')}</div>
    <form data-form="txn"><input type="hidden" name="id" value="${esc(id || '')}"><input type="hidden" name="kind" value="${k}">
    <label class="field"><span>Amount (€)</span><input name="amount" inputmode="decimal" value="${t.amount ? (t.amount / 100).toFixed(2) : ''}" placeholder="0.00" required autofocus></label>
    <label class="field"><span>${k === 'transfer' ? 'What' : 'Description'}</span><input name="note" value="${esc(t.note || '')}" placeholder="${k === 'income' ? 'Salary' : k === 'transfer' ? 'To savings' : 'Groceries at …'}"></label>
    <div class="row"><label class="field"><span>Date</span><input name="date" type="date" value="${esc(t.date)}" required></label><label class="field"><span>${k === 'transfer' ? 'From' : 'Account'}</span><select name="account">${acctOpts(t.account)}</select></label></div>
    ${k === 'transfer' ? `<label class="field"><span>To</span><select name="to">${acctOpts(t.to)}</select></label>` : `<label class="field"><span>Category</span><select name="category">${catOpts(t.category, k)}</select></label>`}
    </form>${id ? `<button type="button" class="btn danger wide" data-act="delRec" data-id="${esc(id)}">Delete</button>` : ''}`, true);
}
function acctEdit(id) {
  const a = id ? Store.get(id) : { type: 'account', name: '', kind: 'checking', opening: 0, color: '#2b5cff' };
  const kinds = ['checking', 'savings', 'cash', 'credit card', 'debit card', 'investment', 'other'];
  const cols = ['#2b5cff', '#0f9d8a', '#e0294a', '#9b5cff', '#ff7a59', '#3a3a48', '#c9a227', '#4fc1c6'];
  const mo = a.motif || 'color';
  openSheet(head(id ? 'Account' : 'New account', `<button type="button" class="btn sm pri" data-act="saveAcct">Save</button>`) +
    `<div class="cardprev" id="cardPrev"></div><form data-form="acct"><input type="hidden" name="id" value="${esc(id || '')}"><input type="hidden" name="motif" value="${esc(mo)}">
    <div class="field"><span>Card design</span><div class="motifs">${MOTIFS.map(([k, l]) => `<button type="button" class="acard m-${k} ${k === mo ? 'on' : ''}" data-act="pickMotif" data-m="${k}"${motifStyle(k, a.color)}><span>${l}</span></button>`).join('')}</div></div>
    <label class="field"><span>Name</span><input name="name" value="${esc(a.name)}" placeholder="e.g. Checking, Visa, Wallet" required autofocus></label>
    <label class="field"><span>Type</span><select name="kind">${kinds.map(k => `<option ${k === a.kind ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
    <label class="field"><span>Starting balance (€) · negative for credit card debt</span><input name="opening" inputmode="decimal" value="${((a.opening || 0) / 100).toFixed(2)}"></label>
    <label class="field"><span>Card color · for the Color design</span><select name="color">${cols.map(c => `<option value="${c}" ${c === a.color ? 'selected' : ''} style="background:${c}">${c}</option>`).join('')}</select></label></form>
    ${id ? `<p class="mute" style="font-size:13px">To correct the balance, change the starting balance or add a transaction.</p><button type="button" class="btn danger wide" data-act="delRec" data-id="${esc(id)}">Delete account</button>` : ''}`);
  updateCardPrev();
}
function catEdit(id) {
  const c = id ? Store.get(id) : { type: 'category', name: '', kind: 'expense', budget: 0, color: PALETTE[Store.list('category').length % PALETTE.length] };
  openSheet(head(id ? 'Category' : 'New category', `<button type="button" class="btn sm pri" data-act="saveCat">Save</button>`) +
    `<form data-form="cat"><input type="hidden" name="id" value="${esc(id || '')}">
    <label class="field"><span>Name</span><input name="name" value="${esc(c.name)}" required autofocus></label>
    <label class="field"><span>Kind</span><select name="kind"><option value="expense" ${c.kind !== 'income' ? 'selected' : ''}>Expense</option><option value="income" ${c.kind === 'income' ? 'selected' : ''}>Income</option></select></label>
    <label class="field"><span>Monthly budget (€) · 0 for none</span><input name="budget" inputmode="decimal" value="${((c.budget || 0) / 100).toFixed(2)}"></label>
    <label class="field"><span>Color</span><select name="color">${PALETTE.map(x => `<option value="${x}" ${x === c.color ? 'selected' : ''}>${x}</option>`).join('')}</select></label></form>
    ${id ? `<button type="button" class="btn danger wide" data-act="delRec" data-id="${esc(id)}">Delete category</button>` : ''}`);
}
function recEdit(id) {
  if (!Store.list('account').length) { toast('Add an account first'); return acctEdit(); }
  const r = id ? Store.get(id) : { type: 'recurring', name: '', kind: 'expense', amount: 0, day: 1, account: (accounts()[0] || {}).id, category: '', active: true, start: curMonth() };
  openSheet(head(id ? 'Fixed cost' : 'New fixed cost', `<button type="button" class="btn sm pri" data-act="saveRecur">Save</button>`) +
    `<form data-form="recur"><input type="hidden" name="id" value="${esc(id || '')}">
    <label class="field"><span>Name</span><input name="name" value="${esc(r.name)}" placeholder="Rent, Phone, Netflix, Salary" required autofocus></label>
    <div class="row"><label class="field"><span>Amount (€)</span><input name="amount" inputmode="decimal" value="${r.amount ? (r.amount / 100).toFixed(2) : ''}" required></label><label class="field"><span>Day of month</span><input name="day" type="number" min="1" max="31" value="${r.day || 1}"></label></div>
    <div class="row"><label class="field"><span>Kind</span><select name="kind"><option value="expense" ${r.kind !== 'income' ? 'selected' : ''}>Expense</option><option value="income" ${r.kind === 'income' ? 'selected' : ''}>Income</option></select></label><label class="field"><span>Account</span><select name="account">${acctOpts(r.account)}</select></label></div>
    <label class="field"><span>Category</span><select name="category">${catOpts(r.category)}</select></label>
    <label class="field"><span>First month</span><input name="start" type="month" value="${esc(r.start || curMonth())}"></label>
    <label class="field" style="display:flex;gap:10px;align-items:center"><input name="active" type="checkbox" ${r.active !== false ? 'checked' : ''} style="width:22px;height:22px;min-height:0"><span style="margin:0;font-size:15px;color:var(--ink)">Active</span></label></form>
    ${id ? `<button type="button" class="btn danger wide" data-act="delRec" data-id="${esc(id)}">Delete fixed cost</button>` : ''}`);
}

// ---------- search ----------
function searchSheet() {
  openSheet(head('Search') + `<input class="search" id="gq" type="search" placeholder="Notes, appointments, money, maps…" autocomplete="off" autofocus><div id="gres"></div>`, true);
}
function runSearch(q) {
  q = q.trim().toLowerCase(); const out = $('#gres'); if (!out) return;
  if (q.length < 2) { out.innerHTML = ''; return; }
  const has = s => String(s || '').toLowerCase().includes(q);
  const notes = notesSorted().filter(n => has(noteTitle(n)) || has(n.body)).slice(0, 12);
  const evs = Store.list('event').filter(e => has(e.title) || has(e.loc) || has(e.notes)).sort(evSort).slice(0, 8);
  const tx = Store.list('txn').filter(t => has(t.note) || has(catOf(t.category).name)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const facts = [];
  for (const m of Store.list('map')) (m.areas || []).forEach((a, ai) => { if (has(a.t) || has(a.n)) facts.push({ m, ai, t: a.t, x: a.n || '' }); (a.k || []).forEach((k, ki) => { if (has(k[0]) || has(k[1])) facts.push({ m, ai, ki, t: k[0], x: k[1] }); }); });
  let s = '';
  if (notes.length) s += `<h3 class="sec">Notes</h3><div class="list">${notes.map(noteItem).join('')}</div>`;
  if (facts.length) s += `<h3 class="sec">Mind maps</h3><div class="list">${facts.slice(0, 10).map(f => `<button type="button" class="item" data-act="openFact" data-id="${esc(f.m.id)}" data-a="${f.ai}" data-k="${f.ki == null ? '' : f.ki}"><div class="t">🧠 ${esc(f.t)}</div><div class="s">${esc(f.m.title)} · ${esc(f.x)}</div></button>`).join('')}</div>`;
  if (evs.length) s += `<h3 class="sec">Appointments</h3><div class="list">${evs.map(e => evItem(e, true)).join('')}</div>`;
  if (tx.length) s += `<h3 class="sec">Money</h3><div class="list">${tx.map(t => `<button type="button" class="item" data-act="editTxn" data-id="${esc(t.id)}"><div class="t" style="justify-content:space-between"><span>${esc(t.note || catOf(t.category).name)}</span><span class="num">${money(t.amount)}</span></div><div class="meta"><span>${esc(fmtDay(t.date))}</span></div></button>`).join('')}</div>`;
  s += searchK(has);
  out.innerHTML = s || '<div class="empty">Nothing found.</div>';
}

// ---------- settings ----------
function settingsSheet() {
  const sys = Store.sys(), standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  openSheet(head('Settings') + `
  <h3 class="sec">Appearance</h3><div class="card">
   <div class="swatches">${Object.entries(THEMES).filter(([k, t]) => !t.term || k === 'term').map(([k, t]) => `<button type="button" class="swatch ${Look.s.theme === k || (t.term && Look.isTerm()) ? 'on' : ''}" data-act="setTheme" data-v="${k}"><span class="pv" style="display:block;background:radial-gradient(circle at 15% 10%,${t.glow[0]}aa,transparent 60%),radial-gradient(circle at 95% 90%,${t.glow[2]}aa,transparent 60%),${t.bg}"><i style="background:${t.acc}"></i><u style="background:${t.light ? '#1c1b19' : '#fff'}"></u></span><b>${esc(t.term ? 'Terminal' : t.name)}</b></button>`).join('')}</div>
   ${Look.isTerm() ? `<p class="setl">Terminal variant</p><div class="optrow">${Object.entries(THEMES).filter(([, t]) => t.term).map(([k, t]) => `<button type="button" class="chip ${Look.s.theme === k ? 'on' : ''}" data-act="termVar" data-v="${k}"><i class="cdot" style="background:${t.acc}"></i>${esc(t.short)}</button>`).join('')}</div>` : ''}
   <p class="mute" style="font-size:13px;margin:14px 0 8px">Background</p>
   <div class="chips" style="flex-wrap:wrap;margin:0;padding:0">${Object.entries(BACKGROUNDS).map(([k, l]) => `<button type="button" class="chip ${Look.s.bg === k ? 'on' : ''}" data-act="setBg" data-v="${k}">${esc(l)}</button>`).join('')}</div>
   <p class="setl">Accent color</p><div class="accents">${ACCENTS.map(([c, l]) => `<button type="button" class="${Look.s.accent === c ? 'on' : ''} ${c ? '' : 'def'}" data-act="look" data-k="accent" data-v="${c}" style="${c ? 'background:' + c : ''}" aria-label="${l}"></button>`).join('')}</div>
   <p class="setl">Font</p><div class="optrow">${[['system', 'SF Pro'], ['rounded', 'Rounded'], ['serif', 'New York']].map(([v, l]) => `<button type="button" class="chip ${Look.s.font === v ? 'on' : ''}" data-act="look" data-k="font" data-v="${v}">${l}</button>`).join('')}</div>
   <p class="setl">Text size</p><div class="optrow">${[['s', 'Small'], ['m', 'Standard'], ['l', 'Large']].map(([v, l]) => `<button type="button" class="chip ${Look.s.size === v ? 'on' : ''}" data-act="look" data-k="size" data-v="${v}">${l}</button>`).join('')}</div>
   <p class="setl">Open after unlock</p><div class="optrow">${Object.entries(TITLES).map(([v, l]) => `<button type="button" class="chip ${(Look.s.start || 'home') === v ? 'on' : ''}" data-act="look" data-k="start" data-v="${v}">${l}</button>`).join('')}</div>
   <p class="setl">Tabs</p><div class="optrow">${Object.entries(TITLES).filter(([v]) => v !== 'home').map(([v, l]) => `<button type="button" class="chip ${(Look.s.hide || []).includes(v) ? '' : 'on'}" data-act="tabTog" data-v="${v}">${l}</button>`).join('')}</div>
   <div class="toggle" style="margin-top:14px"><span>Hide amounts<br><span class="mute" style="font-size:13px">Blurs every balance. The eye at the top switches it too.</span></span><button type="button" data-act="lookT" data-k="privacy" aria-pressed="${!!Look.s.privacy}" aria-label="Hide amounts"></button></div>
   <div class="toggle" style="margin-top:4px"><span>Animations<br><span class="mute" style="font-size:13px">Off saves battery. iOS “Reduce Motion” always wins.</span></span><button type="button" data-act="setMotion" aria-pressed="${Look.s.motion}" aria-label="Animations"></button></div></div>
  <h3 class="sec">Work</h3><div class="card"><button type="button" class="btn wide" data-act="openK" data-id="biz">Business details for invoices</button></div>
  <h3 class="sec">Notes from Claude</h3><div class="card">
   <p style="margin:0 0 8px">Last sync: <b>${esc(ago(sys.lastSync))}</b></p>
   <button type="button" class="btn wide" data-act="sync">Sync now</button>
   <p class="mute" style="font-size:13px;margin:12px 0 6px">Pairing code. Send it to Claude once. It is a public key: it can only lock notes <i>for</i> this phone, never read anything.</p>
   <textarea readonly id="pairCode" style="width:100%;min-height:74px;border-radius:12px;border:1px solid var(--line);background:var(--bg2);padding:10px;font:13px ui-monospace,Menlo,monospace">${esc(Vault.pairCode())}</textarea>
   <button type="button" class="btn wide" style="margin-top:8px" data-act="copyPair">Copy pairing code</button></div>
  <h3 class="sec">Security</h3><div class="card">
   <div id="bioBox" style="margin:0 0 14px"></div>
   <div id="wipeBox" style="margin:0 0 14px;padding-top:14px;border-top:1px solid var(--line)"></div>
   <label class="field"><span>Auto-lock after</span><select id="lockMin">${[1, 2, 5, 15, 30, 60].map(v => `<option value="${v}" ${v === (sys.lockMin || 5) ? 'selected' : ''}>${v} min</option>`).join('')}</select></label>
   <form data-form="pass"><label class="field"><span>Current password</span><input name="old" type="password" autocomplete="current-password" required></label><label class="field"><span>New password</span><input name="n1" type="password" autocomplete="new-password" required></label><label class="field"><span>Repeat new password</span><input name="n2" type="password" autocomplete="new-password" required></label><button type="submit" class="btn wide">Change password</button></form></div>
  <h3 class="sec">Notebooks</h3><div class="card"><label class="field"><span>Comma separated</span><input id="nbList" value="${esc((sys.notebooks || []).join(', '))}"></label><button type="button" class="btn wide" data-act="saveNbs">Save notebooks</button></div>
  <h3 class="sec">Backup</h3><div class="card"><p class="mute" style="font-size:13px;margin:0 0 8px">The backup file stays encrypted with your password. Save it in Files or iCloud Drive.</p>
   <button type="button" class="btn wide" data-act="exportBk">Export encrypted backup</button>
   <label class="btn wide" style="margin-top:8px">Import backup<input type="file" id="importBk" accept=".json,application/json" hidden></label></div>
  <h3 class="sec">App</h3><div class="card"><p style="margin:0 0 8px">Version ${APP_VERSION} · ${standalone ? 'installed' : 'running in browser'} · ${navigator.onLine ? 'online' : 'offline'} · offline cache ${navigator.serviceWorker && navigator.serviceWorker.controller ? 'active' : 'not active'}</p>
   <p class="mute" style="font:12px ui-monospace,Menlo,monospace;margin:0 0 10px">${esc(S.diag ? diagText(S.diag) : '')}</p>
   <button type="button" class="btn wide" data-act="checkUpdate">Check for update</button>
   ${standalone ? '' : '<p class="mute" style="font-size:13px;margin:10px 0 0">Install: Safari → Share → Add to Home Screen. Data in the browser and in the installed app are separate.</p>'}</div>
  <h3 class="sec">Danger zone</h3><div class="card"><button type="button" class="btn danger wide" data-act="erase">Erase all data on this device</button></div>`, true);
  bioBox(); wipeBox();
}
async function wipeBox(msg) {
  const box = $('#wipeBox'); if (!box) return;
  const on = await Wipe.enabled(), note = msg ? `<p class="err" style="margin:8px 0 0">${esc(msg)}</p>` : '';
  box.innerHTML = on
    ? `<div class="toggle"><span><b>Wipe code</b><br><span class="mute" style="font-size:13px">On. Typing it on the lock screen erases everything here at once.</span></span><button type="button" data-act="wipeOff" aria-pressed="true" aria-label="Remove wipe code"></button></div>${note}`
    : `<form data-form="wipe"><p style="margin:0"><b>Wipe code</b></p><p class="mute" style="font-size:13px;margin:4px 0 10px">A 6-digit code for emergencies. Typed into the password field on the lock screen, it instantly and silently erases all data on this device, and the app looks brand new. Exported backups are not touched. Must differ from your password.</p><div class="row"><label class="field"><span>6-digit code</span><input name="c1" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required></label><label class="field"><span>Repeat</span><input name="c2" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required></label></div><button type="submit" class="btn wide">Set wipe code</button></form>${note}`;
}
async function bioBox(stage, msg) {
  const box = $('#bioBox'); if (!box) return;
  const note = msg ? `<p class="err" style="margin:8px 0 0">${esc(msg)}</p>` : '';
  if (!Bio.supported()) { box.innerHTML = '<p style="margin:0"><b>Face ID</b></p><p class="mute" style="font-size:13px;margin:4px 0 0">Not available: this browser offers no passkeys.</p>'; return; }
  if (!stage && await Bio.enabled()) stage = 'on';
  if (stage === 'on') box.innerHTML = `<div class="toggle"><span><b>Face ID</b><br><span class="mute" style="font-size:13px">On. Face ID opens the vault; your password still works.</span></span><button type="button" data-act="bioOff" aria-pressed="true" aria-label="Turn off Face ID"></button></div>${note}`;
  else if (stage === 'create') box.innerHTML = `<p style="margin:0 0 8px"><b>Face ID</b> · step 2 of 2</p><button type="button" class="btn pri wide bio" data-act="bioReg">Set up Face ID</button>${note}`;
  else if (stage === 'confirm') box.innerHTML = `<p style="margin:0 0 8px"><b>Face ID</b> · one more look</p><button type="button" class="btn pri wide bio" data-act="bioConf">Confirm with Face ID</button>${note}`;
  else box.innerHTML = `<form data-form="bio"><div class="toggle"><span><b>Face ID</b><br><span class="mute" style="font-size:13px">Unlock with your face instead of typing. Enter your password once to turn it on.</span></span></div><label class="field" style="margin-top:8px"><span>Password</span><input name="pw" type="password" autocomplete="current-password" required></label><button type="submit" class="btn wide">Continue</button></form>${note}`;
}

// ---------- actions ----------
const ACT = {
  tab: el => { S.tab = el.dataset.tab; closeSheet(); render(); window.scrollTo(0, 0); animateView(); },
  bioReg: async () => { try { const done = await Bio.register(); if (done) { bioBox('on'); toast('Face ID is on'); } else bioBox('confirm'); } catch (err) { Bio.drop(); bioBox(null, bioMsg(err)); } },
  bioConf: async () => { try { await Bio.confirm(); bioBox('on'); toast('Face ID is on'); } catch (err) { Bio.drop(); bioBox(null, bioMsg(err)); } },
  bioOff: async () => { if (!confirm('Turn off Face ID? You will unlock with your password.')) return; await Bio.disable(); bioBox(); toast('Face ID is off'); },
  look: el => { Look.set({ [el.dataset.k]: el.dataset.v }); el.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); if (el.dataset.k === 'size') render(); },
  lookT: el => { const k = el.dataset.k; Look.set({ [k]: !Look.s[k] }); el.setAttribute('aria-pressed', String(!!Look.s[k])); },
  privacy: () => { Look.set({ privacy: !Look.s.privacy }); toast(Look.s.privacy ? 'Amounts hidden' : 'Amounts visible'); },
  wipeOff: async () => { if (!confirm('Remove the wipe code?')) return; await Wipe.clear(); wipeBox(); toast('Wipe code removed'); },
  evColor: el => { const f = el.closest('form'); f.color.value = el.dataset.v; el.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); },
  habits: () => habitsSheet(),
  editHabit: el => habitEdit(el && el.dataset && el.dataset.id),
  habitIdea: el => { const f = $('#sheetBody form[data-form="habit"]'); f.emoji.value = el.dataset.e; f.name.value = el.dataset.n; },
  saveHabit: async () => { const f = $('#sheetBody form[data-form="habit"]'); if (!f.reportValidity()) return; const fd = new FormData(f), id = fd.get('id'), h = id ? Store.get(id) : { type: 'habit', done: [], order: habits().length }; Object.assign(h, { name: String(fd.get('name')).trim(), emoji: String(fd.get('emoji') || '').trim() }); await Store.put(h); closeSheet(); render(); toast('Saved'); },
  habitTog: async el => { const h = Store.get(el.dataset.id), td = today(), set = new Set(h.done || []); set.has(td) ? set.delete(td) : set.add(td); h.done = [...set].sort().slice(-800); await Store.put(h, true); render(); },
  editGoal: el => goalEdit(el && el.dataset && el.dataset.id),
  saveGoal: async () => {
    const f = $('#sheetBody form[data-form="goal"]'); if (!f.reportValidity()) return;
    const fd = new FormData(f), id = fd.get('id'), g = id ? Store.get(id) : { type: 'goal' };
    const tg = parseMoney(fd.get('target')), sv = parseMoney(fd.get('saved')), add = parseMoney(fd.get('add'));
    Object.assign(g, { name: String(fd.get('name')).trim(), emoji: String(fd.get('emoji') || '').trim(), target: isNaN(tg) ? 0 : tg, saved: (isNaN(sv) ? 0 : sv) + (isNaN(add) ? 0 : add), date: fd.get('date') || '' });
    await Store.put(g); closeSheet(); render(); toast('Saved');
  },
  tpl: el => { const f = $('#sheetBody form[data-form="note"]'), t = TEMPLATES[el.dataset.k]; if (!f || !t) return; if (f.body.value.trim() && !confirm('Replace the text with this template?')) return; if (!f.title.value) f.title.value = t[0] === 'Journal' || t[0] === 'Workout' || t[0] === 'Meeting' ? t[0] + ' · ' + fmtDay(today()) : t[0]; f.body.value = t[1](); f.body.focus(); },
  nsort: () => { S.nsort = ({ '': 'az', az: 'old', old: '' })[S.nsort || ''] ; render(); },
  copyNote: el => { const n = Store.get(el.dataset.id); copyText((n.title ? n.title + '\n\n' : '') + (n.body || '')); },
  dupNote: async el => { const n = Store.get(el.dataset.id), c = { type: 'note', title: (noteTitle(n) + ' (copy)').slice(0, 120), body: n.body || '', nb: n.nb, links: JSON.parse(JSON.stringify(n.links || [])) }; await Store.put(c); toast('Duplicated'); noteView(c.id); render(); },
  setTheme: el => { const was = Look.isTerm(); Look.set({ theme: el.dataset.v }); render(); if (was !== Look.isTerm()) settingsSheet(); else document.querySelectorAll('.swatch').forEach(b => b.classList.toggle('on', b === el)); },
  termVar: el => { Look.set({ theme: el.dataset.v }); el.parentNode.querySelectorAll('.chip').forEach(b => b.classList.toggle('on', b === el)); },
  tabTog: el => { const h = new Set(Look.s.hide || []), v = el.dataset.v; h.has(v) ? h.delete(v) : h.add(v); Look.set({ hide: [...h] }); el.classList.toggle('on', !h.has(v)); render(); },
  setBg: el => { Look.set({ bg: el.dataset.v }); el.parentNode.querySelectorAll('.chip').forEach(b => b.classList.toggle('on', b === el)); },
  setMotion: el => { Look.set({ motion: !Look.s.motion }); el.setAttribute('aria-pressed', String(Look.s.motion)); },
  pickMotif: el => { const f = $('#sheetBody form[data-form="acct"]'); f.motif.value = el.dataset.m; el.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); updateCardPrev(); },
  close: () => closeSheet(),
  lock: () => lockApp(),
  search: () => searchSheet(),
  settings: () => settingsSheet(),
  sync: async () => { const r = await syncInbox(); if (r.offline) toast('Offline'); else if (r.err) toast('Sync failed: ' + r.err); else toast(r.n ? r.n + ' new from Claude' : 'Up to date'); render(); if (sheetOpen() && $('#pairCode')) settingsSheet(); },
  copyPair: () => copyText(Vault.pairCode()),
  quickAdd: () => openSheet(head('Add') + `<div class="list"><button type="button" class="item" data-act="newNote"><div class="t">📝 Note</div></button><button type="button" class="item" data-act="newEvent"><div class="t">📅 Appointment</div></button><button type="button" class="item" data-act="newTxn"><div class="t">💶 Transaction</div></button><button type="button" class="item" data-act="newMap"><div class="t">🧠 Mind map</div></button><button type="button" class="item" data-act="workAdd"><div class="t">💼 Work: client, project, invoice</div></button><button type="button" class="item" data-act="newK" data-type="person"><div class="t">👤 Person or birthday</div></button><button type="button" class="item" data-act="newK" data-type="trip"><div class="t">✈️ Trip</div></button><button type="button" class="item" data-act="newK" data-type="doc"><div class="t">🪪 Document</div></button><button type="button" class="item" data-act="newK" data-type="asset"><div class="t">💎 Asset</div></button></div>`),
  readAll: async () => { for (const r of [...Store.recs.values()]) if (r.unread) { delete r.unread; await Store.put(r, true); } render(); },
  readOne: async el => { await markRead(Store.get(el.dataset.id)); render(); },
  // notes
  newNote: () => noteEdit(null),
  openNote: el => noteView(el.dataset.id),
  editNote: el => noteEdit(el.dataset.id),
  saveNote: () => saveNoteForm(),
  pinNote: async el => { const n = Store.get(el.dataset.id); n.pinned = !n.pinned; await Store.put(n, true); noteView(n.id); render(); },
  delNote: async el => { const n = Store.get(el.dataset.id); if (!confirm('Delete “' + noteTitle(n) + '”? This cannot be undone.')) return; await Store.del(n.id); closeSheet(); render(); if (S.map) mapCard(); toast('Deleted'); },
  nb: el => { S.nb = el.dataset.nb; render(); },
  tagf: el => { S.tag = S.tag === el.dataset.tag ? null : el.dataset.tag; render(); },
  newNb: async () => { const n = (prompt('New notebook name') || '').trim().slice(0, 30); if (!n) return; const sys = Store.sys(); sys.notebooks = [...new Set([...(sys.notebooks || []), n])]; await Store.put(sys); S.nb = n; render(); },
  linkNote: el => linkPicker(el.dataset.id),
  openLink: el => { const n = Store.get(el.dataset.id), l = noteLinks(n)[+el.dataset.i]; if (!l) return; const m = Store.get(l.m); if (!m) return toast('Map not found'); closeSheet(); openMap(m.id); const ai = (m.areas || []).findIndex(a => a.t === l.a); if (ai < 0) return; const ki = l.k ? (m.areas[ai].k || []).findIndex(k => k[0] === l.k) : -1; S.map.sel = ki >= 0 ? { a: ai, k: ki } : { a: ai }; S.map.mv.focus(S.map.sel); mapCard(); },
  // maps
  newMap: () => mapEdit(null),
  openMap: el => { closeSheet(); openMap(el.dataset.id); },
  closeMap: () => { closeMapView(); render(); },
  editMap: el => mapEdit(el.dataset.id),
  saveMap: async () => { const f = $('#sheetBody form[data-form="map"]'), fd = new FormData(f), id = fd.get('id'); const m = textToMap(fd.get('txt'), id ? Store.get(id) : null); if (!m.areas.length) return toast('Add at least one “# Area”'); await Store.put(m); closeSheet(); if (S.map && S.map.id === m.id) openMap(m.id); render(); toast('Map saved'); },
  delMap: async el => { const m = Store.get(el.dataset.id); if (!confirm('Delete map “' + (m.title || '') + '”? Notes stay.')) return; await Store.del(m.id); closeSheet(); closeMapView(); render(); },
  mapBack: () => { S.map.sel = null; S.map.mv.focus(null); mapCard(); },
  mapSel: el => { S.map.sel = { a: +el.dataset.a }; S.map.mv.focus(S.map.sel); mapCard(); },
  mapFact: el => { S.map.sel = { a: +el.dataset.a, k: +el.dataset.k }; S.map.mv.focus(S.map.sel); mapCard(); },
  mapNewNote: () => { const m = Store.get(S.map.id), sel = S.map.sel, A = m.areas[sel.a], k = sel.k != null ? A.k[sel.k] : null; noteEdit(null, { nb: 'System', title: k ? k[0] : A.t, links: [{ m: m.id, a: A.t, k: k ? k[0] : null }] }); },
  openFact: el => { closeSheet(); openMap(el.dataset.id); const a = +el.dataset.a, k = el.dataset.k === '' ? null : +el.dataset.k; S.map.sel = k == null ? { a } : { a, k }; S.map.mv.focus(S.map.sel); mapCard(); },
  // calendar
  calPrev: () => { S.calMonth = prevMonth(S.calMonth); render(); },
  calNext: () => { S.calMonth = nextMonth(S.calMonth); render(); },
  calDay: el => { S.calSel = el.dataset.d; render(); },
  newEvent: el => eventEdit(null, el && el.dataset && el.dataset.d, el && el.dataset && el.dataset.cal),
  evCal: el => { const f = el.closest('form'); f.cal.value = el.dataset.v; el.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); },
  calF: el => { S.calF = el.dataset.k; render(); },
  openEvent: el => eventEdit(el.dataset.id),
  saveEvent: async () => {
    const f = $('#sheetBody form[data-form="event"]'); if (!f.reportValidity()) return;
    const fd = new FormData(f), id = fd.get('id'), e = id ? Store.get(id) : { type: 'event' };
    Object.assign(e, { title: String(fd.get('title')).trim(), date: fd.get('date'), allDay: !!fd.get('allDay'), start: fd.get('start') || '', end: fd.get('end') || '', loc: String(fd.get('loc') || '').trim(), notes: String(fd.get('notes') || ''), alarm: +fd.get('alarm'), repeat: fd.get('repeat') || '', until: fd.get('until') || '', color: fd.get('color') || '', cal: fd.get('cal') === 'business' ? 'business' : 'personal' });
    await Store.put(e); S.calSel = e.date; S.calMonth = e.date.slice(0, 7); render(); eventEdit(e.id); toast('Saved');
  },
  delEvent: async el => { if (!confirm('Delete this appointment?')) return; await Store.del(el.dataset.id); closeSheet(); render(); },
  ics: el => shareIcs(Store.get(el.dataset.id)),
  // money
  mtab: el => { S.mtab = el.dataset.k; render(); },
  mPrev: () => { S.mmonth = prevMonth(S.mmonth); render(); },
  mNext: () => { S.mmonth = nextMonth(S.mmonth); render(); },
  newTxn: () => txnEdit(null),
  editTxn: el => txnEdit(el.dataset.id),
  txnKind: el => {
    // switch Expense/Income/Transfer while keeping what was typed
    const fd = new FormData($('#sheetBody form[data-form="txn"]')), amt = parseMoney(fd.get('amount'));
    txnEdit(el.dataset.id || null, el.dataset.k, { amount: amt > 0 ? amt : 0, note: fd.get('note') || '', date: fd.get('date') || today(), account: fd.get('account') });
  },
  saveTxn: async () => {
    const f = $('#sheetBody form[data-form="txn"]'), fd = new FormData(f), id = fd.get('id'), amt = parseMoney(fd.get('amount'));
    if (!(amt > 0)) return toast('Enter an amount');
    const t = id ? Store.get(id) : { type: 'txn' };
    Object.assign(t, { kind: fd.get('kind'), amount: amt, note: String(fd.get('note') || '').trim(), date: fd.get('date'), account: fd.get('account') });
    if (t.kind === 'transfer') { t.to = fd.get('to'); delete t.category; if (t.to === t.account) return toast('Pick two different accounts'); } else { t.category = fd.get('category') || ''; delete t.to; }
    await Store.put(t); closeSheet(); S.mmonth = t.date.slice(0, 7); render(); toast('Saved');
  },
  editAcct: el => acctEdit(el && el.dataset ? el.dataset.id : null),
  saveAcct: async () => { const f = $('#sheetBody form[data-form="acct"]'); if (!f.reportValidity()) return; const fd = new FormData(f), id = fd.get('id'), a = id ? Store.get(id) : { type: 'account', order: Store.list('account').length }; const op = parseMoney(fd.get('opening')); Object.assign(a, { name: String(fd.get('name')).trim(), kind: fd.get('kind'), opening: isNaN(op) ? 0 : op, color: fd.get('color'), motif: fd.get('motif') || 'color' }); await Store.put(a); closeSheet(); render(); },
  editCat: el => catEdit(el && el.dataset ? el.dataset.id : null),
  saveCat: async () => { const f = $('#sheetBody form[data-form="cat"]'); if (!f.reportValidity()) return; const fd = new FormData(f), id = fd.get('id'), c = id ? Store.get(id) : { type: 'category' }; const b = parseMoney(fd.get('budget')); Object.assign(c, { name: String(fd.get('name')).trim(), kind: fd.get('kind'), budget: isNaN(b) ? 0 : Math.max(0, b), color: fd.get('color') }); await Store.put(c); closeSheet(); render(); },
  editRec: el => recEdit(el && el.dataset ? el.dataset.id : null),
  saveRecur: async () => {
    const f = $('#sheetBody form[data-form="recur"]'); if (!f.reportValidity()) return;
    const fd = new FormData(f), id = fd.get('id'), amt = parseMoney(fd.get('amount')); if (!(amt > 0)) return toast('Enter an amount');
    const r = id ? Store.get(id) : { type: 'recurring' };
    const start = fd.get('start') || curMonth();
    if (r.start !== start) delete r.last;
    Object.assign(r, { name: String(fd.get('name')).trim(), amount: amt, day: Math.max(1, Math.min(31, +fd.get('day') || 1)), kind: fd.get('kind'), account: fd.get('account'), category: fd.get('category') || '', start, active: !!fd.get('active') });
    await Store.put(r); await runRecurring(); closeSheet(); render(); toast('Saved');
  },
  delRec: async el => {
    const r = Store.get(el.dataset.id); if (!r) return;
    if (r.type === 'account' && Store.list('txn').some(t => t.account === r.id || t.to === r.id)) return toast('This account still has transactions');
    if (!confirm('Delete this ' + ({ txn: 'transaction', account: 'account', category: 'category', recurring: 'fixed cost', habit: 'habit', goal: 'goal', invoice: 'invoice' }[r.type] || (KINDS[r.type] ? KINDS[r.type].one.toLowerCase() : 'item')) + '?')) return;
    await Store.del(r.id); afterK();
  },
  homeChk: async el => { const n = Store.get(el.dataset.id); n.body = mdToggle(n.body, +el.dataset.line); await Store.put(n); render(); },
  // settings
  saveNbs: async () => { const sys = Store.sys(); sys.notebooks = [...new Set(($('#nbList').value || '').split(',').map(s => s.trim()).filter(Boolean))]; if (!sys.notebooks.length) sys.notebooks = ['Daily']; await Store.put(sys); toast('Saved'); render(); },
  exportBk: async () => { download('cortex-backup-' + today() + '.json', await exportBackup(), 'application/json'); toast('Backup created'); },
  checkUpdate: async () => { if (!S.swReg) return plainUpdateCheck(true); try { await S.swReg.update(); toast(S.swReg.waiting || S.swReg.installing ? 'Update found' : 'You have the latest version'); } catch (e) { toast('Offline'); } },
  erase: async () => { if (prompt('This deletes every note, map, appointment and number on this device. Type ERASE to confirm.') !== 'ERASE') return; await eraseAll(); location.reload(); },
  applyUpdate: () => { if (S.swReg && S.swReg.waiting) S.swReg.waiting.postMessage('skip'); else hardReload(); }
};

document.addEventListener('click', e => {
  const ins = e.target.closest('[data-ins]');
  if (ins) { e.preventDefault(); const ta = $('#sheetBody textarea[name="body"]'); if (ta) insertAt(ta, ins.dataset.ins.replace(/\\n/g, '\n')); return; }
  const box = e.target.closest('.md .box[data-line]');
  if (box && !box.dataset.act) { const art = box.closest('[data-note]'), n = Store.get(art.dataset.note); n.body = mdToggle(n.body, +box.dataset.line); Store.put(n).then(() => { noteView(n.id); render(); }); return; }
  const cp = e.target.closest('.md .copy[data-copy]');
  if (cp) { const art = cp.closest('[data-note]'), n = Store.get(art.dataset.note); copyText(mdCodeBlocks(n.body)[+cp.dataset.copy] || ''); return; }
  const tag = e.target.closest('.md .tag[data-tag]');
  if (tag) { S.tab = 'notes'; S.tag = tag.dataset.tag.toLowerCase(); S.nb = 'All'; closeSheet(); closeMapView(); render(); return; }
  const t = e.target.closest('[data-tab]');
  if (t && t.closest('#tabs')) { closeMapView(); ACT.tab(t); return; }
  const a = e.target.closest('[data-act]');
  if (a && ACT[a.dataset.act]) { e.preventDefault(); ACT[a.dataset.act](a, e); }
});
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });
document.addEventListener('input', e => {
  if (e.target.id === 'nq') { S.nq = e.target.value; const pos = e.target.selectionStart; render(); const q = $('#nq'); q.focus(); q.setSelectionRange(pos, pos); }
  if (e.target.id === 'gq') runSearch(e.target.value);
  if (e.target.closest && e.target.closest('form[data-form="acct"]')) updateCardPrev();
});
document.addEventListener('change', async e => {
  const el = e.target;
  if (el.closest && el.closest('form[data-form="acct"]')) updateCardPrev();
  if (el.id === 'lockMin') { const sys = Store.sys(); sys.lockMin = +el.value; await Store.put(sys); toast('Saved'); }
  if (el.dataset && el.dataset.actChange === 'linkMap') { const m = Store.get(el.value); $('#linkRest').innerHTML = linkRest(m, 0); }
  if (el.dataset && el.dataset.actChange === 'linkArea') { const f = el.form, m = Store.get(f.m.value); $('#linkRest').innerHTML = linkRest(m, +el.value); }
  if (el.id === 'importBk' && el.files[0]) {
    const text = await el.files[0].text(); const pass = prompt('Password of this backup');
    if (!pass) return;
    try { await importBackup(text, pass); alert('Backup restored. The app will reload; unlock with the backup password.'); location.reload(); } catch (err) { toast(err.message); }
  }
});
document.addEventListener('submit', async e => {
  const f = e.target; if (!f.dataset || !f.dataset.form) return;
  e.preventDefault();
  if (f.dataset.form === 'link') {
    const fd = new FormData(f), n = Store.get(fd.get('note')), m = Store.get(fd.get('m')), A = m.areas[+fd.get('a')], ki = fd.get('k');
    n.links = noteLinks(n).concat([{ m: m.id, a: A.t, k: ki === '' ? null : A.k[+ki][0] }]);
    await Store.put(n); noteView(n.id); toast('Linked');
  } else if (f.dataset.form === 'pass') {
    const fd = new FormData(f);
    if (fd.get('n1') !== fd.get('n2')) return toast('New passwords differ');
    if (String(fd.get('n1')).length < 6) return toast('At least 6 characters');
    if (await Wipe.check(String(fd.get('n1')))) return toast('Must differ from your wipe code');
    try { await Vault.changePass(fd.get('old'), fd.get('n1')); f.reset(); toast('Password changed'); } catch (err) { toast('Current password is wrong'); }
  } else if (f.dataset.form === 'bio') {
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Checking…';
    try { await Bio.check(new FormData(f).get('pw')); bioBox('create'); } catch (err) { bioBox(null, bioMsg(err)); }
  } else if (f.dataset.form === 'wipe') {
    const fd = new FormData(f), c1 = String(fd.get('c1')), c2 = String(fd.get('c2'));
    if (!/^\d{6}$/.test(c1)) return wipeBox('Use exactly 6 digits.');
    if (c1 !== c2) return wipeBox('The codes differ.');
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Saving…';
    try { await Wipe.set(c1); wipeBox(); toast('Wipe code set'); } catch (err) { wipeBox(err.message === 'same' ? 'This is your password. Choose a different code.' : 'Could not save: ' + err.message); }
  } else if (f.dataset.form === 'note') saveNoteForm();
  else if (f.dataset.form === 'event') ACT.saveEvent();
  else if (f.dataset.form === 'k') kSave();
  else if (f.dataset.form === 'invoice') saveInv();
  else if (f.dataset.form === 'txn') ACT.saveTxn();
});

// ---------- lock / unlock ----------
let idleAt = Date.now(), hiddenAt = 0;
function lockApp() {
  closeMapView(); closeSheet(); Bio.drop(); Vault.lock(); Store.clear(); view.innerHTML = '';
  $('#app').hidden = true; showLock(false);
}
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => { idleAt = Date.now(); }, true));
setInterval(() => { if (Vault.dek && Date.now() - idleAt > (Store.sys().lockMin || 5) * 60000) lockApp(); }, 15000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else { if (Vault.dek && hiddenAt && Date.now() - hiddenAt > (Store.sys().lockMin || 5) * 60000) lockApp(); plainUpdateCheck(false); }
});
function tickClock() {
  if ($('#lock').hidden) return;
  const d = new Date();
  const parts = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).formatToParts(d);
  $('#lkTime').innerHTML = esc(parts.filter(x => x.type !== 'dayPeriod').map(x => x.value).join('').trim()) + (parts.some(x => x.type === 'dayPeriod') ? '<small>' + esc(parts.find(x => x.type === 'dayPeriod').value) + '</small>' : '');
  $('#lkDate').textContent = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}
setInterval(tickClock, 5000);
function showLock(first) {
  $('#lock').hidden = false; $('#lkClock').hidden = first; $('#lock').classList.toggle('min', !first); tickClock();
  $('#lockForm').hidden = false; $('#lockErr').textContent = ''; $('#pass').value = ''; $('#pass2').value = '';
  $('#pass2Wrap').hidden = !first;
  $('#passLabel').textContent = first ? 'Choose a password' : 'Password';
  $('#pass').autocomplete = first ? 'new-password' : 'current-password';
  $('#lockBtn').textContent = first ? 'Create encrypted vault' : 'Unlock';
  $('#bioBtn').hidden = $('#pwBtn').hidden = $('#bioErr').hidden = true;
  $('#pass').placeholder = first ? '' : 'Password';
  if (!first && Bio.supported()) Bio.enabled().then(on => { if (on) $('#bioBtn').hidden = false; }).catch(() => { });
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  $('#lockMsg').innerHTML = first
    ? 'Everything is encrypted on this device with this password. There is no reset: if you forget it, the data is gone.' + (standalone ? '' : '<br><br><b>Tip:</b> install first (Share → Add to Home Screen) and set up inside the installed app.')
    : 'Locked';
  setTimeout(() => $('#pass').focus(), 60);
}
$('#lockForm').addEventListener('submit', async e => {
  e.preventDefault();
  const p = $('#pass').value, first = !$('#pass2Wrap').hidden, btn = $('#lockBtn');
  $('#lockErr').textContent = '';
  if (first) {
    if (p.length < 6) { $('#lockErr').textContent = 'Use at least 6 characters. A passphrase of several words is best.'; return; }
    if (p !== $('#pass2').value) { $('#lockErr').textContent = 'The passwords differ.'; return; }
    if (/^\d+$/.test(p) && p.length < 10 && !confirm('A short number PIN can be guessed by someone who copies this phone’s data. Use it anyway?')) return;
  }
  btn.disabled = true; btn.textContent = first ? 'Creating…' : 'Unlocking…';
  try {
    if (!first && /^\d{6}$/.test(p) && await Wipe.check(p)) { await Wipe.run(); location.reload(); return; }
    if (first) { await Vault.create(p); await seed(); } else await Vault.unlock(p);
    $('#pass').value = ''; $('#pass2').value = '';
    await afterUnlock();
  } catch (err) {
    if (err.message === 'wrong' && !first) { const i = $('#pass'); i.value = ''; i.classList.remove('shake'); void i.offsetWidth; i.classList.add('shake'); $('#lockErr').textContent = 'Wrong password.'; }
    else $('#lockErr').textContent = err.message === 'wrong' ? 'Wrong password.' : 'Error: ' + err.message;
  } finally { btn.disabled = false; btn.textContent = first ? 'Create encrypted vault' : 'Unlock'; }
});
async function afterUnlock() {
  await Store.load(); await runRecurring();
  $('#lock').hidden = true; $('#app').hidden = false; idleAt = Date.now(); Bg.kick();
  S.tab = TITLES[Look.s.start] ? Look.s.start : 'home'; render(); animateView();
  syncInbox().then(r => { if (r && r.n) { toast(r.n + ' new from Claude'); render(); } }).catch(() => { });
}
function bioMsg(err) {
  const n = err && (err.name || ''), m = err && err.message;
  if (m === 'wrong') return 'Wrong password.';
  if (m === 'noprf') return 'This iPhone cannot use Face ID keys for websites here. It needs iOS 18 or later; Lockdown Mode may also block it. Your password still works.';
  if (m === 'expired') return 'Took too long. Start again.';
  if (m === 'biofail') return 'Face ID key no longer matches. Use your password, then set up Face ID again.';
  if (n === 'NotAllowedError') return 'Cancelled.';
  if (n === 'InvalidStateError') return 'A Face ID key already exists for this app. Remove “Cortex” in Settings → Passwords, then try again.';
  if (n === 'SecurityError') return 'Face ID is not allowed on this address.';
  return 'Face ID failed: ' + (m || n || 'unknown error');
}
$('#bioBtn').addEventListener('click', async () => {
  const b = $('#bioBtn'); b.disabled = true; $('#bioErr').hidden = true;
  try { await Bio.unlock(); await afterUnlock(); }
  catch (err) { $('#bioErr').textContent = bioMsg(err); $('#bioErr').hidden = false; if (err && err.message === 'biofail') ACT_pw(); }
  finally { b.disabled = false; }
});
function ACT_pw() { $('#lockForm').hidden = false; $('#pwBtn').hidden = true; setTimeout(() => $('#pass').focus(), 60); }
$('#pwBtn').addEventListener('click', ACT_pw);
async function seed() {
  await Store.put({ id: 'sys', type: 'sys', seen: [], lockMin: 5, notebooks: ['Daily', 'System', 'Ideas', 'Projects'], lastSync: 0 });
  const cats = [['Rent', '#e0294a', 0], ['Groceries', '#5ad19a', 0], ['Eating out', '#ff7a59', 0], ['Transport', '#4f9dff', 0], ['Subscriptions', '#c79bff', 0], ['Hardware & tech', '#4fc1c6', 0], ['Health', '#ff8fab', 0], ['Leisure', '#ffb347', 0], ['Other', '#9fb0c4', 0]];
  for (const [name, color] of cats) await Store.put({ type: 'category', name, color, kind: 'expense', budget: 0 });
  await Store.put({ type: 'category', name: 'Salary', color: '#5ad19a', kind: 'income', budget: 0 });
  await Store.put({ type: 'category', name: 'Other income', color: '#b9f27c', kind: 'income', budget: 0 });
  await Store.put({ type: 'account', name: 'Checking', kind: 'checking', opening: 0, color: '#2b5cff', order: 0 });
  await Store.put({ type: 'account', name: 'Cash', kind: 'cash', opening: 0, color: '#0f9d8a', order: 1 });
  await Store.put({ type: 'note', nb: 'Daily', pinned: true, title: 'Welcome to Cortex', body: '## How this works\nEverything here is encrypted on this phone and works offline.\n\n- [ ] Set your account balances in Money → Accounts\n- [ ] Add fixed costs like rent in Money → Fixed\n- [ ] Copy the pairing code in Settings and send it to Claude\n\nTags work anywhere: #start\n\nCode blocks get a copy button:\n```sh\ndoas aide -c /etc/aide/aide.conf --check\n```\n' });
}

// ---------- service worker (offline + updates) ----------
function showBanner(html) { const b = $('#banner'); b.innerHTML = html; b.hidden = false; }
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then(reg => {
    S.swReg = reg;
    // While locked nothing can be lost, so updates apply at once; while unlocked the user decides.
    const ready = () => { if (!Vault.dek && reg.waiting) reg.waiting.postMessage('skip'); else showBanner('<span>An update is ready.</span><button type="button" class="btn sm pri" data-act="applyUpdate">Update now</button>'); };
    const watch = w => w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ready(); });
    if (reg.waiting && navigator.serviceWorker.controller) ready();
    reg.addEventListener('updatefound', () => watch(reg.installing));
  }).catch(err => console.warn('SW failed', err));
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) return; reloading = true; location.reload(); });
}
// ---------- updates without a service worker (Lockdown Mode has none) ----------
// The live version is read from sw.js, so bumping VERSION there is all a release needs.
const SHELL_FILES = ['./', 'index.html', 'app.css', 'js/theme.js', 'js/core.js', 'js/md.js', 'js/map.js', 'js/app.js', 'js/work.js', 'js/glass.js', 'manifest.webmanifest'];
let plainCheckedAt = 0;
async function remoteVersion() {
  try { const r = await fetch('sw.js', { cache: 'no-store' }); if (!r.ok) return null; const m = /VERSION = '([^']+)'/.exec(await r.text()); return m ? m[1] : null; } catch (e) { return null; }
}
async function hardReload() {
  try { await Promise.all(SHELL_FILES.map(u => fetch(u, { cache: 'reload' }))); } catch (e) { /* offline: reload what we have */ }
  location.reload();
}
async function plainUpdateCheck(manual) {
  if (navigator.serviceWorker && navigator.serviceWorker.controller) return;
  if (!manual && Date.now() - plainCheckedAt < 60000) return;
  plainCheckedAt = Date.now();
  const v = await remoteVersion();
  if (!v) { if (manual) toast('Offline'); return; }
  if (v === APP_VERSION) { if (manual) toast('You have the latest version'); return; }
  let tried = null; try { tried = sessionStorage.getItem('cx-upd'); sessionStorage.setItem('cx-upd', v); } catch (e) { }
  // While locked nothing can be lost, so apply at once (only one automatic try per version, so a stale cache cannot loop).
  if (!Vault.dek && tried !== v) return hardReload();
  showBanner(`<span>Update ${esc(v)} is ready.</span><button type="button" class="btn sm pri" data-act="applyUpdate">Update now</button>`);
  if (manual) toast('Update found');
}
setTimeout(() => plainUpdateCheck(false), 3000);
addEventListener('online', () => { if (Vault.dek) syncInbox().then(r => { if (r.n) { toast(r.n + ' new from Claude'); render(); } }); });

// ---------- boot ----------
async function diagnose() {
  const d = { secure: !!window.isSecureContext, crypto: !!(window.crypto && crypto.getRandomValues), subtle: !!(window.crypto && crypto.subtle), idb: !!window.indexedDB, ls: false, ops: {} };
  try { localStorage.setItem('cx:probe', '1'); localStorage.removeItem('cx:probe'); d.ls = true; } catch (e) { }
  if (d.subtle) {
    const t = async (name, fn) => { try { await fn(); d.ops[name] = 'ok'; } catch (e) { d.ops[name] = (e && e.name) || 'fail'; } };
    await t('aes-gcm', () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']));
    await t('pbkdf2', () => crypto.subtle.importKey('raw', new Uint8Array(8), 'PBKDF2', false, ['deriveKey']));
    await t('ecdh', () => crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']));
    await t('hkdf', () => crypto.subtle.importKey('raw', new Uint8Array(32), 'HKDF', false, ['deriveKey']));
  }
  return d;
}
function diagText(d) {
  return `secure context ${d.secure ? 'yes' : 'NO'} · crypto ${d.crypto ? 'yes' : 'NO'} · Web Crypto ${d.subtle ? 'yes' : 'NO'}${Object.keys(d.ops).length ? ' (' + Object.entries(d.ops).map(([k, v]) => k + ' ' + v).join(', ') + ')' : ''} · IndexedDB ${d.idb ? 'yes' : 'NO'} · localStorage ${d.ls ? 'yes' : 'NO'} · storage used: ${IDB.backend}${IDB.idbError ? ' (IndexedDB: ' + IDB.idbError + ')' : ''}`;
}
(async () => {
  const d = await diagnose(); S.diag = d;
  try {
    const bad = !d.subtle || Object.values(d.ops).some(v => v !== 'ok');
    if (bad) throw new Error('Encryption (Web Crypto) is blocked here.');
    await IDB.open();
    showLock(!(await Vault.exists()));
  } catch (e) {
    $('#lockMsg').innerHTML = '<b>Cannot start:</b> ' + esc(e.message) + '<br><br><span style="font:12px ui-monospace,Menlo,monospace">' + esc(diagText(d)) + '</span><br><br>Please send a screenshot of this screen to Claude.';
  }
})();
