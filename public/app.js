'use strict';
/* STRANGERX frontend — hash-routed SPA, Socket.IO realtime, WebRTC video. */
const $ = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const state = {
  user: null, config: { telegramUrl: '', announcement: '', freeDailyConnections: 0, vipDailyConnections: 0 },
  socket: null, online: 0,
  chat: { status: 'idle', mode: 'text', partner: null, roomId: null, msgs: [], typing: false, prefs: null },
  video: { stream: null, pc: null, offerer: false, facing: 'user', qualityTimer: null },
  inbox: { conversations: [], unread: 0, threadUser: null, messages: [], canSend: false, blocked: false, typing: false },
};
const ui = Object.assign({ theme: 'dark', wallpaper: 'none', font: 16, sound: true, notifications: false },
  JSON.parse(localStorage.getItem('sx_ui') || '{}'));
function saveUi() { localStorage.setItem('sx_ui', JSON.stringify(ui)); applyUi(); }
function applyUi() {
  document.body.classList.toggle('light', ui.theme === 'light');
  const walls = {
    none: 'transparent',
    nebula: 'radial-gradient(600px 400px at 20% 0%,rgba(139,92,246,.28),transparent),radial-gradient(500px 380px at 90% 100%,rgba(0,194,255,.22),transparent)',
    sunset: 'linear-gradient(160deg,rgba(236,72,153,.2),rgba(245,158,11,.14))',
    ocean: 'linear-gradient(160deg,rgba(0,194,255,.18),rgba(34,197,94,.12))',
  };
  document.documentElement.style.setProperty('--wall', walls[ui.wallpaper] || 'transparent');
  document.documentElement.style.setProperty('--chat-font', ui.font + 'px');
}
applyUi();

async function api(path, opts) {
  const res = await fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opts || {}));
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty */ }
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please retry.');
  return data;
}
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });
/* Lightweight device fingerprint hash for ban enforcement (no invasive
   tracking: canvas rendering + basic browser/screen traits, hashed locally;
   only the hash leaves the device). */
let _deviceId = null;
function deviceId() {
  if (_deviceId) return _deviceId;
  try {
    const c = document.createElement('canvas'); c.width = 220; c.height = 40;
    const ctx = c.getContext('2d');
    ctx.textBaseline = 'top'; ctx.font = '15px Arial';
    ctx.fillStyle = '#f60'; ctx.fillRect(10, 10, 90, 22);
    ctx.fillStyle = '#069'; ctx.fillText('STRANGERX-🛡️', 12, 12);
    ctx.fillStyle = 'rgba(102,204,0,.7)'; ctx.fillText('STRANGERX-🛡️', 14, 14);
    const raw = [c.toDataURL(), navigator.userAgent, navigator.language,
      screen.width + 'x' + screen.height + 'x' + screen.colorDepth,
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      navigator.hardwareConcurrency || '', navigator.platform || ''].join('|');
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    _deviceId = (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0') +
      (Math.imul(h1 ^ h2, 2654435761) >>> 0).toString(16).padStart(8, '0') +
      (Math.imul(h2 ^ (h1 >>> 8), 1597334677) >>> 0).toString(16).padStart(8, '0');
  } catch (e) { _deviceId = '0000000000000000'; }
  return _deviceId;
}
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  $('#toast-root').appendChild(t);
  setTimeout(() => t.remove(), 4200);
}
function beep() {
  if (!ui.sound) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.06;
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.14);
  } catch (e) { /* no audio */ }
}
function closeModal() { $('#modal-root').innerHTML = ''; }
function showModal(html) {
  $('#modal-root').innerHTML = '<div class="modal-back" id="modal-back"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>';
  $('#modal-back').addEventListener('click', e => { if (e.target.id === 'modal-back') closeModal(); });
}
function premiumModal(message) {
  const tg = state.config.telegramUrl;
  showModal(
    '<div class="crown">👑</div><h2>Unlock the Full Stranger Experience</h2>' +
    (message ? '<p><strong style="color:#fbbf24">' + esc(message) + '</strong></p>' : '') +
    '<p>🔒 Unlock this benefit with Premium — see clear profile pictures and profiles, send direct inbox messages, get priority matchmaking, exclusive stickers, and the Premium badge. Chat stays unlimited for everyone.</p>' +
    (tg
      ? '<a class="btn btn-gold btn-block" target="_blank" rel="noopener" href="' + esc(tg) + '">✈️ Buy Now Premium</a>'
      : '<a class="btn btn-gold btn-block" href="#/premium" onclick="closeModal()">Buy Now Premium</a>') +
    '<p style="margin:18px 0 0;font-size:13.5px">' +
    (tg ? 'You will be taken to our administrator on Telegram — deal there, and Premium is activated on your account email.'
        : 'Contact our administrator on Telegram to buy Premium. (Admin: set your Telegram link in Admin → Settings.)') + '</p>' +
    '<p style="margin-top:16px"><button class="btn btn-ghost btn-sm" onclick="closeModal()">Maybe later</button></p>');
}
window.closeModal = closeModal;

function avatarHtml(p, size) {
  size = size || '';
  if (p && p.avatar) return '<img class="avatar ' + size + ((p.locked || p.avatarBlurred) ? ' locked-avatar' : '') + '" src="' + esc(p.avatar) + '" alt="">';
  const letter = esc(((p && (p.displayName || p.username)) || '?').slice(0, 1).toUpperCase());
  return '<div class="avatar-fallback ' + size + '">' + letter + '</div>';
}
const premiumBadge = p => (p && p.vip) ? '<span class="premium-badge">👑 Premium</span>' : '';
const fmtDate = ts => ts ? new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const fmtTime = ts => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function renderChrome(route) {
  const u = state.user;
  const links = u
    ? '<a href="#/dashboard" class="' + (route === 'dashboard' ? 'active' : '') + '">Dashboard</a>' +
      '<a href="#/chat" class="' + (route === 'chat' ? 'active' : '') + '">💬 Chat</a>' +
      '<a href="#/video" class="' + (route === 'video' ? 'active' : '') + '">📹 Video</a>' +
      '<a href="#/inbox" class="' + (route.indexOf('inbox') === 0 ? 'active' : '') + '">📥 Inbox' +
        (state.inbox.unread ? ' <span class="pill pill-gold">' + state.inbox.unread + '</span>' : '') + '</a>' +
      '<a href="#/premium" class="' + (route === 'premium' ? 'active' : '') + '">👑 Premium</a>' +
      (u.role === 'admin' ? '<a href="#/admin" class="' + (route === 'admin' ? 'active' : '') + '">🛡️ Admin</a>' : '') +
      '<a href="#/profile" class="keep">' + esc(u.displayName) + '</a>' +
      '<a href="#" id="nav-logout" class="keep">Log out</a>'
    : '<a href="#/safety">Safety</a><a href="#/premium">👑 Premium</a>' +
      '<a href="#/login" class="keep">Login</a>' +
      '<a href="#/register" class="keep btn btn-primary btn-sm" style="color:#fff">Register Free</a>';
  $('#topbar').innerHTML = '<div class="nav"><a class="logo" href="#/"><span class="x">X</span><span>STRANGERX<small>MEET · CHAT · CONNECT</small></span></a>' +
    '<span class="online-pill" title="Real connected users right now"><span class="dot"></span><span id="online-count">' + state.online + '</span> online</span>' +
    '<nav class="nav-links">' + links + '</nav></div>';
  const lo = $('#nav-logout');
  if (lo) lo.addEventListener('click', async e => {
    e.preventDefault();
    try { await post('/api/logout'); } catch (err) { /* ignore */ }
    state.user = null;
    if (state.socket) { state.socket.disconnect(); state.socket = null; }
    stopVideo();
    location.hash = '#/';
    render();
  });
  const ann = $('#announcement');
  if (state.config.announcement) { ann.textContent = '📣 ' + state.config.announcement; ann.classList.remove('hidden'); }
  else ann.classList.add('hidden');
  $('#bottomnav').innerHTML = u
    ? '<a href="#/" class="' + (route === 'home' ? 'active' : '') + '"><span>🏠</span>Home</a>' +
      '<a href="#/chat" class="' + (route === 'chat' ? 'active' : '') + '"><span>💬</span>Chat</a>' +
      '<a href="#/video" class="' + (route === 'video' ? 'active' : '') + '"><span>📹</span>Video</a>' +
      '<a href="#/inbox" class="' + (route.indexOf('inbox') === 0 ? 'active' : '') + '"><span>📥</span>Inbox' +
        (state.inbox.unread ? ' (' + state.inbox.unread + ')' : '') + '</a>' +
      '<a href="#/premium" class="' + (route === 'premium' ? 'active' : '') + '"><span>👑</span>Premium</a>' +
      '<a href="#/profile" class="' + (route === 'profile' ? 'active' : '') + '"><span>👤</span>Profile</a>'
    : '<a href="#/"><span>🏠</span>Home</a><a href="#/login"><span>🔑</span>Login</a><a href="#/register"><span>✨</span>Register</a><a href="#/safety"><span>🛡️</span>Safety</a>';
}

async function refreshStats() {
  try {
    const s = await api('/api/stats');
    state.online = s.online;
    const el = $('#online-count'); if (el) el.textContent = s.online;
    const hero = $('#hero-online'); if (hero) hero.textContent = s.online;
  } catch (e) { /* offline */ }
}
setInterval(refreshStats, 20000);

function connectSocket() {
  if (state.socket || !state.user) return;
  const socket = io({ transports: ['websocket', 'polling'], auth: { deviceId: deviceId() } });
  state.socket = socket;
  socket.on('presence', d => { state.online = d.online; const el = $('#online-count'); if (el) el.textContent = d.online; });
  socket.on('searching', () => { state.chat.status = 'searching'; if (isChatRoute()) render(); });
  socket.on('searchCancelled', () => { state.chat.status = 'idle'; if (isChatRoute()) render(); });
  socket.on('matched', d => {
    state.chat.status = 'matched'; state.chat.partner = d.partner; state.chat.roomId = d.roomId;
    state.chat.mode = d.mode; state.chat.msgs = []; state.chat.typing = false;
    state.video.offerer = d.offerer;
    if (state.user && d.usage) state.user.usage = Object.assign({}, state.user.usage, { connections: d.usage.connections });
    toast('🎉 Connected with ' + d.partner.displayName + '!');
    beep();
    if (isChatRoute()) render();
    if (d.mode === 'video') startPeer();
  });
  socket.on('partnerLeft', d => {
    state.chat.status = 'left'; state.chat.typing = false;
    teardownPeer();
    toast(d.reason || 'Stranger disconnected.');
    if (isChatRoute()) render();
  });
  socket.on('message', msg => {
    state.chat.msgs.push(Object.assign({}, msg, { mine: false }));
    beep();
    if (ui.notifications && document.hidden && Notification.permission === 'granted')
      new Notification('STRANGERX', { body: 'New message from your stranger' });
    socket.emit('seen', { id: msg.id });
    appendMessage(msg, false);
  });
  socket.on('messageDelivered', d => {
    const m = state.chat.msgs.find(x => x.id === d.id);
    if (m) { m.status = 'Delivered'; updateMsgMeta(d.id); }
  });
  socket.on('seen', d => {
    const m = state.chat.msgs.find(x => x.id === d.id);
    if (m) { m.status = 'Seen'; updateMsgMeta(d.id); }
  });
  socket.on('typing', d => { state.chat.typing = d.typing; state.chat.typingAlias = d.alias || (state.chat.partner && state.chat.partner.alias) || 'Stranger'; renderTyping(); });
  socket.on('reaction', d => {
    const m = state.chat.msgs.find(x => x.id === d.id);
    if (m) { m.reaction = d.emoji; renderReaction(d.id); }
  });
  socket.on('signal', d => handleSignal(d));
  socket.on('limitReached', d => {
    state.chat.status = 'idle';
    premiumModal(d.message || 'You have reached your daily chat limit.');
    if (isChatRoute()) render();
  });
  socket.on('premiumRequired', () => premiumModal('That is a Premium-only feature.'));
  socket.on('profileIncomplete', d => {
    state.chat.status = 'idle';
    toast('📝 ' + (d.message || 'Complete your profile first.'));
    location.hash = '#/complete-profile'; render();
  });
  socket.on('chatError', d => toast('⚠️ ' + d.message));
  socket.on('reported', () => toast('🛡️ Report sent. Our team will review it. Thank you.'));
  socket.on('blocked', () => { state.chat.status = 'left'; toast('🚫 Stranger blocked. You will not be matched again.'); if (isChatRoute()) render(); });
  socket.on('requeue', d => { findStranger(d.mode, d.prefs); });
  socket.on('dmMessage', d => {
    state.inbox.unread += 1;
    beep();
    const r = route();
    if (r === 'inbox/' + d.from.username) {
      state.inbox.messages.push(Object.assign({}, d.message, { mine: false }));
      state.inbox.unread = Math.max(0, state.inbox.unread - 1);
      appendDmMessage(d.message, false);
      api('/api/inbox/' + encodeURIComponent(d.from.username)).catch(() => {});
    } else {
      toast('📥 New inbox message from ' + d.from.displayName);
      if (r === 'inbox') render();
    }
    renderChrome(route());
  });
  socket.on('dmTyping', d => {
    if (route() === 'inbox/' + d.username) { state.inbox.typing = d.typing; renderDmTyping(); }
  });
  socket.on('dmRead', () => { /* thread read receipts refresh on next open */ });
  socket.on('premiumUpdated', async d => {
    try { const me = await api('/api/me'); state.user = me.user; } catch (e) { /* keep */ }
    toast(d.vip ? '👑 Premium activated on your account!' : 'Premium has ended — you are a free member now.');
    render();
  });
  socket.on('forceLogout', d => { toast(d.reason); state.user = null; location.hash = '#/login'; render(); });
  socket.on('connect_error', err => {
    if (err.message === 'unauthorized') { state.user = null; }
  });
}
function isChatRoute() { const r = route(); return r === 'chat' || r === 'video'; }
function route() {
  const h = location.hash.replace(/^#\/?/, '').split('?')[0];
  return h || 'home';
}
function findStranger(mode, prefs) {
  connectSocket();
  state.chat.mode = mode;
  state.chat.prefs = prefs || state.chat.prefs || {};
  state.chat.status = 'searching';
  state.chat.msgs = [];
  state.socket.emit('findStranger', Object.assign({ mode }, state.chat.prefs));
  render();
}

/* ---------------- views: home / auth / dashboard ---------------- */
function footerHtml() {
  return '<footer class="site"><div><a href="#/terms">Terms of Service</a><a href="#/privacy">Privacy Policy</a>' +
    '<a href="#/safety">Safety Center</a><a href="#/contact">Contact</a></div>' +
    '<p style="margin-top:14px">© ' + new Date().getFullYear() + ' STRANGERX · Meet. Chat. Connect. · 18+ only</p></footer>';
}
function viewHome() {
  const u = state.user;
  return '<section class="hero"><h1>Meet Someone New.<br><span class="grad">Anywhere. Anytime.</span></h1>' +
    '<p class="sub">Connect with strangers worldwide through instant random conversations.</p>' +
    '<div class="hero-cta">' +
    '<a class="btn btn-primary" href="' + (u ? '#/chat' : '#/register') + '">💬 Start Random Chat</a>' +
    '<a class="btn btn-ghost" href="' + (u ? '#/video' : '#/register') + '">📹 Start Video Chat</a></div>' +
    '<p class="mt"><span class="online-pill"><span class="dot"></span><span id="hero-online">' + state.online + '</span>&nbsp;people online now</span></p>' +
    '<span class="age-badge">🔞 18+ ONLY</span></section>' +
    '<div class="grid grid-3">' +
    feature('⚡', 'Instant Matchmaking', 'One tap and you are talking to a real stranger. Filter by country, language and shared interests.') +
    feature('🎭', 'Stay Anonymous', 'Chat without revealing your real identity. You choose exactly what your profile shows — even Premium members cannot bypass your privacy settings.') +
    feature('📹', 'Video Chat', 'Face-to-face random video with camera/mic controls. Your camera only turns on when you tap Start.') +
    feature('👑', 'Premium Experience', 'Chat is unlimited for everyone. Premium unlocks stranger profiles, direct inbox messages, priority matching and exclusive stickers.') +
    feature('🛡️', 'Safety First', 'Report and block in one tap, anti-spam protection, and moderators reviewing every report.') +
    feature('🎨', 'Premium Chat', 'Stickers, GIFs, reactions, themes, wallpapers and typing indicators in a beautiful dark interface.') +
    '</div>' +
    '<h2 class="section-title">How it works</h2><p class="section-sub">Three steps between you and a brand-new conversation.</p>' +
    '<div class="grid grid-3">' +
    step('1', 'Create your free account', 'Pick a username, set your interests and privacy choices. Takes under a minute.') +
    step('2', 'Tap Start Chat', 'Our matchmaking pairs you instantly with another available stranger — never yourself, never someone you blocked.') +
    step('3', 'Chat, then Next', 'Enjoy the conversation, send stickers, or tap Next Stranger to meet someone new.') +
    '</div>' +
    '<div class="premium-banner"><div style="font-size:52px">👑</div><h2>STRANGERX Premium</h2>' +
    '<p>Chat is unlimited for everyone, free or Premium. Premium adds profile viewing, direct inbox messages to specific users, priority matchmaking, exclusive stickers, a Premium badge and an ad-free experience.</p>' +
    '<a class="btn btn-gold" href="#/premium">Buy Now Premium</a></div>' +
    '<h2 class="section-title">Private by design</h2><p class="section-sub">Conversations are not stored permanently. ' +
    'Only reports you send (with a short snapshot for moderators) and security records are kept. ' +
    'Read our <a href="#/privacy" style="color:var(--blue)">Privacy Policy</a> and <a href="#/safety" style="color:var(--blue)">Safety Center</a>.</p>' +
    footerHtml();
  function feature(icon, title, text) {
    return '<div class="card"><div class="icon">' + icon + '</div><h3>' + title + '</h3><p>' + text + '</p></div>';
  }
  function step(n, title, text) {
    return '<div class="card"><div class="step-num">' + n + '</div><h3>' + title + '</h3><p>' + text + '</p></div>';
  }
}
function authGuard() {
  if (state.user) return true;
  location.hash = '#/login';
  return false;
}
function viewLogin() {
  return '<div class="card form-card"><h1>Welcome back 👋</h1><p class="muted">Log in to STRANGERX and meet someone new.</p>' +
    '<div id="form-msg"></div><form id="login-form">' +
    '<label class="field">Email or username<input name="identifier" required autocomplete="username"></label>' +
    '<label class="field">Password<input name="password" type="password" required autocomplete="current-password"></label>' +
    '<button class="btn btn-primary btn-block" type="submit">Log in</button></form>' +
    '<p class="center mt muted">New here? <a href="#/register" style="color:var(--blue)">Create a free account</a></p>' +
    '<p class="center muted"><a href="#/forgot" style="color:var(--muted)">Forgot password?</a></p></div>';
}
function bindLogin() {
  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await post('/api/login', { identifier: f.get('identifier'), password: f.get('password'), deviceId: deviceId() });
      state.user = d.user; connectSocket(); loadInboxUnread(); toast('Welcome back, ' + d.user.displayName + '! 🎉');
      location.hash = d.user.profileComplete ? '#/dashboard' : '#/complete-profile'; render();
    } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
}
const COUNTRIES = ['Bangladesh', 'India', 'Pakistan', 'United States', 'United Kingdom', 'Canada', 'Australia', 'Germany', 'France', 'Brazil', 'Indonesia', 'Philippines', 'Nepal', 'Sri Lanka', 'United Arab Emirates', 'Saudi Arabia', 'Malaysia', 'Singapore', 'Japan', 'South Korea', 'Other'];
const LANGUAGES = ['Bangla', 'English', 'Hindi', 'Urdu', 'Spanish', 'Arabic', 'French', 'German', 'Portuguese', 'Indonesian', 'Other'];
const INTERESTS = ['Music', 'Anime', 'Gaming', 'Movies', 'Football', 'Cricket', 'Travel', 'Tech', 'Books', 'Fitness', 'Food', 'Art', 'Photography', 'Cars', 'K-Pop', 'Comedy'];
function options(list, selected, placeholder) {
  return (placeholder ? '<option value="">' + placeholder + '</option>' : '') +
    list.map(x => '<option ' + (x === selected ? 'selected' : '') + '>' + esc(x) + '</option>').join('');
}
function viewRegister() {
  return '<div class="card form-card wide"><h1>Join STRANGERX ✨</h1><p class="muted">Free forever. Premium when you want more. 18+ only.</p>' +
    '<div id="form-msg"></div><form id="register-form">' +
    '<div class="row2"><label class="field">Username<input name="username" required pattern="[A-Za-z0-9_]{3,24}" placeholder="e.g. night_owl"></label>' +
    '<label class="field">Display name<input name="displayName" placeholder="Shown only in Premium profile / inbox"></label></div>' +
    '<label class="field">Email<input name="email" type="email" required autocomplete="email"></label>' +
    '<label class="field">Password (8+ characters)<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>' +
    '<div class="row2"><label class="field">Age<input name="age" type="number" min="18" max="120" required placeholder="18+"></label>' +
    '<label class="field">Gender<select name="gender" required><option value="" disabled selected>Choose…</option><option>Male</option><option>Female</option><option>Other</option><option>Prefer not to say</option></select></label></div>' +
    '<label class="field">Looking for<select name="lookingFor"><option value="">Opposite gender (recommended)</option><option value="female">Female</option><option value="male">Male</option><option value="anyone">Anyone</option></select></label>' +
    '<p class="muted mb">🎯 Looking for improves your chances of meeting that gender — most matches will follow it, depending on who is online. No fake profiles, ever.</p>' +
    '<div class="row2"><label class="field">Country<select name="country">' + options(COUNTRIES, 'Bangladesh') + '</select></label>' +
    '<label class="field">Language<select name="language">' + options(LANGUAGES, 'Bangla') + '</select></label></div>' +
    '<label class="field">Interests (comma separated)<input name="interests" placeholder="Anime, Gaming, Music"></label>' +
    '<label class="field">Short bio<textarea name="bio" maxlength="280" placeholder="Say something fun about yourself…"></textarea></label>' +
    '<label class="check"><input type="checkbox" name="confirm18" required><span>I confirm I am 18 years or older and I accept the <a href="#/terms" style="color:var(--blue)">Terms</a> and <a href="#/privacy" style="color:var(--blue)">Privacy Policy</a>.</span></label>' +
    '<button class="btn btn-primary btn-block" type="submit">Create my account</button></form>' +
    '<p class="center mt muted">Already have an account? <a href="#/login" style="color:var(--blue)">Log in</a></p></div>';
}
function bindRegister() {
  $('#register-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await post('/api/register', {
        username: f.get('username'), displayName: f.get('displayName'), email: f.get('email'),
        password: f.get('password'), age: f.get('age'), gender: f.get('gender'),
        country: f.get('country'), language: f.get('language'), bio: f.get('bio'), lookingFor: f.get('lookingFor'),
        interests: String(f.get('interests') || '').split(',').map(s => s.trim()).filter(Boolean),
        confirm18: !!f.get('confirm18'), deviceId: deviceId(),
      });
      state.user = d.user; connectSocket(); loadInboxUnread();
      showModal('<div class="crown">🎉</div><h2>Welcome to STRANGERX!</h2>' +
        (d.isAdmin ? '<p><strong style="color:#fbbf24">You are the first account, so you are the ADMIN.</strong> Open the Admin panel to set your Telegram link and generate Premium codes.</p>' : '') +
        '<p>Save your recovery code somewhere safe. You need it if you forget your password:</p>' +
        '<p><code class="code" style="font-size:18px">' + esc(d.recoveryCode) + '</code></p>' +
        '<button class="btn btn-primary btn-block" onclick="closeModal()">Start exploring</button>');
      location.hash = d.user.profileComplete ? '#/dashboard' : '#/complete-profile'; render();
    } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
}

/* Mandatory profile completion: country + profile picture + gender (+ name/age).
   Random chat/video/DM stay blocked until complete; admin panel stays open. */
function viewCompleteProfile() {
  const u = state.user;
  const missing = u.missingProfileFields || [];
  return '<div class="card form-card wide"><div class="center">' + avatarHtml(u, 'lg') +
    '<h1 class="mt">📝 Complete your profile</h1>' +
    '<p class="muted">Almost there! Add ' + esc(missing.join(', ') || 'your details') +
    ' to start chatting. In random chat your real name and photo stay hidden behind a codename — only Premium members can view what your privacy settings allow.</p></div>' +
    '<div id="form-msg"></div><form id="complete-form">' +
    '<label class="field">Profile picture (required)<input type="file" id="complete-avatar" accept="image/png,image/jpeg,image/webp" ' + (u.avatar ? '' : 'required') + '></label>' +
    '<div class="row2"><label class="field">Display name<input name="displayName" required value="' + esc(u.displayName || '') + '"></label>' +
    '<label class="field">Gender<select name="gender" required><option value="" disabled ' + (u.gender ? '' : 'selected') + '>Choose…</option>' +
    ['Male', 'Female', 'Other', 'Prefer not to say'].map(g => '<option ' + (u.gender === g ? 'selected' : '') + '>' + g + '</option>').join('') + '</select></label></div>' +
    '<div class="row2"><label class="field">Country<select name="country" required>' + options(COUNTRIES, u.country, 'Choose your country') + '</select></label>' +
    '<label class="field">Looking for<select name="lookingFor">' +
    [['female', '👩 Female'], ['male', '👨 Male'], ['anyone', '🌍 Anyone']].map(o =>
      '<option value="' + o[0] + '"' + ((u.lookingFor || defaultLookingFor()) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
    '</select></label></div>' +
    '<p class="muted mb">Age: ' + esc(u.age) + ' (18+ confirmed at signup)</p>' +
    '<button class="btn btn-primary btn-block" type="submit" style="font-size:16px;padding:16px">✅ Save & start chatting</button></form>' +
    (u.role === 'admin' ? '<p class="center mt"><a href="#/admin" style="color:var(--blue)">🛡️ Go to Admin panel</a></p>' : '') +
    '</div>';
}
function bindCompleteProfile() {
  let avatarData = null;
  $('#complete-avatar').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { toast('⚠️ Picture must be PNG, JPG or WebP.'); e.target.value=''; return; }
    if (file.size > 300000) { toast('⚠️ Picture too large (max ~300KB).'); e.target.value=''; return; }
    const reader = new FileReader();
    reader.onload = () => { avatarData = reader.result; toast('🖼️ Picture ready — tap Save.'); };
    reader.readAsDataURL(file);
  });
  $('#complete-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    if (!state.user.avatar && !avatarData) {
      $('#form-msg').innerHTML = '<div class="error-box">Please add a profile picture.</div>'; return;
    }
    try {
      const d = await api('/api/profile', { method: 'PUT', body: JSON.stringify({
        displayName: f.get('displayName'), gender: f.get('gender'), country: f.get('country'),
        lookingFor: f.get('lookingFor'), avatar: avatarData === null ? undefined : avatarData,
      }) });
      state.user = d.user;
      if (d.user.profileComplete) { toast('🎉 Profile complete — happy chatting!'); location.hash = '#/chat'; }
      else $('#form-msg').innerHTML = '<div class="error-box">Still missing: ' + esc((d.user.missingProfileFields || []).join(', ')) + '</div>';
      render();
    } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
}
function viewForgot() {
  return '<div class="card form-card"><h1>Reset password 🔑</h1><p class="muted">Enter your email, the recovery code shown when you registered, and a new password.</p>' +
    '<div id="form-msg"></div><form id="forgot-form">' +
    '<label class="field">Email<input name="email" type="email" required></label>' +
    '<label class="field">Recovery code<input name="recoveryCode" required placeholder="SX-XXXXXXXX"></label>' +
    '<label class="field">New password<input name="newPassword" type="password" required minlength="8"></label>' +
    '<button class="btn btn-primary btn-block" type="submit">Reset password</button></form>' +
    '<p class="center mt muted">Lost your recovery code? <a href="#/contact" style="color:var(--blue)">Contact the admin</a>.</p></div>';
}
function bindForgot() {
  $('#forgot-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await post('/api/forgot', { email: f.get('email'), recoveryCode: f.get('recoveryCode'), newPassword: f.get('newPassword') });
      $('#form-msg').innerHTML = '<div class="success-box">Password reset! Your new recovery code is <b>' + esc(d.recoveryCode) + '</b> — save it. <a href="#/login">Log in now</a>.</div>';
    } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
}
function viewDashboard() {
  const u = state.user;
  const pct = u.limits.connections ? Math.min(100, Math.round(u.usage.connections / u.limits.connections * 100)) : 0;
  return '<div class="dash-head">' + avatarHtml(u, 'lg') +
    '<div style="flex:1;min-width:220px"><h1 style="font-size:30px;font-weight:900">' + esc(u.displayName) + ' ' + premiumBadge(u) + '</h1>' +
    '<p class="muted">@' + esc(u.username) + ' · ' + esc(u.country || 'Somewhere on Earth') + ' · Member since ' + fmtDate(u.createdAt) + '</p>' +
    (u.vip ? '<p style="color:var(--gold);font-weight:800">👑 Premium until ' + fmtDate(u.vipUntil) + '</p>'
      : '<p class="muted">Free member · <a href="#/premium" style="color:var(--gold);font-weight:800">Upgrade to Premium</a></p>') +
    '</div><a class="btn btn-ghost" href="#/profile">✏️ Edit profile</a></div>' +
    '<div class="stat-grid">' +
    '<div class="stat"><div class="num">' + state.online + '</div><div class="lbl">People online now</div></div>' +
    '<div class="stat"><div class="num">' + u.usage.connections + ' / ∞</div><div class="lbl">Connections today · unlimited chat</div></div>' +
    '<div class="stat"><div class="num">' + u.usage.messages + '</div><div class="lbl">Messages today</div></div>' +
    '<div class="stat"><div class="num">' + (u.vip ? 'Premium' : 'Free') + '</div><div class="lbl">Membership</div></div></div>' +
    '<div class="grid grid-2">' +
    '<div class="card center"><div class="icon" style="margin:0 auto 16px">💬</div><h3>Random Text Chat</h3>' +
    '<p>Instant anonymous conversations with stickers, GIFs and reactions.</p><p class="mt"><a class="btn btn-primary" href="#/chat">Start chatting</a></p></div>' +
    '<div class="card center"><div class="icon" style="margin:0 auto 16px">📹</div><h3>Random Video Chat</h3>' +
    '<p>Face-to-face with a stranger. Camera only turns on when you tap Start.</p><p class="mt"><a class="btn btn-primary" href="#/video">Start video</a></p></div>' +
    '<div class="card center"><div class="icon" style="margin:0 auto 16px">📥</div><h3>Direct Inbox' +
    (state.inbox.unread ? ' (' + state.inbox.unread + ' unread)' : '') + '</h3>' +
    '<p>' + (u.vip || u.role === 'admin' ? 'Message specific users directly — Premium power.' : 'Premium members can message you here. Reply free, start new threads with Premium.') +
    '</p><p class="mt"><a class="btn btn-primary" href="#/inbox">Open inbox</a></p></div>' +
    '</div>' + footerHtml();
}

/* ---------------- chat ---------------- */
const STICKERS = {
  Funny: ['😂', '🤣', '😜', '🤪', '🙃', '😹', '🤡', '💀', '🫠', '😏'],
  Love: ['❤️', '😍', '🥰', '😘', '💕', '💖', '🌹', '💋', '🫶', '😻'],
  Reactions: ['👍', '👎', '🔥', '👏', '😮', '😢', '😡', '🥳', '🤔', '👀'],
  Memes: ['🗿', '🐸', '🍌', '🥒', '🧠', '👁️', '🦆', '🍕', '🚀', '💩'],
  Animals: ['🐶', '🐱', '🦁', '🐼', '🦊', '🐰', '🦉', '🐸', '🦋', '🐙'],
  Gaming: ['🎮', '🕹️', '👾', '🏆', '⚔️', '🎯', '💎', '👑', '🔫', '🧟'],
  Animated: ['✨', '🌈', '⭐', '💫', '🎆', '🪩', '🔮', '🎈', '🦄', '🌙'],
};
const PREMIUM_STICKERS = ['vip-👑', 'vip-💎', 'vip-🦄', 'vip-🔥', 'vip-😈', 'vip-👽', 'vip-🤖', 'vip-🐉', 'vip-🌌', 'vip-⚡'];
const EMOJIS = ['😀', '😁', '😂', '🤣', '😊', '😍', '😘', '😎', '🤔', '😴', '😢', '😭', '😡', '🥳', '🤯', '😱', '👍', '👎', '👏', '🙏', '💪', '🔥', '❤️', '💔', '💯', '✨', '🎉', '🍕', '☕', '⚽', '🎮', '🎵', '🌙', '☀️', '🌧️', '🇧🇩'];

function defaultLookingFor() {
  const g = state.user && state.user.gender;
  if (state.user && state.user.lookingFor) return state.user.lookingFor;
  return g === 'Male' ? 'female' : g === 'Female' ? 'male' : 'anyone';
}
function prefsFormHtml(mode) {
  const p = JSON.parse(localStorage.getItem('sx_prefs') || '{}');
  const looking = p.lookingFor || defaultLookingFor();
  const lookOpt = (v, label) => '<option value="' + v + '"' + (looking === v ? ' selected' : '') + '>' + label + '</option>';
  return '<div class="card form-card wide"><h1>' + (mode === 'video' ? '📹 Video Chat' : '💬 Random Chat') + '</h1>' +
    '<p class="muted">Tell us who you would like to meet. 🎯 Looking for strongly improves your chances — most of your matches will follow it, but it depends on who is online right now, so it is not guaranteed. No fake profiles, ever. If nobody preferred is available after a few seconds, we connect you with someone available instead of making you wait.</p>' +
    '<label class="field">Looking for<select id="pref-looking">' +
    lookOpt('female', '👩 Female') + lookOpt('male', '👨 Male') + lookOpt('anyone', '🌍 Anyone') + '</select></label>' +
    '<p class="muted mb">🕵️ In random chat you appear under a hidden codename (like “Silent Fox #4821”) that changes every match — your real name stays hidden. Only Premium members can view privacy-allowed profiles.</p>' +
    '<div class="row2"><label class="field">Preferred country<select id="pref-country">' + options(COUNTRIES, p.country, 'Any country') + '</select></label>' +
    '<label class="field">Preferred language<select id="pref-language">' + options(LANGUAGES, p.language, 'Any language') + '</select></label></div>' +
    '<label class="field">Shared interests (comma separated)<input id="pref-interests" value="' + esc((p.interests || []).join(', ')) + '" placeholder="Anime, Gaming, Music"></label>' +
    (mode === 'video' ? '<p class="muted mb">📷 Your camera and microphone stay OFF until you tap the button below. Never share personal details on video, and report anyone who behaves badly.</p>' : '') +
    '<button class="btn btn-primary btn-block" id="start-find" style="font-size:17px;padding:17px">' +
    (mode === 'video' ? '📹 Turn on camera & find stranger' : '⚡ Find a stranger') + '</button>' +
    '<p class="center mt muted">18+ only · Be kind · <a href="#/safety" style="color:var(--blue)">Safety rules</a></p></div>';
}
function readPrefs() {
  const prefs = {
    lookingFor: $('#pref-looking') ? $('#pref-looking').value : defaultLookingFor(),
    country: $('#pref-country') ? $('#pref-country').value : '',
    language: $('#pref-language') ? $('#pref-language').value : '',
    interests: $('#pref-interests') ? $('#pref-interests').value.split(',').map(s => s.trim()).filter(Boolean) : [],
  };
  localStorage.setItem('sx_prefs', JSON.stringify(prefs));
  return prefs;
}
function searchingHtml(mode) {
  return '<div class="card searching" style="max-width:620px;margin:auto"><div class="radar"><div class="core">' +
    (mode === 'video' ? '📹' : '💬') + '</div></div><h2 style="font-size:26px;font-weight:900">Searching for a stranger…</h2>' +
    '<p class="muted mt">' + state.online + ' people online right now. Hang tight — good conversations are worth a few seconds.</p>' +
    '<p class="mt"><button class="btn btn-ghost" id="cancel-search">Cancel</button></p></div>';
}
function leftHtml(mode) {
  return '<div class="card searching" style="max-width:620px;margin:auto"><div style="font-size:60px">👋</div>' +
    '<h2 style="font-size:26px;font-weight:900">Stranger disconnected</h2>' +
    '<p class="muted mt">That conversation ended. Ready to meet someone new?</p>' +
    '<p class="mt"><button class="btn btn-primary" id="find-again" style="font-size:16px;padding:16px 32px">⚡ Find next stranger</button></p></div>';
}
function chatHeadHtml() {
  const p = state.chat.partner || {};
  return '<div class="chat-head"><button class="icon-btn" id="partner-profile" title="View profile" style="width:auto;height:auto;border:0;background:none;padding:0">' +
    avatarHtml(p, 'sm') + '</button>' +
    '<div class="who"><b>' + esc(p.alias || p.displayName || 'Stranger') + ' ' + premiumBadge(p) + (p.locked ? '<span class="pill pill-gold">🔒 Profile locked</span>' : '') + '</b>' +
    '<span>' + (p.locked ? 'Hidden codename · Premium unlocks profile viewing' : esc([(p.profile && p.profile.country), (p.profile && p.profile.language)].filter(Boolean).join(' · ') || 'Anonymous stranger')) + '</span></div>' +
    '<button class="icon-btn" id="dm-btn" title="Direct inbox message">📥</button>' +
    '<button class="icon-btn" id="chat-settings-btn" title="Chat settings">⚙️</button>' +
    '<button class="icon-btn" id="report-btn" title="Report">🚩</button>' +
    '<button class="icon-btn" id="block-btn" title="Block">🚫</button>' +
    '<button class="btn btn-ghost btn-sm" id="next-btn">Next ⏭️</button>' +
    '<button class="btn btn-danger btn-sm" id="disconnect-btn">End</button></div>';
}
function viewChat() {
  const c = state.chat;
  if (c.status === 'searching' && c.mode === 'text') return searchingHtml('text');
  if (c.status === 'left' && c.mode === 'text') return leftHtml('text');
  if (c.status !== 'matched' || c.mode !== 'text') return prefsFormHtml('text');
  return '<div class="chat-shell">' + chatHeadHtml() +
    '<div class="messages" id="messages"><div class="sys-msg">🎉 You are connected with ' + esc(c.partner.displayName) + '. Say hi! Be kind — 18+ only.</div></div>' +
    '<div id="picker-slot"></div>' +
    '<div class="composer"><button class="icon-btn" id="emoji-btn" title="Emoji">😀</button>' +
    '<button class="icon-btn" id="sticker-btn" title="Stickers">🎨</button>' +
    '<button class="icon-btn" id="image-btn" title="Send image">🖼️</button>' +
    '<input type="file" id="image-input" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden">' +
    '<textarea id="composer-input" rows="1" placeholder="Type a message…" maxlength="1000"></textarea>' +
    '<button class="send-btn" id="send-btn" title="Send">➤</button></div></div>';
}
function msgHtml(msg, mine) {
  let inner = '';
  if (msg.type === 'sticker') inner = '<span class="sticker">' + esc(msg.body.replace(/^vip-/, '')) + '</span>';
  else if (msg.type === 'image') inner = '<img class="chat-img blurred" src="' + esc(msg.body) + '" alt="Shared image (tap to reveal)"><span class="meta">Tap image to reveal</span>';
  else if (msg.type === 'gif') inner = '<img class="chat-img" src="' + esc(msg.body) + '" alt="GIF">';
  else inner = esc(msg.body).replace(/\n/g, '<br>');
  return '<div class="msg ' + (mine ? 'me' : 'them') + '" data-mid="' + esc(msg.id) + '">' + inner +
    '<span class="meta" data-meta>' + fmtTime(msg.at) + (mine ? ' · ' + esc(msg.status || 'Sending') : '') + '</span>' +
    (msg.reaction ? '<span class="reaction">' + esc(msg.reaction) + '</span>' : '') + '</div>';
}
function appendMessage(msg, mine) {
  const box = $('#messages');
  if (!box) return;
  const typingEl = $('#typing-el'); if (typingEl) typingEl.remove();
  box.insertAdjacentHTML('beforeend', msgHtml(msg, mine));
  bindMessageEl(box.lastElementChild, msg, mine);
  box.scrollTop = box.scrollHeight;
}
function bindMessageEl(el, msg, mine) {
  if (!el) return;
  const img = el.querySelector('img.blurred');
  if (img) img.addEventListener('click', e => { e.stopPropagation(); img.classList.remove('blurred'); });
  el.addEventListener('click', () => {
    showModal('<h2 style="margin-top:0">React</h2><div class="picker-grid" style="margin-bottom:18px">' +
      ['❤️', '😂', '😮', '😢', '🔥', '👍'].map(e =>
        '<button data-react="' + e + '">' + e + '</button>').join('') + '</div>' +
      (msg.type === 'text' ? '<button class="btn btn-ghost btn-block" id="copy-msg">📋 Copy message</button>' : '') +
      '<p class="mt"><button class="btn btn-ghost btn-sm" onclick="closeModal()">Close</button></p>');
    $$('[data-react]').forEach(b => b.addEventListener('click', () => {
      msg.reaction = b.dataset.react;
      renderReaction(msg.id);
      if (!mine) state.socket.emit('reaction', { id: msg.id, emoji: msg.reaction });
      closeModal();
    }));
    const copy = $('#copy-msg');
    if (copy) copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(msg.body); toast('📋 Copied!'); } catch (e) { toast('Copy not available'); }
      closeModal();
    });
  });
}
function renderReaction(id) {
  const el = document.querySelector('[data-mid="' + id + '"]');
  const msg = state.chat.msgs.find(m => m.id === id);
  if (!el || !msg) return;
  let r = el.querySelector('.reaction');
  if (!r) { r = document.createElement('span'); r.className = 'reaction'; el.appendChild(r); }
  r.textContent = msg.reaction;
}
function updateMsgMeta(id) {
  const el = document.querySelector('[data-mid="' + id + '"] [data-meta]');
  const msg = state.chat.msgs.find(m => m.id === id);
  if (el && msg) el.textContent = fmtTime(msg.at) + ' · ' + (msg.status || '');
}
function renderTyping() {
  const box = $('#messages');
  if (!box) return;
  const existing = $('#typing-el');
  if (state.chat.typing && !existing) {
    box.insertAdjacentHTML('beforeend', '<div class="typing" id="typing-el"><span></span><span></span><span></span><em style="font-style:normal;margin-left:8px">' + esc(state.chat.typingAlias || 'Stranger') + ' is typing…</em></div>');
    box.scrollTop = box.scrollHeight;
  } else if (!state.chat.typing && existing) existing.remove();
}
function sendChat(type, body) {
  const msg = { id: 'tmp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8), type, body, at: Date.now(), status: 'Sending', mine: true };
  /* server assigns its own id for delivery receipts; we match by order via a client tag */
  state.chat.msgs.push(msg);
  appendMessage(msg, true);
  state.socket.emit('message', { type, body, clientId: msg.id });
  /* mark delivered optimistically after a tick if server confirms via messageDelivered with server id —
     handled by mapping below */
  setTimeout(() => { if (msg.status === 'Sending') { msg.status = 'Sent'; updateMsgMeta(msg.id); } }, 900);
}
function bindChatCommon(mode) {
  const start = $('#start-find');
  if (start) start.addEventListener('click', async () => {
    const prefs = readPrefs();
    if (mode === 'video') {
      const ok = await enableCamera();
      if (!ok) return;
    }
    findStranger(mode, prefs);
  });
  const cancel = $('#cancel-search');
  if (cancel) cancel.addEventListener('click', () => { state.socket.emit('cancelSearch'); state.chat.status = 'idle'; stopVideo(); render(); });
  const again = $('#find-again');
  if (again) again.addEventListener('click', async () => {
    if (mode === 'video' && !state.video.stream) { const ok = await enableCamera(); if (!ok) return; }
    findStranger(mode, state.chat.prefs || {});
  });
  const next = $('#next-btn');
  if (next) next.addEventListener('click', () => { teardownPeer(); state.socket.emit('nextStranger'); state.chat.status = 'searching'; render(); });
  const disc = $('#disconnect-btn');
  if (disc) disc.addEventListener('click', () => {
    teardownPeer(); stopVideo();
    state.socket.emit('disconnectChat');
    state.chat.status = 'idle'; state.chat.partner = null;
    render();
  });
  const report = $('#report-btn');
  if (report) report.addEventListener('click', reportModal);
  const block = $('#block-btn');
  if (block) block.addEventListener('click', () => {
    showModal('<div class="crown">🚫</div><h2>Block this stranger?</h2><p>You will never be matched with them again, and this chat will end.</p>' +
      '<button class="btn btn-danger btn-block" id="confirm-block">Block & end chat</button>' +
      '<p class="mt"><button class="btn btn-ghost btn-sm" onclick="closeModal()">Cancel</button></p>');
    $('#confirm-block').addEventListener('click', () => { teardownPeer(); state.socket.emit('block'); closeModal(); });
  });
  const prof = $('#partner-profile');
  if (prof) prof.addEventListener('click', partnerProfileModal);
  const settings = $('#chat-settings-btn');
  if (settings) settings.addEventListener('click', chatSettingsModal);
  const dmBtn = $('#dm-btn');
  if (dmBtn) dmBtn.addEventListener('click', () => {
    const p = state.chat.partner;
    if (!p) return;
    if (!(state.user && (state.user.vip || state.user.role === 'admin')))
      return premiumModal('Direct inbox messages are a Premium feature.');
    if (!p.profile || !p.profile.username) return premiumModal('Premium unlocks stranger profiles and direct inbox messages.');
    location.hash = '#/inbox/' + p.profile.username;
  });
}
function partnerProfileModal() {
  const p = state.chat.partner;
  if (!p) return;
  if (p.locked || !p.profile) return premiumModal('Unlock this benefit with Premium to see the clear profile picture and profile.');
  const prof = p.profile;
  showModal(avatarHtml(prof, 'lg') + '<h2>' + esc(prof.displayName) + ' ' + premiumBadge(p) + '</h2>' +
    '<p class="muted">In this chat: ' + esc(p.alias || 'Stranger') + '</p>' +
    '<p>@' + esc(prof.username) + (prof.country ? ' · ' + esc(prof.country) : '') + (prof.language ? ' · ' + esc(prof.language) : '') + (prof.gender ? ' · ' + esc(prof.gender) : '') + '</p>' +
    (prof.bio ? '<p>' + esc(prof.bio) + '</p>' : '') +
    (prof.interests && prof.interests.length ? '<p>' + prof.interests.map(i => '<span class="pill pill-grey" style="margin:2px">' + esc(i) + '</span>').join('') + '</p>' : '') +
    '<p class="muted" style="font-size:13px">Member since ' + fmtDate(prof.createdAt) + '. Only information this user chose to share is shown.</p>' +
    '<button class="btn btn-gold btn-block" id="profile-dm-btn">📥 Send direct message</button>' +
    '<p class="mt"><button class="btn btn-primary btn-block" onclick="closeModal()">Back to chat</button></p>');
  $('#profile-dm-btn').addEventListener('click', () => { closeModal(); location.hash = '#/inbox/' + prof.username; });
}
function reportModal() {
  showModal('<div class="crown">🚩</div><h2>Report this stranger</h2>' +
    '<p>Moderators will review a short snapshot of this conversation. False reports may affect your account.</p>' +
    '<label class="field" style="text-align:left">Reason<select id="report-reason">' +
    '<option>Inappropriate / sexual content</option><option>Harassment or hate</option><option>Spam or scam</option>' +
    '<option>Under 18</option><option>Threats or violence</option><option>Other</option></select></label>' +
    '<label class="field" style="text-align:left">Details (optional)<textarea id="report-details" maxlength="1000"></textarea></label>' +
    '<button class="btn btn-danger btn-block" id="send-report">Send report</button>' +
    '<p class="mt"><button class="btn btn-ghost btn-sm" onclick="closeModal()">Cancel</button></p>');
  $('#send-report').addEventListener('click', () => {
    state.socket.emit('report', { reason: $('#report-reason').value, details: $('#report-details').value });
    closeModal();
  });
}
function chatSettingsModal() {
  showModal('<h2 style="margin-top:0">⚙️ Chat settings</h2>' +
    '<label class="field" style="text-align:left">Theme<select id="cs-theme"><option value="dark">Dark</option><option value="light">Light</option></select></label>' +
    '<label class="field" style="text-align:left">Wallpaper<select id="cs-wall"><option value="none">None</option><option value="nebula">Nebula</option><option value="sunset">Sunset</option><option value="ocean">Ocean</option></select></label>' +
    '<label class="field" style="text-align:left">Font size<select id="cs-font"><option value="14">Small</option><option value="16">Medium</option><option value="18">Large</option><option value="20">Extra large</option></select></label>' +
    '<label class="check"><input type="checkbox" id="cs-sound"><span>Message sounds</span></label>' +
    '<label class="check"><input type="checkbox" id="cs-notif"><span>Browser notifications for new messages</span></label>' +
    '<button class="btn btn-ghost btn-block" id="cs-clear">🧹 Clear chat (this device only)</button>' +
    '<p class="mt"><button class="btn btn-primary btn-block" onclick="closeModal()">Done</button></p>');
  $('#cs-theme').value = ui.theme; $('#cs-wall').value = ui.wallpaper; $('#cs-font').value = String(ui.font);
  $('#cs-sound').checked = ui.sound; $('#cs-notif').checked = ui.notifications;
  $('#cs-theme').addEventListener('change', e => { ui.theme = e.target.value; saveUi(); });
  $('#cs-wall').addEventListener('change', e => { ui.wallpaper = e.target.value; saveUi(); });
  $('#cs-font').addEventListener('change', e => { ui.font = parseInt(e.target.value, 10); saveUi(); });
  $('#cs-sound').addEventListener('change', e => { ui.sound = e.target.checked; saveUi(); });
  $('#cs-notif').addEventListener('change', async e => {
    ui.notifications = e.target.checked; saveUi();
    if (ui.notifications && Notification.permission === 'default') await Notification.requestPermission();
  });
  $('#cs-clear').addEventListener('click', () => {
    state.chat.msgs = [];
    const box = $('#messages'); if (box) box.innerHTML = '<div class="sys-msg">Chat cleared on this device.</div>';
    closeModal();
  });
}
function bindChat() {
  bindChatCommon('text');
  const input = $('#composer-input');
  if (!input) return;
  state.chat.msgs.forEach(m => appendMessage(m, m.mine));
  let typingTimer = null;
  input.addEventListener('input', () => {
    state.socket.emit('typing', { typing: true });
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => state.socket.emit('typing', { typing: false }), 1600);
  });
  const doSend = () => {
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    state.socket.emit('typing', { typing: false });
    sendChat('text', text);
  };
  $('#send-btn').addEventListener('click', doSend);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); } });
  $('#emoji-btn').addEventListener('click', () => togglePicker('emoji'));
  $('#sticker-btn').addEventListener('click', () => togglePicker('stickers'));
  $('#image-btn').addEventListener('click', () => $('#image-input').click());
  $('#image-input').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 650000) { toast('⚠️ Image too large (max ~650KB).'); return; }
    const reader = new FileReader();
    reader.onload = () => sendChat('image', reader.result);
    reader.readAsDataURL(file);
    e.target.value = '';
  });
}
let pickerOpen = null;
function togglePicker(kind) {
  const slot = $('#picker-slot');
  if (!slot) return;
  if (pickerOpen === kind) { slot.innerHTML = ''; pickerOpen = null; return; }
  pickerOpen = kind;
  if (kind === 'emoji') {
    slot.innerHTML = '<div class="picker"><div class="picker-grid">' +
      EMOJIS.map(e => '<button data-emoji="' + e + '">' + e + '</button>').join('') + '</div></div>';
    $$('[data-emoji]', slot).forEach(b => b.addEventListener('click', () => {
      const input = $('#composer-input'); input.value += b.dataset.emoji; input.focus();
    }));
    return;
  }
  const cats = Object.keys(STICKERS).concat(['Premium 👑', 'GIF']);
  slot.innerHTML = '<div class="picker"><div class="picker-cats">' +
    cats.map((c, i) => '<button class="tab' + (i === 0 ? ' active' : '') + '" data-cat="' + esc(c) + '">' + esc(c) + '</button>').join('') +
    '</div><div id="picker-body"></div></div>';
  const showCat = cat => {
    $$('[data-cat]', slot).forEach(b => b.classList.toggle('active', b.dataset.cat === cat));
    const body = $('#picker-body', slot);
    if (cat === 'GIF') {
      if (!state.config.gifEnabled) {
        body.innerHTML = '<p class="muted">GIF search needs a Tenor API key (admin: add TENOR_API_KEY). Animated stickers work right now ✨</p>';
        return;
      }
      body.innerHTML = '<div style="display:flex;gap:9px;margin-bottom:12px"><input id="gif-q" placeholder="Search GIFs…" style="flex:1;background:var(--card);border:1px solid var(--border);border-radius:13px;padding:11px 14px;color:var(--text)">' +
        '<button class="btn btn-primary btn-sm" id="gif-go">Search</button></div><div class="gif-grid" id="gif-results"></div>';
      const load = async () => {
        try {
          const d = await api('/api/gif?q=' + encodeURIComponent($('#gif-q').value || 'funny'));
          $('#gif-results').innerHTML = d.gifs.map(g => '<img src="' + esc(g) + '" data-gif="' + esc(g) + '" alt="GIF">').join('') || '<p class="muted">No GIFs found.</p>';
          $$('[data-gif]', body).forEach(img => img.addEventListener('click', () => { sendChat('gif', img.dataset.gif); togglePicker('stickers'); }));
        } catch (err) { toast('⚠️ ' + err.message); }
      };
      $('#gif-go').addEventListener('click', load);
      load();
      return;
    }
    const list = cat === 'Premium 👑' ? PREMIUM_STICKERS : STICKERS[cat];
    body.innerHTML = '<div class="picker-grid">' + list.map(s => {
      const vipOnly = s.startsWith('vip-');
      return '<button data-sticker="' + esc(s) + '">' + esc(s.replace(/^vip-/, '')) + (vipOnly && !(state.user && state.user.vip) ? '<span class="lock">🔒</span>' : '') + '</button>';
    }).join('') + '</div>';
    $$('[data-sticker]', body).forEach(b => b.addEventListener('click', () => {
      if (b.dataset.sticker.startsWith('vip-') && !(state.user && state.user.vip)) return premiumModal('Exclusive stickers are a Premium feature.');
      sendChat('sticker', b.dataset.sticker);
      togglePicker('stickers');
    }));
  };
  $$('[data-cat]', slot).forEach(b => b.addEventListener('click', () => showCat(b.dataset.cat)));
  showCat(cats[0]);
}

/* ---------------- video (WebRTC) ---------------- */
function viewVideo() {
  const c = state.chat;
  if (c.status === 'searching' && c.mode === 'video')
    return '<div style="max-width:820px;margin:auto">' + videoStageHtml('Searching for a stranger…') + searchingHtml('video') + '</div>';
  if (c.status === 'left' && c.mode === 'video') return leftHtml('video');
  if (c.status !== 'matched' || c.mode !== 'video') return prefsFormHtml('video');
  return '<div style="max-width:820px;margin:auto"><div class="card" style="padding:16px">' + chatHeadHtml() +
    '<div class="mt"></div>' + videoStageHtml('Connecting video…') +
    '<div class="video-controls">' +
    '<button class="vc-btn" id="vc-mic" title="Mute / unmute">🎤</button>' +
    '<button class="vc-btn" id="vc-cam" title="Camera on/off">📹</button>' +
    '<button class="vc-btn" id="vc-switch" title="Switch camera">🔄</button>' +
    '<button class="vc-btn" id="vc-full" title="Full screen">⛶</button>' +
    '<button class="vc-btn end" id="vc-next">Next ⏭️</button></div>' +
    '<p class="center muted mt" id="vc-status">Connection: starting…</p>' +
    '<div class="messages" id="messages" style="max-height:220px;border:1px solid var(--border);border-radius:18px;margin-top:14px"></div>' +
    '<div class="composer" style="border:0;padding:13px 0 0"><textarea id="composer-input" rows="1" placeholder="Type while you talk…" maxlength="1000"></textarea>' +
    '<button class="send-btn" id="send-btn">➤</button></div>' +
    '</div></div>';
}
function videoStageHtml(label) {
  return '<div class="video-stage" id="video-stage"><video class="remote" id="remote-video" autoplay playsinline></video>' +
    '<div class="video-empty" id="video-empty"><div><div style="font-size:54px">📹</div><p>' + esc(label) + '</p></div></div>' +
    '<video class="local" id="local-video" autoplay playsinline muted></video></div>';
}
async function enableCamera() {
  try {
    stopVideoTracksOnly();
    state.video.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: state.video.facing }, audio: true,
    });
    return true;
  } catch (e) {
    toast('⚠️ Camera/microphone permission was denied. Allow access in your browser to use video chat.');
    return false;
  }
}
function stopVideoTracksOnly() {
  if (state.video.stream) { state.video.stream.getTracks().forEach(t => t.stop()); state.video.stream = null; }
}
function stopVideo() { teardownPeer(); stopVideoTracksOnly(); }
function attachLocal() {
  const lv = $('#local-video');
  if (lv && state.video.stream) lv.srcObject = state.video.stream;
}
async function startPeer() {
  attachLocal();
  teardownPeer();
  let iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
  try { iceServers = (await api('/api/ice')).iceServers; } catch (e) { /* default STUN */ }
  const pc = new RTCPeerConnection({ iceServers });
  state.video.pc = pc;
  if (state.video.stream) state.video.stream.getTracks().forEach(t => pc.addTrack(t, state.video.stream));
  pc.ontrack = e => {
    const rv = $('#remote-video');
    if (rv) { rv.srcObject = e.streams[0]; const empty = $('#video-empty'); if (empty) empty.classList.add('hidden'); }
  };
  pc.onicecandidate = e => {
    if (e.candidate) state.socket.emit('signal', { type: 'ice', data: e.candidate });
  };
  pc.onconnectionstatechange = () => {
    const el = $('#vc-status');
    if (el) el.textContent = 'Connection: ' + pc.connectionState;
    if (pc.connectionState === 'connected') startQualityMeter(pc);
  };
  if (state.video.offerer) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    state.socket.emit('signal', { type: 'offer', data: offer });
  }
}
async function handleSignal(d) {
  const pc = state.video.pc;
  if (d.type === 'hangup') { teardownPeer(); return; }
  if (!pc) return;
  try {
    if (d.type === 'offer') {
      await pc.setRemoteDescription(new RTCSessionDescription(d.data));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      state.socket.emit('signal', { type: 'answer', data: answer });
    } else if (d.type === 'answer') {
      await pc.setRemoteDescription(new RTCSessionDescription(d.data));
    } else if (d.type === 'ice') {
      await pc.addIceCandidate(new RTCIceCandidate(d.data));
    }
  } catch (e) { console.warn('signal error', e); }
}
function teardownPeer() {
  if (state.video.qualityTimer) { clearInterval(state.video.qualityTimer); state.video.qualityTimer = null; }
  if (state.video.pc) { try { state.video.pc.close(); } catch (e) { /* closed */ } state.video.pc = null; }
  const rv = $('#remote-video'); if (rv) rv.srcObject = null;
}
function startQualityMeter(pc) {
  if (state.video.qualityTimer) clearInterval(state.video.qualityTimer);
  state.video.qualityTimer = setInterval(async () => {
    try {
      const stats = await pc.getStats();
      let rtt = null;
      stats.forEach(r => { if (r.type === 'candidate-pair' && r.state === 'succeeded') rtt = r.currentRoundTripTime; });
      const el = $('#vc-status');
      if (el && rtt != null) {
        const ms = Math.round(rtt * 1000);
        el.textContent = 'Connection: connected · Network: ' + (ms < 120 ? 'Excellent 🟢' : ms < 300 ? 'Good 🟡' : 'Weak 🔴') + ' (' + ms + 'ms)';
      }
    } catch (e) { /* stats unavailable */ }
  }, 3000);
}
function bindVideo() {
  bindChatCommon('video');
  attachLocal();
  state.chat.msgs.forEach(m => appendMessage(m, m.mine));
  const input = $('#composer-input');
  if (input) {
    const doSend = () => { const t = input.value.trim(); if (!t) return; input.value = ''; sendChat('text', t); };
    $('#send-btn').addEventListener('click', doSend);
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); } });
  }
  const mic = $('#vc-mic'), cam = $('#vc-cam');
  if (mic) mic.addEventListener('click', () => {
    const track = state.video.stream && state.video.stream.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    mic.textContent = track.enabled ? '🎤' : '🔇';
    mic.classList.toggle('off', !track.enabled);
  });
  if (cam) cam.addEventListener('click', () => {
    const track = state.video.stream && state.video.stream.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    cam.textContent = track.enabled ? '📹' : '🚫';
    cam.classList.toggle('off', !track.enabled);
  });
  const sw = $('#vc-switch');
  if (sw) sw.addEventListener('click', async () => {
    state.video.facing = state.video.facing === 'user' ? 'environment' : 'user';
    const old = state.video.stream;
    const ok = await enableCamera();
    if (!ok) { state.video.stream = old; return; }
    attachLocal();
    if (state.video.pc) {
      const sender = state.video.pc.getSenders().find(s => s.track && s.track.kind === 'video');
      const newTrack = state.video.stream.getVideoTracks()[0];
      if (sender && newTrack) await sender.replaceTrack(newTrack);
    }
  });
  const full = $('#vc-full');
  if (full) full.addEventListener('click', () => {
    const stage = $('#video-stage');
    if (stage && stage.requestFullscreen) stage.requestFullscreen();
  });
  const next = $('#vc-next');
  if (next) next.addEventListener('click', () => {
    teardownPeer();
    state.socket.emit('signal', { type: 'hangup' });
    state.socket.emit('nextStranger');
    state.chat.status = 'searching';
    render();
  });
}

/* ---------------- profile / Premium / settings ---------------- */
function viewProfile() {
  const u = state.user;
  const p = u.privacy || {};
  const check = (name, label, val) => '<label class="check"><input type="checkbox" name="' + name + '"' + (val ? ' checked' : '') + '><span>' + label + '</span></label>';
  return '<div class="card form-card wide"><div class="center mb">' + avatarHtml(u, 'lg') +
    '<h1 class="mt">' + esc(u.displayName) + ' ' + premiumBadge(u) + '</h1>' +
    '<p class="muted">@' + esc(u.username) + ' · ' + esc(u.email) + '<br>Member since ' + fmtDate(u.createdAt) +
    (u.vip ? ' · <span style="color:var(--gold);font-weight:800">Premium until ' + fmtDate(u.vipUntil) + '</span>' : ' · Free member') + '</p></div>' +
    '<div id="form-msg"></div><form id="profile-form">' +
    '<label class="field">Profile picture<input type="file" id="avatar-input" accept="image/png,image/jpeg,image/webp"></label>' +
    '<div class="row2"><label class="field">Display name<input name="displayName" value="' + esc(u.displayName) + '"></label>' +
    '<label class="field">Gender<select name="gender">' +
    ['Male', 'Female', 'Other', 'Prefer not to say'].map(g => '<option ' + (u.gender === g ? 'selected' : '') + '>' + g + '</option>').join('') + '</select></label></div>' +
    '<label class="field">Looking for<select name="lookingFor">' +
    [['female', '👩 Female'], ['male', '👨 Male'], ['anyone', '🌍 Anyone']].map(o =>
      '<option value="' + o[0] + '"' + ((u.lookingFor || defaultLookingFor()) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
    '</select></label>' +
    '<p class="muted mb">🎯 Most matches will follow your Looking for choice, depending on who is online. In random chat your real name is hidden behind a codename that changes every match.</p>' +
    '<div class="row2"><label class="field">Country<select name="country">' + options(COUNTRIES, u.country) + '</select></label>' +
    '<label class="field">Language<select name="language">' + options(LANGUAGES, u.language) + '</select></label></div>' +
    '<label class="field">Interests (comma separated)<input name="interests" value="' + esc((u.interests || []).join(', ')) + '"></label>' +
    '<label class="field">Bio<textarea name="bio" maxlength="280">' + esc(u.bio || '') + '</textarea></label>' +
    '<h3 class="mt mb">🔒 Profile privacy</h3><p class="muted mb">Only Premium members can view profiles, and only the parts you allow here. Your email is never shown.</p>' +
    check('p_photo', 'Show my profile picture to Premium members', p.photo !== false) +
    check('p_bio', 'Show my bio', p.bio !== false) +
    check('p_country', 'Show my country', p.country !== false) +
    check('p_interests', 'Show my interests', p.interests !== false) +
    check('p_age', 'Show my age', p.age === true) +
    check('p_gender', 'Show my gender', p.gender === true) +
    '<button class="btn btn-primary btn-block mt" type="submit">Save profile</button></form>' +
    '<p class="center mt"><a href="#/settings" style="color:var(--blue)">⚙️ Account settings</a></p></div>';
}
function bindProfile() {
  let avatarData = null;
  $('#avatar-input').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 300000) { toast('⚠️ Picture too large (max ~300KB).'); return; }
    const reader = new FileReader();
    reader.onload = () => { avatarData = reader.result; toast('🖼️ Picture ready — tap Save profile.'); };
    reader.readAsDataURL(file);
  });
  $('#profile-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await api('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName: f.get('displayName'), gender: f.get('gender'), lookingFor: f.get('lookingFor'), country: f.get('country'),
          language: f.get('language'), bio: f.get('bio'),
          interests: String(f.get('interests') || '').split(',').map(s => s.trim()).filter(Boolean),
          avatar: avatarData === null ? undefined : avatarData,
          privacy: {
            photo: !!f.get('p_photo'), bio: !!f.get('p_bio'), country: !!f.get('p_country'),
            interests: !!f.get('p_interests'), age: !!f.get('p_age'), gender: !!f.get('p_gender'),
          },
        }),
      });
      state.user = d.user;
      $('#form-msg').innerHTML = '<div class="success-box">✅ Profile saved.</div>';
      renderChrome(route());
    } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
}
function viewPremium() {
  const u = state.user;
  const tg = state.config.telegramUrl;
  return '<div class="premium-banner" style="margin-top:10px"><div style="font-size:58px">👑</div>' +
    '<h2>Unlock the Full Stranger Experience</h2>' +
    '<p>Chat is unlimited for everyone. Upgrade to Premium to unlock profile viewing, direct inbox messages, priority matchmaking, exclusive stickers, and the Premium badge.</p>' +
    (u && u.vip ? '<p style="color:var(--gold);font-weight:900;font-size:18px">👑 You are Premium until ' + fmtDate(u.vipUntil) + '</p>' : '') +
    (tg ? '<a class="btn btn-gold" target="_blank" rel="noopener" href="' + esc(tg) + '" style="font-size:18px;padding:18px 36px">✈️ Buy Now Premium</a>'
      : '<button class="btn btn-gold" id="premium-tg-missing" style="font-size:18px;padding:18px 36px">Buy Now Premium</button>') +
    '<p style="margin-top:16px;font-size:13.5px">' +
    (tg ? 'Tap Buy Now Premium and you will be taken to our administrator on Telegram. Deal there — tell the admin the email you signed up with, and Premium is activated on your account.'
        : 'Premium is sold by our administrator on Telegram. The admin has not set the Telegram link yet — please check back soon.') + '</p></div>' +
    '<div class="grid grid-2 mt">' +
    '<div class="card"><h3>Free</h3><p>✅ Unlimited random text & video chat<br>✅ Unlimited connections & messages<br>✅ Basic stickers & emoji<br>✅ Reply in your inbox<br>🔒 Stranger profiles locked<br>🔒 Cannot start direct inbox messages</p></div>' +
    '<div class="card" style="border-color:rgba(251,191,36,.55)"><h3>👑 Premium</h3><p>✅ Everything in Free, still unlimited<br>✅ View eligible stranger profiles<br>✅ Send direct inbox messages to specific users<br>✅ Priority matchmaking<br>✅ Exclusive stickers · Ad-free · Premium badge</p></div></div>' +
    (u
      ? '<div class="card form-card mt"><h1 style="font-size:24px">🎟️ Activate Premium code</h1><p class="muted">Enter the code you received from the administrator.</p>' +
        '<div id="form-msg"></div><form id="redeem-form"><label class="field">Premium code<input name="code" required placeholder="SX-PREMIUM-2026-XXXXXX" style="text-transform:uppercase;letter-spacing:2px;text-align:center;font-weight:800"></label>' +
        '<button class="btn btn-gold btn-block" type="submit">Activate Premium 👑</button></form></div>'
      : '<p class="center mt"><a class="btn btn-primary" href="#/register">Create free account first</a></p>') + footerHtml();
}
function bindPremium() {
  const missing = $('#premium-tg-missing');
  if (missing) missing.addEventListener('click', () => toast('The admin has not set a Telegram link yet — Premium buying opens soon. Check back!'));
  const form = $('#redeem-form');
  if (form) form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await post('/api/premium/redeem', { code: f.get('code') });
      state.user = d.user;
      showModal('<div class="crown">👑</div><h2>Premium Activated!</h2><p>' + esc(d.message) + '<br>Premium until <b>' + fmtDate(d.user.vipUntil) + '</b>.</p>' +
        '<a class="btn btn-gold btn-block" href="#/chat" onclick="closeModal()">Start chatting as Premium</a>');
      render();
    } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
}
function viewSettings() {
  return '<div class="card form-card"><h1>⚙️ Settings</h1><p class="muted">Appearance, notifications and account.</p>' +
    '<label class="field">Theme<select id="set-theme"><option value="dark">Dark (premium)</option><option value="light">Light</option></select></label>' +
    '<label class="field">Chat wallpaper<select id="set-wall"><option value="none">None</option><option value="nebula">Nebula</option><option value="sunset">Sunset</option><option value="ocean">Ocean</option></select></label>' +
    '<label class="field">Chat font size<select id="set-font"><option value="14">Small</option><option value="16">Medium</option><option value="18">Large</option><option value="20">Extra large</option></select></label>' +
    '<label class="check"><input type="checkbox" id="set-sound"><span>Message sounds</span></label>' +
    '<label class="check"><input type="checkbox" id="set-notif"><span>Browser notifications</span></label>' +
    '<hr style="border-color:var(--border);margin:26px 0">' +
    '<h3 style="color:#f87171">Delete account</h3><p class="muted mb">This permanently deletes your account and profile. It cannot be undone.</p>' +
    '<div id="form-msg"></div><form id="delete-form"><label class="field">Confirm your password<input name="password" type="password" required></label>' +
    '<button class="btn btn-danger btn-block" type="submit">Delete my account forever</button></form></div>';
}
function bindSettings() {
  $('#set-theme').value = ui.theme; $('#set-wall').value = ui.wallpaper; $('#set-font').value = String(ui.font);
  $('#set-sound').checked = ui.sound; $('#set-notif').checked = ui.notifications;
  $('#set-theme').addEventListener('change', e => { ui.theme = e.target.value; saveUi(); });
  $('#set-wall').addEventListener('change', e => { ui.wallpaper = e.target.value; saveUi(); });
  $('#set-font').addEventListener('change', e => { ui.font = parseInt(e.target.value, 10); saveUi(); });
  $('#set-sound').addEventListener('change', e => { ui.sound = e.target.checked; saveUi(); });
  $('#set-notif').addEventListener('change', async e => {
    ui.notifications = e.target.checked; saveUi();
    if (ui.notifications && Notification.permission === 'default') await Notification.requestPermission();
  });
  $('#delete-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!confirm('Really delete your STRANGERX account forever?')) return;
    const f = new FormData(e.target);
    try {
      await api('/api/account', { method: 'DELETE', body: JSON.stringify({ password: f.get('password') }) });
      state.user = null;
      if (state.socket) { state.socket.disconnect(); state.socket = null; }
      toast('Account deleted. Take care 👋');
      location.hash = '#/'; render();
    } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
}

/* ---------------- Premium direct inbox ---------------- */
const isPremiumUser = () => !!(state.user && (state.user.vip || state.user.role === 'admin'));
async function loadInboxUnread() {
  if (!state.user) return;
  try {
    const d = await api('/api/inbox');
    state.inbox.conversations = d.conversations;
    state.inbox.unread = d.unreadTotal;
    renderChrome(route());
  } catch (e) { /* offline */ }
}
function viewInbox() {
  const premium = isPremiumUser();
  return '<h1 style="font-size:32px;font-weight:900;margin-bottom:6px">📥 Inbox</h1>' +
    '<p class="muted mb">' + (premium
      ? 'You are Premium — start a direct conversation with any specific user.'
      : 'Free members can reply here. <b style="color:var(--gold)">Premium</b> members can start direct messages to specific users.') + '</p>' +
    '<div class="card mb"><h3>✉️ New direct message</h3>' +
    '<label class="field">Search by username<input id="dm-search" placeholder="Type a username…" autocomplete="off"></label>' +
    '<div id="dm-search-results"></div></div>' +
    '<div id="inbox-list"><p class="muted">Loading conversations…</p></div>';
}
async function bindInbox() {
  const list = $('#inbox-list');
  try {
    const d = await api('/api/inbox');
    state.inbox.conversations = d.conversations;
    state.inbox.unread = d.unreadTotal;
    renderChrome(route());
    list.innerHTML = d.conversations.length ? d.conversations.map(c =>
      '<a class="card dm-row" href="#/inbox/' + esc(c.user.username) + '">' + avatarHtml(c.user, 'sm') +
      '<span class="dm-main"><b>' + esc(c.user.displayName) + ' ' + premiumBadge(c.user) + '</b>' +
      '<span class="muted dm-last">' + (c.lastMessage.mine ? 'You: ' : '') + esc(c.lastMessage.body) + '</span></span>' +
      '<span class="dm-side"><span class="muted" style="font-size:12px">' + fmtDate(c.updatedAt) + '</span>' +
      (c.unread ? '<span class="pill pill-gold">' + c.unread + ' new</span>' : '') +
      (c.blocked ? '<span class="pill pill-red">Blocked</span>' : '') + '</span></a>').join('')
      : '<div class="card center"><div style="font-size:48px">📭</div><h3>No conversations yet</h3><p>' +
        (isPremiumUser() ? 'Search a username above and send the first message.' : 'When a Premium member messages you, it will appear here — and you can reply free.') + '</p></div>';
  } catch (err) { list.innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  let timer = null;
  $('#dm-search').addEventListener('input', e => {
    clearTimeout(timer);
    const q = e.target.value.trim();
    timer = setTimeout(async () => {
      const box = $('#dm-search-results');
      if (q.length < 2) { box.innerHTML = ''; return; }
      try {
        const d = await api('/api/users/search?q=' + encodeURIComponent(q));
        box.innerHTML = d.users.length ? d.users.map(u =>
          '<div class="dm-row" style="margin-top:10px">' + avatarHtml(u, 'sm') +
          '<span class="dm-main"><b>' + esc(u.displayName) + ' ' + premiumBadge(u) + '</b>' +
          '<span class="muted dm-last">@' + esc(u.username) + (u.locked ? ' · 🔒 profile locked' : (u.country ? ' · ' + esc(u.country) : '')) + '</span></span>' +
          '<button class="btn btn-gold btn-sm" data-dm-start="' + esc(u.username) + '">📥 Message</button></div>').join('')
          : '<p class="muted mt">No user found with that username.</p>';
        $$('[data-dm-start]', box).forEach(b => b.addEventListener('click', () => {
          if (!isPremiumUser()) return premiumModal('Direct inbox messages are a Premium feature.');
          location.hash = '#/inbox/' + b.dataset.dmStart;
        }));
      } catch (err) { box.innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
    }, 320);
  });
}
function dmMsgHtml(m, mine) {
  return '<div class="msg ' + (mine ? 'me' : 'them') + '" data-dmid="' + esc(m.id) + '">' +
    esc(m.body).replace(/\n/g, '<br>') +
    '<span class="meta">' + fmtTime(m.at) + (mine ? ' · ' + (m.readAt ? 'Seen' : 'Sent') : '') + '</span></div>';
}
function appendDmMessage(m, mine) {
  const box = $('#dm-messages');
  if (!box) return;
  const t = $('#dm-typing-el'); if (t) t.remove();
  box.insertAdjacentHTML('beforeend', dmMsgHtml(m, mine));
  box.scrollTop = box.scrollHeight;
}
function renderDmTyping() {
  const box = $('#dm-messages');
  if (!box) return;
  const existing = $('#dm-typing-el');
  if (state.inbox.typing && !existing) {
    box.insertAdjacentHTML('beforeend', '<div class="typing" id="dm-typing-el"><span></span><span></span><span></span></div>');
    box.scrollTop = box.scrollHeight;
  } else if (!state.inbox.typing && existing) existing.remove();
}
function viewDmThread(username) {
  return '<div class="chat-shell"><div class="chat-head">' +
    '<a class="icon-btn" href="#/inbox" title="Back to inbox" style="text-decoration:none">←</a>' +
    '<div class="who"><b id="dm-title">@' + esc(username) + '</b><span id="dm-subtitle">Direct inbox</span></div>' +
    '<button class="icon-btn" id="dm-report-btn" title="Report">🚩</button>' +
    '<button class="icon-btn" id="dm-block-btn" title="Block">🚫</button></div>' +
    '<div class="messages" id="dm-messages"><div class="sys-msg">Loading…</div></div>' +
    '<div class="composer"><textarea id="dm-input" rows="1" placeholder="Write a direct message…" maxlength="1000"></textarea>' +
    '<button class="send-btn" id="dm-send" title="Send">➤</button></div></div>';
}
async function bindDmThread(username) {
  const box = $('#dm-messages');
  try {
    const d = await api('/api/inbox/' + encodeURIComponent(username));
    state.inbox.threadUser = d.user;
    state.inbox.messages = d.messages;
    state.inbox.canSend = d.canSend;
    state.inbox.blocked = d.blocked;
    $('#dm-title').innerHTML = esc(d.user.displayName) + ' ' + premiumBadge(d.user) +
      (d.user.locked ? ' <span class="pill pill-gold">🔒 Profile locked</span>' : '');
    $('#dm-subtitle').textContent = '@' + d.user.username +
      (d.user.locked ? ' · Premium unlocks profile viewing' : (d.user.country ? ' · ' + d.user.country : ''));
    box.innerHTML = d.messages.length
      ? d.messages.map(m => dmMsgHtml(m, m.mine)).join('')
      : '<div class="sys-msg">👑 Premium direct message — say hi to ' + esc(d.user.displayName) + '!</div>';
    box.scrollTop = box.scrollHeight;
    loadInboxUnread();
    if (d.blocked) {
      box.insertAdjacentHTML('beforeend', '<div class="sys-msg">🚫 Blocked — you cannot message this user.</div>');
      $('#dm-input').disabled = true; $('#dm-send').disabled = true;
    } else if (!d.canSend) {
      premiumModal('Direct inbox messages are a Premium feature.');
      $('#dm-input').disabled = true; $('#dm-send').disabled = true;
      $('#dm-input').placeholder = 'Premium members can start direct messages…';
    }
  } catch (err) {
    box.innerHTML = '<div class="error-box">' + esc(err.message) + '</div>';
    return;
  }
  const input = $('#dm-input');
  let typingTimer = null;
  input.addEventListener('input', () => {
    if (state.socket) state.socket.emit('dmTyping', { username, typing: true });
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => {
      if (state.socket) state.socket.emit('dmTyping', { username, typing: false });
    }, 1600);
  });
  const doSend = async () => {
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    try {
      const d = await post('/api/inbox/' + encodeURIComponent(username), { body: text });
      state.inbox.messages.push(Object.assign({}, d.message, { mine: true }));
      appendDmMessage(d.message, true);
    } catch (err) {
      if (/Premium feature/.test(err.message)) premiumModal(err.message);
      else toast('⚠️ ' + err.message);
    }
  };
  $('#dm-send').addEventListener('click', doSend);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); } });
  $('#dm-block-btn').addEventListener('click', () => {
    showModal('<div class="crown">🚫</div><h2>Block @' + esc(username) + '?</h2><p>They cannot message you or match with you again.</p>' +
      '<button class="btn btn-danger btn-block" id="dm-confirm-block">Block user</button>' +
      '<p class="mt"><button class="btn btn-ghost btn-sm" onclick="closeModal()">Cancel</button></p>');
    $('#dm-confirm-block').addEventListener('click', async () => {
      try { await post('/api/inbox/' + encodeURIComponent(username) + '/block'); toast('🚫 Blocked.'); closeModal(); location.hash = '#/inbox'; }
      catch (err) { toast('⚠️ ' + err.message); }
    });
  });
  $('#dm-report-btn').addEventListener('click', () => {
    showModal('<div class="crown">🚩</div><h2>Report @' + esc(username) + '</h2>' +
      '<p>Moderators will review this direct conversation.</p>' +
      '<label class="field" style="text-align:left">Reason<select id="dm-report-reason">' +
      '<option>Inappropriate / sexual content</option><option>Harassment or hate</option><option>Spam or scam</option>' +
      '<option>Under 18</option><option>Threats or violence</option><option>Other</option></select></label>' +
      '<label class="field" style="text-align:left">Details (optional)<textarea id="dm-report-details" maxlength="1000"></textarea></label>' +
      '<button class="btn btn-danger btn-block" id="dm-send-report">Send report</button>' +
      '<p class="mt"><button class="btn btn-ghost btn-sm" onclick="closeModal()">Cancel</button></p>');
    $('#dm-send-report').addEventListener('click', async () => {
      try {
        await post('/api/inbox/' + encodeURIComponent(username) + '/report',
          { reason: $('#dm-report-reason').value, details: $('#dm-report-details').value });
        toast('🛡️ Report sent. Thank you.'); closeModal();
      } catch (err) { toast('⚠️ ' + err.message); }
    });
  });
}

/* ---------------- legal / safety / contact ---------------- */
function viewSafety() {
  return '<div class="prose"><h1>🛡️ Safety Center</h1>' +
    '<p>STRANGERX is for adults only (18+). Random chat is fun when everyone behaves — here is how to stay safe.</p>' +
    '<h2>Golden rules</h2><ul><li>Never share your full name, address, phone number, school/workplace, or financial details.</li>' +
    '<li>Strangers may not be who they claim. Do not send money or gift cards to anyone you meet here.</li>' +
    '<li>Images you receive start blurred — only reveal what you are comfortable seeing.</li>' +
    '<li>On video, check your background for personal details before you start.</li></ul>' +
    '<h2>Report & block</h2><p>Tap 🚩 to report or 🚫 to block at any time during a chat. Blocked users can never match you again. ' +
    'Reports include a short conversation snapshot so moderators can act. Accounts that break the rules are suspended or banned.</p>' +
    '<h2>Zero tolerance</h2><p>Child safety violations, threats, harassment, hate, scams and non-consensual sexual content lead to immediate bans and, where required, reports to authorities.</p>' +
    '<h2>Recording</h2><p>Recording or screenshotting other users without consent is prohibited. Be aware others may still do it — share only what you are comfortable with.</p>' +
    '<h2>Need help?</h2><p><a href="#/contact" style="color:var(--blue)">Contact the admin</a>' +
    (state.config.telegramUrl ? ' or message us on <a target="_blank" rel="noopener" href="' + esc(state.config.telegramUrl) + '" style="color:var(--blue)">Telegram</a>' : '') + '.</p></div>' + footerHtml();
}
function viewPrivacy() {
  return '<div class="prose"><h1>Privacy Policy</h1><p>Last updated: ' + fmtDate(Date.now()) + '</p>' +
    '<h2>What we collect</h2><ul><li>Account data: email, username, hashed password (never plain text), age, and profile details you choose to add.</li>' +
    '<li>Usage data: daily connection/message counts for stats (chat is unlimited), last-seen time, Premium status.</li>' +
    '<li>Safety data: reports you send (including a short snapshot of that conversation), blocks, admin audit logs, your IP address and a hashed device fingerprint used only to enforce bans, and automated abuse-filter flags. Signup, login, report and flagged-message alerts may be sent to the administrator\'s private Telegram bot.</li></ul>' +
    '<h2>Conversations</h2><p>Random stranger chats are <strong>not stored permanently</strong> — they exist in server memory during your session only, ' +
    'except the short snapshot attached to a report you choose to send, kept for moderation. ' +
    '<strong>Direct inbox messages are stored</strong> so you and the other person can read your thread later; they are deleted if you delete your account. ' +
    'Automated abuse-filter flags and reports may be sent to the administrator\'s private Telegram bot.</p>' +
    '<h2>Profile visibility</h2><p>Only Premium members can view profiles, and only the fields you enable in Profile → Privacy. ' +
    'Your email address and password are never shown to anyone.</p>' +
    '<h2>Cookies</h2><p>One essential session cookie keeps you logged in. No advertising trackers.</p>' +
    '<h2>Your rights</h2><p>Edit your profile anytime, or delete your account permanently in Settings. For other requests, <a href="#/contact" style="color:var(--blue)">contact us</a>.</p>' +
    '<h2>Age</h2><p>STRANGERX is strictly 18+. Accounts found to belong to minors are removed.</p></div>' + footerHtml();
}
function viewTerms() {
  return '<div class="prose"><h1>Terms of Service</h1><p>Last updated: ' + fmtDate(Date.now()) + '</p>' +
    '<h2>Eligibility</h2><p>You must be 18 or older to use STRANGERX.</p>' +
    '<h2>Acceptable use</h2><ul><li>No harassment, hate, threats, or sexual content involving minors — ever.</li>' +
    '<li>No spam, scams, advertising, or bots.</li><li>No recording other users without consent.</li>' +
    '<li>Do not attempt to bypass bans or Premium controls.</li></ul>' +
    '<h2>Premium</h2><p>Premium is activated with codes issued by the administrator and expires automatically at the end of its period. ' +
    'Codes are non-transferable once redeemed. Premium never overrides another user\'s privacy settings.</p>' +
    '<h2>Enforcement</h2><p>We may suspend or ban accounts that break these terms, with or without notice.</p>' +
    '<h2>Disclaimer</h2><p>The service is provided "as is". You chat with strangers at your own risk; follow the <a href="#/safety" style="color:var(--blue)">Safety Center</a> guidance.</p></div>' + footerHtml();
}
function viewContact() {
  return '<div class="card form-card"><h1>📬 Contact</h1><p class="muted">Questions, Premium help, safety concerns — message the admin.</p>' +
    (state.config.telegramUrl ? '<p class="mb"><a class="btn btn-ghost btn-block" target="_blank" rel="noopener" href="' + esc(state.config.telegramUrl) + '">✈️ Telegram (fastest for Premium)</a></p>' : '') +
    '<div id="form-msg"></div><form id="contact-form">' +
    '<label class="field">Your name<input name="name"></label>' +
    '<label class="field">Your email<input name="email" type="email"></label>' +
    '<label class="field">Message<textarea name="message" required maxlength="2000"></textarea></label>' +
    '<button class="btn btn-primary btn-block" type="submit">Send message</button></form></div>';
}
function bindContact() {
  $('#contact-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await post('/api/contact', { name: f.get('name'), email: f.get('email'), message: f.get('message') });
      $('#form-msg').innerHTML = '<div class="success-box">✅ Message sent. We will get back to you.</div>';
      e.target.reset();
    } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
}

/* ---------------- admin ---------------- */
let adminTab = 'stats';
function viewAdmin() {
  const tabs = [['stats', '📊 Dashboard'], ['codes', '🎟️ Premium Codes'], ['users', '👥 Users'], ['bans', '⛔ Bans'], ['reports', '🚩 Reports'],
    ['settings', '⚙️ Settings'], ['contact', '📬 Contact'], ['audit', '📜 Audit log'], ['setup', '🚀 Setup guide']];
  return '<h1 style="font-size:32px;font-weight:900;margin-bottom:6px">🛡️ Admin Dashboard</h1>' +
    '<p class="muted mb">Full control of STRANGERX. Every action is written to the audit log.</p>' +
    '<div class="tabs">' + tabs.map(t =>
      '<button class="tab' + (adminTab === t[0] ? ' active' : '') + '" data-admintab="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>' +
    '<div id="admin-body"><p class="muted">Loading…</p></div>';
}
async function bindAdmin() {
  $$('[data-admintab]').forEach(b => b.addEventListener('click', () => { adminTab = b.dataset.admintab; render(); }));
  const body = $('#admin-body');
  try {
    if (adminTab === 'stats') {
      const s = await api('/api/admin/stats');
      const card = (num, lbl) => '<div class="stat"><div class="num">' + num + '</div><div class="lbl">' + lbl + '</div></div>';
      body.innerHTML = '<div class="stat-grid">' +
        card(s.totalUsers, 'Registered users') + card(s.online, 'Online now') + card(s.activeChats, 'Active chats') +
        card(s.vipUsers, 'Premium users') + card(s.expiredVip, 'Expired Premium') + card(s.redeemedCodes, 'Codes redeemed') +
        card(s.openReports, 'Open reports') + card(s.todayConnections, 'Connections today') +
        card(s.todayMessages, 'Messages today') + card(s.contactMessages, 'New contact messages') +
        card(s.bannedUsers || 0, 'Banned users') + card(s.activeBans || 0, 'Active IP/device bans') +
        card(s.flags24h || 0, 'Abuse flags (24h)') + card(s.telegramBot ? (s.telegramClaimed ? 'On' : 'Unclaimed') : 'Off', 'Telegram bot') +
        card((s.matchesToday ? s.matchesToday.total : 0), 'Matches today') +
        card((s.matchesToday && s.matchesToday.oppositePct != null ? s.matchesToday.oppositePct + '%' : '—'), 'Opposite-gender matches today (M–F ' + (s.matchesToday ? s.matchesToday.mf : 0) + ' · M–M ' + (s.matchesToday ? s.matchesToday.mm : 0) + ' · F–F ' + (s.matchesToday ? s.matchesToday.ff : 0) + ' · other ' + (s.matchesToday ? s.matchesToday.other : 0) + ')') + '</div>' +
        '<div class="card"><h3>Quick actions</h3><p class="mb">Generate Premium codes to sell via Telegram, set your Telegram link, and review reports.</p>' +
        '<button class="btn btn-gold" data-goto="codes">🎟️ Generate Premium codes</button> ' +
        '<button class="btn btn-ghost" data-goto="settings">⚙️ Set Telegram link</button> ' +
        '<button class="btn btn-ghost" data-goto="reports">🚩 Review reports</button></div>';
    } else if (adminTab === 'codes') {
      const d = await api('/api/admin/codes');
      body.innerHTML = '<div class="card mb"><h3>Generate Premium codes</h3><div id="form-msg"></div>' +
        '<form id="code-form"><div class="row2">' +
        '<label class="field">How many codes<input name="count" type="number" value="5" min="1" max="100"></label>' +
        '<label class="field">Premium duration (days)<input name="durationDays" type="number" value="30" min="1"></label></div>' +
        '<div class="row2"><label class="field">Uses per code<input name="maxUses" type="number" value="1" min="1"></label>' +
        '<label class="field">Code expiry date (optional)<input name="expiresAt" type="date"></label></div>' +
        '<button class="btn btn-gold" type="submit">🎟️ Generate codes</button></form><div id="new-codes"></div></div>' +
        '<div class="card"><h3>All codes (' + d.codes.length + ')</h3><div class="table-wrap"><table><thead><tr>' +
        '<th>Code</th><th>Duration</th><th>Used</th><th>Expires</th><th>Status</th><th>Redeemed by</th><th></th></tr></thead><tbody>' +
        d.codes.map(c => '<tr><td><code class="code">' + esc(c.code) + '</code></td><td>' + c.durationDays + 'd</td>' +
          '<td>' + c.usedCount + '/' + c.maxUses + '</td><td>' + (c.expiresAt ? fmtDate(c.expiresAt) : 'Never') + '</td>' +
          '<td>' + (c.active ? '<span class="pill pill-green">Active</span>' : '<span class="pill pill-red">Disabled</span>') + '</td>' +
          '<td>' + (c.redemptions.map(r => esc(r.username)).join(', ') || '—') + '</td>' +
          '<td style="white-space:nowrap"><button class="btn btn-ghost btn-sm" data-copy="' + esc(c.code) + '">Copy</button> ' +
          '<button class="btn btn-ghost btn-sm" data-toggle-code="' + c._id + '" data-active="' + c.active + '">' + (c.active ? 'Disable' : 'Enable') + '</button> ' +
          '<button class="btn btn-danger btn-sm" data-delete-code="' + c._id + '">Delete</button></td></tr>').join('') +
        '</tbody></table></div></div>';
      $('#code-form').addEventListener('submit', async e => {
        e.preventDefault();
        const f = new FormData(e.target);
        try {
          const made = await post('/api/admin/codes', {
            count: f.get('count'), durationDays: f.get('durationDays'),
            maxUses: f.get('maxUses'), expiresAt: f.get('expiresAt') || null,
          });
          $('#new-codes').innerHTML = '<div class="success-box mt">✅ Generated:<br>' +
            made.codes.map(c => '<code class="code">' + esc(c.code) + '</code>').join(' ') + '</div>';
          setTimeout(render, 1600);
        } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
      });
      $$('[data-copy]').forEach(b => b.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(b.dataset.copy); toast('📋 Code copied'); } catch (e) { toast(b.dataset.copy); }
      }));
      $$('[data-toggle-code]').forEach(b => b.addEventListener('click', async () => {
        await api('/api/admin/codes/' + b.dataset.toggleCode, { method: 'PATCH', body: JSON.stringify({ active: b.dataset.active !== 'true' }) });
        render();
      }));
      $$('[data-delete-code]').forEach(b => b.addEventListener('click', async () => {
        if (!confirm('Delete this code?')) return;
        await api('/api/admin/codes/' + b.dataset.deleteCode, { method: 'DELETE' });
        render();
      }));
    } else if (adminTab === 'users') {
      const d = await api('/api/admin/users');
      body.innerHTML = '<div class="card"><h3>Users (' + d.users.length + ')</h3>' +
        '<label class="field">Search<input id="user-search" placeholder="username or email"></label>' +
        '<div class="table-wrap"><table><thead><tr><th>User</th><th>Email</th><th>Country</th><th>Role</th><th>Status</th><th>Premium</th><th>Last IP / Devices / Flags</th><th>Joined</th><th>Actions</th></tr></thead>' +
        '<tbody id="user-rows">' + d.users.map(userRow).join('') + '</tbody></table></div></div>';
      let timer = null;
      $('#user-search').addEventListener('input', e => {
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const r = await api('/api/admin/users?q=' + encodeURIComponent(e.target.value));
          $('#user-rows').innerHTML = r.users.map(userRow).join('');
          bindUserActions();
        }, 350);
      });
      bindUserActions();
    } else if (adminTab === 'bans') {
      const d = await api('/api/admin/bans');
      const active = d.bans.filter(b => b.active);
      body.innerHTML = '<div class="card"><h3>⛔ Active bans (' + active.length + ')</h3>' +
        '<p class="muted mb">Banning a user blocks their account, known IPs and devices. Remove a single ban here, or unban the user from the Users tab to clear all of theirs.</p>' +
        (active.length ? '<div class="table-wrap"><table><thead><tr><th>Type</th><th>User</th><th>Value</th><th>Via</th><th>Reason</th><th>When</th><th></th></tr></thead><tbody>' +
          active.map(b => '<tr><td><span class="pill pill-red">' + esc(b.type) + '</span></td><td>' + esc(b.username || '—') + '</td>' +
            '<td><code class="code">' + esc(String(b.value).slice(0, 24)) + '</code></td><td>' + esc(b.source) + '</td>' +
            '<td>' + esc(b.reason || '—') + '</td><td>' + fmtDate(b.at) + '</td>' +
            '<td><button class="btn btn-ghost btn-sm" data-remove-ban="' + b._id + '">Remove</button></td></tr>').join('') +
          '</tbody></table></div>' : '<p class="muted">No active bans. 🎉</p>') + '</div>';
      $$('[data-remove-ban]').forEach(b => b.addEventListener('click', async () => {
        await api('/api/admin/bans/' + b.dataset.removeBan, { method: 'DELETE' });
        toast('✅ Ban removed'); render();
      }));
    } else if (adminTab === 'reports') {
      const d = await api('/api/admin/reports');
      body.innerHTML = d.reports.length ? d.reports.map(r =>
        '<div class="card mb"><h3>🚩 ' + esc(r.reason) + ' <span class="pill ' + (r.status === 'open' ? 'pill-red' : 'pill-grey') + '">' + esc(r.status) + '</span></h3>' +
        '<p class="muted"><b>' + esc(r.reporter) + '</b> reported <b>' + esc(r.reported) + '</b> · ' + esc(r.mode) + ' chat · ' + fmtDate(r.createdAt) + '</p>' +
        (r.details ? '<p class="mt">' + esc(r.details) + '</p>' : '') +
        (r.messages && r.messages.length ? '<details class="mt"><summary style="cursor:pointer;font-weight:800">Conversation snapshot (' + r.messages.length + ')</summary>' +
          '<div class="mt">' + r.messages.map(m => '<p class="muted"><b>' + esc(m.from) + ':</b> ' + esc(m.body) + '</p>').join('') + '</div></details>' : '') +
        '<p class="mt"><button class="btn btn-ghost btn-sm" data-report-status="reviewed" data-id="' + r._id + '">Reviewed</button> ' +
        '<button class="btn btn-ghost btn-sm" data-report-status="actioned" data-id="' + r._id + '">Actioned</button> ' +
        '<button class="btn btn-ghost btn-sm" data-report-status="dismissed" data-id="' + r._id + '">Dismiss</button></p></div>').join('')
        : '<div class="card center"><div style="font-size:48px">🎉</div><h3>No reports</h3><p>Your community is behaving.</p></div>';
      $$('[data-report-status]').forEach(b => b.addEventListener('click', async () => {
        await api('/api/admin/reports/' + b.dataset.id, { method: 'PATCH', body: JSON.stringify({ status: b.dataset.reportStatus }) });
        render();
      }));
    } else if (adminTab === 'settings') {
      const d = await api('/api/admin/settings');
      const s = d.settings;
      body.innerHTML = '<div class="card form-card wide" style="margin:0"><h3>Platform settings</h3><div id="form-msg"></div>' +
        '<form id="settings-form">' +
        '<label class="field">Your Telegram link (Buy Now Premium goes here)<input name="telegramUrl" value="' + esc(s.telegramUrl) + '" placeholder="https://t.me/yourusername"></label>' +
        '<label class="field">Announcement banner<input name="announcement" value="' + esc(s.announcement) + '" placeholder="Shown at the top of every page"></label>' +
        '<div class="row2"><label class="field">Free connections/day (0 = unlimited)<input name="freeDailyConnections" type="number" value="' + s.freeDailyConnections + '"></label>' +
        '<label class="field">Premium connections/day (0 = unlimited)<input name="vipDailyConnections" type="number" value="' + s.vipDailyConnections + '"></label></div>' +
        '<div class="row2"><label class="field">Free messages/day (0 = unlimited)<input name="freeDailyMessages" type="number" value="' + s.freeDailyMessages + '"></label>' +
        '<label class="field">Premium messages/day (0 = unlimited)<input name="vipDailyMessages" type="number" value="' + s.vipDailyMessages + '"></label></div>' +
        '<label class="field">Auto-suspend after abuse flags (per 24h)<input name="abuseFlagThreshold" type="number" min="1" value="' + (s.abuseFlagThreshold || 3) + '"></label>' +
        '<h3 class="mt mb">🎯 Opposite-gender matchmaking</h3>' +
        '<label class="check"><input type="checkbox" name="oppositeGenderMatching"' + (s.oppositeGenderMatching !== false ? ' checked' : '') + '><span>Prefer opposite-gender / Looking-for matches</span></label>' +
        '<div class="row2"><label class="field">Opposite-gender target %<input name="oppositeGenderTargetPct" type="number" min="0" max="100" value="' + (s.oppositeGenderTargetPct == null ? 75 : s.oppositeGenderTargetPct) + '"></label>' +
        '<label class="field">Wait for preferred gender (seconds)<input name="preferredWaitSeconds" type="number" min="0" max="120" value="' + (s.preferredWaitSeconds == null ? 10 : s.preferredWaitSeconds) + '"></label></div>' +
        '<p class="muted mb">Males looking for females (and vice versa) are matched first; after the wait, anyone available is used so nobody waits forever. Real ratio depends on who is online — no fake profiles.</p>' +
        '<p class="muted mb">✈️ Telegram admin bot: ' + (d.telegramBot ? (d.telegramClaimed ? 'connected ✅ — signup/login/report/abuse alerts go to your Telegram.' : 'token set but unclaimed — message your bot /start, then set TELEGRAM_ADMIN_CHAT_ID in Render.') : 'off — set TELEGRAM_BOT_TOKEN in Render env to enable alerts + #ban commands (see README).') + '</p>' +
        '<label class="check"><input type="checkbox" name="maintenance"' + (s.maintenance ? ' checked' : '') + '><span>Maintenance mode (only admins can log in)</span></label>' +
        '<button class="btn btn-primary" type="submit">Save settings</button></form></div>';
      $('#settings-form').addEventListener('submit', async e => {
        e.preventDefault();
        const f = new FormData(e.target);
        try {
          const r = await api('/api/admin/settings', {
            method: 'PUT',
            body: JSON.stringify({
              telegramUrl: f.get('telegramUrl'), announcement: f.get('announcement'),
              freeDailyConnections: f.get('freeDailyConnections'), vipDailyConnections: f.get('vipDailyConnections'),
              freeDailyMessages: f.get('freeDailyMessages'), vipDailyMessages: f.get('vipDailyMessages'),
              maintenance: !!f.get('maintenance'), abuseFlagThreshold: f.get('abuseFlagThreshold'),
              oppositeGenderMatching: !!f.get('oppositeGenderMatching'),
              oppositeGenderTargetPct: f.get('oppositeGenderTargetPct'),
              preferredWaitSeconds: f.get('preferredWaitSeconds'),
            }),
          });
          state.config = Object.assign({}, state.config, r.settings);
          $('#form-msg').innerHTML = '<div class="success-box">✅ Settings saved.</div>';
          renderChrome(route());
        } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
      });
    } else if (adminTab === 'contact') {
      const d = await api('/api/admin/contact');
      body.innerHTML = d.messages.length ? d.messages.map(m =>
        '<div class="card mb"><p class="muted"><b>' + esc(m.name || 'Anonymous') + '</b> · ' + esc(m.email || 'no email') + ' · ' + fmtDate(m.at) + '</p>' +
        '<p class="mt">' + esc(m.message) + '</p></div>').join('')
        : '<div class="card center"><h3>No messages yet</h3></div>';
    } else if (adminTab === 'audit') {
      const d = await api('/api/admin/audit');
      body.innerHTML = '<div class="card"><div class="table-wrap"><table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead><tbody>' +
        d.logs.map(l => '<tr><td>' + new Date(l.at).toLocaleString() + '</td><td>' + esc(l.actor) + '</td><td>' + esc(l.action) + '</td><td>' + esc(l.details) + '</td></tr>').join('') +
        '</tbody></table></div></div>';
    } else if (adminTab === 'setup') {
      body.innerHTML = '<div class="card prose" style="max-width:none"><h2 style="margin-top:0">🚀 Go-live checklist</h2>' +
        '<ul><li>✅ Register first — that account is admin (you).</li>' +
        '<li>✈️ Settings tab: add your Telegram link so users can buy Premium codes.</li>' +
        '<li>🎟️ Premium Codes tab: generate codes (e.g. 30 days) and sell them via Telegram.</li>' +
        '<li>🗄️ Hosting: set DATABASE_URL (free Neon Postgres) so accounts survive restarts. See README.md in the code package.</li>' +
        '<li>📹 Video reliability: add TURN_URL / TURN_USERNAME / TURN_CREDENTIAL env vars (free tier at Metered.ca) — STUN alone fails on some networks.</li>' +
        '<li>🎞️ GIFs: add a free TENOR_API_KEY env var.</li>' +
        '<li>📧 Email verification/reset emails need an SMTP service; until then users reset with their recovery code.</li>' +
        '<li>⚖️ Before public launch: check your country\'s age-assurance and privacy laws for 18+ chat platforms.</li></ul></div>';
    }
    $$('[data-goto]', body).forEach(b => b.addEventListener('click', () => { adminTab = b.dataset.goto; render(); }));
  } catch (err) {
    body.innerHTML = '<div class="error-box">' + esc(err.message) + '</div>';
  }
  function userRow(u) {
    return '<tr><td><b>' + esc(u.username) + '</b><br><span class="muted">' + esc(u.displayName) + '</span></td>' +
      '<td>' + esc(u.email) + '</td><td>' + esc(u.country || '—') + '</td><td>' + esc(u.role) + '</td>' +
      '<td><span class="pill ' + (u.status === 'active' ? 'pill-green' : 'pill-red') + '">' + esc(u.status) + '</span></td>' +
      '<td>' + (u.vip ? '<span class="pill pill-gold">Premium · ' + fmtDate(u.vipUntil) + '</span>' : '—') + '</td>' +
      '<td>' + esc(u.lastIp || '—') + '<br><span class="muted">' + (u.deviceCount || 0) + ' device(s) · ' + (u.flags24h || 0) + ' flag(s)/24h</span></td>' +
      '<td>' + fmtDate(u.createdAt) + '</td>' +
      '<td style="white-space:nowrap">' +
      (u.status === 'active'
        ? '<button class="btn btn-ghost btn-sm" data-user-act="suspended" data-id="' + u.id + '">Suspend</button> <button class="btn btn-danger btn-sm" data-user-act="banned" data-id="' + u.id + '">Ban</button>'
        : '<button class="btn btn-ghost btn-sm" data-user-act="active" data-id="' + u.id + '">Reactivate</button>') +
      ' <button class="btn btn-ghost btn-sm" data-user-premium="' + u.id + '">+30d Premium</button>' +
      (u.role === 'admin' ? '' : ' <button class="btn btn-ghost btn-sm" data-user-admin="' + u.id + '">Make admin</button>') +
      '</td></tr>';
  }
  function bindUserActions() {
    $$('[data-user-act]').forEach(b => b.addEventListener('click', async () => {
      await api('/api/admin/users/' + b.dataset.id, { method: 'PATCH', body: JSON.stringify({ status: b.dataset.userAct }) });
      render();
    }));
    $$('[data-user-premium]').forEach(b => b.addEventListener('click', async () => {
      await api('/api/admin/users/' + b.dataset.userPremium, { method: 'PATCH', body: JSON.stringify({ grantPremiumDays: 30 }) });
      toast('👑 Premium granted for 30 days'); render();
    }));
    $$('[data-user-admin]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Make this user an admin? They get full control.')) return;
      await api('/api/admin/users/' + b.dataset.userAdmin, { method: 'PATCH', body: JSON.stringify({ role: 'admin' }) });
      render();
    }));
  }
}

/* ---------------- router ---------------- */
function render() {
  const r = route();
  renderChrome(r);
  const app = $('#app');
  pickerOpen = null;
  const protectedRoutes = ['dashboard', 'chat', 'video', 'profile', 'settings', 'admin', 'complete-profile'];
  if ((protectedRoutes.includes(r) || r.indexOf('inbox') === 0) && !state.user) {
    app.innerHTML = viewLogin(); bindLogin();
    toast('🔑 Please log in first.');
    return;
  }
  if (state.user && !state.user.profileComplete &&
      ['chat', 'video', 'dashboard'].includes(r) || (state.user && !state.user.profileComplete && r.indexOf('inbox') === 0)) {
    app.innerHTML = viewCompleteProfile(); bindCompleteProfile();
    toast('📝 Complete your profile to start chatting.');
    return;
  }
  if (r === 'admin' && state.user.role !== 'admin') {
    app.innerHTML = '<div class="card center" style="max-width:520px;margin:auto"><div style="font-size:54px">🛡️</div><h2>Admins only</h2><p class="muted mt">This area is for STRANGERX administrators.</p></div>';
    return;
  }
  switch (r) {
    case 'login': app.innerHTML = viewLogin(); bindLogin(); break;
    case 'register': app.innerHTML = viewRegister(); bindRegister(); break;
    case 'forgot': app.innerHTML = viewForgot(); bindForgot(); break;
    case 'dashboard': app.innerHTML = viewDashboard(); break;
    case 'chat': app.innerHTML = viewChat(); bindChat(); break;
    case 'video': app.innerHTML = viewVideo(); bindVideo(); break;
    case 'profile': app.innerHTML = viewProfile(); bindProfile(); break;
    case 'complete-profile': app.innerHTML = viewCompleteProfile(); bindCompleteProfile(); break;
    case 'premium': case 'vip': app.innerHTML = viewPremium(); bindPremium(); break;
    case 'inbox': app.innerHTML = viewInbox(); bindInbox(); break;
    default:
      if (r.indexOf('inbox/') === 0) {
        const uname = decodeURIComponent(r.slice(6));
        app.innerHTML = viewDmThread(uname); bindDmThread(uname);
      } else app.innerHTML = viewHome();
      break;
    case 'settings': app.innerHTML = viewSettings(); bindSettings(); break;
    case 'safety': app.innerHTML = viewSafety(); break;
    case 'privacy': app.innerHTML = viewPrivacy(); break;
    case 'terms': app.innerHTML = viewTerms(); break;
    case 'contact': app.innerHTML = viewContact(); bindContact(); break;
    case 'admin': app.innerHTML = viewAdmin(); bindAdmin(); break;
  }
  if (r !== 'chat' && r !== 'video' && r.indexOf('inbox/') !== 0) window.scrollTo({ top: 0 });
  refreshStats();
}
window.addEventListener('hashchange', render);

(async function init() {
  try { state.config = Object.assign({}, state.config, await api('/api/config')); } catch (e) { /* defaults */ }
  try {
    const d = await api('/api/me');
    state.user = d.user;
    connectSocket();
    loadInboxUnread();
  } catch (e) { state.user = null; }
  render();
})();
