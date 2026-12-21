'use strict';
// Cortex core: encoding helpers, IndexedDB, the encrypted vault, the record store and the inbox sync.
// Nothing in here ever sends user data anywhere: the only network calls read inbox/ files from this site.

const enc = new TextEncoder(), dec = new TextDecoder();
function b64(buf) { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); }
function ub64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
const b64url = buf => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = n => crypto.getRandomValues(new Uint8Array(n));
const uid = () => b64url(rand(9));

// ---------- storage: IndexedDB, or localStorage where IndexedDB is blocked (e.g. iOS Lockdown Mode) ----------
// Both only ever hold encrypted rows and the wrapped keys, never plaintext.
const LS = {
  key: (s, k) => 'cx:' + s + ':' + k,
  async get(s, k) { const v = localStorage.getItem(this.key(s, k)); return v == null ? undefined : JSON.parse(v); },
  async put(s, k, v) { localStorage.setItem(this.key(s, k), JSON.stringify(v)); },
  async del(s, k) { localStorage.removeItem(this.key(s, k)); },
  async all(s) { const p = 'cx:' + s + ':', o = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(p)) o.push(JSON.parse(localStorage.getItem(k))); } return o; },
  async clear(s) { const p = 'cx:' + s + ':', ks = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(p)) ks.push(k); } ks.forEach(k => localStorage.removeItem(k)); }
};
const IDB = {
  db: null, backend: 'none', idbError: '',
  async open() {
    try { await this.openIdb(); this.backend = 'indexeddb'; return; }
    catch (e) { this.idbError = (e && ((e.name && e.name !== 'Error' ? e.name + ': ' : '') + (e.message || ''))) || String(e); }
    try { localStorage.setItem('cx:probe', '1'); localStorage.removeItem('cx:probe'); }
    catch (e) { throw new Error('No storage available (IndexedDB: ' + this.idbError + ', localStorage: ' + (e.name || e.message) + ')'); }
    this.backend = 'localstorage';
    for (const m of ['get', 'put', 'del', 'all', 'clear']) this[m] = LS[m].bind(LS);
  },
  openIdb() {
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('indexedDB missing'));
      const t = setTimeout(() => rej(new Error('indexedDB timeout')), 4000);
      let r; try { r = indexedDB.open('cortex', 1); } catch (e) { clearTimeout(t); return rej(e); }
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('meta'); d.createObjectStore('rec'); };
      r.onsuccess = () => { clearTimeout(t); this.db = r.result; res(); };
      r.onerror = () => { clearTimeout(t); rej(r.error || new Error('indexedDB error')); };
      r.onblocked = () => { clearTimeout(t); rej(new Error('indexedDB blocked')); };
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode), s = t.objectStore(store);
      let out; const r = fn(s); if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = t.onabort = () => rej(t.error);
    });
  },
  get(s, k) { return this.tx(s, 'readonly', st => st.get(k)); },
  put(s, k, v) { return this.tx(s, 'readwrite', st => st.put(v, k)); },
  del(s, k) { return this.tx(s, 'readwrite', st => st.delete(k)); },
  all(s) { return this.tx(s, 'readonly', st => st.getAll()); },
  clear(s) { return this.tx(s, 'readwrite', st => st.clear()); }
};

// ---------- Vault ----------
// meta.vault = { salt, iter, iv, wrapped (data key under the password key), piv, encPriv (inbox private key under the data key), pub }
const ITER = 600000;
const Vault = {
  dek: null, priv: null, meta: null,
  async kek(pass, salt, iter) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  },
  async exists() { return !!(await IDB.get('meta', 'vault')); },
  async create(pass) {
    const salt = rand(16), kek = await this.kek(pass, salt, ITER);
    const dekRaw = rand(32), iv = rand(12);
    const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode('cortex-dek') }, kek, dekRaw);
    const dek = await crypto.subtle.importKey('raw', dekRaw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    dekRaw.fill(0);
    const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
    const piv = rand(12);
    const encPriv = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: piv, additionalData: enc.encode('cortex-priv') }, dek, enc.encode(JSON.stringify(jwk)));
    const pub = await crypto.subtle.exportKey('raw', kp.publicKey);
    const meta = { v: 1, salt: b64(salt), iter: ITER, iv: b64(iv), wrapped: b64(wrapped), piv: b64(piv), encPriv: b64(encPriv), pub: b64(pub) };
    await IDB.put('meta', 'vault', meta);
    this.meta = meta; this.dek = dek;
    this.priv = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  },
  async unwrap(pass, meta) {
    const kek = await this.kek(pass, ub64(meta.salt), meta.iter);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(meta.iv), additionalData: enc.encode('cortex-dek') }, kek, ub64(meta.wrapped)));
  },
  async unlock(pass) {
    const meta = await IDB.get('meta', 'vault');
    let dekRaw;
    try { dekRaw = await this.unwrap(pass, meta); } catch (e) { throw new Error('wrong'); }
    await this.openRaw(dekRaw, meta);
  },
  async openRaw(dekRaw, meta) {
    const dek = await crypto.subtle.importKey('raw', dekRaw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    dekRaw.fill(0);
    const jwk = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(meta.piv), additionalData: enc.encode('cortex-priv') }, dek, ub64(meta.encPriv))));
    this.priv = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    this.meta = meta; this.dek = dek;
  },
  async changePass(oldPass, newPass) {
    const meta = await IDB.get('meta', 'vault');
    let dekRaw;
    try { dekRaw = await this.unwrap(oldPass, meta); } catch (e) { throw new Error('wrong'); }
    const salt = rand(16), iv = rand(12), kek = await this.kek(newPass, salt, ITER);
    const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode('cortex-dek') }, kek, dekRaw);
    dekRaw.fill(0);
    Object.assign(meta, { salt: b64(salt), iter: ITER, iv: b64(iv), wrapped: b64(wrapped) });
    await IDB.put('meta', 'vault', meta); this.meta = meta;
  },
  lock() { this.dek = null; this.priv = null; },
  pairCode() { return 'cortex-pub:' + b64url(ub64(this.meta.pub)); },
  async seal(obj) {
    const iv = rand(12);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(obj.id) }, this.dek, enc.encode(JSON.stringify(obj)));
    return { id: obj.id, iv: b64(iv), ct: b64(ct) };
  },
  async open(box) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(box.iv), additionalData: enc.encode(box.id) }, this.dek, ub64(box.ct));
    return JSON.parse(dec.decode(pt));
  },
  // Inbox envelope from Claude: ECDH P-256 (ephemeral key) + HKDF-SHA256 + AES-256-GCM
  async openInbox(env) {
    const epk = await crypto.subtle.importKey('raw', ub64(env.epk), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: epk }, this.priv, 256);
    const hk = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('cortex-inbox-v1'), info: enc.encode(env.id) }, hk, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(env.iv), additionalData: enc.encode(env.id) }, key, ub64(env.ct));
    return JSON.parse(dec.decode(pt));
  }
};

// ---------- Face ID / Touch ID ----------
// A passkey with the WebAuthn PRF extension yields a secret only after Face ID succeeds.
// That secret (via HKDF) wraps a second copy of the data key: Face ID really opens the vault,
// it is not a switch in front of it. The password copy stays as the fallback.
const Bio = {
  supported() { return !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create); },
  async prf(cid, salt) {
    const cred = await navigator.credentials.get({ publicKey: { challenge: rand(32), rpId: location.hostname, allowCredentials: [{ type: 'public-key', id: cid }], userVerification: 'required', timeout: 60000, extensions: { prf: { eval: { first: salt } } } } });
    const r = cred && cred.getClientExtensionResults().prf;
    if (!r || !r.results || !r.results.first) throw new Error('noprf');
    return new Uint8Array(r.results.first);
  },
  async key(out) {
    const hk = await crypto.subtle.importKey('raw', out, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('cortex-bio-v1'), info: enc.encode('dek') }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  },
  // Setup runs in steps because Safari only allows a passkey prompt right after a tap:
  // 1. check(pass) verifies the password (slow PBKDF2) and holds the data key for 2 minutes,
  // 2. register() creates the passkey (tap), 3. confirm() reads the PRF secret if step 2 did not return it (tap).
  pend: null,
  async check(pass) {
    const meta = await IDB.get('meta', 'vault');
    let dekRaw; try { dekRaw = await Vault.unwrap(pass, meta); } catch (e) { throw new Error('wrong'); }
    this.drop(); this.pend = { dekRaw, meta, t: setTimeout(() => this.drop(), 120000) };
  },
  drop() { if (this.pend) { clearTimeout(this.pend.t); if (this.pend.dekRaw) this.pend.dekRaw.fill(0); this.pend = null; } },
  async register() {
    const p = this.pend; if (!p) throw new Error('expired');
    const salt = rand(32);
    const cred = await navigator.credentials.create({ publicKey: {
      rp: { name: 'Cortex', id: location.hostname }, user: { id: rand(16), name: 'Cortex vault', displayName: 'Cortex' }, challenge: rand(32),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
      timeout: 60000, extensions: { prf: { eval: { first: salt } } } } });
    const ext = cred.getClientExtensionResults().prf || {};
    if (ext.enabled === false) { this.drop(); throw new Error('noprf'); }
    p.cid = new Uint8Array(cred.rawId); p.salt = salt;
    if (ext.results && ext.results.first) { await this.finish(new Uint8Array(ext.results.first)); return true; }
    return false; // needs confirm()
  },
  async confirm() {
    const p = this.pend; if (!p || !p.cid) throw new Error('expired');
    await this.finish(await this.prf(p.cid, p.salt));
  },
  async finish(out) {
    const p = this.pend;
    try {
      const k = await this.key(out); out.fill(0);
      const iv = rand(12);
      const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode('cortex-dek-bio') }, k, p.dekRaw);
      const meta = await IDB.get('meta', 'vault');
      meta.bio = { v: 1, cid: b64(p.cid), salt: b64(p.salt), iv: b64(iv), wrapped: b64(wrapped) };
      await IDB.put('meta', 'vault', meta); Vault.meta = meta;
    } finally { this.drop(); }
  },
  async disable() { const meta = await IDB.get('meta', 'vault'); delete meta.bio; await IDB.put('meta', 'vault', meta); Vault.meta = meta; },
  async enabled() { const m = await IDB.get('meta', 'vault'); return !!(m && m.bio); },
  async unlock() {
    const meta = await IDB.get('meta', 'vault'); if (!meta || !meta.bio) throw new Error('nobio');
    const out = await this.prf(ub64(meta.bio.cid), ub64(meta.bio.salt));
    const k = await this.key(out); out.fill(0);
    let dekRaw;
    try { dekRaw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(meta.bio.iv), additionalData: enc.encode('cortex-dek-bio') }, k, ub64(meta.bio.wrapped))); }
    catch (e) { throw new Error('biofail'); }
    await Vault.openRaw(dekRaw, meta);
  }
};

// ---------- wipe code ----------
// A 6-digit code that, typed on the lock screen, erases everything on this device at once.
// Only a salted PBKDF2 hash is stored (it must be checkable while locked). It can never equal the password.
const Wipe = {
  async hash(code, salt, iter) {
    const base = await crypto.subtle.importKey('raw', enc.encode('cortex-wipe:' + code), 'PBKDF2', false, ['deriveBits']);
    return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, 256));
  },
  async enabled() { const m = await IDB.get('meta', 'vault'); return !!(m && m.wipe); },
  async set(code) {
    if (!/^\d{6}$/.test(code)) throw new Error('format');
    const meta = await IDB.get('meta', 'vault');
    let same = false; try { const r = await Vault.unwrap(code, meta); r.fill(0); same = true; } catch (e) { }
    if (same) throw new Error('same');
    const salt = rand(16), iter = 200000;
    meta.wipe = { v: 1, salt: b64(salt), iter, h: await this.hash(code, salt, iter) };
    await IDB.put('meta', 'vault', meta); Vault.meta = meta;
  },
  async clear() { const meta = await IDB.get('meta', 'vault'); delete meta.wipe; await IDB.put('meta', 'vault', meta); Vault.meta = meta; },
  async check(code) {
    if (!/^\d{6}$/.test(code)) return false;
    const meta = await IDB.get('meta', 'vault'); if (!meta || !meta.wipe) return false;
    return (await this.hash(code, ub64(meta.wipe.salt), meta.wipe.iter)) === meta.wipe.h;
  },
  async run() {
    await eraseAll();
    try { const ks = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('cx')) ks.push(k); } ks.forEach(k => localStorage.removeItem(k)); sessionStorage.clear(); } catch (e) { }
  }
};

// ---------- Store (decrypted records live in memory only while unlocked) ----------
const Store = {
  recs: new Map(),
  async load() {
    this.recs.clear();
    for (const row of await IDB.all('rec')) {
      try { const r = await Vault.open(row); this.recs.set(r.id, r); } catch (e) { console.warn('unreadable record', row.id); }
    }
  },
  list(type) { const o = []; for (const r of this.recs.values()) if (r.type === type) o.push(r); return o; },
  get(id) { return this.recs.get(id); },
  async put(r, keepTime) {
    if (!r.id) r.id = uid();
    const now = Date.now();
    if (!r.created) r.created = now;
    if (!keepTime || !r.updated) r.updated = now;
    this.recs.set(r.id, r);
    await IDB.put('rec', r.id, await Vault.seal(r));
    return r;
  },
  async del(id) { this.recs.delete(id); await IDB.del('rec', id); },
  sys() { return this.get('sys') || { id: 'sys', type: 'sys', seen: [], lockMin: 5, notebooks: ['Daily', 'System', 'Ideas', 'Projects'], lastSync: 0 }; },
  clear() { this.recs.clear(); }
};

// ---------- Inbox sync (read-only: fetches encrypted files that Claude placed in inbox/) ----------
const ALLOWED_TYPES = new Set(['note', 'map', 'event', 'account', 'category', 'txn', 'recurring', 'habit', 'goal', 'client', 'project', 'invoice', 'person', 'trip', 'doc', 'asset']);
async function applyInbox(msg, ts) {
  let n = 0;
  for (const op of msg.ops || []) {
    if (op.op === 'put' && op.rec && ALLOWED_TYPES.has(op.rec.type) && typeof op.rec.id === 'string') {
      const cur = Store.get(op.rec.id);
      const rec = Object.assign({}, op.rec, { src: 'claude' });
      rec.updated = rec.updated || ts || Date.now();
      if (cur && (cur.updated || 0) > rec.updated) continue; // you edited it after Claude: keep yours
      if (!cur || cur.updated !== rec.updated) rec.unread = true;
      await Store.put(rec, true); n++;
    } else if (op.op === 'del' && typeof op.id === 'string' && op.id !== 'sys') {
      const cur = Store.get(op.id);
      if (cur && cur.src === 'claude') { await Store.del(op.id); n++; }
    }
  }
  return n;
}
async function syncInbox() {
  if (!navigator.onLine) return { offline: true, n: 0 };
  const sys = Store.sys();
  const seen = new Set(sys.seen || []);
  let idx;
  try {
    const r = await fetch('inbox/index.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return { n: 0, err: 'HTTP ' + r.status };
    idx = await r.json();
  } catch (e) { return { n: 0, err: 'offline' }; }
  let n = 0, skipped = 0;
  for (const it of (idx.items || [])) {
    if (seen.has(it.id) || !/^[A-Za-z0-9_-]{6,64}$/.test(it.id)) continue;
    try {
      const env = await (await fetch('inbox/' + it.id + '.json', { cache: 'no-store' })).json();
      if (env.id !== it.id) throw new Error('id mismatch');
      const msg = await Vault.openInbox(env);
      n += await applyInbox(msg, it.ts);
      seen.add(it.id);
    } catch (e) {
      // OperationError = encrypted for another key (e.g. before a reinstall): never retry
      if (e && e.name === 'OperationError') { seen.add(it.id); skipped++; }
    }
  }
  sys.seen = [...seen]; sys.lastSync = Date.now();
  await Store.put(sys);
  return { n, skipped };
}

// ---------- Backup (stays encrypted with your password) ----------
async function exportBackup() {
  const meta = await IDB.get('meta', 'vault');
  const rows = await IDB.all('rec');
  return JSON.stringify({ cortexBackup: 1, at: new Date().toISOString(), meta, rows });
}
async function importBackup(text, pass) {
  const b = JSON.parse(text);
  if (b.cortexBackup !== 1 || !b.meta || !Array.isArray(b.rows)) throw new Error('not a Cortex backup');
  await Vault.unwrap(pass, b.meta).catch(() => { throw new Error('wrong password for this backup'); });
  await IDB.clear('rec');
  for (const row of b.rows) await IDB.put('rec', row.id, row);
  delete b.meta.bio; // a Face ID key belongs to the install that made it
  await IDB.put('meta', 'vault', b.meta);
}
async function eraseAll() { await IDB.clear('rec'); await IDB.clear('meta'); }
