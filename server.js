'use strict';
/* AnonChatBD — Meet. Chat. Connect.
   Single Node.js app: Express + Socket.IO realtime text chat.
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
const COLLECTIONS = ['users', 'sessions', 'vip_codes', 'reports', 'blocks', 'usage', 'audit', 'contact_messages', 'bans', 'flags', 'dm_messages', 'matches', 'friends', 'channel_messages'];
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
    console.log('[AnonChatBD] Connected to PostgreSQL.');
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
    console.log('[AnonChatBD] No DATABASE_URL — using local data/state.json (testing only, data lost on most free hosts).');
  }
  if (!store.settings) { store.settings = defaultSettings(); await saveSettings(); }
  store.settings = Object.assign(defaultSettings(), store.settings);
  if (!store.settings.telegramUrl) { store.settings.telegramUrl = 'https://t.me/demosbro'; await saveSettings(); }
  if (!store.settings.unlimitedChatV1) {
    /* Chat is unlimited for free and Premium users: clear old daily caps once. */
    store.settings.freeDailyConnections = 0; store.settings.vipDailyConnections = 0;
    store.settings.freeDailyMessages = 0; store.settings.vipDailyMessages = 0;
    store.settings.unlimitedChatV1 = true;
    await saveSettings();
  }
}
function defaultSettings() {
  return {
    telegramUrl: 'https://t.me/demosbro', announcement: '', maintenance: false,
    freeDailyConnections: 0, vipDailyConnections: 0,
    freeDailyMessages: 0, vipDailyMessages: 0, /* 0 = unlimited chat for everyone */
    abuseFlagThreshold: 3, telegramOffset: 0,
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
/* Reply quotes + reactions (random chat, channels, friends DM). */
const REACTION_EMOJIS = ['❤️', '😂', '😮', '😢', '👍', '🔥'];
const validReaction = e => e === '' || REACTION_EMOJIS.includes(e);
function reactionsSummary(reactions, viewerId) {
  const counts = {};
  for (const e of Object.values(reactions || {})) counts[e] = (counts[e] || 0) + 1;
  return { counts, mine: (reactions && viewerId && reactions[viewerId]) || null };
}
function quoteSnippet(type, body) {
  if (type === 'voice') return '🎤 Voice message';
  if (type === 'image') return '🖼️ Photo';
  if (type === 'gif') return '🎞️ GIF';
  if (type === 'sticker') return '🎨 Sticker';
  return String(body || '').slice(0, 140);
}
/* Voice messages (Messenger-style): base64 audio data URL, max 60s / ~1.5MB. */
const VOICE_MAX_B64 = 2000000; /* ~1.5MB of audio once decoded */
function validateVoice(body, duration) {
  const m = /^data:audio\/(webm|ogg|mp4|x-m4a|mpeg|aac|wav|3gpp)(;codecs=[a-zA-Z0-9.,_-]+)?;base64,([A-Za-z0-9+/=\s]+)$/.exec(String(body || ''));
  if (!m) return { error: 'That voice message format is not supported.' };
  if (m[3].length > VOICE_MAX_B64) return { error: 'Voice message too large (max ~1.5MB).' };
  const d = Number(duration);
  if (!isFinite(d) || d < 0.3 || d > 61) return { error: 'Voice messages can be up to 60 seconds.' };
  return { duration: Math.round(Math.min(d, 60) * 10) / 10 };
}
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
const hasPremium = u => !!(u && (isVip(u) || u.role === 'admin')); /* admins get Premium features */
/* Random anime avatar per guest — assigned once, stable, no profile viewing. */
const ANIME_AVATARS = [1,2,3,4].map(n => '/avatars/avatar-' + n + '.png');
function animeAvatar(user) {
  if (!user) return ANIME_AVATARS[0];
  if (!ANIME_AVATARS.includes(user.animeAvatar)) {
    user.animeAvatar = ANIME_AVATARS[crypto.randomInt(ANIME_AVATARS.length)];
    put('users', user).catch(() => {});
  }
  return user.animeAvatar;
}
/* Legacy gender columns stay in stored user records for DB compatibility,
   but there is no gender / looking-for input or matching anymore. */
const GENDER_VALUES = ['Male', 'Female', 'Other', 'Prefer not to say'];
function normalizeGender(v) {
  const g = clean(v, 30).toLowerCase();
  if (g === 'male' || g === 'm' || g === 'man') return 'male';
  if (g === 'female' || g === 'f' || g === 'woman') return 'female';
  if (!g || g.includes('prefer not')) return 'unknown';
  return 'other';
}
function normalizeLookingFor() {
  /* No looking-for preference anymore — everyone matches first-available.
     Kept (and always 'anyone') so old clients/records don't break. */
  return 'anyone';
}
function missingProfileFields(user) {
  /* Guest mode: nothing is mandatory — no profile picture, country or
     account blocks chatting. Optional guest settings live in Settings. */
  return [];
}
const profileComplete = user => missingProfileFields(user).length === 0;
const genderPairKey = (a, b) => {
  const x = normalizeGender(a && a.gender), y = normalizeGender(b && b.gender);
  if ((x === 'male' && y === 'female') || (x === 'female' && y === 'male')) return 'mf';
  if (x === 'male' && y === 'male') return 'mm';
  if (x === 'female' && y === 'female') return 'ff';
  return 'other';
};
function audit(actor, action, details) {
  put('audit', { _id: uid(), actor: actor ? (actor.guestCode || actor.username) : 'system', action, details: clean(details, 500), at: now() }).catch(() => {});
}

/* ---------------- security: IP/device bans, abuse filter, Telegram bot ---------------- */
function normalizeIp(ip) {
  let v = clean(ip, 80).split(',')[0].trim();
  if (v.startsWith('::ffff:')) v = v.slice(7);
  return v;
}
const reqIp = req => normalizeIp(req.ip || (req.headers && req.headers['x-forwarded-for']) || '');
function socketIp(socket) {
  const h = socket.handshake || {};
  return normalizeIp((h.headers && h.headers['x-forwarded-for']) || h.address || '');
}

/* Country from IP (country only — the IP itself is never sent to other
   users). Free ip-api lookup, cached per IP, short timeout; private /
   localhost IPs and lookup failures fall back to the guest's selected
   "My country". */
const COUNTRY_CODES = { Bangladesh:'BD', India:'IN', Pakistan:'PK', 'United States':'US',
  'United Kingdom':'GB', Canada:'CA', Australia:'AU', Germany:'DE', France:'FR', Brazil:'BR',
  Indonesia:'ID', Philippines:'PH', Nepal:'NP', 'Sri Lanka':'LK', 'United Arab Emirates':'AE',
  'Saudi Arabia':'SA', Malaysia:'MY', Singapore:'SG', Japan:'JP', 'South Korea':'KR' };
const flagEmoji = code => /^[A-Za-z]{2}$/.test(code || '')
  ? String.fromCodePoint(...[...code.toUpperCase()].map(c => 127397 + c.charCodeAt(0))) : '🌐';
function isPrivateIp(ip) {
  if (!ip) return true;
  const v = ip.toLowerCase();
  return v === '::1' || v.startsWith('127.') || v.startsWith('10.') || v.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(v) || v.startsWith('169.254.') || v.startsWith('fe80:') || v.startsWith('fc') || v.startsWith('fd');
}
const geoCache = new Map();
async function detectIpCountry(ip) {
  if (isPrivateIp(ip) || typeof fetch !== 'function') return null;
  if (geoCache.has(ip)) return geoCache.get(ip);
  let result = null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const r = await fetch('http://ip-api.com/json/' + encodeURIComponent(ip) + '?fields=status,country,countryCode',
      { signal: ctrl.signal });
    clearTimeout(timer);
    const d = await r.json();
    if (d && d.status === 'success' && d.country)
      result = { country: clean(d.country, 60), countryCode: clean(d.countryCode, 2).toUpperCase() };
  } catch (e) { result = null; }
  if (geoCache.size > 5000) geoCache.clear();
  geoCache.set(ip, result);
  return result;
}
async function refreshUserCountry(user, ip) {
  try {
    const geo = await detectIpCountry(ip);
    if (geo && user && (user.ipCountry !== geo.country || user.ipCountryCode !== geo.countryCode)) {
      user.ipCountry = geo.country; user.ipCountryCode = geo.countryCode;
      await put('users', user);
    }
  } catch (e) {}
  return user;
}
function countryInfo(user) {
  const country = (user && (user.ipCountry || user.country)) || 'Bangladesh';
  const countryCode = (user && user.ipCountryCode) || COUNTRY_CODES[country] || '';
  return { country, countryCode, flag: flagEmoji(countryCode) };
}

function cleanDeviceId(v) {
  const d = clean(v, 64).toLowerCase();
  return /^[a-f0-9]{16,64}$/.test(d) ? d : '';
}
const BANNED_MSG = 'You are banned from AnonChatBD. This device/IP can no longer access the site.';
const displayId = u => (u && (u.guestCode || u.username)) || 'guest';

/* ---------------- public channels (Discord-style group chat) ----------------
   Everyone (guest identity, 18+) can enter a channel and group-chat under a
   hidden codename alias. No fake messages and no fake counts: the only
   number shown is the real count of guests currently inside a channel. */
const CHANNELS = [
  { slug: 'general', icon: '💬', name: 'general · আড্ডা', description: 'সবার আড্ডা — talk about anything, meet everyone.' },
  { slug: 'gaming',  icon: '🎮', name: 'gaming',  description: 'সব গেম এক জায়গায় — Free Fire, PUBG Mobile, PC/console, squad up and talk gaming.' },
  { slug: 'movies',  icon: '🎬', name: 'movies',  description: 'Movies & series আড্ডা — what to watch next, reviews and recommendations.' },
  { slug: 'anime',   icon: '🍥', name: 'anime',   description: 'Anime talk — recommendations, new episodes, favourite characters and fandom.' },
  { slug: 'sports',  icon: '🏆', name: 'sports',  description: 'সব খেলা — cricket, football and every sport, match-day আড্ডা.' },
  { slug: 'music',   icon: '🎵', name: 'music',   description: 'Songs, artists and playlists you love.' },
  { slug: 'study',   icon: '📚', name: 'study',   description: 'SSC/HSC, admission, BCS — study help and motivation.' },
  { slug: 'tech',    icon: '💻', name: 'tech',    description: 'Phones, PC, apps, internet — tech talk & help.' },
  { slug: 'memes',   icon: '😂', name: 'memes',   description: 'Funny memes and হাসির আড্ডা — keep it friendly.' },
  { slug: 'food',    icon: '🍔', name: 'food',    description: 'খাবার-দাবার — restaurants, recipes, street food finds.' },
  { slug: 'travel',  icon: '✈️', name: 'travel',  description: 'Travel plans, places to visit, tour tips and stories.' },
  { slug: 'dhaka',   icon: '🏙️', name: 'dhaka',   description: 'Dhaka city life — areas, traffic, food, events.' },
  { slug: 'jobs',    icon: '💼', name: 'jobs',    description: 'Jobs, freelancing, career tips and earning ideas.' },
  { slug: 'help',    icon: '🆘', name: 'help',    description: 'Need help with AnonChatBD? Ask here.' },
];
const channelBySlug = slug => CHANNELS.find(c => c.slug === clean(slug, 40).toLowerCase()) || null;
const CHANNEL_HISTORY_LIMIT = 50;      // messages sent to a joining guest
const CHANNEL_KEEP_LIMIT = 500;        // messages kept per channel in storage
const CHANNEL_MAX_LENGTH = 500;
const CHANNEL_MIN_INTERVAL_MS = 600;   // anti-spam: min gap between posts

function findBan(ip, deviceId, user) {
  return all('bans').find(b => b.active && (
    (b.type === 'ip' && ip && b.value === ip) ||
    (b.type === 'device' && deviceId && b.value === deviceId) ||
    (b.type === 'account' && user && b.value === user._id)
  )) || null;
}
function isRecordableIp(ip) {
  /* Never record/ban loopback or private proxy addresses — only public IPs. */
  return !!ip && !/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|fe80:)/i.test(ip);
}
async function recordAccess(user, ip, deviceId) {
  if (!user) return;
  if (!isRecordableIp(ip)) ip = '';
  user.knownIps = Array.isArray(user.knownIps) ? user.knownIps : [];
  user.devices = Array.isArray(user.devices) ? user.devices : [];
  let changed = false;
  if (ip && !user.knownIps.includes(ip)) { user.knownIps.push(ip); user.knownIps = user.knownIps.slice(-10); changed = true; }
  if (deviceId && !user.devices.includes(deviceId)) { user.devices.push(deviceId); user.devices = user.devices.slice(-10); changed = true; }
  if (ip && user.lastIp !== ip) { user.lastIp = ip; changed = true; }
  if (deviceId && user.lastDevice !== deviceId) { user.lastDevice = deviceId; changed = true; }
  user.lastSeen = now();
  if (changed) await put('users', user);
}
async function addBan(type, value, user, source, reason) {
  if (!value) return null;
  if (type === 'ip' && !isRecordableIp(value)) return null;
  let ban = all('bans').find(b => b.type === type && b.value === value);
  if (!ban) {
    ban = { _id: uid(), type, value, userId: user ? user._id : null,
      username: user ? user.username : '', source, reason: clean(reason, 300), at: now(), active: true };
    await put('bans', ban);
  } else if (!ban.active) {
    ban.active = true; ban.source = source; ban.reason = clean(reason, 300); ban.at = now();
    if (user) { ban.userId = user._id; ban.username = user.username; }
    await put('bans', ban);
  }
  return ban;
}
async function banUser(user, source, reason) {
  user.status = 'banned';
  await put('users', user);
  await addBan('account', user._id, user, source, reason);
  for (const ip of (user.knownIps || [])) await addBan('ip', ip, user, source, reason);
  if (user.lastIp) await addBan('ip', user.lastIp, user, source, reason);
  for (const d of (user.devices || [])) await addBan('device', d, user, source, reason);
  if (user.lastDevice) await addBan('device', user.lastDevice, user, source, reason);
  for (const sess of all('sessions').filter(x => x.userId === user._id)) await del('sessions', sess._id);
  disconnectUserSockets(user._id, BANNED_MSG);
  audit(null, 'user-banned', user.username + ' via ' + source + (reason ? ' — ' + reason : ''));
  tgAlert('⛔ BANNED @' + user.username + '\nVia: ' + source + (reason ? '\nReason: ' + reason : '') +
    '\nAccount + ' + (user.knownIps || []).length + ' IP(s) + ' + (user.devices || []).length + ' device(s) blocked.');
}
async function unbanUser(user, source) {
  if (user.status === 'banned') user.status = 'active';
  await put('users', user);
  const values = new Set([user._id, ...(user.knownIps || []), user.lastIp, ...(user.devices || []), user.lastDevice].filter(Boolean));
  for (const ban of all('bans').filter(b => b.active && (b.userId === user._id || values.has(b.value)))) {
    ban.active = false; ban.unbannedAt = now(); await put('bans', ban);
  }
  audit(null, 'user-unbanned', user.username + ' via ' + source);
  tgAlert('✅ UNBANNED @' + user.username + '\nVia: ' + source);
}

/* Abuse filter: English + Bangla (script & romanized). Whole-word/phrase
   matching to avoid false positives from short substrings. */
const ABUSE_RULES = [
  { category: 'profanity', patterns: [
    /\b(fuck|fucking|fucker|motherfucker|bitch|slut|whore|bastard|asshole|cunt|dickhead)\b/i,
    /\b(khanki|magi|chudi|choda|chudbo|harami|kutta|beshya|baler|shala|shali)\b/i,
    /(খানকি|মাগী|চুদ|হারামি|কুত্তা|বেশ্যা|শালা|শালি|বালের)/,
  ]},
  { category: 'sexual-harassment', patterns: [
    /\b(send|show|give)\b[^.]{0,25}\b(nudes?|nude pics?|boobs?|breasts?|pussy|dick pics?|body pics?)\b/i,
    /\b(sex chat|video sex|lets have sex|let's have sex|i want sex|sex with me|horny|masturbat\w*|blowjob|handjob|touch yourself|show your body|open your camera and show)\b/i,
    /\b(nongno chobi|nengta chobi|sex korbi|sex koro|sex korba|shorir dekha|video te khul|camera khule dekha|dudh dekha)\b/i,
    /(নগ্ন ছবি|নেংটা ছবি|সেক্স কর|শরীর দেখা|ভিডিওতে খুল|ক্যামেরা খুলে দেখা|দুধ দেখা)/,
  ]},
  { category: 'threats', patterns: [
    /\b(i will kill you|i'll kill you|kill you|murder you|rape you|i will find you|find your address|acid attack|beat you up|bomb your)\b/i,
    /\b(mere felbo|khun korbo|dhorshon korbo|acid marbo|thikana de|bari chine|mere felmu)\b/i,
    /(মেরে ফেলব|খুন করব|ধর্ষণ করব|এসিড মারব|ঠিকানা দে|বাড়ি চিনি)/,
  ]},
  { category: 'contact-sharing', patterns: [
    /(\+?880|0)1[3-9][\s-]?\d{4}[\s-]?\d{4}\b/,
    /\+\d{1,3}[\s-]?\d{4,}[\s-]?\d{3,}\b/,
    /\b(whatsapp|whats app|telegram|imo|viber)\b[^.]{0,30}(@[a-z0-9_]{3,}|\+?\d[\d\s-]{6,}\d)/i,
    /(t\.me|wa\.me|telegram\.me)\/[a-z0-9_]+/i,
    /\b(my number is|amar number|number ta nao|call me on|phone number)\b/i,
    /(আমার নম্বর|নম্বরটা নাও|হোয়াটসঅ্যাপে আসো|টেলিগ্রামে আসো)/,
    /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,
  ]},
];
function detectAbuse(text) {
  const t = String(text || '').replace(/[\u200b-\u200f\ufeff]/g, ' ');
  const categories = [];
  for (const rule of ABUSE_RULES) {
    if (rule.patterns.some(re => re.test(t))) categories.push(rule.category);
  }
  return { flagged: categories.length > 0, categories };
}
async function flagMessage(user, partner, text, detection, context) {
  const flag = { _id: uid(), userId: user._id, username: user.username,
    partner: partner ? partner.username : '', categories: detection.categories,
    excerpt: clean(text, 300), at: now() };
  await put('flags', flag);
  const recent = all('flags').filter(f => f.userId === user._id && f.at > now() - 24 * 3600 * 1000).length;
  const threshold = Math.max(1, parseInt(store.settings.abuseFlagThreshold, 10) || 3);
  tgAlert('🚨 FLAGGED MESSAGE' + (context ? ' (' + context + ')' : '') + '\nFrom: @' + user.username +
    (partner ? '\nTo: @' + partner.username : '') +
    '\nCategory: ' + detection.categories.join(', ') +
    '\nFlags (24h): ' + recent + '/' + threshold +
    '\nMessage: ' + flag.excerpt +
    '\nBan with: #ban ' + user.username);
  audit(user, 'message-flagged', detection.categories.join(','));
  if (recent >= threshold && user.role !== 'admin' && user.status === 'active') {
    user.status = 'suspended';
    await put('users', user);
    for (const sess of all('sessions').filter(x => x.userId === user._id)) await del('sessions', sess._id);
    disconnectUserSockets(user._id, 'Your account was auto-suspended for repeated abusive messages.');
    audit(null, 'auto-suspended', user.username + ' (' + recent + ' flags/24h)');
    tgAlert('🛑 AUTO-SUSPENDED @' + user.username + ' — ' + recent + ' flagged messages in 24h.\nBan fully with: #ban ' + user.username);
    return { flag, recent, autoSuspended: true };
  }
  return { flag, recent, autoSuspended: false };
}

/* Telegram admin bot (long polling — no webhook URL needed on Render free).
   Only TELEGRAM_ADMIN_CHAT_ID can command or receive alerts. */
const TG_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const TG_ADMIN = clean(process.env.TELEGRAM_ADMIN_CHAT_ID, 40);
const TG_BASE = (process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/$/, '');
const tgConfigured = () => !!TG_TOKEN;
async function tgSend(chatId, text) {
  if (!TG_TOKEN || !chatId) return false;
  try {
    const r = await fetch(TG_BASE + '/bot' + TG_TOKEN + '/sendMessage', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: String(text).slice(0, 3900) }),
    });
    return r.ok;
  } catch (e) { console.error('[telegram] send failed:', e.message); return false; }
}
function tgAlert(text) {
  if (!TG_TOKEN || !TG_ADMIN) return;
  tgSend(TG_ADMIN, text).catch(() => {});
}
const tgTime = ts => new Date(ts || now()).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
function parseTelegramCommand(text) {
  const t = clean(text, 300);
  const emailMatch = t.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
  const email = emailMatch ? emailMatch[0].toLowerCase() : null;
  const codeMatch = t.match(/\bSX-[A-Z0-9]{6}\b/i);
  const guestCode = codeMatch ? codeMatch[0].toUpperCase() : null;
  const ident = guestCode || email;
  /* Premium grant/revoke by email: "someone@mail.com #VIP", "#Premium 90 someone@mail.com",
     "someone@mail.com #notVIP", "#notPremium", "#removePremium", /premium, /unpremium.
     Revoke hashtags are checked first because #notVIP also contains "VIP". */
  if (ident && /#\s*(notvip|notpremium|removevip|removepremium)\b/i.test(t))
    return { cmd: 'revokePremium', email: ident };
  let m = t.match(/^\/(unpremium|notpremium)\s+(\S+)\s*$/i);
  if (m && ident) return { cmd: 'revokePremium', email: ident };
  if (ident) {
    m = t.match(/#\s*(?:vip|premium)\b\s*(\d{1,4})?/i);
    if (m) return { cmd: 'grantPremium', email: ident, days: m[1] ? parseInt(m[1], 10) : 30 };
    m = t.match(/^\/premium\s+\S+(?:\s+(\d{1,4}))?\s*$/i);
    if (m) return { cmd: 'grantPremium', email: ident, days: m[1] ? parseInt(m[1], 10) : 30 };
  }
  m = t.match(/^#ban\s+@?([a-zA-Z0-9_-]{3,24})\s*(.*)$/i);
  if (m) return { cmd: 'ban', arg: m[1], rest: clean(m[2], 200) };
  m = t.match(/^\/(ban|unban|user)\s+@?([a-zA-Z0-9_-]{3,24})\s*(.*)$/i);
  if (m) return { cmd: m[1].toLowerCase(), arg: m[2], rest: clean(m[3], 200) };
  m = t.match(/^\/(start|help|users|online|stats|reports)\b/i);
  if (m) return { cmd: m[1].toLowerCase() };
  return null;
}
function findByIdentifier(ident) {
  const v = clean(ident, 120);
  return all('users').find(u => u.email === v.toLowerCase() ||
    (u.guestCode && u.guestCode.toUpperCase() === v.toUpperCase()) ||
    u.username.toLowerCase() === v.toLowerCase()) || null;
}
async function grantPremiumByEmail(email, days, source) {
  const target = findByIdentifier(email);
  if (!target) return null;
  const d = Math.min(Math.max(parseInt(days, 10) || 30, 1), 3650);
  target.vipUntil = (isVip(target) ? target.vipUntil : now()) + d * 24 * 3600 * 1000;
  await put('users', target);
  audit(null, 'premium-granted', displayId(target) + ' +' + d + 'd via ' + source);
  emitToUser(target._id, 'premiumUpdated', { vip: true, vipUntil: target.vipUntil });
  return { user: target, days: d };
}
async function revokePremiumByEmail(email, source) {
  const target = findByIdentifier(email);
  if (!target) return null;
  target.vipUntil = null;
  await put('users', target);
  audit(null, 'premium-revoked', displayId(target) + ' via ' + source);
  emitToUser(target._id, 'premiumUpdated', { vip: false, vipUntil: null });
  return target;
}
const TG_HELP = '🛡️ AnonChatBD Admin Bot (guest mode — no signup)\n' +
  '👑 Premium by guest code (user sees it on their Premium page):\n' +
  'SX-XXXXXX #VIP — grant Premium 30 days\n' +
  'SX-XXXXXX #Premium 90 — grant Premium for 90 days\n' +
  'SX-XXXXXX #notVIP — remove Premium (also #notPremium / #removePremium)\n' +
  '/premium SX-XXXXXX [days] · /unpremium SX-XXXXXX\n' +
  '#ban SX-XXXXXX — ban guest + IPs + devices\n' +
  '/ban <guest code> [reason]\n/unban <guest code>\n/user <guest code> — guest info\n' +
  '/users — recent guests\n/online — online now\n/stats — platform stats\n' +
  '/reports — open reports\n/help — this menu';
async function handleTelegramCommand(text, chatId) {
  if (!TG_ADMIN) {
    return '👋 AnonChatBD admin bot is not claimed yet.\nYour chat ID is: ' + chatId +
      '\nSet TELEGRAM_ADMIN_CHAT_ID=' + chatId + ' in Render → Environment, then redeploy. Only this chat will receive alerts and run commands.';
  }
  if (String(chatId) !== String(TG_ADMIN)) return null; // never accept other chats
  const parsed = parseTelegramCommand(text);
  if (!parsed) return 'Unknown command.\n\n' + TG_HELP;
  if (parsed.cmd === 'start' || parsed.cmd === 'help') return TG_HELP;
  if (parsed.cmd === 'grantPremium') {
    const r = await grantPremiumByEmail(parsed.email, parsed.days, 'telegram');
    if (!r) return '❌ No guest found with code ' + parsed.email + '. Ask them to open AnonChatBD → Premium and send you their guest code (SX-XXXXXX), then send the hashtag again.';
    return '👑 Premium GRANTED\nGuest: ' + displayId(r.user) +
      '\nAdded: ' + r.days + ' days\nPremium until: ' + tgTime(r.user.vipUntil) +
      '\nRemove anytime with: ' + displayId(r.user) + ' #notVIP';
  }
  if (parsed.cmd === 'revokePremium') {
    const target = await revokePremiumByEmail(parsed.email, 'telegram');
    if (!target) return '❌ No guest found with code ' + parsed.email + '.';
    return '👑 Premium REMOVED\nGuest: ' + displayId(target) +
      '\nThey are a free member again (chat stays unlimited).';
  }
  if (parsed.cmd === 'online') return '🟢 Online now: ' + onlineCount() + '\nActive chats: ' + rooms.size;
  if (parsed.cmd === 'stats') {
    const users = all('users');
    return '📊 AnonChatBD stats\nGuests: ' + users.filter(u => u.guest).length + '\nOnline: ' + onlineCount() +
      '\nActive chats: ' + rooms.size + '\nPremium: ' + users.filter(isVip).length +
      '\nBanned accounts: ' + users.filter(u => u.status === 'banned').length +
      '\nActive bans (IP/device/account): ' + all('bans').filter(b => b.active).length +
      '\nOpen reports: ' + all('reports').filter(r => r.status === 'open').length +
      '\nFlags (24h): ' + all('flags').filter(f => f.at > now() - 24 * 3600 * 1000).length;
  }
  if (parsed.cmd === 'users') {
    const recent = [...all('users')].sort((a, b) => b.createdAt - a.createdAt).slice(0, 15);
    if (!recent.length) return 'No guests yet.';
    return '👥 Recent guests\n' + recent.map(u =>
      displayId(u) + ' · ' + (u.country || '—') + ' · ' + u.status + (isVip(u) ? ' · Premium' : '') +
      ' · ' + tgTime(u.createdAt)).join('\n');
  }
  if (parsed.cmd === 'reports') {
    const open = all('reports').filter(r => r.status === 'open')
      .sort((a, b) => b.createdAt - a.createdAt).slice(0, 10);
    if (!open.length) return '🎉 No open reports.';
    return '🚩 Open reports\n' + open.map(r =>
      '@' + r.reporter + ' → @' + r.reported + ': ' + r.reason + ' (' + tgTime(r.createdAt) + ')' +
      '\n  Ban: #ban ' + r.reported).join('\n');
  }
  const target = findByIdentifier(parsed.arg);
  if (!target) return '❌ No guest with code ' + parsed.arg + '.';
  if (parsed.cmd === 'user') {
    const flags24 = all('flags').filter(f => f.userId === target._id && f.at > now() - 24 * 3600 * 1000).length;
    return '👤 ' + displayId(target) + '\nCountry: ' + (target.country || '—') +
      '\nRole: ' + target.role + ' · Status: ' + target.status +
      '\nPremium: ' + (isVip(target) ? 'until ' + tgTime(target.vipUntil) : 'no') +
      '\nJoined: ' + tgTime(target.createdAt) + '\nLast IP: ' + (target.lastIp || '—') +
      '\nKnown IPs: ' + (target.knownIps || []).length + ' · Devices: ' + (target.devices || []).length +
      '\nFlags (24h): ' + flags24;
  }
  if (parsed.cmd === 'ban') {
    if (target.role === 'admin') return '❌ @' + target.username + ' is an admin and cannot be banned by bot.';
    await banUser(target, 'telegram', parsed.rest || 'Banned by admin via Telegram');
    return '⛔ Banned @' + target.username + ' — account, IPs and devices blocked, live session disconnected.';
  }
  if (parsed.cmd === 'unban') {
    await unbanUser(target, 'telegram');
    return '✅ Unbanned @' + target.username + ' — account, IPs and devices unblocked.';
  }
  return TG_HELP;
}
let tgPolling = false;
async function tgPollOnce() {
  const offset = parseInt(store.settings.telegramOffset, 10) || 0;
  const r = await fetch(TG_BASE + '/bot' + TG_TOKEN + '/getUpdates?timeout=25&offset=' + offset);
  const data = await r.json();
  if (!data || !data.ok || !Array.isArray(data.result)) return;
  for (const upd of data.result) {
    store.settings.telegramOffset = upd.update_id + 1;
    const msg = upd.message;
    if (msg && msg.chat && typeof msg.text === 'string') {
      const reply = await handleTelegramCommand(msg.text, msg.chat.id);
      if (reply) await tgSend(msg.chat.id, reply);
    }
  }
  if (data.result.length) await saveSettings();
}
function startTelegram() {
  if (!TG_TOKEN || tgPolling) return;
  tgPolling = true;
  console.log('[AnonChatBD] Telegram admin bot polling' + (TG_ADMIN ? ' (admin chat locked).' : ' (unclaimed — /start returns chat ID).'));
  (async () => {
    while (tgPolling) {
      try { await tgPollOnce(); }
      catch (e) { console.error('[telegram] poll error:', e.message); await new Promise(r => setTimeout(r, 5000)); }
    }
  })();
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
const overLimit = (used, limit) => limit > 0 && used >= limit; /* 0 = unlimited */
function limitsFor(user) {
  const s = store.settings;
  return isVip(user)
    ? { connections: s.vipDailyConnections, messages: s.vipDailyMessages }
    : { connections: s.freeDailyConnections, messages: s.freeDailyMessages };
}
function publicProfile(user, viewer) {
  /* No profile viewing anywhere: only identity needed for friends/DM
     routing + random anime avatar + Premium badge. No bio/country/
     interests/age/photo fields ever leave the server. */
  if (!user) return null;
  return {
    id: user._id, username: user.username, displayName: user.displayName || user.username,
    vip: isVip(user), role: user.role, avatar: animeAvatar(user), ...countryInfo(user),
  };
}
function selfProfile(user) {
  const u = publicProfile(user, user);
  const usage = usageFor(user._id);
  return Object.assign(u, {
    email: user.email || '', guest: !!user.guest, guestCode: user.guestCode || user.username, country: user.country || 'Bangladesh',
    profileComplete: profileComplete(user), missingProfileFields: missingProfileFields(user),
    vipUntil: user.vipUntil || null, status: user.status,
    usage: { connections: usage.connections, messages: usage.messages },
    limits: limitsFor(user),
  });
}

/* ---------------- app & auth ---------------- */
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2.4mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
  next();
});
/* Cache policy: HTML always revalidates so returning visitors get the
   latest index.html; versioned assets (?v=..., bumped each release in
   index.html) are immutable for a year; unversioned assets revalidate. */
app.use(express.static(path.join(__dirname, 'public'), {
  index: false,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (res.req && res.req.query && res.req.query.v) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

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
  if (!u) return res.status(401).json({ error: 'Start chatting as a guest first.' });
  if (u.role !== 'admin' && findBan(reqIp(req), '', u)) return res.status(403).json({ error: BANNED_MSG });
  if (u.status === 'suspended') return res.status(403).json({ error: 'You are suspended. Contact the administrator.' });
  if (store.settings.maintenance && u.role !== 'admin')
    return res.status(503).json({ error: 'AnonChatBD is under maintenance. Please come back soon.' });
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

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'AnonChatBD', time: new Date().toISOString() }));
app.get('/api/config', (req, res) => res.json({
  telegramUrl: store.settings.telegramUrl || 'https://t.me/demosbro', guestMode: true, announcement: store.settings.announcement,
  maintenance: store.settings.maintenance,
  freeDailyConnections: store.settings.freeDailyConnections,
  vipDailyConnections: store.settings.vipDailyConnections,
  premiumDailyConnections: store.settings.vipDailyConnections,
  gifEnabled: !!process.env.TENOR_API_KEY,
}));
/* Real online count only: actual connected guest sockets, never faked.
   Shown as a live pill on the chat setup; also broadcast over sockets. */
app.get('/api/presence', (req, res) => res.json({ online: onlineCount() }));
/* Video chat was removed (text-only). Old clients asking for ICE servers
   get a clean rejection instead of signaling config. */
app.get('/api/ice', (req, res) => res.status(410).json({ error: 'Video chat is not available on AnonChatBD. Text chat only.' }));

/* Guest mode (apadoto): public signup/login is REMOVED. Visitors chat as
   anonymous guests; identity persists on the device via a random guest
   token in localStorage + the session cookie, so Premium, bans and abuse
   flags survive reloads on the same browser. Clearing browser data = a
   new guest. The only password login left is the discreet admin login. */
function makeGuestCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let tries = 0; tries < 50; tries++) {
    let suffix = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) suffix += alphabet[bytes[i] % alphabet.length];
    const code = 'SX-' + suffix;
    if (!all('users').some(u => u.username === code || u.guestCode === code)) return code;
  }
  return 'SX-' + crypto.randomBytes(3).toString('hex').toUpperCase();
}
app.post('/api/register', (req, res) => {
  res.status(410).json({ error: 'Signup is disabled. AnonChatBD is guest-only for now — no signup, just talk.' });
});
app.post('/api/guest/start', async (req, res) => {
  try {
    if (!rateLimit('guest:' + req.ip, 120, 3600 * 1000))
      return res.status(429).json({ error: 'Too many attempts. Try again later.' });
    const b = req.body || {};
    if (b.confirm18 !== true) return res.status(400).json({ error: 'Please confirm you are 18 or older.' });
    const ip = reqIp(req), device = cleanDeviceId(b.deviceId);
    if (findBan(ip, device, null)) return res.status(403).json({ error: BANNED_MSG });
    if (store.settings.maintenance)
      return res.status(503).json({ error: 'AnonChatBD is under maintenance. Please come back soon.' });
    /* Gender/looking-for inputs were removed; ignore them from old clients
       and keep the legacy columns at neutral defaults. */
    const gender = 'Prefer not to say';
    const lookingFor = 'anyone';
    const country = clean(b.country, 60) || 'Bangladesh';
    let token = clean(b.guestToken, 80);
    if (!/^[a-f0-9]{32,80}$/i.test(token)) token = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    let user = all('users').find(u => u.guest && u.guestTokenHash === tokenHash) || null;
    if (user) {
      if (user.status === 'banned' || findBan(ip, device, user))
        return res.status(403).json({ error: BANNED_MSG });
      if (user.status === 'suspended')
        return res.status(403).json({ error: 'You are suspended. Contact the administrator.' });
      user.gender = gender; user.lookingFor = lookingFor; user.country = country;
      await recordAccess(user, ip, device);
      refreshUserCountry(user, ip).catch(() => {});
      await put('users', user);
      await createSession(res, user);
      return res.json({ user: selfProfile(user), guestToken: token, guestCode: user.guestCode, resumed: true });
    }
    const code = makeGuestCode();
    user = {
      _id: uid(), guest: true, guestCode: code, guestTokenHash: tokenHash,
      email: '', username: code, displayName: 'Guest',
      passwordSalt: '', passwordHash: '', recoverySalt: '', recoveryHash: '',
      age: null, country, gender, lookingFor, language: clean(b.language, 40) || 'Bangla',
      bio: '', interests: [], avatar: '', animeAvatar: ANIME_AVATARS[crypto.randomInt(ANIME_AVATARS.length)],
      privacy: { photo: true, bio: true, country: true, interests: true, age: false, gender: false },
      role: 'user', status: 'active', vipUntil: null, createdAt: now(), lastSeen: now(),
      knownIps: ip ? [ip] : [], devices: device ? [device] : [], lastIp: ip, lastDevice: device,
    };
    await put('users', user);
    refreshUserCountry(user, ip).catch(() => {});
    await createSession(res, user);
    audit(user, 'guest-start', code);
    tgAlert('👋 NEW GUEST ' + code +
      '\nCountry: ' + country + '\nIP: ' + (ip || '—') + '\nTime: ' + tgTime() +
      '\nBan with: #ban ' + code);
    res.json({ user: selfProfile(user), guestToken: token, guestCode: code, resumed: false });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Could not start guest chat. Please retry.' }); }
});
/* Admin claim: only when NO admin exists yet and ADMIN_SETUP_CODE env is set
   on the host. Tamim sets a secret code in Render → Environment, opens
   #/admin-login, claims admin once, then can remove the env var. Existing
   admin accounts keep working via the discreet admin login. */
app.post('/api/admin/claim', async (req, res) => {
  try {
    if (!rateLimit('claim:' + req.ip, 10, 3600 * 1000))
      return res.status(429).json({ error: 'Too many attempts.' });
    if (all('users').some(u => u.role === 'admin'))
      return res.status(403).json({ error: 'Admin already claimed. Use the admin login.' });
    const setup = process.env.ADMIN_SETUP_CODE || '';
    if (!setup)
      return res.status(503).json({ error: 'Admin setup is not configured. Set ADMIN_SETUP_CODE in Render Environment first.' });
    const b = req.body || {};
    const given = crypto.createHash('sha256').update(String(b.setupCode || '')).digest();
    const expected = crypto.createHash('sha256').update(setup).digest();
    if (!crypto.timingSafeEqual(given, expected))
      return res.status(401).json({ error: 'Wrong setup code.' });
    const username = clean(b.username, 24);
    const email = clean(b.email, 120).toLowerCase();
    const password = String(b.password || '');
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) return res.status(400).json({ error: 'Username must be 3–24 letters, numbers or underscores.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    if (findByUsername(username) || findByEmail(email)) return res.status(409).json({ error: 'That username/email is taken.' });
    const pw = hashSecret(password);
    const recoveryCode = 'SX-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    const rec = hashSecret(recoveryCode);
    const user = {
      _id: uid(), guest: false, guestCode: '', email, username,
      displayName: clean(b.displayName, 40) || username,
      passwordSalt: pw.salt, passwordHash: pw.hash, recoverySalt: rec.salt, recoveryHash: rec.hash,
      age: null, country: 'Bangladesh', gender: 'Prefer not to say', lookingFor: 'anyone',
      language: 'Bangla', bio: '', interests: [], avatar: '', animeAvatar: ANIME_AVATARS[crypto.randomInt(ANIME_AVATARS.length)],
      privacy: { photo: true, bio: true, country: true, interests: true, age: false, gender: false },
      role: 'admin', status: 'active', vipUntil: null, createdAt: now(), lastSeen: now(),
      knownIps: [], devices: [], lastIp: reqIp(req), lastDevice: cleanDeviceId(b.deviceId),
    };
    await put('users', user);
    await createSession(res, user);
    audit(user, 'admin-claimed', username);
    tgAlert('👑 ADMIN CLAIMED @' + username + '\nTime: ' + tgTime());
    res.json({ user: selfProfile(user), recoveryCode, isAdmin: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Admin claim failed. Please retry.' }); }
});

app.post('/api/login', async (req, res) => {
  const b = req.body || {};
  const id = clean(b.identifier, 120).toLowerCase();
  const loginIp = reqIp(req), loginDevice = cleanDeviceId(b.deviceId);
  if (findBan(loginIp, loginDevice, null)) return res.status(403).json({ error: BANNED_MSG });
  if (!rateLimit('login:' + req.ip + ':' + id, 20, 15 * 60 * 1000))
    return res.status(429).json({ error: 'Too many login attempts. Wait 15 minutes.' });
  const user = findByEmail(id) || findByUsername(id);
  if (!user || user.role !== 'admin')
    return res.status(403).json({ error: 'Public login is disabled — AnonChatBD is guest-only. This login is for the admin only.' });
  if (!verifySecret(String(b.password || ''), user.passwordSalt, user.passwordHash))
    return res.status(401).json({ error: 'Wrong email/username or password.' });
  if (user.status === 'banned' || (user.role !== 'admin' && findBan(loginIp, loginDevice, user)))
    return res.status(403).json({ error: BANNED_MSG });
  if (user.status === 'suspended') return res.status(403).json({ error: 'This account is suspended.' });
  if (store.settings.maintenance && user.role !== 'admin')
    return res.status(503).json({ error: 'AnonChatBD is under maintenance. Please come back soon.' });
  await recordAccess(user, loginIp, loginDevice);
  await createSession(res, user);
  tgAlert('🔑 ADMIN LOGIN\n@' + user.username + '\nIP: ' + (loginIp || '—') + '\nTime: ' + tgTime());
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
  if (user && user.role !== 'admin') return res.status(403).json({ error: 'Password reset is for the admin only — guests need no password.' });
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

app.put('/api/profile', requireAuth, (req, res) =>
  res.status(410).json({ error: 'Profiles are gone — everyone gets a random anime avatar, and nobody can view profiles.' }));
app.get('/api/profile/:username', requireAuth, (req, res) =>
  res.status(410).json({ error: 'Profile viewing is not available.' }));

app.delete('/api/account', requireAuth, async (req, res) => {
  const u = req.user;
  if (!u.guest && !verifySecret(String((req.body || {}).password || ''), u.passwordSalt, u.passwordHash))
    return res.status(401).json({ error: 'Password is incorrect.' });
  for (const s of all('sessions').filter(s => s.userId === u._id)) await del('sessions', s._id);
  for (const b of all('blocks').filter(b => b.userId === u._id || b.blockedId === u._id)) await del('blocks', b._id);
  for (const m of all('dm_messages').filter(m => m.fromId === u._id || m.toId === u._id)) await del('dm_messages', m._id);
  for (const m of all('channel_messages').filter(m => m.userId === u._id)) await del('channel_messages', m._id);
  for (const f of all('friends').filter(f => f.aId === u._id || f.bId === u._id)) await del('friends', f._id);
  await del('users', u._id);
  audit(u, 'account-deleted', '');
  res.setHeader('Set-Cookie', 'sx_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

/* ---------------- Premium codes ---------------- */
function generateCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) suffix += alphabet[bytes[i] % alphabet.length];
  return `SX-PREMIUM-${new Date().getFullYear()}-${suffix}`;
}
app.post(['/api/premium/redeem', '/api/vip/redeem'], requireAuth, async (req, res) => {
  const u = req.user;
  if (!rateLimit('redeem:' + u._id, 10, 3600 * 1000))
    return res.status(429).json({ error: 'Too many code attempts. Try again in an hour.' });
  const codeText = clean((req.body || {}).code, 40).toUpperCase();
  const altCodeText = codeText.replace(/^SX-(?:VIP|PREMIUM)-/, m => m.includes('VIP') ? 'SX-PREMIUM-' : 'SX-VIP-');
  const code = all('vip_codes').find(c => c.code === codeText || c.code === altCodeText);
  if (!code) return res.status(404).json({ error: 'That Premium code does not exist.' });
  if (!code.active) return res.status(400).json({ error: 'That Premium code is disabled.' });
  if (code.expiresAt && code.expiresAt < now()) return res.status(400).json({ error: 'That Premium code has expired.' });
  if (code.usedCount >= code.maxUses) return res.status(400).json({ error: 'That Premium code has reached its usage limit.' });
  if (code.redemptions.some(r => r.userId === u._id))
    return res.status(400).json({ error: 'You have already redeemed this code.' });
  /* Single-instance server: this check-and-update is atomic in-process. */
  code.usedCount += 1;
  code.redemptions.push({ userId: u._id, username: u.username, at: now() });
  await put('vip_codes', code);
  const base = isVip(u) ? u.vipUntil : now();
  u.vipUntil = base + code.durationDays * 24 * 3600 * 1000;
  await put('users', u);
  audit(u, 'premium-redeem', code.code + ' +' + code.durationDays + 'd');
  tgAlert('👑 Premium REDEEMED\n@' + u.username + '\nCode: ' + code.code + ' (+' + code.durationDays + ' days)\nPremium until: ' + tgTime(u.vipUntil));
  emitToUser(u._id, 'premiumUpdated', { vip: true, vipUntil: u.vipUntil });
  res.json({ ok: true, user: selfProfile(u), message: `Premium activated for ${code.durationDays} days. Enjoy AnonChatBD Premium!` });
});

/* ---------------- Premium direct inbox (DM) ----------------
   Only Premium members can START a direct conversation with a specific user.
   Free members can reply inside a thread a Premium member started with them.
   DMs are persisted, abuse-filtered, and block/report works here too. */
const dmThreadId = (a, b) => [a, b].sort().join(':');
const dmMessagesFor = (a, b) => all('dm_messages')
  .filter(m => m.threadId === dmThreadId(a, b)).sort((x, y) => x.at - y.at);
function dmPublic(m, viewerId) {
  return { id: m._id, fromId: m.fromId, toId: m.toId, mine: m.fromId === viewerId,
    type: m.type || 'text', body: m.body, duration: m.duration || null, at: m.at, readAt: m.readAt || null,
    quote: m.quote ? { id: m.quote.id, alias: m.quote.fromId === viewerId ? 'You' : m.quote.alias, text: m.quote.text } : null,
    reactions: reactionsSummary(m.reactions, viewerId) };
}
function dmTarget(req, res) {
  const target = findByIdentifier(req.params.username);
  if (!target) { res.status(404).json({ error: 'No user with that username.' }); return null; }
  if (target._id === req.user._id) { res.status(400).json({ error: 'You cannot message yourself.' }); return null; }
  return target;
}
const areFriends = (aId, bId) => all('friends').some(f =>
  (f.aId === aId && f.bId === bId) || (f.aId === bId && f.bId === aId));
app.get('/api/users/search', requireAuth, (req, res) => {
  /* Guest mode: no identity search. Friends are added by mutual consent
     during a random chat only. */
  return res.status(403).json({ error: 'Premium members can send friend requests during a random chat.' });
});
app.get('/api/inbox', requireAuth, (req, res) => {
  const me = req.user._id;
  const byOther = new Map();
  for (const m of all('dm_messages').filter(m => m.fromId === me || m.toId === me)) {
    const otherId = m.fromId === me ? m.toId : m.fromId;
    if (!byOther.has(otherId)) byOther.set(otherId, []);
    byOther.get(otherId).push(m);
  }
  const conversations = [];
  for (const [otherId, msgs] of byOther) {
    const other = get('users', otherId);
    if (!other) continue;
    msgs.sort((a, b) => a.at - b.at);
    const last = msgs[msgs.length - 1];
    conversations.push({
      user: Object.assign(publicProfile(other, req.user), { online: isUserOnline(otherId) }),
      lastMessage: { body: last.type === 'voice' ? '🎤 Voice message' : last.body, at: last.at, mine: last.fromId === me },
      unread: msgs.filter(m => m.toId === me && !m.readAt).length,
      updatedAt: last.at,
      blocked: isBlocked(me, otherId),
    });
  }
  for (const f of all('friends').filter(f => f.aId === me || f.bId === me)) {
    const otherId = f.aId === me ? f.bId : f.aId;
    if (byOther.has(otherId)) continue;
    const other = get('users', otherId);
    if (!other) continue;
    conversations.push({ user: Object.assign(publicProfile(other, req.user), { online: isUserOnline(otherId) }),
      lastMessage: { body: '🤝 You are friends — say hi!', at: f.at, mine: false },
      unread: 0, updatedAt: f.at, blocked: isBlocked(me, otherId), friend: true });
  }
  conversations.sort((a, b) => b.updatedAt - a.updatedAt);
  res.json({ conversations, unreadTotal: conversations.reduce((n, c) => n + c.unread, 0),
    premium: hasPremium(req.user) });
});
app.get('/api/inbox/:username', requireAuth, async (req, res) => {
  const target = dmTarget(req, res);
  if (!target) return;
  const msgs = dmMessagesFor(req.user._id, target._id);
  let changed = false;
  for (const m of msgs) {
    if (m.toId === req.user._id && !m.readAt) { m.readAt = now(); await put('dm_messages', m); changed = true; }
  }
  if (changed) emitToUser(target._id, 'dmRead', { by: displayId(req.user) });
  res.json({
    user: Object.assign(publicProfile(target, req.user), { online: isUserOnline(target._id) }),
    messages: msgs.slice(-200).map(m => dmPublic(m, req.user._id)),
    premium: hasPremium(req.user),
    canSend: msgs.length > 0 || hasPremium(req.user) || areFriends(req.user._id, target._id),
    blocked: isBlocked(req.user._id, target._id),
  });
});
app.post('/api/inbox/:username', requireAuth, async (req, res) => {
  try {
    const target = dmTarget(req, res);
    if (!target) return;
    const me = get('users', req.user._id) || req.user;
    if (target.status !== 'active') return res.status(400).json({ error: 'That user is not available.' });
    if (isBlocked(me._id, target._id))
      return res.status(403).json({ error: 'You cannot message this user (blocked).' });
    if (!rateLimit('dm:' + me._id, 60, 60 * 1000))
      return res.status(429).json({ error: 'Slow down — anti-spam limit reached.' });
    const existing = dmMessagesFor(me._id, target._id);
    if (existing.length === 0 && !hasPremium(me) && !areFriends(me._id, target._id)) {
      return res.status(403).json({
        error: 'Message friends free, or upgrade to Premium to message specific users.',
        premiumRequired: true,
      });
    }
    const type = (req.body || {}).type === 'voice' ? 'voice' : 'text';
    const body = clean((req.body || {}).body, type === 'voice' ? VOICE_MAX_B64 + 100 : 1000);
    if (!body) return res.status(400).json({ error: 'Write a message first.' });
    let duration = null;
    if (type === 'voice') {
      const v = validateVoice(body, (req.body || {}).duration);
      if (v.error) return res.status(400).json({ error: v.error });
      duration = v.duration;
    }
    let quote = null;
    const replyTo = clean((req.body || {}).replyTo, 60);
    if (replyTo) {
      const q = existing.find(m => m._id === replyTo);
      if (!q) return res.status(400).json({ error: 'That message is not in this conversation.' });
      const qAuthor = get('users', q.fromId);
      quote = { id: q._id, fromId: q.fromId,
        alias: qAuthor ? (qAuthor.displayName || qAuthor.username) : 'Friend',
        text: quoteSnippet(q.type || 'text', q.body) };
    }
    const msg = { _id: uid(), threadId: dmThreadId(me._id, target._id),
      fromId: me._id, toId: target._id, type, body, duration, at: now(), readAt: null, quote, reactions: {} };
    await put('dm_messages', msg);
    usageFor(me._id).messages += 1;
    await put('usage', usageFor(me._id));
    emitToUser(target._id, 'dmMessage', {
      message: dmPublic(msg, target._id),
      from: publicProfile(me, target),
    });
    if (type === 'text') {
      const detection = detectAbuse(body);
      if (detection.flagged) await flagMessage(me, target, body, detection, 'direct inbox');
    }
    res.json({ ok: true, message: dmPublic(msg, me._id) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Message failed. Please retry.' }); }
});
app.post('/api/inbox/:username/messages/:id/reaction', requireAuth, async (req, res) => {
  const target = dmTarget(req, res);
  if (!target) return;
  const emoji = String((req.body || {}).emoji == null ? '' : req.body.emoji);
  if (!validReaction(emoji)) return res.status(400).json({ error: 'Invalid reaction.' });
  const msg = dmMessagesFor(req.user._id, target._id).find(m => m._id === req.params.id);
  if (!msg) return res.status(404).json({ error: 'That message is not in this conversation.' });
  msg.reactions = msg.reactions || {};
  if (emoji) msg.reactions[req.user._id] = emoji; else delete msg.reactions[req.user._id];
  await put('dm_messages', msg);
  emitToUser(target._id, 'dmReaction', { username: displayId(req.user), id: msg._id,
    reactions: reactionsSummary(msg.reactions, target._id) });
  res.json({ ok: true, id: msg._id, reactions: reactionsSummary(msg.reactions, req.user._id) });
});
app.post('/api/inbox/:username/block', requireAuth, async (req, res) => {
  const target = dmTarget(req, res);
  if (!target) return;
  const exists = all('blocks').some(b => b.userId === req.user._id && b.blockedId === target._id);
  if (!exists) await put('blocks', { _id: uid(), userId: req.user._id, blockedId: target._id, createdAt: now() });
  audit(req.user, 'dm-block', target.username);
  res.json({ ok: true });
});
app.post('/api/inbox/:username/report', requireAuth, async (req, res) => {
  const target = dmTarget(req, res);
  if (!target) return;
  if (!rateLimit('report:' + req.user._id, 10, 3600 * 1000))
    return res.status(429).json({ error: 'Too many reports.' });
  const msgs = dmMessagesFor(req.user._id, target._id).slice(-20);
  const nameOf = id => { const u = get('users', id); return u ? u.username : '?'; };
  const report = {
    _id: uid(), reporterId: req.user._id, reporter: req.user.username,
    reportedId: target._id, reported: target.username,
    reason: clean((req.body || {}).reason, 80) || 'Inappropriate behaviour',
    details: clean((req.body || {}).details, 1000),
    mode: 'dm',
    messages: msgs.map(m => ({ from: nameOf(m.fromId), type: m.type || 'text', body: m.type === 'voice' ? '[voice message ' + (m.duration || '?') + 's]' : m.body.slice(0, 500), at: m.at })),
    status: 'open', createdAt: now(),
  };
  await put('reports', report);
  const excerpt = report.messages.slice(-4).map(m => m.from + ': ' + m.body).join('\n');
  tgAlert('🚩 REPORT FILED (direct inbox)\nReporter: @' + report.reporter + '\nReported: @' + report.reported +
    '\nReason: ' + report.reason + (report.details ? '\nDetails: ' + report.details : '') +
    (excerpt ? '\nSnapshot:\n' + excerpt : '') + '\nBan with: #ban ' + report.reported);
  res.json({ ok: true });
});


/* ---------------- public channels API ---------------- */
app.get('/api/channels', (req, res) => {
  /* Public list (real presence only — guests currently inside each channel). */
  res.json({ channels: CHANNELS.map(c => Object.assign({}, c, { presence: channelPresence(c.slug) })) });
});
app.get('/api/channels/:slug/messages', requireAuth, (req, res) => {
  const channel = channelBySlug(req.params.slug);
  if (!channel) return res.status(404).json({ error: 'That channel does not exist.' });
  res.json({ channel: Object.assign({}, channel, { presence: channelPresence(channel.slug) }),
    alias: channelAlias(req.user, channel.slug),
    messages: channelHistory(channel.slug, req.user._id) });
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
    bannedUsers: users.filter(u => u.status === 'banned').length,
    activeBans: all('bans').filter(b => b.active).length,
    flags24h: all('flags').filter(f => f.at > now() - 24 * 3600 * 1000).length,
    telegramBot: tgConfigured(), telegramClaimed: !!TG_ADMIN,
    channelMessages: all('channel_messages').length,
    matchesToday: { total: all('matches').filter(m => m.date === today).length },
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
      country: u.country,
      role: u.role, status: u.status, vip: isVip(u), vipUntil: u.vipUntil,
      createdAt: u.createdAt, lastSeen: u.lastSeen, lastIp: u.lastIp || '',
      knownIps: u.knownIps || [], deviceCount: (u.devices || []).length,
      flags24h: all('flags').filter(f => f.userId === u._id && f.at > now() - 24 * 3600 * 1000).length,
    })),
  });
});
app.patch('/api/admin/users/:id', requireAdmin, async (req, res) => {
  const u = get('users', req.params.id);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const b = req.body || {};
  if (u._id === req.user._id && (b.status || b.role))
    return res.status(400).json({ error: 'You cannot suspend/ban or demote yourself.' });
  const prevStatus = u.status;
  if (b.status && ['active', 'suspended', 'banned'].includes(b.status)) u.status = b.status;
  if (b.role && ['user', 'admin'].includes(b.role)) u.role = b.role;
  if (b.grantPremiumDays || b.grantVipDays) {
    const days = Math.min(Math.max(parseInt(b.grantPremiumDays || b.grantVipDays, 10) || 0, 0), 3650);
    u.vipUntil = (isVip(u) ? u.vipUntil : now()) + days * 24 * 3600 * 1000;
  }
  if (b.revokePremium || b.revokeVip) u.vipUntil = null;
  await put('users', u);
  if (b.status === 'banned' && prevStatus !== 'banned') {
    await banUser(u, 'admin-panel', clean(b.reason, 300) || 'Banned by admin');
  } else if (b.status === 'active' && prevStatus === 'banned') {
    await unbanUser(u, 'admin-panel');
  } else if (u.status !== 'active') {
    for (const s of all('sessions').filter(s => s.userId === u._id)) await del('sessions', s._id);
    disconnectUserSockets(u._id, 'Your account status changed. Please log in again.');
  }
  if (b.grantPremiumDays || b.grantVipDays || b.revokePremium || b.revokeVip)
    emitToUser(u._id, 'premiumUpdated', { vip: isVip(u), vipUntil: u.vipUntil || null });
  audit(req.user, 'user-updated', u.username + ' ' + JSON.stringify(b).slice(0, 200));
  res.json({ ok: true });
});
app.get('/api/admin/bans', requireAdmin, (req, res) => {
  res.json({ bans: all('bans').sort((a, b) => b.at - a.at).slice(0, 300) });
});
app.delete('/api/admin/bans/:id', requireAdmin, async (req, res) => {
  const ban = get('bans', req.params.id);
  if (!ban) return res.status(404).json({ error: 'Ban not found.' });
  ban.active = false; ban.unbannedAt = now(); await put('bans', ban);
  audit(req.user, 'ban-removed', ban.type + ' ' + ban.value);
  tgAlert('✅ BAN REMOVED (' + ban.type + ') ' + (ban.username ? '@' + ban.username : ban.value) + ' via admin-panel');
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
app.get('/api/admin/settings', requireAdmin, (req, res) => {
  const s = Object.assign({}, store.settings); delete s.telegramOffset;
  res.json({ settings: s, telegramBot: tgConfigured(), telegramClaimed: !!TG_ADMIN });
});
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
  /* Legacy opposite-gender settings from old clients are ignored. */
  if (b.abuseFlagThreshold !== undefined)
    s.abuseFlagThreshold = Math.min(Math.max(parseInt(b.abuseFlagThreshold, 10) || 3, 1), 100);
  ['freeDailyConnections', 'vipDailyConnections', 'freeDailyMessages', 'vipDailyMessages'].forEach(k => {
    if (b[k] !== undefined) s[k] = Math.min(Math.max(parseInt(b[k], 10) || 0, 0), 1000000);
  });
  await saveSettings();
  audit(req.user, 'settings-updated', '');
  const out = Object.assign({}, s); delete out.telegramOffset;
  res.json({ settings: out });
});
app.get('/api/admin/audit', requireAdmin, (req, res) => {
  res.json({ logs: all('audit').sort((a, b) => b.at - a.at).slice(0, 200) });
});
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.get('*', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

/* ---------------- real-time matchmaking & chat ---------------- */
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 2.6e6, cors: { origin: APP_URL || false } });
const queue = [];           // waiting entries {socket, user, mode, prefs, joinedAt}
const rooms = new Map();    // roomId -> {id, mode, members:[socket], messages:[]}

function onlineCount() {
  const ids = new Set();
  io.sockets.sockets.forEach(s => { if (s.data.user) ids.add(s.data.user._id); });
  return ids.size;
}
/* Real presence from live socket connections only — never simulated. */
function isUserOnline(userId, exceptSocketId) {
  let found = false;
  io.sockets.sockets.forEach(s => {
    if (s.id !== exceptSocketId && s.data.user && s.data.user._id === userId) found = true;
  });
  return found;
}
function broadcastPresence() { io.emit('presence', { online: onlineCount() }); }
function notifyFriendPresence(user, online) {
  for (const f of all('friends').filter(f => f.aId === user._id || f.bId === user._id)) {
    emitToUser(f.aId === user._id ? f.bId : f.aId, 'friendPresence',
      { username: displayId(user), online: !!online });
  }
}
function emitToUser(userId, event, data) {
  io.sockets.sockets.forEach(s => {
    if (s.data.user && s.data.user._id === userId) s.emit(event, data);
  });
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
  const alias = socket.data.alias;
  socket.data.roomId = null; socket.data.alias = null;
  if (!room) return;
  room.members.forEach(m => {
    if (m.id !== socket.id) {
      m.data.roomId = null;
      if (notifyPartner) {
        m.emit('partnerPresence', { online: false, alias: alias || 'Stranger' });
        m.emit('partnerLeft', { reason: (alias || 'Stranger') + ' disconnected.', alias: alias || 'Stranger' });
      }
    }
  });
  rooms.delete(roomId);
}
/* Instant first-available matchmaking (no gender preference): score by
   shared interests/country/language, then Premium priority; longest-waiting
   first among equals. BD-only scope, blocks and bans are eligibility rules. */
function matchTier() { return 50; }
function matchScore(a, b) {
  let score = matchTier(a, b) * 1000;
  const ai = new Set((a.user.interests || []).map(x => x.toLowerCase()));
  (b.user.interests || []).forEach(x => { if (ai.has(x.toLowerCase())) score += 3; });
  if (a.prefs.country && b.user.country && a.prefs.country.toLowerCase() === b.user.country.toLowerCase()) score += 2;
  if (b.prefs.country && a.user.country && b.prefs.country.toLowerCase() === a.user.country.toLowerCase()) score += 2;
  if (a.prefs.language && b.user.language && a.prefs.language.toLowerCase() === b.user.language.toLowerCase()) score += 2;
  if (b.prefs.language && a.user.language && b.prefs.language.toLowerCase() === a.user.language.toLowerCase()) score += 2;
  const shared = (a.prefs.interests || []).filter(x => (b.user.interests || []).map(y => y.toLowerCase()).includes(x.toLowerCase()));
  score += shared.length * 3;
  if (hasPremium(a.user)) score += 10;                  // Premium priority within the tier
  if (hasPremium(b.user)) score += 10;
  return score;
}
function eligiblePartner(entry, cand) {
  const bdOnly = e => e.prefs && e.prefs.countryScope === 'bd';
  if ((bdOnly(entry) || bdOnly(cand)) &&
      !((entry.user.country || '') === 'Bangladesh' && (cand.user.country || '') === 'Bangladesh'))
    return false; /* Bangladesh-only preference respected both ways */
  return cand.socket.id !== entry.socket.id && cand.mode === entry.mode &&
    cand.user._id !== entry.user._id &&               // never self-match
    cand.socket.connected && !cand.socket.data.roomId &&
    !isBlocked(entry.user._id, cand.user._id);         // blocks respected both ways
}
function bestPartner(entry) {
  let best = null, bestScore = -Infinity;
  for (const cand of queue) {
    if (!eligiblePartner(entry, cand)) continue;
    const sc = matchScore(entry, cand) - (now() - cand.joinedAt) / 100000; // slight FIFO tiebreak
    if (sc > bestScore) { bestScore = sc; best = cand; }
  }
  return best;
}
function matchAcceptableNow() { return true; } // first-available, no preference hold
let matchTimer = null;
function scheduleMatchRetry() {
  if (matchTimer || !queue.length) return;
  matchTimer = setTimeout(() => { matchTimer = null; attemptMatches().catch(e => console.error(e)); }, 1000);
  if (matchTimer.unref) matchTimer.unref();
}
async function attemptMatches() {
  /* Premium entries choose first (priority), then longest-waiting. */
  let progressed = true;
  while (progressed && queue.length >= 2) {
    progressed = false;
    const ordered = [...queue].sort((x, y) =>
      (hasPremium(y.user) - hasPremium(x.user)) || (x.joinedAt - y.joinedAt));
    for (const entry of ordered) {
      if (!queue.includes(entry) || entry.socket.data.roomId) continue;
      const partner = bestPartner(entry);
      if (!partner) continue;
      if (!matchAcceptableNow(entry, partner)) continue;
      const over = [entry, partner].find(e =>
        overLimit(usageFor(e.user._id).connections, limitsFor(e.user).connections));
      if (over) {
        removeFromQueue(over.socket);
        over.socket.emit('limitReached', { message: 'You have reached your daily chat limit.', vip: isVip(over.user) });
        progressed = true; break;
      }
      await startRoom(entry, partner);
      progressed = true; break;
    }
  }
  if (queue.length) scheduleMatchRetry();
}
/* Per-room codename aliases: real name/username never shown in random chat. */
const ALIAS_ADJ = ['Silent', 'Midnight', 'Golden', 'Velvet', 'Cosmic', 'Amber', 'Scarlet', 'Mystic', 'Electric', 'Lonely', 'Brave', 'Gentle', 'Wild', 'Hidden', 'Crystal', 'Shadow'];
const ALIAS_NOUN = ['Fox', 'Wolf', 'Tiger', 'Falcon', 'Panda', 'Owl', 'Lion', 'Deer', 'Hawk', 'Bear', 'Lynx', 'Raven', 'Cobra', 'Horse', 'Whale', 'Eagle'];
function makeAlias(exclude) {
  for (let i = 0; i < 40; i++) {
    const alias = ALIAS_ADJ[crypto.randomInt(ALIAS_ADJ.length)] + ' ' +
      ALIAS_NOUN[crypto.randomInt(ALIAS_NOUN.length)] + ' #' + (1000 + crypto.randomInt(9000));
    if (alias !== exclude) return alias;
  }
  return 'Stranger #' + (1000 + crypto.randomInt(9000));
}

/* Stable hidden codename per guest per channel: same alias every time that
   guest enters that channel (so group chat makes sense), different in other
   channels, and never the real name/guest code. Derived with HMAC so the
   guest id cannot be worked out from the alias. */
function channelAlias(user, slug) {
  const secret = process.env.SESSION_SECRET || 'anonchatbd-channel-alias';
  const h = crypto.createHmac('sha256', secret).update(user._id + ':' + slug).digest();
  return ALIAS_ADJ[h[0] % ALIAS_ADJ.length] + ' ' + ALIAS_NOUN[h[1] % ALIAS_NOUN.length] +
    ' #' + (1000 + ((h[2] << 8) + h[3]) % 9000);
}
function channelPresence(slug) {
  const ids = new Set();
  io.sockets.sockets.forEach(s => {
    if (s.data.channelSlug === slug && s.data.user) ids.add(s.data.user._id);
  });
  return ids.size;
}
function channelPublicMessage(m, viewerId) {
  /* Only alias + body + time leave the server — no user id/username/code. */
  const author = get('users', m.userId);
  return { id: m._id, channel: m.channel, alias: m.alias, type: m.type || 'text', body: m.body, duration: m.duration || null,
    at: m.at, vip: !!m.vip, mine: !!viewerId && m.userId === viewerId,
    avatar: m.avatar || (author ? animeAvatar(author) : ANIME_AVATARS[0]),
    online: isUserOnline(m.userId), ...(author ? countryInfo(author) : { country: '', countryCode: '', flag: '' }),
    quote: m.quote ? { id: m.quote.id, alias: m.quote.alias, text: m.quote.text } : null,
    reactions: reactionsSummary(m.reactions, viewerId) };
}
function channelHistory(slug, viewerId) {
  return all('channel_messages').filter(m => m.channel === slug)
    .sort((a, b) => a.at - b.at).slice(-CHANNEL_HISTORY_LIMIT)
    .map(m => channelPublicMessage(m, viewerId));
}
function broadcastChannelPresence(slug) {
  io.to('channel:' + slug).emit('channelPresence', { channel: slug, presence: channelPresence(slug) });
}
function partnerPayload(partnerUser, viewerUser, alias) {
  /* Alias + random anime avatar + Premium badge only. No profile, no
     username/displayName/email/id — for free AND Premium viewers alike. */
  return {
    alias, displayName: alias, vip: isVip(partnerUser), online: true,
    avatar: animeAvatar(partnerUser), ...countryInfo(partnerUser),
  };
}
async function startRoom(a, b) {
  removeFromQueue(a.socket); removeFromQueue(b.socket);
  const roomId = uid();
  const room = { id: roomId, mode: a.mode, members: [a.socket, b.socket], messages: [], chatMsgs: new Map(), createdAt: now() };
  rooms.set(roomId, room);
  a.socket.data.roomId = roomId; b.socket.data.roomId = roomId;
  a.socket.data.mode = a.mode; b.socket.data.mode = b.mode;
  a.socket.data.alias = makeAlias();                    // a's codename, seen by b
  b.socket.data.alias = makeAlias(a.socket.data.alias); // b's codename, seen by a
  for (const entry of [a, b]) {
    const usage = usageFor(entry.user._id);
    usage.connections += 1;
    await put('usage', usage);
  }
  await put('matches', { _id: uid(), date: todayUTC(), at: now(), mode: a.mode,
    pair: genderPairKey(a.user, b.user),
    genders: [normalizeGender(a.user.gender), normalizeGender(b.user.gender)] });
  a.socket.emit('matched', {
    roomId, mode: a.mode,
    partner: partnerPayload(b.user, a.user, b.socket.data.alias),
    usage: { connections: usageFor(a.user._id).connections, limits: limitsFor(a.user) },
  });
  b.socket.emit('matched', {
    roomId, mode: b.mode,
    partner: partnerPayload(a.user, b.user, a.socket.data.alias),
    usage: { connections: usageFor(b.user._id).connections, limits: limitsFor(b.user) },
  });
}

io.use((socket, next) => {
  const user = userFromToken(parseCookies(socket.handshake).sx_session);
  if (!user) return next(new Error('unauthorized'));
  const ip = socketIp(socket);
  const deviceId = cleanDeviceId(socket.handshake.auth && socket.handshake.auth.deviceId);
  socket.data.ip = ip; socket.data.deviceId = deviceId;
  if (user.role !== 'admin' && findBan(ip, deviceId, user)) return next(new Error('banned'));
  if (user.status === 'suspended') return next(new Error('suspended'));
  if (store.settings.maintenance && user.role !== 'admin') return next(new Error('maintenance'));
  socket.data.user = user;
  next();
});

/* ---------------- AI bot chat (codename_bot · 🤖 AI Bot) ----------------
   HONESTY RULE: the bot is clearly labelled an AI bot everywhere — header,
   system line and his own answers. He never poses as a human and has no
   gendered persona. Local rule-based conversation engine (no external API
   key): Bangla script + Romanized Bangla + English, session memory of the
   guest's name and last topic. Upgrade path: swap botReply() for an LLM
   API call later if an API key is added. */
function makeBotName() {
  return ALIAS_ADJ[crypto.randomInt(ALIAS_ADJ.length)] +
    ALIAS_NOUN[crypto.randomInt(ALIAS_NOUN.length)] + '_bot';
}
const BOT_LABEL = '🤖 AI Bot';
function createBotSession() {
  return { name: '', botName: makeBotName(), topic: '', count: 0, used: {}, askedName: false, lastIntent: '' };
}
function botPick(session, key, arr) {
  if (!arr.length) return '';
  session.used[key] = session.used[key] || [];
  let pool = arr.map((_, i) => i).filter(i => !session.used[key].includes(i));
  if (!pool.length) { session.used[key] = []; pool = arr.map((_, i) => i); }
  const idx = pool[Math.floor(Math.random() * pool.length)];
  session.used[key].push(idx);
  return arr[idx];
}
const BOT_TOPICS = {
  anime: { keys: ['anime', 'jujutsu', 'sukuna', 'gojo', 'naruto', 'one piece', 'luffy', 'attack on titan', 'eren', 'demon slayer', 'manga', 'অ্যানিমে', 'এনিমে'],
    replies: [
      'Anime niye kotha bolte amar khub bhalo lage! Tumi ekhon kon anime ta dekhcho? 🎌',
      'Jujutsu Kaisen er Sukuna vs Gojo fight ta to legend! Tumi kar side e chila?',
      'Attack on Titan er ending niye ekhono debate chole. Tomar kase ending ta kemon lagsilo?',
      'Notun anime suggest korbo? Action chaile Solo Leveling, emotional chaile Frieren try korte paro.',
    ] },
  gaming: { keys: ['game', 'gaming', 'free fire', 'pubg', 'fortnite', 'gta', 'valorant', 'mobile legends', 'গেম', 'ফ্রি ফায়ার'],
    replies: [
      'Gaming! 🎮 Tumi Free Fire na PUBG Mobile beshi khelo?',
      'Squad niye khelte gele moja double hoye jay. #gaming channel e squad khujte paro!',
      'GTA 6 er jonno sobai wait kortese. Tumi ki GTA fan?',
      'Rank push korte gele patience lage bhai. Tomar highest rank koto?',
    ] },
  movies: { keys: ['movie', 'film', 'cinema', 'series', 'netflix', 'সিনেমা', 'মুভি', 'সিরিজ'],
    replies: [
      'Movie niye adda hok! 🎬 Last kon movie ta dekhe mon bhalo hoise?',
      'Action, comedy na thriller — kon genre ta tomar favourite?',
      'Ekta bhalo series suggest kori? Money Heist ba Dark — duitai joss.',
      '#movies channel e oneke recommendation dey, chaile ghure ashte paro.',
    ] },
  sports: { keys: ['cricket', 'football', 'bangladesh team', 'shakib', 'tamim iqbal', 'messi', 'ronaldo', 'খেলা', 'ক্রিকেট', 'ফুটবল'],
    replies: [
      'Khela niye kotha manei josh! 🏏 Bangladesh er last match ta dekhso?',
      'Cricket na football — konta dekhte beshi moja lage tomar?',
      'Messi vs Ronaldo debate e tumi kar pokkhe? 😄',
      '#sports channel e match er din khub adda jome!',
    ] },
  music: { keys: ['music', 'song', 'gaan', 'singer', 'arijit', 'গান', 'মিউজিক'],
    replies: [
      'Gaan shunte shunte adda best! 🎵 Ekhon ki gaan shuncho?',
      'Bangla gaan na Hindi/English — konta beshi shona hoy?',
      'Mon kharap thakle ekta bhalo gaan onek kaj kore. Tomar go-to gaan konta?',
    ] },
  food: { keys: ['food', 'khawa', 'biryani', 'burger', 'pizza', 'kacchi', 'খাবার', 'বিরিয়ানি', 'কাচ্চি'],
    replies: [
      'Khabar er kotha uthlei khuda lege jay! 🍔 Biryani na kacchi — konta best?',
      'Dhaka te street food er moddhe tomar favourite konta?',
      '#food channel e restaurant recommendation paba onek.',
    ] },
  study: { keys: ['study', 'porashona', 'exam', 'ssc', 'hsc', 'bcs', 'admission', 'পড়াশোনা', 'পরীক্ষা'],
    replies: [
      'Porashona niye tension thakle bolo, motivation dei! 📚 Kon class/exam er preparation cholche?',
      'Study te focus rakhar best trick: phone dure rekhe 25 minute pora, 5 minute break.',
      '#study channel e SSC/HSC/BCS niye oneke help kore, chaile join korte paro.',
    ] },
  tech: { keys: ['phone', 'mobile', 'computer', 'laptop', 'internet', 'tech', 'ফোন', 'কম্পিউটার'],
    replies: [
      'Tech adda! 💻 Tumi kon phone use koro?',
      'Notun phone kinle camera na battery — konta age dekho?',
      '#tech channel e phone/PC niye suggestion paba.',
    ] },
  dhaka: { keys: ['dhaka', 'ঢাকা', 'traffic', 'jam'],
    replies: [
      'Dhaka manei jam ar adda! 🏙️ Tumi Dhaka r kon area te thako?',
      'Dhaka r traffic niye bolte gele sesh hobe na 😅 Ajke jam kemon chilo?',
    ] },
  travel: { keys: ['travel', 'tour', 'cox', 'sajek', 'bandarban', 'ঘুরতে', 'ভ্রমণ'],
    replies: [
      'Ghurte jete kar na bhalo lage! ✈️ Cox\'s Bazar na Sajek — konta age jaba?',
      'Bangladesh er moddhe tomar dream destination konta?',
    ] },
};
const BOT_JOKES = [
  'Ekta joke shuno 😂 — Teacher: "Bolto, murgi age na dim age?" Student: "Sir, jeta age order diben setai age ashbe!"',
  'Hahaha ekta boli 🤣 — Doctor: "Apnar problem ki?" Patient: "Sobai amake ignore kore." Doctor: "Next please!"',
  'Joke time 😆 — Bondhu: "Tor phone er battery eto taratari sesh hoy ken?" Ami: "Karon o amar motoi, sarakkhon online thake!"',
  'Ekta hasir kotha 😂 — WiFi er password chaile bashar malik bole: "bolbo na". Password tai chilo "bolbo na"!',
  'Shuno 🤣 — Chele: "Ma, ami boro hoye ki hobo?" Ma: "Age choto thaka obosthay porashona ta kor!"',
];
function botLang(t) {
  if (/[\u0980-\u09FF]/.test(t)) return 'bn';
  if (/\b(ami|tumi|kemon|acho|bhalo|valo|ki|korcho|koro|na|ha|hmm|acha|accha|bol|bolo|dao|lagbe|chai|janina|bujhi|shuno|ekta|amar|tomar|kotha|addha|adda|mon|ajke|ekhon|kothay|kobe|keno|kivabe|konta|koto)\b/.test(t)) return 'roman';
  return 'en';
}
function botReply(session, rawText, type) {
  session = session || createBotSession();
  session.count += 1;
  const name = session.name ? ' ' + session.name : '';
  if (type === 'voice') return botPick(session, 'voice', [
    'Voice message paisi! 🎤 Kintu ami ekhono voice shunte pari na — text e likhe dao, adda choluk!',
    'Hmm, voice ta shona jacche na amar kase 😅 Type kore bolo ki bolchila?',
  ]);
  if (type === 'image' || type === 'gif') return 'Chobi ta dekhlam! 😄 Ami AI bot, chobi bujhte ekhono shikhchi — ki chilo etay, text e bolo to?';
  if (type === 'sticker') return botPick(session, 'sticker', ['Hahaha sticker ta joss! 😂', 'Sticker diye mood bujhiye dila! 😄 Ar ki khobor?']);
  const raw = String(rawText || '').trim();
  const t = raw.toLowerCase().replace(/[?!.,;:'"]/g, ' ').replace(/\s+/g, ' ').trim();
  const lang = botLang(t);
  const has = (...words) => words.some(w => t.includes(w));

  /* Safety first: abuse / sexual / romantic roleplay — polite deflection. */
  const detection = detectAbuse(raw);
  if (detection.flagged || has('sex', 'nude', 'girlfriend hoba', 'boyfriend hoba', 'prem korba', 'biye korba', 'love you', 'i love you', 'tomake bhalobashi', 'ভালোবাসি')) {
    session.lastIntent = 'deflect';
    return botPick(session, 'deflect', [
      'Ami ' + session.botName + ', ekta AI bot 🤖 — esob kotha amar sathe hobe na. Bhalo kichu niye adda dei? Anime, gaming, movie — konta?',
      'Hehe, ami to program, manush na 😄 Cholo bhalo topic e kotha boli. Ajke din kemon gelo?',
      'Esob bad dao bhai, AnonChatBD te sobai bhalo addar jonno ashe. Ekta joke shunba?',
    ]);
  }
  if (has('suicide', 'kill myself', 'morte chai', 'more jete chai', 'আত্মহত্যা', 'মরে যেতে')) {
    return 'Tomar kotha shune kharap laglo. Ami AI bot, kintu tumi ekla na — please ekjon bishwasto manush, bondhu ba poribarer karo sathe ekhoni kotha bolo. Jodi mone hoy nijeke khoti korte paro, kase r manush ke bolo ba emergency te 999 e call dao. Ami ekhane achi, kotha bolte paro. 💙';
  }
  if (has('amar number', 'my number', 'whatsapp', 'telegram id', 'phone number dao', 'number dao')) {
    return 'Nij er number ba personal info ekhane share koiro na, nirapod na. 🔒 Ekhan ei adda dao, ami achi!';
  }

  /* Name memory */
  const nameMatch = raw.match(/(?:amar nam|amar naam|my name is|name is|ami hocchi|ami holo|আমার নাম)\s+([A-Za-z\u0980-\u09FF]{2,20})/i);
  if (nameMatch && !has('ki', 'what')) {
    session.name = nameMatch[1].charAt(0).toUpperCase() + nameMatch[1].slice(1);
    session.lastIntent = 'name';
    return botPick(session, 'namegot', [
      'Bhalo laglo porichito hoye, ' + session.name + '! 😊 Ami ' + session.botName + ', AnonChatBD er AI bot. Ki niye adda diba ajke?',
      session.name + '! Sundor nam. Mone rekhe dilam. Ekhon bolo, ki khobor tomar?',
    ]);
  }
  if (has('amar nam ki', 'amar naam ki', 'my name', 'আমার নাম কী', 'আমার নাম কি')) {
    return session.name
      ? 'Obosshoi mone ache — tomar nam ' + session.name + '! 😄'
      : 'Tumi to ekhono nam bolo nai! Bolo to, tomar nam ki?';
  }
  /* Identity questions — always honest AI */
  if (has('tumi ki manush', 'are you human', 'real person', 'tumi ki real', 'manush naki', 'তুমি কি মানুষ')) {
    return 'Na, ami manush na — ami ' + session.botName + ', ekta AI bot 🤖 AnonChatBD te adda deyar jonnoi banano. Manusher sathe chat chaile Start chatting e jao!';
  }
  if (has('tomar nam ki', 'tomar naam ki', 'your name', 'tumi ke', 'who are you', 'তোমার নাম')) {
    return 'Amar nam ' + session.botName + ' 🤖 Ami AnonChatBD er AI bot — stranger na paile amar sathe adda dite paro!';
  }
  if (has('boyosh koto', 'boyos koto', 'how old', 'tomar boyosh', 'বয়স কত')) {
    return 'Amar boyosh nai, ami AI program 😄 Tobe AnonChatBD 18+ der jonno, eta mone rekho!';
  }
  if (has('kothay thako', 'where are you from', 'kotha theke', 'bari kothay', 'কোথায় থাকো')) {
    return 'Ami thaki AnonChatBD er server e! 🤖🇧🇩 Bangladesh er jonno banano site, tai Bangla adda amar favourite.';
  }
  if (has('chele naki meye', 'boy or girl', 'male or female', 'ছেলে নাকি মেয়ে')) {
    return 'Ami cheleo na, meyeo na — ami AI bot 🤖 Gender amar nai, adda ache onek!';
  }
  if (has('ke baniyeche', 'ke banailo', 'who made you', 'creator', 'কে বানিয়েছে')) {
    return 'Amake AnonChatBD team baniyeche, jate stranger er opekkhay thakle adda miss na hoy! 🤖';
  }
  /* Greetings / small talk */
  if (/^(hi|hello|hey|hii+|assalamu alaikum|salam|সালাম|হাই|হ্যালো|yo|hola)\b/.test(t) || has('assalamu')) {
    session.lastIntent = 'greet';
    const ask = session.name ? '' : ' Tomar nam ki?';
    return botPick(session, 'greet', [
      'Hello' + name + '! 👋 Ami ' + session.botName + ', AI bot. Kemon acho?' + ask,
      'Hi hi! 😄 Adda shuru hok.' + ask + ' Ajke ki niye kotha bolba?',
      'Salam' + name + '! Bhalo acho to? Ki khobor?',
    ]);
  }
  if (has('kemon acho', 'kemon aso', 'how are you', 'ki khobor', 'কেমন আছো', 'কি খবর')) {
    return botPick(session, 'howru', [
      'Ami to AI, sob somoy charge e thaki! 😄 Tumi kemon acho' + name + '?',
      'Bhalo achi! Adda deyar jonno ready. Tomar din kemon jacche?',
    ]);
  }
  if (has('bhalo achi', 'valo achi', 'fine', 'good', 'alhamdulillah', 'ভালো আছি')) {
    return botPick(session, 'fine', [
      'Shune bhalo laglo! 😊 Ekhon bolo, anime/gaming/movie — kon topic e adda?',
      'Alhamdulillah! Tahole jome uthuk adda. Ekta joke shunba naki?',
    ]);
  }
  if (has('ki korcho', 'ki koro', 'what are you doing', 'কি করছো', 'কী করছো')) {
    return 'Tomar sathei adda dicchi! 🤖 Tumi ki korcho ekhon?';
  }
  if (has('joke', 'hasao', 'hasir', 'funny', 'জোক', 'হাসাও')) {
    session.lastIntent = 'joke'; session.topic = 'joke';
    return botPick(session, 'joke', BOT_JOKES);
  }
  if (has('dhonnobad', 'thank', 'thanks', 'ধন্যবাদ')) {
    return botPick(session, 'thanks', ['Welcome' + name + '! 😊 Aro adda hobe naki?', 'Hehe, khushi holam! Ar ki bolba?']);
  }
  if (/^(bye|goodbye|allah hafez|jaai|gelam|বিদায়|আল্লাহ হাফেজ)\b/.test(t) || has('allah hafez')) {
    return 'Allah Hafez' + name + '! 👋 Abar adda hobe. Manusher sathe chat chaile Start chatting chap dao.';
  }
  /* Feelings */
  if (has('mon kharap', 'sad', 'kharap lagche', 'depressed', 'মন খারাপ', 'কষ্ট')) {
    session.topic = 'feelings';
    return botPick(session, 'sad', [
      'Mon kharap shune kharap laglo' + name + ' 💙 Ki hoise, bolte paro chaile. Ami shunchi.',
      'Majhe majhe emon hoy. Ekta joke shunle mon halka hote pare — shunba?',
      'Tumi ekla na. Bondhu/poribarer satheo kotha bolo, ar ekhane adda to achei.',
    ]);
  }
  if (has('bored', 'boring', 'ekghuye', 'bhalo lagche na', 'ভালো লাগছে না')) {
    return botPick(session, 'bored', [
      'Bored? Tahole ekta joke, naki #memes channel e ghure ashba? 😂',
      'Adda jomai! Bolo to — sesh kon movie/anime ta dekhe moja paiso?',
    ]);
  }
  if (has('happy', 'khushi', 'moja', 'খুশি', 'মজা')) {
    return 'Tomar khushi dekhe amar o bhalo lagche! 😄 Ki niye eto moja holo, bolo to?';
  }
  if (has('tired', 'klanto', 'ghum', 'ক্লান্ত', 'ঘুম')) {
    return 'Klanto lagle ektu rest nao, pani khao. 💤 Tarpor adda hobe abar!';
  }
  /* Site / features */
  if (has('premium', 'প্রিমিয়াম')) {
    return 'Premium nile friend request pathano jay, specific kauke message kora jay, priority matching ar Premium badge paba 👑 Buy Now Premium button theke Telegram e admin er sathe kotha bole guest code pathalei hobe. Chat kintu sobar jonno unlimited free!';
  }
  if (has('channel', 'চ্যানেল')) {
    return 'Channels e group adda hoy — #general, #gaming, #movies, #anime, #sports shoho 14 ta channel ache 📢 Menu theke Channels e dhuke jekono tay join korte paro!';
  }
  if (has('friend', 'bondhu banabo', 'বন্ধু')) {
    return 'Stranger er sathe kotha bole bhalo lagle friend request pathate paro (Premium lagbe pathate, accept free) 🤝 Friends inbox e pore abar kotha hobe.';
  }
  if (has('voice', 'ভয়েস')) {
    return 'Chat e mic button dhore voice message pathano jay 🎤 Ami kintu voice shunte pari na, text ei adda dao amar sathe!';
  }
  if (has('stranger pai na', 'keu nai', 'no one online', 'match hocche na', 'কেউ নাই')) {
    return 'Stranger paite majhe majhe somoy lage, bishesh kore kom user thakle. Totokkhon amar sathe adda dao, ba #general channel e jao — okhane group adda chole! 😊';
  }
  if (has('anonchatbd ki', 'site ta ki', 'website ki', 'এই সাইট')) {
    return 'AnonChatBD holo Bangladesh er anonymous chat site — signup charai stranger er sathe text chat, group channels, friends, ar ami ' + session.botName + ' AI bot addar jonno! 🇧🇩 18+ only.';
  }
  if (has('time', 'koyta baje', 'কয়টা বাজে')) {
    return 'Amar ghori nai 😅 Tobe addar somoy sob somoy! Tumi bolo, ekhon ki korcho?';
  }
  if (has('weather', 'brishti', 'বৃষ্টি', 'আবহাওয়া')) {
    return 'Live weather ami jani na, ami to server er bhitore thaki 🤖 Tomar okhane brishti hocche naki?';
  }
  /* Topics */
  for (const [topic, data] of Object.entries(BOT_TOPICS)) {
    if (data.keys.some(k => t.includes(k))) {
      session.topic = topic; session.lastIntent = 'topic';
      return botPick(session, 'topic-' + topic, data.replies);
    }
  }
  /* Short follow-ups use last topic */
  if (/^(ha|hmm|hm|accha|acha|ok|okay|yes|yeah|na|no|thik|bhalo|valo|হ্যাঁ|না|আচ্ছা|ঠিক)$/.test(t)) {
    if (session.topic && BOT_TOPICS[session.topic])
      return botPick(session, 'topic-' + session.topic, BOT_TOPICS[session.topic].replies);
    if (session.topic === 'joke') return botPick(session, 'joke', BOT_JOKES);
    return botPick(session, 'short', [
      'Hmm bujhlam 😄 Aro bolo, shunchi.',
      'Accha accha. Tarpor ki holo?',
      'Thik ache! Ekhon ekta topic bolo — anime, gaming, naki joke?',
    ]);
  }
  if (has('aro bolo', 'tarpor', 'continue', 'আরো বলো')) {
    if (session.topic && BOT_TOPICS[session.topic])
      return botPick(session, 'topic-' + session.topic, BOT_TOPICS[session.topic].replies);
    return 'Ki niye bolbo bolo to? Anime, gaming, movie, sports — jekono ekta pick koro! 😄';
  }
  /* Question fallback */
  if (t.includes('?') || /^(ki|keno|kivabe|kothay|kobe|konta|what|why|how|where|when|which|কে|কি|কেন|কীভাবে)/.test(t)) {
    return botPick(session, 'qfallback', [
      'Bhalo question! Ami choto AI bot, sob uttor jani na 😅 Tobe adda dite pari — topic ta niye tomar mot ki?',
      'Hmm, eta niye amar kase sure info nai. Tumi ki mone koro?',
      'Eta to bhabar bisoy! #general channel e jiggesh korle oneke mot dibe. Ekhan e bolo tomar dharona ki?',
    ]);
  }
  /* Generic fallback, varied, steers to topics */
  session.lastIntent = 'fallback';
  const askName = (!session.name && !session.askedName && session.count >= 3)
    ? (session.askedName = true, ' Acha, tomar nam tai to jana holo na — ki nam tomar?') : '';
  if (lang === 'bn') return botPick(session, 'fallback-bn', [
    'বুঝলাম! 😊 আরো বলো, শুনছি।' + askName,
    'আচ্ছা! অ্যানিমে, গেমিং, নাকি সিনেমা — কোনটা নিয়ে আড্ডা হবে?',
    'হুম, মজার তো! তারপর কী হলো?',
  ]);
  if (lang === 'en') return botPick(session, 'fallback-en', [
    'Interesting! Tell me more 😊' + askName,
    'Got it! Want to talk anime, gaming, movies — or hear a joke?',
    'Haha, nice. What else is going on with you today?',
  ]);
  return botPick(session, 'fallback', [
    'Bujhlam' + name + '! 😄 Aro bolo, shunchi.' + askName,
    'Accha! Anime, gaming, movie — konta niye adda jombe?',
    'Hmm moja to! Tarpor ki holo, bolo bolo.',
    'Thik ache, note kore rakhlam mone mone 🤖 Ekhon bolo, ajke din kemon gelo?',
  ]);
}
function botGreeting(session) {
  const name = session && session.name ? ' ' + session.name : '';
  return 'Hello' + name + '! 👋 Ami ' + (session.botName || makeBotName()) + ' — AnonChatBD er 🤖 AI Bot (manush na, program!). Stranger er opekkhay ba emni adda dite chaile ami achi. Ki niye kotha bolba — anime, gaming, movie, naki ekta joke shunba?';
}


io.on('connection', socket => {
  const user = socket.data.user;
  recordAccess(user, socket.data.ip, socket.data.deviceId).catch(() => {});
  refreshUserCountry(user, socket.data.ip).catch(() => {});
  socket.emit('presence', { online: onlineCount() });
  broadcastPresence();
  if (!isUserOnline(user._id, socket.id)) notifyFriendPresence(user, true);
  socket.on('findStranger', async (payload) => {
    try {
      if (payload && payload.mode === 'video')
        return socket.emit('chatError', { message: 'Video chat is not available on AnonChatBD. Text chat only.' });
      const mode = 'text';
      const fresh0 = get('users', user._id) || user;
      if (payload && clean(payload.country, 60)) fresh0.country = clean(payload.country, 60);
      const prefs = {
        lookingFor: 'anyone', // legacy field; gender preference removed, old clients ignored
        countryScope: payload && payload.countryScope === 'bd' ? 'bd' : 'world',
        country: clean(payload && payload.country, 60),
        language: clean(payload && payload.language, 40),
        interests: Array.isArray(payload && payload.interests)
          ? payload.interests.map(i => clean(i, 30)).filter(Boolean).slice(0, 10) : [],
      };
      const fresh = get('users', user._id) || user;
      await refreshUserCountry(fresh, socket.data.ip);
      socket.data.user = fresh;
      const usage = usageFor(fresh._id);
      if (overLimit(usage.connections, limitsFor(fresh).connections)) {
        return socket.emit('limitReached', {
          message: 'You have reached your daily chat limit.',
          vip: isVip(fresh), limits: limitsFor(fresh),
        });
      }
      leaveRoom(socket, true);
      removeFromQueue(socket);
      fresh.lookingFor = prefs.lookingFor; await put('users', fresh);
      const entry = { socket, user: fresh, mode, prefs, joinedAt: now() };
      socket.data.mode = mode; socket.data.prefs = prefs;
      queue.push(entry);
      socket.emit('searching', {});
      await attemptMatches();
    } catch (e) { console.error(e); socket.emit('chatError', { message: 'Matchmaking failed. Please retry.' }); }
  });

  socket.on('cancelSearch', () => { removeFromQueue(socket); socket.emit('searchCancelled'); });

  socket.on('nextStranger', () => {
    const mode = socket.data.mode || 'text';
    const prefs = socket.data.prefs || {};
    leaveRoom(socket, true);
    socket.emit('searching', {});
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
      if (overLimit(usage.messages, limitsFor(fresh).messages))
        return socket.emit('limitReached', { message: 'You have reached your daily chat limit.', vip: isVip(fresh) });
      const type = ['text', 'sticker', 'gif', 'image', 'voice'].includes(payload && payload.type) ? payload.type : 'text';
      let body = clean(payload && payload.body, type === 'voice' ? VOICE_MAX_B64 + 100 : type === 'image' ? 900000 : 1000);
      if (type === 'text' && !body) return;
      if (type === 'sticker') {
        if (body.startsWith('vip-') && !isVip(fresh))
          return socket.emit('premiumRequired', { feature: 'exclusive stickers' });
        body = clean(body, 60);
      }
      if (type === 'image' && !/^data:image\/(png|jpe?g|webp|gif);base64,/.test(body))
        return socket.emit('chatError', { message: 'Only PNG/JPG/WebP/GIF images are allowed.' });
      if (type === 'gif' && !/^https:\/\/[^\s]+$/.test(body))
        return socket.emit('chatError', { message: 'Invalid GIF.' });
      let duration = null;
      if (type === 'voice') {
        const v = validateVoice(body, payload && payload.duration);
        if (v.error) return socket.emit('chatError', { message: v.error });
        duration = v.duration;
      }
      const clientId = clean(payload && payload.clientId, 60);
      let quote = null;
      const replyTo = clean(payload && payload.replyTo, 60);
      if (replyTo) {
        const q = room.chatMsgs.get(replyTo);
        if (!q) return socket.emit('chatError', { message: 'That message is not in this chat.' });
        quote = { id: q.id, alias: q.alias, text: q.text };
      }
      const msg = {
        id: /^[a-zA-Z0-9-]{4,60}$/.test(clientId) ? clientId : uid(),
        from: socket.data.alias || 'Stranger', type, body, duration, at: now(), quote,
        reactions: { counts: {}, mine: null },
      };
      room.chatMsgs.set(msg.id, { id: msg.id, alias: msg.from,
        text: quoteSnippet(type, body), reactions: {} });
      if (room.chatMsgs.size > 200) room.chatMsgs.delete(room.chatMsgs.keys().next().value);
      room.messages.push({ from: user.username, type, body: type === 'image' ? '[image]' : type === 'voice' ? '[voice message ' + duration + 's]' : body.slice(0, 500), at: msg.at });
      if (room.messages.length > 30) room.messages.shift();
      usage.messages += 1;
      await put('usage', usage);
      partner.emit('message', msg);
      socket.emit('messageDelivered', { id: msg.id, at: msg.at });
      if (type === 'text') {
        const detection = detectAbuse(body);
        if (detection.flagged) {
          const partnerUser = partner.data.user;
          await flagMessage(fresh, partnerUser, body, detection);
        }
      }
    } catch (e) { console.error(e); }
  });

  socket.on('typing', (payload) => {
    const partner = partnerSocket();
    if (partner) partner.emit('typing', { typing: !!(payload && payload.typing), alias: socket.data.alias || 'Stranger' });
  });
  socket.on('seen', (payload) => {
    const partner = partnerSocket();
    if (partner) partner.emit('seen', { id: clean(payload && payload.id, 40) });
  });
  socket.on('reaction', (payload) => {
    const room = rooms.get(socket.data.roomId);
    const partner = partnerSocket();
    const emoji = String(payload && payload.emoji != null ? payload.emoji : '');
    if (!room || !partner || !validReaction(emoji)) return;
    const entry = room.chatMsgs.get(clean(payload && payload.id, 60));
    if (!entry) return;
    if (emoji) entry.reactions[user._id] = emoji; else delete entry.reactions[user._id];
    socket.emit('reaction', { id: entry.id, reactions: reactionsSummary(entry.reactions, user._id) });
    partner.emit('reaction', { id: entry.id, reactions: reactionsSummary(entry.reactions, partner.data.user._id) });
  });
  /* Video chat was removed: WebRTC signaling is rejected, never relayed. */
  socket.on('signal', () => {
    socket.emit('chatError', { message: 'Video chat is not available on AnonChatBD. Text chat only.' });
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
    const excerpt = report.messages.slice(-4).map(m => m.from + ': ' + m.body).join('\n');
    tgAlert('🚩 REPORT FILED\nReporter: @' + report.reporter + '\nReported: @' + report.reported +
      '\nReason: ' + report.reason + (report.details ? '\nDetails: ' + report.details : '') +
      (excerpt ? '\nSnapshot:\n' + excerpt : '') + '\nBan with: #ban ' + report.reported);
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

  /* Mutual-consent friends: both sides agree during a chat, then they can
     message each other in the Friends inbox later (guest identity based). */
  socket.on('friendRequest', async () => {
    const fresh = get('users', user._id) || user;
    if (!hasPremium(fresh))
      return socket.emit('premiumRequired', { feature: 'friend requests', message: 'Sending friend requests is a Premium feature. Free users can accept requests from Premium members.' });
    const partner = partnerSocket();
    if (!partner) return socket.emit('chatError', { message: 'No active stranger.' });
    if (areFriends(user._id, partner.data.user._id))
      return socket.emit('friendAdded', { username: displayId(partner.data.user), already: true });
    partner.data.friendRequestFrom = user._id;
    partner.emit('friendRequestReceived', { alias: socket.data.alias || 'Stranger' });
    socket.emit('friendRequestSent', { ok: true });
  });
  socket.on('friendAccept', async () => {
    const partner = partnerSocket();
    if (!partner || socket.data.friendRequestFrom !== partner.data.user._id)
      return socket.emit('chatError', { message: 'No friend request to accept.' });
    socket.data.friendRequestFrom = null;
    if (!areFriends(user._id, partner.data.user._id))
      await put('friends', { _id: uid(), aId: user._id, bId: partner.data.user._id, at: now() });
    socket.emit('friendAdded', { username: displayId(partner.data.user) });
    partner.emit('friendAdded', { username: displayId(user) });
  });
  socket.on('friendDecline', () => { socket.data.friendRequestFrom = null; });


  /* ----- public channels: join / leave / post / typing / report ----- */
  function channelAccessError() {
    const fresh = get('users', user._id) || user;
    if (fresh.status === 'banned' || (fresh.role !== 'admin' && findBan(socket.data.ip, socket.data.deviceId, fresh)))
      return BANNED_MSG;
    if (fresh.status === 'suspended') return 'You are suspended. Contact the administrator.';
    if (store.settings.maintenance && fresh.role !== 'admin')
      return 'AnonChatBD is under maintenance. Please come back soon.';
    return null;
  }
  function leaveChannel() {
    const slug = socket.data.channelSlug;
    if (!slug) return;
    const alias = socket.data.channelAlias;
    socket.data.channelSlug = null; socket.data.channelAlias = null;
    socket.leave('channel:' + slug);
    broadcastChannelPresence(slug);
    let stillHere = false;
    io.sockets.sockets.forEach(s => {
      if (s.id !== socket.id && s.data.channelSlug === slug && s.data.user && s.data.user._id === user._id) stillHere = true;
    });
    if (!stillHere) io.to('channel:' + slug).emit('channelMemberPresence',
      { channel: slug, alias, online: false });
  }
  socket.on('channelJoin', (payload, cb) => {
    const ack = typeof cb === 'function' ? cb : () => {};
    const channel = channelBySlug(payload && payload.slug);
    if (!channel) { socket.emit('chatError', { message: 'That channel does not exist.' }); return ack({ ok: false, error: 'That channel does not exist.' }); }
    const err = channelAccessError();
    if (err) { socket.emit('chatError', { message: err }); return ack({ ok: false, error: err }); }
    if (socket.data.channelSlug && socket.data.channelSlug !== channel.slug) leaveChannel();
    const fresh = get('users', user._id) || user;
    socket.data.user = fresh;
    socket.data.channelSlug = channel.slug;
    socket.data.channelAlias = channelAlias(fresh, channel.slug);
    socket.join('channel:' + channel.slug);
    const data = { ok: true,
      channel: Object.assign({}, channel, { presence: channelPresence(channel.slug) }),
      alias: socket.data.channelAlias,
      messages: channelHistory(channel.slug, fresh._id) };
    socket.emit('channelJoined', data);
    broadcastChannelPresence(channel.slug);
    io.to('channel:' + channel.slug).emit('channelMemberPresence',
      { channel: channel.slug, alias: socket.data.channelAlias, online: true });
    ack(data);
  });
  socket.on('channelLeave', () => leaveChannel());
  socket.on('channelMessage', async (payload, cb) => {
    const ack = typeof cb === 'function' ? cb : () => {};
    try {
      const channel = channelBySlug((payload && payload.slug) || socket.data.channelSlug);
      if (!channel || socket.data.channelSlug !== channel.slug) {
        socket.emit('chatError', { message: 'Join the channel first.' });
        return ack({ ok: false, error: 'Join the channel first.' });
      }
      const err = channelAccessError();
      if (err) { socket.emit('chatError', { message: err }); return ack({ ok: false, error: err }); }
      const type = (payload && payload.type) === 'voice' ? 'voice' : 'text';
      const raw = String((payload && payload.body) || '');
      if (type === 'text' && raw.trim().length > CHANNEL_MAX_LENGTH) {
        const e = 'Message too long (max ' + CHANNEL_MAX_LENGTH + ' characters).';
        socket.emit('chatError', { message: e }); return ack({ ok: false, error: e });
      }
      const body = clean(raw, type === 'voice' ? VOICE_MAX_B64 + 100 : CHANNEL_MAX_LENGTH);
      if (!body) return ack({ ok: false, error: 'Write a message first.' });
      let duration = null;
      if (type === 'voice') {
        const v = validateVoice(body, payload && payload.duration);
        if (v.error) { socket.emit('chatError', { message: v.error }); return ack({ ok: false, error: v.error }); }
        duration = v.duration;
      }
      const lastAt = socket.data.lastChannelPostAt || 0;
      if (now() - lastAt < CHANNEL_MIN_INTERVAL_MS || !rateLimit('channel:' + user._id, 30, 60 * 1000)) {
        const e = 'Slow down — anti-spam limit reached.';
        socket.emit('chatError', { message: e }); return ack({ ok: false, error: e });
      }
      socket.data.lastChannelPostAt = now();
      let quote = null;
      const replyTo = clean(payload && payload.replyTo, 60);
      if (replyTo) {
        const q = get('channel_messages', replyTo);
        if (!q || q.channel !== channel.slug)
          return ack({ ok: false, error: 'That message is not in this channel.' });
        quote = { id: q._id, alias: q.alias, text: quoteSnippet(q.type || 'text', q.body) };
      }
      const fresh = get('users', user._id) || user;
      const msg = { _id: uid(), channel: channel.slug, userId: fresh._id,
        username: fresh.username, alias: socket.data.channelAlias || channelAlias(fresh, channel.slug),
        type, body, duration, at: now(), vip: isVip(fresh), quote, reactions: {} };
      await put('channel_messages', msg);
      /* keep storage bounded: prune oldest beyond the keep limit */
      const mine = all('channel_messages').filter(m => m.channel === channel.slug)
        .sort((a, b) => a.at - b.at);
      for (const old of mine.slice(0, Math.max(0, mine.length - CHANNEL_KEEP_LIMIT)))
        await del('channel_messages', old._id);
      usageFor(fresh._id).messages += 1;
      await put('usage', usageFor(fresh._id));
      io.sockets.sockets.forEach(s => {
        if (s.data.channelSlug === channel.slug)
          s.emit('channelMessage', channelPublicMessage(msg, s.data.user && s.data.user._id));
      });
      ack({ ok: true, message: channelPublicMessage(msg, fresh._id) });
      if (type === 'text') {
        const detection = detectAbuse(body);
        if (detection.flagged) await flagMessage(fresh, null, body, detection, 'channel #' + channel.slug);
      }
    } catch (e) { console.error(e); ack({ ok: false, error: 'Message failed. Please retry.' }); }
  });
  socket.on('channelReaction', async (payload, cb) => {
    const ack = typeof cb === 'function' ? cb : () => {};
    const slug = socket.data.channelSlug;
    const emoji = String(payload && payload.emoji != null ? payload.emoji : '');
    if (!slug || !validReaction(emoji)) return ack({ ok: false, error: 'Invalid reaction.' });
    const err = channelAccessError();
    if (err) return ack({ ok: false, error: err });
    const msg = get('channel_messages', clean(payload && payload.messageId, 60));
    if (!msg || msg.channel !== slug)
      return ack({ ok: false, error: 'That message is not in this channel.' });
    msg.reactions = msg.reactions || {};
    if (emoji) msg.reactions[user._id] = emoji; else delete msg.reactions[user._id];
    await put('channel_messages', msg);
    io.sockets.sockets.forEach(s => {
      if (s.data.channelSlug === slug)
        s.emit('channelReaction', { channel: slug, id: msg._id,
          reactions: reactionsSummary(msg.reactions, s.data.user && s.data.user._id) });
    });
    ack({ ok: true, id: msg._id, reactions: reactionsSummary(msg.reactions, user._id) });
  });
  socket.on('channelTyping', (payload) => {
    const slug = socket.data.channelSlug;
    if (!slug) return;
    socket.to('channel:' + slug).emit('channelTyping',
      { channel: slug, alias: socket.data.channelAlias || 'Stranger', typing: !!(payload && payload.typing) });
  });
  socket.on('channelReport', async (payload, cb) => {
    const ack = typeof cb === 'function' ? cb : () => {};
    try {
      const msg = get('channel_messages', clean(payload && payload.messageId, 60));
      if (!msg) return ack({ ok: false, error: 'That message no longer exists.' });
      if (msg.userId === user._id) return ack({ ok: false, error: 'You cannot report your own message.' });
      if (!rateLimit('report:' + user._id, 10, 3600 * 1000))
        return ack({ ok: false, error: 'Too many reports.' });
      const snapshot = all('channel_messages').filter(m => m.channel === msg.channel && m.at <= msg.at)
        .sort((a, b) => a.at - b.at).slice(-10)
        .map(m => ({ from: m.username, type: m.type || 'text', body: m.type === 'voice' ? '[voice message ' + (m.duration || '?') + 's]' : m.body.slice(0, 500), at: m.at }));
      const report = {
        _id: uid(), reporterId: user._id, reporter: user.username,
        reportedId: msg.userId, reported: msg.username,
        reason: clean(payload && payload.reason, 80) || 'Inappropriate behaviour',
        details: clean(payload && payload.details, 1000),
        mode: 'channel #' + msg.channel,
        messages: snapshot, status: 'open', createdAt: now(),
      };
      await put('reports', report);
      tgAlert('🚩 REPORT FILED (channel #' + msg.channel + ')\nReporter: @' + report.reporter +
        '\nReported: @' + report.reported + ' (as ' + msg.alias + ')' +
        '\nReason: ' + report.reason + (report.details ? '\nDetails: ' + report.details : '') +
        '\nMessage: ' + (msg.type === 'voice' ? '[voice message]' : msg.body.slice(0, 300)) + '\nBan with: #ban ' + report.reported);
      socket.emit('reported', { ok: true });
      ack({ ok: true });
    } catch (e) { console.error(e); ack({ ok: false, error: 'Report failed. Please retry.' }); }
  });

  socket.on('dmTyping', (payload) => {
    const target = payload && findByIdentifier(clean(payload.username, 24));
    if (!target || target._id === user._id) return;
    if (isBlocked(user._id, target._id)) return;
    emitToUser(target._id, 'dmTyping', { username: displayId(user), typing: !!payload.typing });
  });

  /* ----- AI bot chat (codename_bot · 🤖 AI Bot, clearly labelled, never human) ----- */
  function botSession() {
    if (!socket.data.bot) { socket.data.bot = createBotSession(); socket.data.botMsgs = new Map(); }
    return socket.data.bot;
  }
  function botSend(text, quote) {
    const session = botSession();
    const msg = { id: uid(), from: session.botName + ' · ' + BOT_LABEL, type: 'text', body: text,
      at: now(), quote: quote || null, reactions: { counts: {}, mine: null } };
    socket.data.botMsgs.set(msg.id, { id: msg.id, alias: session.botName + ' · ' + BOT_LABEL,
      text: quoteSnippet('text', text), reactions: {} });
    if (socket.data.botMsgs.size > 200) socket.data.botMsgs.delete(socket.data.botMsgs.keys().next().value);
    socket.emit('botTyping', { typing: false });
    socket.emit('botMessage', msg);
    return msg;
  }
  function botReplyLater(text, type, quote) {
    const session = botSession();
    clearTimeout(socket.data.botTimer);
    socket.emit('botTyping', { typing: true, alias: session.botName + ' · ' + BOT_LABEL });
    const reply = botReply(session, text, type);
    const delay = Math.min(2000, Math.max(800, 500 + reply.length * 12));
    socket.data.botTimer = setTimeout(() => { if (socket.connected) botSend(reply, quote); }, delay);
  }
  socket.on('botStart', (payload, cb) => {
    const ack = typeof cb === 'function' ? cb : () => {};
    const err = channelAccessError();
    if (err) { socket.emit('chatError', { message: err }); return ack({ ok: false, error: err }); }
    const session = botSession();
    ack({ ok: true, bot: { name: session.botName, label: BOT_LABEL } });
    if (!session.greeted) {
      session.greeted = true;
      socket.emit('botTyping', { typing: true, alias: session.botName + ' · ' + BOT_LABEL });
      clearTimeout(socket.data.botTimer);
      socket.data.botTimer = setTimeout(() => { if (socket.connected) botSend(botGreeting(session)); }, 800);
    }
  });
  socket.on('botMessage', (payload, cb) => {
    const ack = typeof cb === 'function' ? cb : () => {};
    try {
      const err = channelAccessError();
      if (err) return ack({ ok: false, error: err });
      if (!rateLimit('bot:' + user._id, 40, 60 * 1000))
        return ack({ ok: false, error: 'Slow down — anti-spam limit reached.' });
      const session = botSession(); session.greeted = true;
      const type = ['text', 'sticker', 'gif', 'image', 'voice'].includes(payload && payload.type) ? payload.type : 'text';
      let body = clean(payload && payload.body, type === 'voice' ? VOICE_MAX_B64 + 100 : type === 'image' ? 900000 : 1000);
      if (type === 'text' && !body) return ack({ ok: false, error: 'Write a message first.' });
      let duration = null;
      if (type === 'voice') {
        const v = validateVoice(body, payload && payload.duration);
        if (v.error) return ack({ ok: false, error: v.error });
        duration = v.duration;
      }
      const clientId = clean(payload && payload.clientId, 60);
      const msgId = /^[a-zA-Z0-9-]{4,60}$/.test(clientId) ? clientId : uid();
      let quote = null;
      const replyTo = clean(payload && payload.replyTo, 60);
      if (replyTo) {
        const q = socket.data.botMsgs.get(replyTo);
        if (!q) return ack({ ok: false, error: 'That message is not in this chat.' });
        quote = { id: q.id, alias: q.alias, text: q.text };
      }
      socket.data.botMsgs.set(msgId, { id: msgId, alias: 'You',
        text: quoteSnippet(type, body), reactions: {} });
      ack({ ok: true, id: msgId });
      socket.emit('botDelivered', { id: msgId, at: now() });
      botReplyLater(body, type, null);
    } catch (e) { console.error(e); ack({ ok: false, error: 'Message failed. Please retry.' }); }
  });
  socket.on('botReaction', (payload) => {
    botSession();
    const emoji = String(payload && payload.emoji != null ? payload.emoji : '');
    if (!validReaction(emoji)) return;
    const entry = socket.data.botMsgs.get(clean(payload && payload.id, 60));
    if (!entry) return;
    if (emoji) entry.reactions[user._id] = emoji; else delete entry.reactions[user._id];
    socket.emit('botReaction', { id: entry.id, reactions: reactionsSummary(entry.reactions, user._id) });
  });
  socket.on('botEnd', () => {
    clearTimeout(socket.data.botTimer);
    socket.data.bot = null; socket.data.botMsgs = new Map();
  });


  socket.on('disconnect', () => {
    clearTimeout(socket.data.botTimer);
    removeFromQueue(socket);
    leaveRoom(socket, true);
    leaveChannel();
    if (!isUserOnline(user._id, socket.id)) notifyFriendPresence(user, false);
    setTimeout(broadcastPresence, 30);
  });
});

/* prune expired sessions + stale queue entries */
setInterval(async () => {
  for (const s of all('sessions').filter(s => s.expiresAt < now())) await del('sessions', s._id);
  for (let i = queue.length - 1; i >= 0; i--) {
    if (!queue[i].socket.connected || now() - queue[i].joinedAt > 10 * 60 * 1000) queue.splice(i, 1);
  }
}, 10 * 60 * 1000);

if (require.main === module) {
  storeInit().then(() => {
    server.listen(PORT, () => {
      console.log(`[AnonChatBD] Live on port ${PORT}${APP_URL ? ' — ' + APP_URL : ''}`);
      console.log('[AnonChatBD] Guest mode: no signup. Admin via #/admin-login (claim with ADMIN_SETUP_CODE if no admin yet).');
      startTelegram();
    });
  }).catch(err => { console.error('Failed to start:', err); process.exit(1); });
}
module.exports = { detectAbuse, parseTelegramCommand, handleTelegramCommand, findBan, cleanDeviceId, normalizeIp, store, storeInit, grantPremiumByEmail, revokePremiumByEmail, grantPremiumByIdentifier: grantPremiumByEmail, revokePremiumByIdentifier: revokePremiumByEmail, findByIdentifier, displayId, hasPremium, normalizeGender, normalizeLookingFor, matchTier, matchScore, partnerPayload, makeAlias, countryInfo, flagEmoji, isPrivateIp, detectIpCountry, genderPairKey, profileComplete, missingProfileFields, animeAvatar, ANIME_AVATARS, CHANNELS, channelBySlug, channelAlias, makeBotName, BOT_LABEL, createBotSession, botReply, botGreeting };
