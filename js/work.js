'use strict';
// Work (clients, projects, invoices) and Life (people, trips, documents, assets).
// Records are ordinary vault records: encrypted like everything else.

const F = (k, l, t, x) => Object.assign({ k, l, t: t || 'text' }, x || {});
const STAGES = [['lead', 'Lead'], ['contacted', 'Contacted'], ['call', 'Call booked'], ['proposal', 'Proposal sent'], ['won', 'Won'], ['lost', 'Lost']];
const ACTIVE = new Set(['lead', 'contacted', 'call', 'proposal']);
const PSTAT = [['brief', 'Briefing'], ['doing', 'In progress'], ['review', 'In review'], ['done', 'Delivered']];
const lbl = (list, v) => (list.find(x => x[0] === v) || ['', ''])[1];
const daysTo = d => Math.round((dateObj(d) - dateObj(today())) / 864e5);
const inDays = n => n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 0 ? 'in ' + n + ' days' : -n + ' days ago';
const clients = () => Store.list('client').sort((a, b) => cTitle(a).localeCompare(cTitle(b)));
const cTitle = c => (c && (c.company || c.name)) || 'Client';
const bizP = () => Store.get('biz') || { small: 'yes', vat: 19, terms: 14, lang: 'de' };
const fmtHours = m => { m = Math.round(m || 0); return Math.floor(m / 60) + ':' + pad(m % 60) + ' h'; };
const runMins = p => (p.mins || 0) + (p.runSince ? (Date.now() - p.runSince) / 60000 : 0);

function nextBirthday(b) {
  if (!b || b.length < 10) return null;
  const t = today(), y = +t.slice(0, 4);
  for (const yy of [y, y + 1]) {
    let d = yy + b.slice(4);
    if (b.slice(5) === '02-29' && daysIn(yy + '-02') < 29) d = yy + '-02-28';
    if (d >= t) return { date: d, age: yy - +b.slice(0, 4) };
  }
  return null;
}

const KINDS = {
  client: {
    one: 'Client', many: 'Clients', icon: '🤝', empty: 'No clients yet.', title: cTitle,
    fields: [F('company', 'Company', 'text', { req: 1, ph: 'e.g. Acme GmbH' }), F('name', 'Contact person'), F('stage', 'Stage', 'select', { o: STAGES, half: 1 }), F('value', 'Deal value (€)', 'money', { half: 1 }),
      F('email', 'Email', 'email', { half: 1 }), F('phone', 'Phone', 'tel', { half: 1 }), F('web', 'Website', 'url', { ph: 'https://' }),
      F('source', 'Found via', 'select', { o: [['', '—'], ['malt', 'Malt'], ['fiverr', 'Fiverr'], ['linkedin', 'LinkedIn'], ['email', 'Cold email'], ['referral', 'Referral'], ['web', 'Website'], ['other', 'Other']] }),
      F('next', 'Next step', 'text', { ph: 'e.g. Send proposal' }), F('nextDate', 'Next step on', 'date'), F('address', 'Billing address', 'textarea'), F('notes', 'Notes', 'textarea')],
    sort: rs => rs.sort((a, b) => (a.nextDate || '9999').localeCompare(b.nextDate || '9999') || cTitle(a).localeCompare(cTitle(b))),
    right: r => r.value ? money(r.value) : '',
    meta: r => `<span class="pill">${esc(lbl(STAGES, r.stage || 'lead'))}</span>${r.name ? `<span>${esc(r.name)}</span>` : ''}${r.next && ACTIVE.has(r.stage || 'lead') ? `<span class="${r.nextDate && r.nextDate <= today() ? 'warnc' : ''}">→ ${esc(r.next)}${r.nextDate ? ' · ' + esc(fmtDay(r.nextDate)) : ''}</span>` : ''}`,
    extra: r => `<div class="qa">${r.email ? `<a class="btn sm" href="mailto:${esc(r.email)}">✉️ Email</a>` : ''}${r.phone ? `<a class="btn sm" href="tel:${esc(r.phone.replace(/[^\d+]/g, ''))}">📞 Call</a>` : ''}${/^https?:\/\//.test(r.web || '') ? `<a class="btn sm" href="${esc(r.web)}" target="_blank" rel="noopener">🌐 Site</a>` : ''}<button type="button" class="btn sm" data-act="newK" data-type="project" data-client="${esc(r.id)}">+ Project</button><button type="button" class="btn sm" data-act="newInv" data-client="${esc(r.id)}">+ Invoice</button></div>` + clientStats(r)
  },
  project: {
    one: 'Project', many: 'Projects', icon: '📊', empty: 'No projects yet.', title: r => r.title,
    fields: [F('title', 'Project', 'text', { req: 1, ph: 'e.g. Sales dashboard' }), F('client', 'Client', 'client'), F('status', 'Status', 'select', { o: PSTAT, half: 1 }), F('deadline', 'Deadline', 'date', { half: 1 }),
      F('price', 'Fixed price (€)', 'money', { half: 1 }), F('rate', 'Or hourly rate (€)', 'money', { half: 1 }), F('notes', 'Brief & notes', 'textarea')],
    sort: rs => rs.sort((a, b) => (a.status === 'done') - (b.status === 'done') || (a.deadline || '9999').localeCompare(b.deadline || '9999')),
    right: r => r.price ? money(r.price) : r.rate ? money(r.rate) + '/h' : '',
    meta: r => `<span class="pill">${esc(lbl(PSTAT, r.status || 'brief'))}</span>${r.client ? `<span>${esc(cTitle(Store.get(r.client)))}</span>` : ''}${r.deadline && r.status !== 'done' ? `<span class="${daysTo(r.deadline) <= 2 ? 'warnc' : ''}">due ${esc(fmtDay(r.deadline))}</span>` : ''}${runMins(r) ? `<span>⏱ ${fmtHours(runMins(r))}</span>` : ''}${r.runSince ? '<span class="pill live">running</span>' : ''}`,
    extra: r => `<div class="card timer"><div><div class="mute" style="font-size:13px">Time tracked</div><div class="big num" data-since="${r.runSince || ''}" data-base="${r.mins || 0}">${fmtHours(runMins(r))}</div>${r.rate ? `<div class="mute num" style="font-size:13px">≈ ${money(Math.round(runMins(r) / 60 * r.rate))} at ${money(r.rate)}/h</div>` : ''}</div><button type="button" class="btn ${r.runSince ? 'danger' : 'pri'}" data-act="timer" data-id="${esc(r.id)}">${r.runSince ? '■ Stop' : '▶ Start'}</button></div><div class="qa"><button type="button" class="btn sm" data-act="newInv" data-project="${esc(r.id)}">+ Invoice from project</button><button type="button" class="btn sm" data-act="addMins" data-id="${esc(r.id)}">+ Add time manually</button></div>`
  },
  person: {
    one: 'Person', many: 'People', icon: '👤', empty: 'Family, friends, advisors, staff. Birthdays show up in your calendar.', title: r => r.name,
    fields: [F('name', 'Name', 'text', { req: 1 }), F('rel', 'Relation', 'select', { o: [['family', 'Family'], ['partner', 'Partner'], ['friend', 'Friend'], ['business', 'Business'], ['advisor', 'Advisor (tax, legal, bank)'], ['staff', 'Staff & services'], ['other', 'Other']], half: 1 }), F('birthday', 'Birthday', 'date', { half: 1 }),
      F('phone', 'Phone', 'tel', { half: 1 }), F('email', 'Email', 'email', { half: 1 }), F('address', 'Address', 'textarea'), F('gifts', 'Gift ideas', 'textarea', { ph: 'Sizes, wishes, what they liked' }), F('notes', 'Notes', 'textarea')],
    sort: rs => rs.sort((a, b) => ((nextBirthday(a.birthday) || {}).date || '9999').localeCompare((nextBirthday(b.birthday) || {}).date || '9999') || (a.name || '').localeCompare(b.name || '')),
    meta: r => { const nb = nextBirthday(r.birthday), n = nb && daysTo(nb.date); return `<span class="pill">${esc(lbl(KINDS.person.fields[1].o, r.rel || 'family'))}</span>${nb ? `<span class="${n <= 7 ? 'warnc' : ''}">🎂 turns ${nb.age} ${inDays(n)}</span>` : ''}`; },
    extra: r => `<div class="qa">${r.phone ? `<a class="btn sm" href="tel:${esc(r.phone.replace(/[^\d+]/g, ''))}">📞 Call</a><a class="btn sm" href="sms:${esc(r.phone.replace(/[^\d+]/g, ''))}">💬 Message</a>` : ''}${r.email ? `<a class="btn sm" href="mailto:${esc(r.email)}">✉️ Email</a>` : ''}</div>`
  },
  trip: {
    one: 'Trip', many: 'Trips', icon: '✈️', empty: 'Plan trips with flights, stays and booking codes. They show up in your calendar.', title: r => r.dest,
    fields: [F('dest', 'Destination', 'text', { req: 1, ph: 'e.g. Nice, Côte d’Azur' }), F('from', 'From', 'date', { req: 1, half: 1 }), F('to', 'To', 'date', { req: 1, half: 1 }),
      F('flight', 'Flight / train', 'text', { ph: 'e.g. LH 1234 · 08:40 BER → NCE' }), F('back', 'Return', 'text', { ph: 'e.g. LH 1235 · 18:10 NCE → BER' }), F('hotel', 'Stay'), F('conf', 'Booking codes'), F('budget', 'Budget (€)', 'money'), F('notes', 'Notes', 'textarea')],
    check: r => r.to < r.from ? 'The trip ends before it starts' : '',
    sort: rs => rs.sort((a, b) => (a.to < today()) - (b.to < today()) || (a.from || '').localeCompare(b.from || '')),
    meta: r => { const n = daysTo(r.from), on = r.from <= today() && r.to >= today(); return `<span>${esc(fmtDay(r.from))} – ${esc(fmtDay(r.to))}</span>${on ? '<span class="pill live">now</span>' : r.to < today() ? '<span class="pill">past</span>' : `<span>${inDays(n)}</span>`}`; },
    extra: r => `<div class="qa"><button type="button" class="btn sm" data-act="tripPack" data-id="${esc(r.id)}">🧳 Packing list</button></div>`
  },
  doc: {
    one: 'Document', many: 'Documents', icon: '🪪', empty: 'Passports, insurance, warranties, memberships. Cortex warns you before they expire.', title: r => r.name,
    fields: [F('name', 'Name', 'text', { req: 1, ph: 'e.g. Passport' }), F('kind', 'Kind', 'select', { o: [['id', 'ID & passport'], ['license', 'Driving licence'], ['insurance', 'Insurance'], ['warranty', 'Warranty'], ['contract', 'Contract'], ['membership', 'Membership'], ['vehicle', 'Vehicle'], ['other', 'Other']], half: 1 }), F('expires', 'Expires / renews', 'date', { half: 1 }),
      F('number', 'Number'), F('holder', 'Holder / provider'), F('cost', 'Cost per year (€)', 'money'), F('notes', 'Notes', 'textarea')],
    sort: rs => rs.sort((a, b) => (a.expires || '9999').localeCompare(b.expires || '9999')),
    right: r => r.cost ? money(r.cost) + '/yr' : '',
    meta: r => { const n = r.expires && daysTo(r.expires); return `<span class="pill">${esc(lbl(KINDS.doc.fields[1].o, r.kind || 'id'))}</span>${r.expires ? `<span class="${n < 0 ? 'badc' : n <= 90 ? 'warnc' : ''}">${n < 0 ? 'expired' : 'expires'} ${esc(fmtDay(r.expires, { month: 'short', day: 'numeric', year: 'numeric' }))}</span>` : ''}`; }
  },
  asset: {
    one: 'Asset', many: 'Assets', icon: '💎', empty: 'Property, watches, cars, art, investments. Counted in your net worth.', title: r => r.name,
    fields: [F('name', 'Name', 'text', { req: 1, ph: 'e.g. Submariner 126610LN' }), F('kind', 'Kind', 'select', { o: [['estate', 'Real estate'], ['watch', 'Watch'], ['car', 'Car'], ['art', 'Art'], ['jewelry', 'Jewelry'], ['stocks', 'Stocks & ETFs'], ['crypto', 'Crypto'], ['gold', 'Gold & metals'], ['other', 'Other']] }),
      F('value', 'Current value (€)', 'money', { req: 1, half: 1 }), F('cost', 'Purchase price (€)', 'money', { half: 1 }), F('bought', 'Bought on', 'date', { half: 1 }), F('insured', 'Insured', 'select', { o: [['', '—'], ['yes', 'Yes'], ['no', 'No']], half: 1 }), F('serial', 'Serial / reference'), F('notes', 'Notes', 'textarea')],
    sort: rs => rs.sort((a, b) => (b.value || 0) - (a.value || 0)),
    right: r => money(r.value),
    meta: r => { const g = r.cost ? (r.value - r.cost) / r.cost * 100 : null; return `<span class="pill">${esc(lbl(KINDS.asset.fields[1].o, r.kind || 'other'))}</span>${g != null ? `<span class="num ${g >= 0 ? 'pos' : 'neg'}">${g >= 0 ? '+' : ''}${g.toFixed(1)}%</span>` : ''}${r.insured === 'no' ? '<span class="warnc">not insured</span>' : ''}`; }
  },
  biz: {
    one: 'Business details', fixed: 'biz', title: () => 'Business details', newT: 'Business details',
    fields: [F('name', 'Your full name', 'text', { req: 1 }), F('company', 'Business name (optional)'), F('address', 'Address', 'textarea', { req: 1 }), F('email', 'Email', 'email', { half: 1 }), F('phone', 'Phone', 'tel', { half: 1 }), F('web', 'Website'),
      F('taxno', 'Tax number (Steuernummer)', 'text', { half: 1 }), F('vatid', 'VAT ID (optional)', 'text', { half: 1 }), F('iban', 'IBAN'), F('bic', 'BIC', 'text', { half: 1 }), F('bank', 'Bank', 'text', { half: 1 }),
      F('small', 'Small business (§ 19 UStG, no VAT)', 'select', { o: [['yes', 'Yes'], ['no', 'No, charge VAT']], half: 1 }), F('vat', 'VAT rate %', 'number', { def: 19, half: 1 }),
      F('terms', 'Payment term (days)', 'number', { def: 14, half: 1 }), F('lang', 'Invoice language', 'select', { o: [['de', 'Deutsch'], ['en', 'English']], half: 1 }),
      F('rate', 'Default hourly rate (€)', 'money', { half: 1 }), F('target', 'Monthly revenue goal (€)', 'money', { half: 1 }), F('acct', 'Book paid invoices into', 'account')],
    extra: () => '<p class="mute" style="font-size:13px;margin:0 0 12px">Printed on your invoices. Stays encrypted on this phone.</p>'
  }
};
const LIFE = ['person', 'trip', 'doc', 'asset'];

// ---------- generic forms ----------
function fieldHTML(f, r) {
  const v = r[f.k], req = f.req ? ' required' : '', ph = f.ph ? ` placeholder="${esc(f.ph)}"` : '';
  let inp;
  if (f.t === 'select' || f.t === 'client' || f.t === 'account') {
    const opts = f.t === 'client' ? [['', '—']].concat(clients().map(c => [c.id, cTitle(c)])) : f.t === 'account' ? [['', 'First account']].concat(accounts().map(a => [a.id, a.name])) : f.o;
    const cur = String(v == null ? (f.def == null ? '' : f.def) : v);
    inp = `<select name="${f.k}">${opts.map(([ov, ol]) => `<option value="${esc(ov)}" ${cur === ov ? 'selected' : ''}>${esc(ol)}</option>`).join('')}</select>`;
  } else if (f.t === 'textarea') inp = `<textarea name="${f.k}"${ph}${req} style="min-height:84px;font-family:inherit">${esc(v || '')}</textarea>`;
  else if (f.t === 'money') inp = `<input name="${f.k}" inputmode="decimal"${ph}${req} value="${v ? (v / 100).toFixed(2) : ''}">`;
  else if (f.t === 'number') inp = `<input name="${f.k}" inputmode="decimal"${ph}${req} value="${esc(v == null || v === '' ? (f.def == null ? '' : f.def) : v)}">`;
  else inp = `<input name="${f.k}" type="${f.t}"${ph}${req} value="${esc(v || '')}">`;
  return `<label class="field"><span>${esc(f.l)}</span>${inp}</label>`;
}
function fieldsHTML(fs, r) {
  let s = '';
  for (let i = 0; i < fs.length; i++) {
    if (fs[i].half && fs[i + 1] && fs[i + 1].half) { s += `<div class="row">${fieldHTML(fs[i], r)}${fieldHTML(fs[i + 1], r)}</div>`; i++; }
    else s += fieldHTML(fs[i], r);
  }
  return s;
}
function kEdit(type, id, preset) {
  if (type === 'invoice') return invEdit(id, preset);
  const K = KINDS[type], ex = id ? Store.get(id) : null;
  const r = ex || Object.assign({ type }, K.fixed ? { id: K.fixed } : {}, preset || {});
  if (ex) markRead(ex);
  openSheet(head(ex ? (K.title(r) || K.one) : (K.newT || 'New ' + K.one.toLowerCase()), '<button type="button" class="btn sm pri" data-act="saveK">Save</button>') +
    (K.extra && (ex || K.fixed) ? K.extra(r) : '') +
    `<form data-form="k" data-type="${type}"><input type="hidden" name="id" value="${esc(ex ? r.id : (K.fixed || ''))}">${fieldsHTML(K.fields, r)}</form>` +
    (ex && !K.fixed ? `<button type="button" class="btn danger wide" style="margin-top:8px" data-act="delRec" data-id="${esc(r.id)}">Delete</button>` : ''), true);
}
async function kSave() {
  const f = $('#sheetBody form[data-form="k"]'); if (!f || !f.reportValidity()) return;
  const type = f.dataset.type, K = KINDS[type], fd = new FormData(f), id = String(fd.get('id') || '');
  const r = (id && Store.get(id)) || Object.assign({ type }, id ? { id } : {});
  for (const fl of K.fields) {
    let v = fd.get(fl.k); if (v == null) continue; v = String(v).trim();
    if (fl.t === 'money') { const m = parseMoney(v); r[fl.k] = isNaN(m) ? 0 : m; }
    else if (fl.t === 'number') r[fl.k] = v === '' ? '' : (+v.replace(',', '.') || 0);
    else r[fl.k] = v;
  }
  if (K.check) { const e = K.check(r); if (e) return toast(e); }
  if (type === 'client' && !r.stage) r.stage = 'lead';
  await Store.put(r); toast('Saved'); afterK();
}
function afterK() {
  const back = S.kBack; render();
  if (back && KINDS[back]) kList(back); else if (back === 'invoice') closeSheet(); else closeSheet();
}
function kItem(r) {
  if (r.type === 'invoice') return invItem(r);
  const K = KINDS[r.type];
  return `<button type="button" class="item" data-act="openK" data-id="${esc(r.id)}"><div class="t" style="justify-content:space-between"><span>${esc(K.icon)} ${esc(K.title(r) || K.one)}</span>${K.right && K.right(r) ? `<span class="num" style="font-weight:600">${K.right(r)}</span>` : ''}</div><div class="meta">${K.meta(r)}${r.src === 'claude' ? '<span class="pill claude">from Claude</span>' : ''}${r.unread ? '<span class="pill new">new</span>' : ''}</div></button>`;
}
function kList(type) {
  const K = KINDS[type], rs = K.sort(Store.list(type));
  let top = '';
  if (type === 'asset') { const tot = assetsTotal(); top = `<div class="card"><div class="stat"><div class="k">Total value</div><div class="big num">${money(tot)}</div></div></div>`; }
  if (type === 'doc') { const c = rs.reduce((s, d) => s + (d.cost || 0), 0); if (c) top = `<div class="card"><div class="stat"><div class="k">Insurance & memberships per year</div><div class="v num">${money(c)}</div></div></div>`; }
  openSheet(head(K.many, `<button type="button" class="btn sm pri" data-act="newK" data-type="${type}">New</button>`) + top +
    (rs.length ? `<div class="list" style="margin-top:10px">${rs.map(kItem).join('')}</div>` : `<div class="empty">${esc(K.empty)}</div>`), true);
}
function clientStats(c) {
  const ps = Store.list('project').filter(p => p.client === c.id), inv = Store.list('invoice').filter(i => i.client === c.id);
  const paid = inv.filter(i => i.status === 'paid').reduce((s, i) => s + (i.total || 0), 0), open = inv.filter(i => i.status === 'sent').reduce((s, i) => s + (i.total || 0), 0);
  if (!ps.length && !inv.length) return '';
  return `<div class="card" style="margin-bottom:12px"><div class="grid2"><div class="stat"><div class="k">Paid</div><div class="v num pos">${money(paid)}</div></div><div class="stat"><div class="k">Open</div><div class="v num">${money(open)}</div></div></div></div>` +
    (ps.length ? `<div class="list" style="margin-bottom:8px">${ps.map(kItem).join('')}</div>` : '') + (inv.length ? `<div class="list" style="margin-bottom:12px">${inv.map(invItem).join('')}</div>` : '');
}
const assetsTotal = () => Store.list('asset').reduce((s, a) => s + (a.value || 0), 0);

// ---------- calendar: records that become calendar entries ----------
// Virtual entries carry vid (the record to open); they are not stored as events.
function vEventsOn(d) {
  const out = [], v = (r, title, cal, color, extra) => out.push(Object.assign({ id: 'v_' + r.id, vid: r.id, type: 'event', title, date: d, allDay: true, cal, color, virtual: true }, extra || {}));
  for (const p of Store.list('person')) if (p.birthday && p.birthday.length === 10 && p.birthday <= d) {
    const md = p.birthday.slice(5), leapFix = md === '02-29' && daysIn(d.slice(0, 7)) < 29 && d.slice(5) === '02-28';
    if (d.slice(5) === md || leapFix) v(p, '🎂 ' + p.name + ' · ' + (+d.slice(0, 4) - +p.birthday.slice(0, 4)), 'personal', '#ff375f');
  }
  for (const t of Store.list('trip')) if (t.from && t.to && t.from <= d && t.to >= d) v(t, '✈️ ' + t.dest + (d === t.from && t.flight ? ' · ' + t.flight : d === t.to && t.back ? ' · ' + t.back : ''), 'personal', '#0a84ff', { loc: d === t.from ? t.hotel : '' });
  for (const x of Store.list('doc')) if (x.expires === d) v(x, '🪪 ' + x.name + ' expires', 'personal', '#ff9f0a');
  for (const p of Store.list('project')) if (p.deadline === d && p.status !== 'done') v(p, '⏰ Deadline · ' + p.title, 'business', '#ff9f0a');
  for (const i of Store.list('invoice')) if (i.due === d && i.status === 'sent') v(i, '💶 Invoice ' + i.no + ' due', 'business', '#34c759');
  for (const c of Store.list('client')) if (c.nextDate === d && ACTIVE.has(c.stage || 'lead') && c.next) v(c, '→ ' + cTitle(c) + ': ' + c.next, 'business', '#5e9bff');
  return out;
}

// ---------- heads-up for Today ----------
function headsUp() {
  const t = today(), out = [];
  for (const p of Store.list('person')) { const nb = nextBirthday(p.birthday); if (nb && daysTo(nb.date) <= 14) out.push([daysTo(nb.date), p.id, '🎂', `${p.name} turns ${nb.age}`, inDays(daysTo(nb.date)), daysTo(nb.date) <= 1]); }
  for (const x of Store.list('trip')) { if (x.from <= t && x.to >= t) out.push([0, x.id, '✈️', x.dest, 'now · until ' + fmtDay(x.to), false]); else if (x.from > t && daysTo(x.from) <= 21) out.push([daysTo(x.from), x.id, '✈️', x.dest, inDays(daysTo(x.from)), false]); }
  for (const x of Store.list('doc')) if (x.expires) { const n = daysTo(x.expires); if (n <= 90) out.push([n, x.id, '🪪', x.name, n < 0 ? 'expired' : 'expires ' + inDays(n), n < 30]); }
  for (const i of Store.list('invoice')) if (i.status === 'sent' && i.due && i.due < t) out.push([daysTo(i.due), i.id, '💶', 'Invoice ' + i.no + ' overdue', money(i.total) + ' · ' + cTitle(Store.get(i.client)), true]);
  for (const c of Store.list('client')) if (c.nextDate && c.nextDate <= t && ACTIVE.has(c.stage || 'lead')) out.push([daysTo(c.nextDate), c.id, '→', cTitle(c) + (c.next ? ': ' + c.next : ''), c.nextDate === t ? 'today' : 'overdue', c.nextDate < t]);
  for (const p of Store.list('project')) if (p.deadline && p.status !== 'done' && daysTo(p.deadline) <= 3) out.push([daysTo(p.deadline), p.id, '⏰', p.title, 'deadline ' + inDays(daysTo(p.deadline)), daysTo(p.deadline) <= 0]);
  return out.sort((a, b) => a[0] - b[0]);
}
function headsUpHTML() {
  const h = headsUp(); if (!h.length) return '';
  return `<h3 class="sec">Heads-up</h3><div class="list">${h.slice(0, 6).map(([, id, ic, t, s, hot]) => `<button type="button" class="item" data-act="openK" data-id="${esc(id)}"><div class="t"><span class="hic">${esc(ic)}</span>${esc(t)}</div><div class="meta"><span class="${hot ? 'warnc' : ''}">${esc(s)}</span></div></button>`).join('')}</div>`;
}
function lifeTiles() {
  return `<h3 class="sec">Life</h3><div class="tiles">${LIFE.map(k => { const K = KINDS[k], n = Store.list(k).length; return `<button type="button" class="tile" data-act="kList" data-type="${k}"><span class="e">${K.icon}</span><b>${K.many}</b><span>${n || 'Add'}</span></button>`; }).join('')}</div>`;
}

// ---------- Work tab ----------
function workStats() {
  const m = curMonth(), y = m.slice(0, 4), inv = Store.list('invoice');
  let month = 0, year = 0, open = 0, overdue = 0;
  for (const i of inv) {
    if (i.status === 'paid' && i.paidOn) { if (i.paidOn.slice(0, 7) === m) month += i.total || 0; if (i.paidOn.slice(0, 4) === y) year += i.total || 0; }
    if (i.status === 'sent') { open += i.total || 0; if (i.due && i.due < today()) overdue++; }
  }
  const act = Store.list('client').filter(c => ACTIVE.has(c.stage || 'lead'));
  return { month, year, open, overdue, pipe: act.reduce((s, c) => s + (c.value || 0), 0), deals: act.length };
}
function vWork() {
  const tabs = [['overview', 'Overview'], ['pipeline', 'Pipeline'], ['projects', 'Projects'], ['invoices', 'Invoices']];
  const wt = S.wtab || 'overview', biz = bizP();
  let s = `<div class="seg" role="tablist">${tabs.map(([k, l]) => `<button type="button" class="${wt === k ? 'on' : ''}" data-act="wtab" data-k="${k}">${l}</button>`).join('')}</div>`;
  if (wt === 'overview') {
    const st = workStats(), tg = biz.target || 0, pct = tg ? Math.min(100, st.month / tg * 100) : 0;
    const run = Store.list('project').find(p => p.runSince);
    s += `<div class="wgrid">`;
    s += `<button type="button" class="w span" data-act="wtab" data-k="invoices"><span class="glow"></span><span class="k"><i></i>Revenue · ${esc(fmtMonth(curMonth()).split(' ')[0])}</span><span class="hv" data-count="${st.month}">${money(st.month)}</span>${tg ? `<span class="bar" style="display:block;margin:10px 0 4px"><i style="width:${pct.toFixed(1)}%"></i></span><span class="sub">${Math.round(pct)}% of ${money(tg)} goal</span>` : '<span class="sub">Set a monthly goal in Business details</span>'}<span class="row2"><span><b>${money(st.open)}</b><span>Open</span></span><span><b class="${st.overdue ? 'neg' : ''}">${st.overdue}</b><span>Overdue</span></span><span><b>${money(st.year)}</b><span>This year</span></span></span></button>`;
    s += `<button type="button" class="w" data-act="wtab" data-k="pipeline"><span class="k"><i style="background:#5e9bff"></i>Pipeline</span><span class="t1 num">${money(st.pipe)}</span><span class="sub">${st.deals} open ${st.deals === 1 ? 'deal' : 'deals'}</span></button>`;
    s += run ? `<button type="button" class="w" data-act="openK" data-id="${esc(run.id)}"><span class="k"><i style="background:var(--bad)" class="blink"></i>Timer</span><span class="t1 num" data-since="${run.runSince}" data-base="${run.mins || 0}">${fmtHours(runMins(run))}</span><span class="sub">${esc(run.title)}</span></button>`
      : `<button type="button" class="w" data-act="timerPick"><span class="k"><i style="background:var(--ok)"></i>Timer</span><span class="t1">▶ Start</span><span class="sub">Track time on a project</span></button>`;
    s += `</div>`;
    const todo = headsUp().filter(x => ['💶', '→', '⏰'].includes(x[2]));
    s += `<h3 class="sec">To do</h3>` + (todo.length ? `<div class="list">${todo.map(([, id, ic, t, sub, hot]) => `<button type="button" class="item" data-act="openK" data-id="${esc(id)}"><div class="t"><span class="hic">${esc(ic)}</span>${esc(t)}</div><div class="meta"><span class="${hot ? 'warnc' : ''}">${esc(sub)}</span></div></button>`).join('')}</div>` : '<div class="card mute">All clear. Follow-ups, deadlines and overdue invoices show up here.</div>');
    const evs = upcoming(14, 'business');
    s += `<h3 class="sec">Business calendar <button type="button" data-act="newEvent" data-cal="business">Add</button></h3>` + (evs.length ? `<div class="list">${evs.slice(0, 8).map(e => evItem(e, true)).join('')}</div>` : '<div class="card mute">Nothing in the next 14 days.</div>');
    s += `<div class="tpls" style="margin-top:16px"><button type="button" class="chip" data-act="newK" data-type="client">+ Client</button><button type="button" class="chip" data-act="newK" data-type="project">+ Project</button><button type="button" class="chip" data-act="newInv">+ Invoice</button><button type="button" class="chip" data-act="openK" data-id="biz">⚙︎ Business details</button></div>`;
  } else if (wt === 'pipeline') {
    const f = S.wst || 'active', all = Store.list('client');
    const cnt = k => all.filter(c => k === 'active' ? ACTIVE.has(c.stage || 'lead') : (c.stage || 'lead') === k).length;
    s += `<div class="chips">${[['active', 'Active']].concat(STAGES).map(([k, l]) => `<button type="button" class="chip ${f === k ? 'on' : ''}" data-act="wst" data-k="${k}">${esc(l)} <span class="mute">${cnt(k)}</span></button>`).join('')}</div>`;
    const rs = KINDS.client.sort(all.filter(c => f === 'active' ? ACTIVE.has(c.stage || 'lead') : (c.stage || 'lead') === f));
    const val = rs.reduce((a, c) => a + (c.value || 0), 0);
    if (val) s += `<p class="mute" style="margin:4px 4px 10px;font-size:14px">Value: <b class="num" style="color:var(--ink)">${money(val)}</b></p>`;
    s += rs.length ? `<div class="list">${rs.map(kItem).join('')}</div>` : '<div class="empty">No clients here. Tap + to add a lead.</div>';
  } else if (wt === 'projects') {
    const ps = KINDS.project.sort(Store.list('project'));
    for (const [k, l] of PSTAT) { const g = ps.filter(p => (p.status || 'brief') === k); if (g.length) s += `<h3 class="sec">${esc(l)} <span class="mute" style="text-transform:none">${g.length}</span></h3><div class="list">${g.map(kItem).join('')}</div>`; }
    if (!ps.length) s += '<div class="empty">No projects yet. Tap + to start one.</div>';
  } else {
    const st = workStats(), f = S.wif || 'all', inv = invoices().filter(i => f === 'all' || (f === 'open' ? i.status === 'sent' : i.status === f));
    s += `<div class="card"><div class="grid2"><div class="stat"><div class="k">Open</div><div class="v num">${money(st.open)}</div></div><div class="stat"><div class="k">Paid this year</div><div class="v num pos">${money(st.year)}</div></div></div></div>`;
    s += `<div class="chips" style="margin-top:12px">${[['all', 'All'], ['draft', 'Drafts'], ['open', 'Open'], ['paid', 'Paid']].map(([k, l]) => `<button type="button" class="chip ${f === k ? 'on' : ''}" data-act="wif" data-k="${k}">${l}</button>`).join('')}</div>`;
    s += inv.length ? `<div class="list">${inv.map(invItem).join('')}</div>` : '<div class="empty">No invoices here. Tap + to write one.</div>';
    if (!Store.get('biz')) s += `<button type="button" class="btn wide" style="margin-top:12px" data-act="openK" data-id="biz">Add your business details first</button>`;
  }
  return s;
}

// ---------- invoices ----------
const invoices = () => Store.list('invoice').sort((a, b) => (b.no || '').localeCompare(a.no || '', undefined, { numeric: true }));
function nextInvNo() {
  const y = today().slice(0, 4); let n = 0;
  for (const i of Store.list('invoice')) if ((i.no || '').startsWith(y + '-')) n = Math.max(n, parseInt(i.no.slice(5), 10) || 0);
  return y + '-' + String(n + 1).padStart(3, '0');
}
function invTotals(inv) {
  const net = (inv.items || []).reduce((s, it) => s + Math.round((+it.q || 0) * (it.p || 0)), 0);
  const small = inv.small !== false, rate = small ? 0 : (+inv.vat || 19), vat = Math.round(net * rate / 100);
  return { net, rate, vat, total: net + vat, small };
}
const INV_ST = [['draft', 'Draft'], ['sent', 'Sent'], ['paid', 'Paid']];
function invItem(i) {
  const od = i.status === 'sent' && i.due && i.due < today();
  return `<button type="button" class="item" data-act="openK" data-id="${esc(i.id)}"><div class="t" style="justify-content:space-between"><span>💶 ${esc(i.no)} · ${esc(cTitle(Store.get(i.client)) === 'Client' ? (String(i.billTo || '').split('\n')[0] || 'Invoice') : cTitle(Store.get(i.client)))}</span><span class="num" style="font-weight:600">${money(i.total)}</span></div><div class="meta"><span class="pill ${i.status === 'paid' ? 'okp' : od ? 'badp' : ''}">${od ? 'Overdue' : esc(lbl(INV_ST, i.status || 'draft'))}</span><span>${esc(fmtDay(i.date))}</span>${i.status === 'sent' && i.due ? `<span>due ${esc(fmtDay(i.due))}</span>` : ''}${i.status === 'paid' && i.paidOn ? `<span>paid ${esc(fmtDay(i.paidOn))}</span>` : ''}${i.unread ? '<span class="pill new">new</span>' : ''}</div></button>`;
}
const billFor = c => c ? [c.company, c.name && c.company ? c.name : '', c.address].filter(Boolean).join('\n') : '';
function itemRow(it) { return `<div class="invit"><input name="d" placeholder="Description" value="${esc(it.d || '')}"><input name="q" inputmode="decimal" aria-label="Quantity" value="${esc(it.q == null ? 1 : it.q)}"><input name="p" inputmode="decimal" placeholder="€" aria-label="Unit price" value="${it.p ? (it.p / 100).toFixed(2) : ''}"><button type="button" class="ib" data-act="invDel" aria-label="Remove item">×</button></div>`; }
function invTotHTML(inv) {
  const T = invTotals(inv);
  return `<div class="tr"><span>Subtotal</span><span class="num">${money(T.net)}</span></div>${T.small ? '<div class="tr mute"><span>No VAT (§ 19 UStG)</span><span></span></div>' : `<div class="tr"><span>VAT ${T.rate}%</span><span class="num">${money(T.vat)}</span></div>`}<div class="tr tot"><span>Total</span><span class="num">${money(T.total)}</span></div>`;
}
function invEdit(id, preset) {
  const biz = bizP(), ex = id ? Store.get(id) : null;
  const inv = ex || Object.assign({ type: 'invoice', no: nextInvNo(), date: today(), due: ymd(new Date(Date.now() + (+biz.terms || 14) * 864e5)), status: 'draft', lang: biz.lang || 'de', items: [{ d: '', q: 1, p: 0 }], client: '', billTo: '', svc: '', small: biz.small !== 'no', vat: +biz.vat || 19 }, preset || {});
  if (!ex && inv.client && !inv.billTo) inv.billTo = billFor(Store.get(inv.client));
  if (ex) markRead(ex);
  openSheet(head(ex ? 'Invoice ' + inv.no : 'New invoice', '<button type="button" class="btn sm pri" data-act="saveInv">Save</button>') +
    `<form data-form="invoice"><input type="hidden" name="id" value="${esc(ex ? inv.id : '')}"><input type="hidden" name="project" value="${esc(inv.project || '')}">
    <div class="row"><label class="field"><span>Number</span><input name="no" value="${esc(inv.no)}" required></label><label class="field"><span>Language</span><select name="lang"><option value="de" ${inv.lang !== 'en' ? 'selected' : ''}>Deutsch</option><option value="en" ${inv.lang === 'en' ? 'selected' : ''}>English</option></select></label></div>
    ${fieldHTML(F('client', 'Client', 'client'), inv)}
    <label class="field"><span>Bill to (name and address)</span><textarea name="billTo" required style="min-height:84px;font-family:inherit">${esc(inv.billTo || '')}</textarea></label>
    <div class="row"><label class="field"><span>Invoice date</span><input type="date" name="date" value="${esc(inv.date)}" required></label><label class="field"><span>Due</span><input type="date" name="due" value="${esc(inv.due || '')}"></label></div>
    <label class="field"><span>Service date or period</span><input name="svc" value="${esc(inv.svc || '')}" placeholder="e.g. December 2026"></label>
    <div class="field"><span>Items · description, quantity, unit price</span><div id="invItems">${(inv.items || []).map(itemRow).join('')}</div><button type="button" class="btn sm" data-act="invAdd">+ Item</button></div>
    <div class="row"><label class="field"><span>VAT</span><select name="small"><option value="1" ${inv.small !== false ? 'selected' : ''}>None (§ 19 UStG)</option><option value="0" ${inv.small === false ? 'selected' : ''}>Charge VAT</option></select></label><label class="field"><span>VAT rate %</span><input name="vat" inputmode="decimal" value="${esc(inv.vat || 19)}"></label></div>
    <div class="card invtot" id="invTot">${invTotHTML(inv)}</div>
    <label class="field" style="margin-top:12px"><span>Status</span><select name="status">${INV_ST.map(([k, l]) => `<option value="${k}" ${(inv.status || 'draft') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="field"><span>Note on the invoice (optional)</span><textarea name="notes" style="min-height:70px;font-family:inherit">${esc(inv.notes || '')}</textarea></label></form>
    ${ex ? `<div class="qa"><button type="button" class="btn sm pri" data-act="invPrint" data-id="${esc(inv.id)}">🖨 Print / PDF</button><button type="button" class="btn sm" data-act="invShare" data-id="${esc(inv.id)}">⤴︎ Share file</button>${inv.status !== 'paid' ? `<button type="button" class="btn sm" data-act="invPaid" data-id="${esc(inv.id)}">✓ Mark paid</button>` : ''}<button type="button" class="btn sm" data-act="invDup" data-id="${esc(inv.id)}">Duplicate</button></div>
    <p class="mute" style="font-size:12px;margin:4px 2px 12px">Check every invoice before you send it. This is a tool, not tax advice.</p>
    <button type="button" class="btn danger wide" data-act="delRec" data-id="${esc(inv.id)}">Delete invoice</button>` : `<p class="mute" style="font-size:13px">Save first, then print it as PDF or share it.</p>`}`, true);
}
function readInv(f) {
  const fd = new FormData(f), d = fd.getAll('d'), q = fd.getAll('q'), p = fd.getAll('p');
  const items = d.map((x, i) => ({ d: String(x).trim(), q: parseFloat(String(q[i] || '1').replace(',', '.')) || 0, p: (v => isNaN(v) ? 0 : v)(parseMoney(p[i])) })).filter(it => it.d || it.p);
  return { no: String(fd.get('no')).trim(), lang: fd.get('lang'), client: fd.get('client') || '', billTo: String(fd.get('billTo') || '').trim(), date: fd.get('date'), due: fd.get('due') || '', svc: String(fd.get('svc') || '').trim(), items, small: fd.get('small') !== '0', vat: parseFloat(String(fd.get('vat') || '19').replace(',', '.')) || 0, status: fd.get('status'), notes: String(fd.get('notes') || '').trim(), project: fd.get('project') || '' };
}
async function bookInv(inv) {
  if (inv.txn && Store.get(inv.txn)) return '';
  const biz = bizP(), acct = (biz.acct && Store.get(biz.acct)) ? biz.acct : (accounts()[0] || {}).id;
  if (!acct) return ' Add an account in Money to book it automatically.';
  const cat = Store.list('category').find(c => c.kind === 'income' && /business|freelanc|work|client|revenue/i.test(c.name));
  const t = await Store.put({ type: 'txn', kind: 'income', amount: inv.total, date: inv.paidOn || today(), account: acct, category: cat ? cat.id : '', note: 'Invoice ' + inv.no + ' · ' + (cTitle(Store.get(inv.client)) === 'Client' ? String(inv.billTo || '').split('\n')[0] : cTitle(Store.get(inv.client))) });
  inv.txn = t.id; return ' Booked as income in ' + acctName(acct) + '.';
}
async function saveInv() {
  const f = $('#sheetBody form[data-form="invoice"]'); if (!f || !f.reportValidity()) return;
  const data = readInv(f), id = new FormData(f).get('id');
  if (!data.items.length) return toast('Add at least one item');
  if (Store.list('invoice').some(i => i.no === data.no && i.id !== id)) return toast('This invoice number already exists');
  const inv = (id && Store.get(id)) || { type: 'invoice' };
  Object.assign(inv, data, invTotals(data));
  let msg = '';
  if (inv.status === 'paid') { if (!inv.paidOn) inv.paidOn = today(); msg = await bookInv(inv); } else delete inv.paidOn;
  await Store.put(inv); toast('Saved.' + msg); render(); invEdit(inv.id);
}

// printable invoice (also used for the shared .html file)
const INV_CSS = `.inv{font:13px/1.45 -apple-system,"Helvetica Neue",Arial,sans-serif;color:#111;max-width:720px;margin:0 auto;padding:8px}.inv .top{display:flex;justify-content:space-between;gap:24px;align-items:flex-start}.inv h1{font-size:28px;letter-spacing:-.02em;margin:0 0 4px}.inv .from{text-align:right;font-size:12px;color:#444;white-space:pre-line}.inv .sender{font-size:10px;color:#777;border-bottom:1px solid #ccc;display:inline-block;margin:36px 0 4px}.inv .to{white-space:pre-line;font-size:14px;min-height:80px}.inv .meta{display:grid;grid-template-columns:auto auto;gap:2px 14px;justify-content:end;font-size:12px;margin:-70px 0 28px}.inv .meta b{text-align:right}.inv table{width:100%;border-collapse:collapse;margin:18px 0}.inv th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#666;border-bottom:1.5px solid #111;padding:6px 4px}.inv td{padding:8px 4px;border-bottom:1px solid #e3e3e3;vertical-align:top}.inv .r{text-align:right;white-space:nowrap}.inv .sum{margin-left:auto;width:290px}.inv .sum div{display:flex;justify-content:space-between;padding:3px 0}.inv .sum .t{font-weight:700;font-size:16px;border-top:1.5px solid #111;margin-top:4px;padding-top:6px}.inv .note{margin-top:22px;white-space:pre-line}.inv .foot{margin-top:36px;padding-top:10px;border-top:1px solid #ccc;font-size:10.5px;color:#555;display:flex;gap:24px;flex-wrap:wrap}.inv .foot div{white-space:pre-line}`;
const INV_T = {
  de: { inv: 'Rechnung', no: 'Rechnungsnr.', date: 'Datum', svc: 'Leistungszeitraum', due: 'Zahlbar bis', d: 'Leistung', q: 'Menge', p: 'Einzelpreis', a: 'Betrag', net: 'Zwischensumme', vat: 'USt.', tot: 'Gesamtbetrag', small: 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.', pay: d => `Bitte überweisen Sie den Gesamtbetrag bis zum ${d} unter Angabe der Rechnungsnummer.`, thanks: 'Vielen Dank für die Zusammenarbeit!', taxno: 'Steuernr.', vatid: 'USt-IdNr.', loc: 'de-DE' },
  en: { inv: 'Invoice', no: 'Invoice no.', date: 'Date', svc: 'Service period', due: 'Due date', d: 'Description', q: 'Qty', p: 'Unit price', a: 'Amount', net: 'Subtotal', vat: 'VAT', tot: 'Total', small: 'No VAT is charged under § 19 UStG (German small business rule).', pay: d => `Please transfer the total by ${d}, quoting the invoice number.`, thanks: 'Thank you for your business!', taxno: 'Tax no.', vatid: 'VAT ID', loc: 'en-US' }
};
function invHTML(inv) {
  const b = bizP(), L = INV_T[inv.lang === 'en' ? 'en' : 'de'], T = invTotals(inv);
  const m = c => new Intl.NumberFormat(L.loc, { style: 'currency', currency: 'EUR' }).format((c || 0) / 100);
  const dt = d => d ? dateObj(d).toLocaleDateString(L.loc, inv.lang === 'en' ? { month: 'long', day: 'numeric', year: 'numeric' } : { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const qn = q => new Intl.NumberFormat(L.loc, { maximumFractionDigits: 2 }).format(q);
  const who = b.company || b.name || '', addr1 = String(b.address || '').split('\n').join(', ');
  return `<div class="inv"><div class="top"><div><h1>${L.inv}</h1></div><div class="from"><b>${esc(who)}</b>${b.company && b.name ? '\n' + esc(b.name) : ''}\n${esc(b.address || '')}${b.email ? '\n' + esc(b.email) : ''}${b.phone ? '\n' + esc(b.phone) : ''}${b.web ? '\n' + esc(b.web) : ''}</div></div>
  <div class="sender">${esc(who)} · ${esc(addr1)}</div><div class="to">${esc(inv.billTo || '')}</div>
  <div class="meta"><span>${L.no}</span><b>${esc(inv.no)}</b><span>${L.date}</span><b>${dt(inv.date)}</b>${inv.svc ? `<span>${L.svc}</span><b>${esc(inv.svc)}</b>` : ''}${inv.due ? `<span>${L.due}</span><b>${dt(inv.due)}</b>` : ''}</div>
  <table><thead><tr><th>${L.d}</th><th class="r">${L.q}</th><th class="r">${L.p}</th><th class="r">${L.a}</th></tr></thead><tbody>${(inv.items || []).map(it => `<tr><td>${esc(it.d)}</td><td class="r">${qn(+it.q || 0)}</td><td class="r">${m(it.p)}</td><td class="r">${m(Math.round((+it.q || 0) * (it.p || 0)))}</td></tr>`).join('')}</tbody></table>
  <div class="sum"><div><span>${L.net}</span><span>${m(T.net)}</span></div>${T.small ? '' : `<div><span>${L.vat} ${T.rate}%</span><span>${m(T.vat)}</span></div>`}<div class="t"><span>${L.tot}</span><span>${m(T.total)}</span></div></div>
  <div class="note">${T.small ? L.small + '\n' : ''}${inv.due ? L.pay(dt(inv.due)) + '\n' : ''}${inv.notes ? '\n' + esc(inv.notes) + '\n' : ''}\n${L.thanks}</div>
  <div class="foot"><div>${esc(who)}${b.company && b.name ? '\n' + esc(b.name) : ''}\n${esc(b.address || '')}</div><div>${b.taxno ? L.taxno + ' ' + esc(b.taxno) : ''}${b.vatid ? '\n' + L.vatid + ' ' + esc(b.vatid) : ''}</div><div>${b.bank ? esc(b.bank) + '\n' : ''}${b.iban ? 'IBAN ' + esc(b.iban) : ''}${b.bic ? '\nBIC ' + esc(b.bic) : ''}</div></div></div>`;
}
function invPrint(inv) {
  let p = $('#print'); if (!p) { p = document.createElement('div'); p.id = 'print'; document.body.appendChild(p); }
  p.innerHTML = invHTML(inv);
  const root = document.documentElement; root.classList.add('printing');
  const done = () => { root.classList.remove('printing'); p.innerHTML = ''; removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  setTimeout(() => { try { window.print(); } catch (e) { done(); toast('Printing is not available here. Use Share file.'); } }, 60);
}
async function invShare(inv) {
  const L = INV_T[inv.lang === 'en' ? 'en' : 'de'];
  const html = `<!DOCTYPE html><html lang="${inv.lang === 'en' ? 'en' : 'de'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${L.inv} ${esc(inv.no)}</title><style>body{margin:0;padding:24px;background:#fff}@page{margin:16mm}${INV_CSS}</style></head><body>${invHTML(inv)}</body></html>`;
  const name = L.inv + '-' + inv.no.replace(/[^\w-]+/g, '_') + '.html';
  try { const file = new File([html], name, { type: 'text/html' }); if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch (err) { if (err && err.name === 'AbortError') return; }
  download(name, html, 'text/html');
}

// ---------- timer ticking ----------
setInterval(() => document.querySelectorAll('[data-since]').forEach(el => { const s = +el.dataset.since; if (s) el.textContent = fmtHours(+el.dataset.base + (Date.now() - s) / 60000); }), 20000);

// ---------- search ----------
function searchK(has) {
  let s = '';
  for (const type of ['client', 'project', 'invoice', 'person', 'trip', 'doc', 'asset']) {
    const rs = Store.list(type).filter(r => Object.entries(r).some(([k, v]) => typeof v === 'string' && !['id', 'type', 'src'].includes(k) && has(v)) || (r.items || []).some(it => has(it.d))).slice(0, 8);
    if (rs.length) s += `<h3 class="sec">${type === 'invoice' ? 'Invoices' : KINDS[type].many}</h3><div class="list">${rs.map(kItem).join('')}</div>`;
  }
  return s;
}

// ---------- actions ----------
Object.assign(ACT, {
  wtab: el => { S.wtab = el.dataset.k; if (S.tab !== 'work') S.tab = 'work'; render(); window.scrollTo(0, 0); },
  wst: el => { S.wst = el.dataset.k; render(); },
  wif: el => { S.wif = el.dataset.k; render(); },
  kList: el => kList(el.dataset.type),
  newK: el => { const type = el.dataset.type, pre = {}; S.kBack = el.closest('#sheet') && type !== 'project' ? type : null; if (el.dataset.client) pre.client = el.dataset.client; if (type === 'project') { pre.status = 'brief'; pre.rate = bizP().rate || 0; } kEdit(type, null, pre); },
  openK: el => { const r = Store.get(el.dataset.id); if (el.dataset.id === 'biz') { S.kBack = null; return kEdit('biz', 'biz'); } if (!r) return; S.kBack = el.closest('#sheet') && KINDS[r.type] ? (($('#sheetBody .sheethead h2') || {}).textContent === KINDS[r.type].many ? r.type : null) : null; kEdit(r.type, r.id); },
  saveK: () => kSave(),
  workAdd: () => { const wt = S.wtab || 'overview'; if (wt === 'pipeline') return kEdit('client', null, { stage: 'lead' }); if (wt === 'projects') return kEdit('project', null, { status: 'brief', rate: bizP().rate || 0 }); if (wt === 'invoices') return invEdit(); openSheet(head('Add') + `<div class="list"><button type="button" class="item" data-act="newK" data-type="client"><div class="t">🤝 Client or lead</div></button><button type="button" class="item" data-act="newK" data-type="project"><div class="t">📊 Project</div></button><button type="button" class="item" data-act="newInv"><div class="t">💶 Invoice</div></button><button type="button" class="item" data-act="newEvent" data-cal="business"><div class="t">📅 Business appointment</div></button></div>`); },
  newInv: el => { const pre = {}, d = (el && el.dataset) || {}; if (d.client) pre.client = d.client; if (d.project) { const p = Store.get(d.project); pre.project = p.id; pre.client = p.client || ''; pre.items = p.price ? [{ d: p.title, q: 1, p: p.price }] : p.rate ? [{ d: p.title, q: Math.round(runMins(p) / 60 * 100) / 100 || 1, p: p.rate }] : [{ d: p.title, q: 1, p: 0 }]; } S.kBack = null; invEdit(null, pre); },
  saveInv: () => saveInv(),
  invAdd: () => { $('#invItems').insertAdjacentHTML('beforeend', itemRow({ q: 1 })); const ins = $('#invItems').querySelectorAll('input[name=d]'); ins[ins.length - 1].focus(); },
  invDel: el => { const rows = $('#invItems').children; if (rows.length > 1) el.closest('.invit').remove(); else el.closest('.invit').querySelectorAll('input').forEach(i => { i.value = i.name === 'q' ? '1' : ''; }); invLive(); },
  invPrint: el => invPrint(Store.get(el.dataset.id)),
  invShare: el => invShare(Store.get(el.dataset.id)),
  invPaid: async el => { const inv = Store.get(el.dataset.id); inv.status = 'paid'; inv.paidOn = today(); const msg = await bookInv(inv); await Store.put(inv); toast('Paid.' + msg); render(); invEdit(inv.id); },
  invDup: async el => { const o = Store.get(el.dataset.id), c = JSON.parse(JSON.stringify(o)); delete c.id; delete c.created; delete c.updated; delete c.txn; delete c.paidOn; delete c.src; delete c.unread; Object.assign(c, { no: nextInvNo(), date: today(), due: ymd(new Date(Date.now() + (+bizP().terms || 14) * 864e5)), status: 'draft' }); await Store.put(c); toast('Duplicated as ' + c.no); render(); invEdit(c.id); },
  timer: async el => {
    const p = Store.get(el.dataset.id);
    if (p.runSince) { p.mins = Math.round((p.mins || 0) + (Date.now() - p.runSince) / 60000); delete p.runSince; toast('Stopped · ' + fmtHours(p.mins)); }
    else { for (const o of Store.list('project')) if (o.runSince && o.id !== p.id) { o.mins = Math.round((o.mins || 0) + (Date.now() - o.runSince) / 60000); delete o.runSince; await Store.put(o); } p.runSince = Date.now(); if (p.status === 'brief') p.status = 'doing'; toast('Timer started'); }
    await Store.put(p); render(); if (sheetOpen()) kEdit('project', p.id);
  },
  timerPick: () => { const ps = Store.list('project').filter(p => p.status !== 'done'); if (!ps.length) return kEdit('project', null, { status: 'doing', rate: bizP().rate || 0 }); openSheet(head('Start timer') + `<div class="list">${ps.map(p => `<button type="button" class="item" data-act="timer" data-id="${esc(p.id)}"><div class="t">▶ ${esc(p.title)}</div><div class="meta"><span>${esc(cTitle(Store.get(p.client)))}</span><span>${fmtHours(runMins(p))}</span></div></button>`).join('')}</div>`); },
  addMins: async el => { const v = prompt('Add time in hours (e.g. 1.5). Use a minus to remove.'); if (v == null) return; const h = parseFloat(String(v).replace(',', '.')); if (!isFinite(h)) return toast('Not a number'); const p = Store.get(el.dataset.id); p.mins = Math.max(0, Math.round((p.mins || 0) + h * 60)); await Store.put(p); render(); kEdit('project', p.id); },
  tripPack: async el => { const t = Store.get(el.dataset.id), n = { type: 'note', nb: 'Daily', title: 'Packing · ' + t.dest, body: TEMPLATES.packing[1]() + '\n\n' + fmtDay(t.from) + ' – ' + fmtDay(t.to) }; await Store.put(n); toast('Packing list created in Notes'); noteView(n.id); render(); }
});
function invLive() {
  const f = $('#sheetBody form[data-form="invoice"]'), box = $('#invTot'); if (!f || !box) return;
  box.innerHTML = invTotHTML(readInv(f));
}
document.addEventListener('input', e => {
  const f = e.target.closest && e.target.closest('form[data-form="invoice"]'); if (!f) return;
  if (e.target.name === 'client') { const c = Store.get(e.target.value), ta = f.billTo; if (c && (!ta.value.trim() || ta.dataset.auto === '1')) { ta.value = billFor(c); ta.dataset.auto = '1'; } }
  if (e.target.name === 'billTo') e.target.dataset.auto = '';
  invLive();
});
