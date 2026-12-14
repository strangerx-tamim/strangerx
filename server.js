'use strict';
/* STRANGERX — Meet. Chat. Connect.
   Single Node.js app: Express + Socket.IO + WebRTC signaling.
   Storage: PostgreSQL when DATABASE_URL is set (Neon/Supabase free tier),
   otherwise a local JSON file (data/state.json) for testing only. */
const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const APP_URL = process.env.APP_URL || '';
const IS_PROD = process.env.NODE_ENV === 'production' || !!process.env.RENDER;

/* ---------------- storage layer ----------------
   Collections are stored as JSONB rows in Postgres (one table per collection,
   auto-created on boot) or in a local JSON file. In-memory cache, write-through. */
const COLLECTIONS = ['users', 'sessions', 'vip_codes', 'reports', 'blocks', 'usage', 'audit', 'contact_messages'];
const store = { data: {}, settings: null, pool: null, file: null };
COLLECTIONS.forEach(c => { store.data[c] = new Map(); });

async function storeInit() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg');
    store.pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false },
      max: 5,
    });
    for (const c of COLLECTIONS) {
      await store.pool.query(`CREATE TABLE IF NOT EXISTS sx_${c} (id TEXT PRIMARY KEY, data JSONB NOT NULL)`);
      const { rows } = await store.pool.query(`SELECT id, data FROM sx_${c}`);
      rows.forEach(r => store.data[c].set(r.id, r.data));
    }
    await store.pool.query('CREATE TABLE IF NOT EXISTS sx_settings (id TEXT PRIMARY KEY, data JSONB NOT NULL)');
    const s = await store.pool.query("SELECT data FROM sx_settings WHERE id='main'");
    store.settings = s.rows[0] ? s.rows[0].data : null;
    console.log('[STRANGERX] Connected to PostgreSQL.');
  } else {
    const dir = path.join(__dirname, 'data');
    fs.mkdirSync(dir, { recursive: true });
    store.file = path.join(dir, 'state.json');
    if (fs.existsSync(store.file)) {
      try {
        const raw = JSON.parse(fs.readFileSync(store.file, 'utf8'));
        COLLECTIONS.forEach(c => (raw[c] || []).forEach(o => store.data[c].set(o._id, o)));
        store.settings = raw.settings || null;
      } catch (e) { console.error('state.json unreadable, starting fresh:', e.message); }
    }
    console.log('[STRANGERX] No DATABASE_URL — using local data/state.json (testing only, data lost on most free hosts).');
  }
  if (!store.settings) { store.settings = defaultSettings(); await saveSettings(); }
  store.settings = Object.assign(defaultSettings(), store.settings);
}
function defaultSettings() {
  return {
    telegramUrl: '', announcement: '', maintenance: false,
    freeDailyConnections: 10, vipDailyConnections: 100,
    freeDailyMessages: 300, vipDailyMessages: 10000,
  };
}
let fileSaveTimer = null;
function persistFile() {
  if (!store.file) return;
  clearTimeout(fileSaveTimer);
  fileSaveTimer = setTimeout(() => {
    const out = { settings: store.settings };
    COLLECTIONS.forEach(c => { out[c] = [...store.data[c].values()]; });
    fs.writeFileSync(store.file, JSON.stringify(out, null, 1));
  }, 150);
}
async function put(coll, obj) {
  store.data[coll].set(obj._id, obj);
  if (store.pool) {
    await store.pool.query(
      `INSERT INTO sx_${coll} (id, data) VALUES ($1,$2) ON CONFLICT (id) DO UPDATE SET data=$2`,
      [obj._id, JSON.stringify(obj)]);
  } else persistFile();
  return obj;
}
async function del(coll, id) {
  store.data[coll].delete(id);
  if (store.pool) await store.pool.query(`DELETE FROM sx_${coll} WHERE id=$1`, [id]);
  else persistFile();
}
async function saveSettings() {
  if (store.pool) {
    await store.pool.query(
      "INSERT INTO sx_settings (id, data) VALUES ('main',$1) ON CONFLICT (id) DO UPDATE SET data=$1",
      [JSON.stringify(store.settings)]);
  } else persistFile();
}
const all = coll => [...store.data[coll].values()];
const get = (coll, id) => store.data[coll].get(id) || null;

/* ---------------- helpers ---------------- */
const uid = () => crypto.randomBytes(12).toString('hex');
const now = () => Date.now();
const todayUTC = () => new Date().toISOString().slice(0, 10);
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 200);
function hashSecret(secret, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(secret), salt, 64).toString('hex');
  return { salt, hash };
}
function verifySecret(secret, salt, hash) {
  if (!salt || !hash) return false;
  const h = crypto.scryptSync(String(secret), salt, 64);
  const orig = Buffer.from(hash, 'hex');
  return h.length === orig.length && crypto.timingSafeEqual(h, orig);
}
const isVip = u => !!(u && u.vipUntil && u.vipUntil > now());
function audit(actor, action, details) {
  put('audit', { _id: uid(), actor: actor ? actor.username : 'system', action, details: clean(details, 500), at: now() }).catch(() => {});
}
/* simple in-memory rate limiter */
const rlBuckets = new Map();
function rateLimit(key, limit, windowMs) {
  const t = now();
  const b = (rlBuckets.get(key) || []).filter(x => t - x < windowMs);
  if (b.length >= limit) { rlBuckets.set(key, b); return false; }
  b.push(t); rlBuckets.set(key, b); return true;
}
function usageFor(userId) {
  const id = userId + ':' + todayUTC();
  let u = get('usage', id);
  if (!u) { u = { _id: id, userId, date: todayUTC(), connections: 0, messages: 0 }; store.data.usage.set(id, u); }
  return u;
}
function limitsFor(user) {
  const s = store.settings;
  return isVip(user)
    ? { connections: s.vipDailyConnections, messages: s.vipDailyMessages }
    : { connections: s.freeDailyConnections, messages: s.freeDailyMessages };
}
function publicProfile(user, viewer) {
  if (!user) return null;
  const self = viewer && viewer._id === user._id;
  const canSee = self || isVip(viewer);
  const p = user.privacy || {};
  const out = {
    id: user._id, username: user.username, displayName: user.displayName || user.username,
    vip: isVip(user), role: user.role, createdAt: user.createdAt,
    language: user.language || '', locked: !canSee,
  };
  if (canSee) {
    if (self || p.photo !== false) out.avatar = user.avatar || '';
    if (self || p.bio !== false) out.bio = user.bio || '';
    if (self || p.country !== false) out.country = user.country || '';
    if (self || p.interests !== false) out.interests = user.interests || [];
    if (self || p.age === true) out.age = user.age;
    if (self || p.gender === true) out.gender = user.gender || '';
  } else {
    out.avatar = ''; out.bio = ''; out.country = ''; out.interests = [];
  }
  return out;
}
function selfProfile(user) {
  const u = publicProfile(user, user);
  const usage = usageFor(user._id);
  return Object.assign(u, {
    email: user.email, age: user.age, gender: user.gender || '', privacy: user.privacy || {},
    vipUntil: user.vipUntil || null, status: user.status,
    usage: { connections: usage.connections, messages: usage.messages },
    limits: limitsFor(user),
  });
}

/* ---------------- app & auth ---------------- */
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1.2mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  next();
});
app.use(express.static(path.join(__dirname, 'public'), { maxAge: IS_PROD ? '1h' : 0 }));

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
async function createSession(res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await put('sessions', { _id: tokenHash, userId: user._id, createdAt: now(), expiresAt: now() + 30 * 24 * 3600 * 1000 });
  res.setHeader('Set-Cookie',
    `sx_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}${IS_PROD ? '; Secure' : ''}`);
}
function userFromToken(token) {
  if (!token) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const s = get('sessions', tokenHash);
  if (!s || s.expiresAt < now()) return null;
  const u = get('users', s.userId);
  if (!u || u.status === 'banned') return null;
  return u;
}
function authUser(req) { return userFromToken(parseCookies(req).sx_session); }
function requireAuth(req, res, next) {
  const u = authUser(req);
  if (!u) return res.status(401).json({ error: 'Please log in first.' });
  if (u.status === 'suspended') return res.status(403).json({ error: 'Your account is suspended. Contact the administrator.' });
  if (store.settings.maintenance && u.role !== 'admin')
    return res.status(503).json({ error: 'STRANGERX is under maintenance. Please come back soon.' });
  req.user = u; next();
}
function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
    next();
  });
}
const findByEmail = email => all('users').find(u => u.email === email) || null;
const findByUsername = name => all('users').find(u => u.username.toLowerCase() === String(name).toLowerCase()) || null;

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'STRANGERX', time: new Date().toISOString() }));
app.get('/api/config', (req, res) => res.json({
  telegramUrl: store.settings.telegramUrl, announcement: store.settings.announcement,
  maintenance: store.settings.maintenance,
  freeDailyConnections: store.settings.freeDailyConnections,
  vipDailyConnections: store.settings.vipDailyConnections,
  gifEnabled: !!process.env.TENOR_API_KEY,
}));
app.get('/api/stats', (req, res) => res.json({
  online: onlineCount(), registered: all('users').length, activeChats: rooms.size,
}));
app.get('/api/ice', (req, res) => {
  const iceServers = [{ urls: (process.env.STUN_URLS || 'stun:stun.l.google.com:19302').split(',').map(s => s.trim()).filter(Boolean) }];
  if (process.env.TURN_URL) iceServers.push({
    urls: process.env.TURN_URL, username: process.env.TURN_USERNAME || '', credential: process.env.TURN_CREDENTIAL || '',
  });
  res.json({ iceServers, turnConfigured: !!process.env.TURN_URL });
});

app.post('/api/register', async (req, res) => {
  try {
    if (!rateLimit('reg:' + req.ip, 10, 3600 * 1000)) return res.status(429).json({ error: 'Too many registrations. Try again later.' });
    const b = req.body || {};
    const email = clean(b.email, 120).toLowerCase();
    const username = clean(b.username, 24);
    const password = String(b.password || '');
    const age = parseInt(b.age, 10);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) return res.status(400).json({ error: 'Username must be 3–24 letters, numbers or underscores.' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    if (!age || age < 18) return res.status(400).json({ error: 'STRANGERX is 18+ only.' });
    if (b.confirm18 !== true) return res.status(400).json({ error: 'Please confirm you are 18 or older.' });
    if (findByEmail(email)) return res.status(409).json({ error: 'That email is already registered. Log in instead.' });
    if (findByUsername(username)) return res.status(409).json({ error: 'That username is taken.' });
    const pw = hashSecret(password);
    const recoveryCode = 'SX-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    const rec = hashSecret(recoveryCode);
    const isFirst = all('users').length === 0;
    const user = {
      _id: uid(), email, username, displayName: clean(b.displayName, 40) || username,
      passwordSalt: pw.salt, passwordHash: pw.hash, recoverySalt: rec.salt, recoveryHash: rec.hash,
      age, country: clean(b.country, 60), gender: clean(b.gender, 30), language: clean(b.language, 40),
      bio: clean(b.bio, 280),
      interests: Array.isArray(b.interests) ? b.interests.map(i => clean(i, 30)).filter(Boolean).slice(0, 10) : [],
      avatar: '', privacy: { photo: true, bio: true, country: true, interests: true, age: false, gender: false },
      role: isFirst ? 'admin' : 'user', status: 'active', vipUntil: null, createdAt: now(), lastSeen: now(),
    };
    await put('users', user);
    await createSession(res, user);
    audit(user, 'register', isFirst ? 'First account — became admin' : '');
    res.json({ user: selfProfile(user), recoveryCode, isAdmin: isFirst });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Registration failed. Please retry.' }); }
});

app.post('/api/login', async (req, res) => {
  const b = req.body || {};
  const id = clean(b.identifier, 120).toLowerCase();
  if (!rateLimit('login:' + req.ip + ':' + id, 20, 15 * 60 * 1000))
    return res.status(429).json({ error: 'Too many login attempts. Wait 15 minutes.' });
  const user = findByEmail(id) || findByUsername(id);
  if (!user || !verifySecret(String(b.password || ''), user.passwordSalt, user.passwordHash))
    return res.status(401).json({ error: 'Wrong email/username or password.' });
  if (user.status === 'banned') return res.status(403).json({ error: 'This account has been banned.' });
  if (user.status === 'suspended') return res.status(403).json({ error: 'This account is suspended.' });
  if (store.settings.maintenance && user.role !== 'admin')
    return res.status(503).json({ error: 'STRANGERX is under maintenance. Please come back soon.' });
  user.lastSeen = now(); await put('users', user);
  await createSession(res, user);
  res.json({ user: selfProfile(user) });
});

app.post('/api/logout', async (req, res) => {
  const token = parseCookies(req).sx_session;
  if (token) await del('sessions', crypto.createHash('sha256').update(token).digest('hex'));
  res.setHeader('Set-Cookie', 'sx_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

app.post('/api/forgot', async (req, res) => {
  /* Without an email service, password reset uses the one-time recovery code
     shown at registration. Add SMTP env vars + a mailer for email reset. */
  const b = req.body || {};
  const email = clean(b.email, 120).toLowerCase();
  if (!rateLimit('forgot:' + req.ip, 10, 3600 * 1000)) return res.status(429).json({ error: 'Too many attempts.' });
  const user = findByEmail(email);
  const newPassword = String(b.newPassword || '');
  if (newPassword.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  if (!user || !verifySecret(clean(b.recoveryCode, 40).toUpperCase(), user.recoverySalt, user.recoveryHash))
    return res.status(401).json({ error: 'Email or recovery code is incorrect.' });
  const pw = hashSecret(newPassword);
  user.passwordSalt = pw.salt; user.passwordHash = pw.hash;
  const recoveryCode = 'SX-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  const rec = hashSecret(recoveryCode);
  user.recoverySalt = rec.salt; user.recoveryHash = rec.hash;
  await put('users', user);
  for (const s of all('sessions').filter(s => s.userId === user._id)) await del('sessions', s._id);
  audit(user, 'password-reset', '');
  res.json({ ok: true, recoveryCode });
});

app.get('/api/me', requireAuth, (req, res) => res.json({ user: selfProfile(req.user) }));

app.put('/api/profile', requireAuth, async (req, res) => {
  const b = req.body || {}; const u = req.user;
  if (b.displayName !== undefined) u.displayName = clean(b.displayName, 40) || u.username;
  if (b.bio !== undefined) u.bio = clean(b.bio, 280);
  if (b.country !== undefined) u.country = clean(b.country, 60);
  if (b.gender !== undefined) u.gender = clean(b.gender, 30);
  if (b.language !== undefined) u.language = clean(b.language, 40);
  if (Array.isArray(b.interests)) u.interests = b.interests.map(i => clean(i, 30)).filter(Boolean).slice(0, 10);
  if (b.avatar !== undefined) {
    const a = String(b.avatar || '');
    if (a && !/^data:image\/(png|jpe?g|webp);base64,/.test(a)) return res.status(400).json({ error: 'Profile picture must be a PNG/JPG/WebP image.' });
    if (a.length > 400000) return res.status(400).json({ error: 'Profile picture is too large (max ~300KB).' });
    u.avatar = a;
  }
  if (b.privacy && typeof b.privacy === 'object') {
    u.privacy = Object.assign({}, u.privacy, {
      photo: !!b.privacy.photo, bio: !!b.privacy.bio, country: !!b.privacy.country,
      interests: !!b.privacy.interests, age: !!b.privacy.age, gender: !!b.privacy.gender,
    });
  }
  await put('users', u);
  res.json({ user: selfProfile(u) });
});

app.delete('/api/account', requireAuth, async (req, res) => {
  const u = req.user;
  if (!verifySecret(String((req.body || {}).password || ''), u.passwordSalt, u.passwordHash))
    return res.status(401).json({ error: 'Password is incorrect.' });
  for (const s of all('sessions').filter(s => s.userId === u._id)) await del('sessions', s._id);
  for (const b of all('blocks').filter(b => b.userId === u._id || b.blockedId === u._id)) await del('blocks', b._id);
  await del('users', u._id);
  audit(u, 'account-deleted', '');
  res.setHeader('Set-Cookie', 'sx_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

/* ---------------- VIP codes ---------------- */
function generateCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) suffix += alphabet[bytes[i] % alphabet.length];
  return `SX-VIP-${new Date().getFullYear()}-${suffix}`;
}
app.post('/api/vip/redeem', requireAuth, async (req, res) => {
  const u = req.user;
  if (!rateLimit('redeem:' + u._id, 10, 3600 * 1000))
    return res.status(429).json({ error: 'Too many code attempts. Try again in an hour.' });
  const codeText = clean((req.body || {}).code, 40).toUpperCase();
  const code = all('vip_codes').find(c => c.code === codeText);
  if (!code) return res.status(404).json({ error: 'That VIP code does not exist.' });
  if (!code.active) return res.status(400).json({ error: 'That VIP code is disabled.' });
  if (code.expiresAt && code.expiresAt < now()) return res.status(400).json({ error: 'That VIP code has expired.' });
  if (code.usedCount >= code.maxUses) return res.status(400).json({ error: 'That VIP code has reached its usage limit.' });
  if (code.redemptions.some(r => r.userId === u._id))
    return res.status(400).json({ error: 'You have already redeemed this code.' });
  /* Single-instance server: this check-and-update is atomic in-process. */
  code.usedCount += 1;
  code.redemptions.push({ userId: u._id, username: u.username, at: now() });
  await put('vip_codes', code);
  const base = isVip(u) ? u.vipUntil : now();
  u.vipUntil = base + code.durationDays * 24 * 3600 * 1000;
  await put('users', u);
  audit(u, 'vip-redeem', code.code + ' +' + code.durationDays + 'd');
  res.json({ ok: true, user: selfProfile(u), message: `VIP activated for ${code.durationDays} days. Enjoy STRANGERX VIP!` });
});

/* ---------------- contact & GIF ---------------- */
app.post('/api/contact', async (req, res) => {
  if (!rateLimit('contact:' + req.ip, 5, 3600 * 1000)) return res.status(429).json({ error: 'Too many messages.' });
  const b = req.body || {};
  const message = clean(b.message, 2000);
  if (message.length < 5) return res.status(400).json({ error: 'Write a slightly longer message.' });
  await put('contact_messages', {
    _id: uid(), name: clean(b.name, 80), email: clean(b.email, 120), message, at: now(), status: 'new',
  });
  res.json({ ok: true });
});
app.get('/api/gif', requireAuth, async (req, res) => {
  if (!process.env.TENOR_API_KEY) return res.status(501).json({ error: 'GIF search is not configured (add TENOR_API_KEY).' });
  try {
    const q = encodeURIComponent(clean(req.query.q, 60) || 'funny');
    const r = await fetch(`https://tenor.googleapis.com/v2/search?q=${q}&key=${process.env.TENOR_API_KEY}&limit=18&contentfilter=high&media_filter=tinygif`);
    const data = await r.json();
    const gifs = (data.results || []).map(g => g.media_formats && g.media_formats.tinygif && g.media_formats.tinygif.url).filter(Boolean);
    res.json({ gifs });
  } catch (e) { res.status(502).json({ error: 'GIF provider unavailable.' }); }
});

/* ---------------- admin ---------------- */
app.get('/api/admin/stats', requireAdmin, (req, res) => {
  const users = all('users');
  const today = todayUTC();
  const todayUsage = all('usage').filter(u => u.date === today);
  res.json({
    totalUsers: users.length, online: onlineCount(), activeChats: rooms.size,
    vipUsers: users.filter(isVip).length,
    expiredVip: users.filter(u => u.vipUntil && u.vipUntil <= now()).length,
    redeemedCodes: all('vip_codes').reduce((n, c) => n + c.usedCount, 0),
    openReports: all('reports').filter(r => r.status === 'open').length,
    todayConnections: todayUsage.reduce((n, u) => n + u.connections, 0),
    todayMessages: todayUsage.reduce((n, u) => n + u.messages, 0),
    contactMessages: all('contact_messages').filter(m => m.status === 'new').length,
  });
});
app.get('/api/admin/codes', requireAdmin, (req, res) => {
  res.json({ codes: all('vip_codes').sort((a, b) => b.createdAt - a.createdAt) });
});
app.post('/api/admin/codes', requireAdmin, async (req, res) => {
  const b = req.body || {};
  const count = Math.min(Math.max(parseInt(b.count, 10) || 1, 1), 100);
  const durationDays = Math.min(Math.max(parseInt(b.durationDays, 10) || 30, 1), 3650);
  const maxUses = Math.min(Math.max(parseInt(b.maxUses, 10) || 1, 1), 10000);
  const expiresAt = b.expiresAt ? new Date(b.expiresAt).getTime() : null;
  const made = [];
  for (let i = 0; i < count; i++) {
    let codeText = generateCode();
    while (all('vip_codes').some(c => c.code === codeText)) codeText = generateCode();
    const code = {
      _id: uid(), code: codeText, durationDays, maxUses, usedCount: 0,
      expiresAt: expiresAt && !isNaN(expiresAt) ? expiresAt : null,
      active: true, createdAt: now(), createdBy: req.user.username, redemptions: [],
    };
    await put('vip_codes', code); made.push(code);
  }
  audit(req.user, 'codes-generated', count + ' x ' + durationDays + 'd');
  res.json({ codes: made });
});
app.patch('/api/admin/codes/:id', requireAdmin, async (req, res) => {
  const code = get('vip_codes', req.params.id);
  if (!code) return res.status(404).json({ error: 'Code not found.' });
  if ((req.body || {}).active !== undefined) code.active = !!(req.body || {}).active;
  await put('vip_codes', code);
  audit(req.user, code.active ? 'code-enabled' : 'code-disabled', code.code);
  res.json({ code });
});
app.delete('/api/admin/codes/:id', requireAdmin, async (req, res) => {
  const code = get('vip_codes', req.params.id);
  if (code) { await del('vip_codes', code._id); audit(req.user, 'code-deleted', code.code); }
  res.json({ ok: true });
});
app.get('/api/admin/users', requireAdmin, (req, res) => {
  const q = clean(req.query.q, 60).toLowerCase();
  let users = all('users').sort((a, b) => b.createdAt - a.createdAt);
  if (q) users = users.filter(u => u.username.toLowerCase().includes(q) || u.email.includes(q));
  res.json({
    users: users.slice(0, 200).map(u => ({
      id: u._id, username: u.username, email: u.email, displayName: u.displayName,
      country: u.country, role: u.role, status: u.status, vip: isVip(u), vipUntil: u.vipUntil,
      createdAt: u.createdAt, lastSeen: u.lastSeen,
    })),
  });
});
app.patch('/api/admin/users/:id', requireAdmin, async (req, res) => {
  const u = get('users', req.params.id);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const b = req.body || {};
  if (u._id === req.user._id && (b.status || b.role))
    return res.status(400).json({ error: 'You cannot suspend/ban or demote yourself.' });
  if (b.status && ['active', 'suspended', 'banned'].includes(b.status)) u.status = b.status;
  if (b.role && ['user', 'admin'].includes(b.role)) u.role = b.role;
  if (b.grantVipDays) {
    const days = Math.min(Math.max(parseInt(b.grantVipDays, 10) || 0, 0), 3650);
    u.vipUntil = (isVip(u) ? u.vipUntil : now()) + days * 24 * 3600 * 1000;
  }
  if (b.revokeVip) u.vipUntil = null;
  await put('users', u);
  if (u.status !== 'active') {
    for (const s of all('sessions').filter(s => s.userId === u._id)) await del('sessions', s._id);
    disconnectUserSockets(u._id, 'Your account status changed. Please log in again.');
  }
  audit(req.user, 'user-updated', u.username + ' ' + JSON.stringify(b).slice(0, 200));
  res.json({ ok: true });
});
app.get('/api/admin/reports', requireAdmin, (req, res) => {
  res.json({ reports: all('reports').sort((a, b) => b.createdAt - a.createdAt).slice(0, 200) });
});
app.patch('/api/admin/reports/:id', requireAdmin, async (req, res) => {
  const r = get('reports', req.params.id);
  if (!r) return res.status(404).json({ error: 'Report not found.' });
  const status = clean((req.body || {}).status, 20);
  if (['open', 'reviewed', 'actioned', 'dismissed'].includes(status)) r.status = status;
  await put('reports', r);
  audit(req.user, 'report-' + r.status, r._id);
  res.json({ report: r });
});
app.get('/api/admin/contact', requireAdmin, (req, res) => {
  res.json({ messages: all('contact_messages').sort((a, b) => b.at - a.at).slice(0, 100) });
});
app.get('/api/admin/settings', requireAdmin, (req, res) => res.json({ settings: store.settings }));
app.put('/api/admin/settings', requireAdmin, async (req, res) => {
  const b = req.body || {}; const s = store.settings;
  if (b.telegramUrl !== undefined) {
    const url = clean(b.telegramUrl, 300);
    if (url && !/^https:\/\/(t\.me|telegram\.me)\//.test(url))
      return res.status(400).json({ error: 'Telegram link must start with https://t.me/' });
    s.telegramUrl = url;
  }
  if (b.announcement !== undefined) s.announcement = clean(b.announcement, 300);
  if (b.maintenance !== undefined) s.maintenance = !!b.maintenance;
  ['freeDailyConnections', 'vipDailyConnections', 'freeDailyMessages', 'vipDailyMessages'].forEach(k => {
    if (b[k] !== undefined) s[k] = Math.min(Math.max(parseInt(b[k], 10) || 0, 0), 1000000);
  });
  await saveSettings();
  audit(req.user, 'settings-updated', '');
  res.json({ settings: s });
});
app.get('/api/admin/audit', requireAdmin, (req, res) => {
  res.json({ logs: all('audit').sort((a, b) => b.at - a.at).slice(0, 200) });
});
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

/* ---------------- real-time matchmaking & chat ---------------- */
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1.5e6, cors: { origin: APP_URL || false } });
const queue = [];           // waiting entries {socket, user, mode, prefs, joinedAt}
const rooms = new Map();    // roomId -> {id, mode, members:[socket], messages:[]}

function onlineCount() {
  const ids = new Set();
  io.sockets.sockets.forEach(s => { if (s.data.user) ids.add(s.data.user._id); });
  return ids.size;
}
function disconnectUserSockets(userId, reason) {
  io.sockets.sockets.forEach(s => {
    if (s.data.user && s.data.user._id === userId) { s.emit('forceLogout', { reason }); s.disconnect(true); }
  });
}
function isBlocked(aId, bId) {
  return all('blocks').some(b =>
    (b.userId === aId && b.blockedId === bId) || (b.userId === bId && b.blockedId === aId));
}
function removeFromQueue(socket) {
  const i = queue.findIndex(q => q.socket.id === socket.id);
  if (i >= 0) queue.splice(i, 1);
}
function leaveRoom(socket, notifyPartner) {
  const roomId = socket.data.roomId;
  if (!roomId) return;
  const room = rooms.get(roomId);
  socket.data.roomId = null;
  if (!room) return;
  room.members.forEach(m => {
    if (m.id !== socket.id) {
      m.data.roomId = null;
      if (notifyPartner) m.emit('partnerLeft', { reason: 'Stranger disconnected.' });
    }
  });
  rooms.delete(roomId);
}
function matchScore(a, b) {
  let score = 0;
  const ai = new Set((a.user.interests || []).map(x => x.toLowerCase()));
  (b.user.interests || []).forEach(x => { if (ai.has(x.toLowerCase())) score += 3; });
  if (a.prefs.country && b.user.country && a.prefs.country.toLowerCase() === b.user.country.toLowerCase()) score += 2;
  if (b.prefs.country && a.user.country && b.prefs.country.toLowerCase() === a.user.country.toLowerCase()) score += 2;
  if (a.prefs.language && b.user.language && a.prefs.language.toLowerCase() === b.user.language.toLowerCase()) score += 2;
  if (b.prefs.language && a.user.language && b.prefs.language.toLowerCase() === a.user.language.toLowerCase()) score += 2;
  const shared = (a.prefs.interests || []).filter(x => (b.user.interests || []).map(y => y.toLowerCase()).includes(x.toLowerCase()));
  score += shared.length * 3;
  if (isVip(a.user) || isVip(b.user)) score += 1; // VIP priority
  return score;
}
function tryMatch(entry) {
  let best = null, bestScore = -1;
  for (const cand of queue) {
    if (cand.socket.id === entry.socket.id) continue;
    if (cand.mode !== entry.mode) continue;
    if (cand.user._id === entry.user._id) continue;              // never self-match
    if (!cand.socket.connected) continue;
    if (isBlocked(entry.user._id, cand.user._id)) continue;      // blocks respected both ways
    const s = matchScore(entry, cand);
    if (s > bestScore) { bestScore = s; best = cand; }
  }
  return best;
}
async function startRoom(a, b) {
  removeFromQueue(a.socket); removeFromQueue(b.socket);
  const roomId = uid();
  const room = { id: roomId, mode: a.mode, members: [a.socket, b.socket], messages: [], createdAt: now() };
  rooms.set(roomId, room);
  a.socket.data.roomId = roomId; b.socket.data.roomId = roomId;
  a.socket.data.mode = a.mode; b.socket.data.mode = b.mode;
  for (const entry of [a, b]) {
    const usage = usageFor(entry.user._id);
    usage.connections += 1;
    await put('usage', usage);
  }
  a.socket.emit('matched', {
    roomId, mode: a.mode, offerer: true,
    partner: publicProfile(b.user, a.user),
    usage: { connections: usageFor(a.user._id).connections, limits: limitsFor(a.user) },
  });
  b.socket.emit('matched', {
    roomId, mode: b.mode, offerer: false,
    partner: publicProfile(a.user, b.user),
    usage: { connections: usageFor(b.user._id).connections, limits: limitsFor(b.user) },
  });
}

io.use((socket, next) => {
  const user = userFromToken(parseCookies(socket.handshake).sx_session);
  if (!user) return next(new Error('unauthorized'));
  if (user.status === 'suspended') return next(new Error('suspended'));
  if (store.settings.maintenance && user.role !== 'admin') return next(new Error('maintenance'));
  socket.data.user = user;
  next();
});

io.on('connection', socket => {
  const user = socket.data.user;
  user.lastSeen = now(); put('users', user).catch(() => {});
  io.emit('presence', { online: onlineCount() });

  socket.on('findStranger', async (payload) => {
    try {
      const mode = payload && payload.mode === 'video' ? 'video' : 'text';
      const prefs = {
        country: clean(payload && payload.country, 60),
        language: clean(payload && payload.language, 40),
        interests: Array.isArray(payload && payload.interests)
          ? payload.interests.map(i => clean(i, 30)).filter(Boolean).slice(0, 10) : [],
      };
      const fresh = get('users', user._id) || user;
      socket.data.user = fresh;
      const usage = usageFor(fresh._id);
      if (usage.connections >= limitsFor(fresh).connections) {
        return socket.emit('limitReached', {
          message: 'You have reached your daily chat limit.',
          vip: isVip(fresh), limits: limitsFor(fresh),
        });
      }
      leaveRoom(socket, true);
      removeFromQueue(socket);
      const entry = { socket, user: fresh, mode, prefs, joinedAt: now() };
      socket.data.mode = mode; socket.data.prefs = prefs;
      const partner = tryMatch(entry);
      if (partner) {
        const pUsage = usageFor(partner.user._id);
        if (pUsage.connections >= limitsFor(partner.user).connections) {
          removeFromQueue(partner.socket);
          partner.socket.emit('limitReached', { message: 'You have reached your daily chat limit.', vip: isVip(partner.user) });
          queue.push(entry);
          return socket.emit('searching', { online: onlineCount(), queue: queue.length });
        }
        await startRoom(entry, partner);
      } else {
        queue.push(entry);
        socket.emit('searching', { online: onlineCount(), queue: queue.length });
      }
    } catch (e) { console.error(e); socket.emit('chatError', { message: 'Matchmaking failed. Please retry.' }); }
  });

  socket.on('cancelSearch', () => { removeFromQueue(socket); socket.emit('searchCancelled'); });

  socket.on('nextStranger', () => {
    const mode = socket.data.mode || 'text';
    const prefs = socket.data.prefs || {};
    leaveRoom(socket, true);
    socket.emit('searching', { online: onlineCount(), queue: queue.length });
    /* re-enter matchmaking with the same preferences */
    setTimeout(() => socket.emit('requeue', { mode, prefs }), 50);
  });

  socket.on('disconnectChat', () => { leaveRoom(socket, true); removeFromQueue(socket); });

  function partnerSocket() {
    const room = rooms.get(socket.data.roomId);
    if (!room) return null;
    return room.members.find(m => m.id !== socket.id) || null;
  }

  socket.on('message', async (payload) => {
    try {
      const room = rooms.get(socket.data.roomId);
      const partner = partnerSocket();
      if (!room || !partner) return socket.emit('chatError', { message: 'You are not connected to a stranger.' });
      if (!rateLimit('msg:' + user._id, 40, 60 * 1000))
        return socket.emit('chatError', { message: 'Slow down — anti-spam limit reached.' });
      const fresh = get('users', user._id) || user;
      const usage = usageFor(fresh._id);
      if (usage.messages >= limitsFor(fresh).messages)
        return socket.emit('limitReached', { message: 'You have reached your daily chat limit.', vip: isVip(fresh) });
      const type = ['text', 'sticker', 'gif', 'image'].includes(payload && payload.type) ? payload.type : 'text';
      let body = clean(payload && payload.body, type === 'image' ? 900000 : 1000);
      if (type === 'text' && !body) return;
      if (type === 'sticker') {
        if (body.startsWith('vip-') && !isVip(fresh))
          return socket.emit('vipRequired', { feature: 'exclusive stickers' });
        body = clean(body, 60);
      }
      if (type === 'image' && !/^data:image\/(png|jpe?g|webp|gif);base64,/.test(body))
        return socket.emit('chatError', { message: 'Only PNG/JPG/WebP/GIF images are allowed.' });
      if (type === 'gif' && !/^https:\/\/[^\s]+$/.test(body))
        return socket.emit('chatError', { message: 'Invalid GIF.' });
      const clientId = clean(payload && payload.clientId, 60);
      const msg = {
        id: /^[a-zA-Z0-9-]{4,60}$/.test(clientId) ? clientId : uid(),
        from: user._id, type, body, at: now(),
      };
      room.messages.push({ from: user.username, type, body: type === 'image' ? '[image]' : body.slice(0, 500), at: msg.at });
      if (room.messages.length > 30) room.messages.shift();
      usage.messages += 1;
      await put('usage', usage);
      partner.emit('message', msg);
      socket.emit('messageDelivered', { id: msg.id, at: msg.at });
    } catch (e) { console.error(e); }
  });

  socket.on('typing', (payload) => {
    const partner = partnerSocket();
    if (partner) partner.emit('typing', { typing: !!(payload && payload.typing) });
  });
  socket.on('seen', (payload) => {
    const partner = partnerSocket();
    if (partner) partner.emit('seen', { id: clean(payload && payload.id, 40) });
  });
  socket.on('reaction', (payload) => {
    const partner = partnerSocket();
    if (partner) partner.emit('reaction', {
      id: clean(payload && payload.id, 40), emoji: clean(payload && payload.emoji, 8),
    });
  });
  /* WebRTC signaling relay (offer / answer / ICE) */
  socket.on('signal', (payload) => {
    const partner = partnerSocket();
    if (!partner || !payload) return;
    if (!['offer', 'answer', 'ice', 'hangup'].includes(payload.type)) return;
    partner.emit('signal', { type: payload.type, data: payload.data });
  });

  socket.on('report', async (payload) => {
    const room = rooms.get(socket.data.roomId);
    const partner = partnerSocket();
    if (!partner) return socket.emit('chatError', { message: 'No active stranger to report.' });
    if (!rateLimit('report:' + user._id, 10, 3600 * 1000))
      return socket.emit('chatError', { message: 'Too many reports.' });
    const report = {
      _id: uid(), reporterId: user._id, reporter: user.username,
      reportedId: partner.data.user._id, reported: partner.data.user.username,
      reason: clean(payload && payload.reason, 80) || 'Inappropriate behaviour',
      details: clean(payload && payload.details, 1000),
      mode: room ? room.mode : 'text',
      messages: room ? room.messages.slice(-20) : [],
      status: 'open', createdAt: now(),
    };
    await put('reports', report);
    socket.emit('reported', { ok: true });
  });

  socket.on('block', async () => {
    const partner = partnerSocket();
    if (!partner) return;
    const exists = all('blocks').some(b => b.userId === user._id && b.blockedId === partner.data.user._id);
    if (!exists) await put('blocks', { _id: uid(), userId: user._id, blockedId: partner.data.user._id, createdAt: now() });
    leaveRoom(socket, true);
    socket.emit('blocked', { ok: true });
  });

  socket.on('disconnect', () => {
    removeFromQueue(socket);
    leaveRoom(socket, true);
    io.emit('presence', { online: onlineCount() });
  });
});

/* prune expired sessions + stale queue entries */
setInterval(async () => {
  for (const s of all('sessions').filter(s => s.expiresAt < now())) await del('sessions', s._id);
  for (let i = queue.length - 1; i >= 0; i--) {
    if (!queue[i].socket.connected || now() - queue[i].joinedAt > 10 * 60 * 1000) queue.splice(i, 1);
  }
}, 10 * 60 * 1000);

storeInit().then(() => {
  server.listen(PORT, () => {
    console.log(`[STRANGERX] Live on port ${PORT}${APP_URL ? ' — ' + APP_URL : ''}`);
    console.log('[STRANGERX] First registered account becomes admin.');
  });
}).catch(err => { console.error('Failed to start:', err); process.exit(1); });
