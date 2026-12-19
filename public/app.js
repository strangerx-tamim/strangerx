'use strict';
/* AnonChatBD frontend — hash-routed SPA, Socket.IO realtime text chat. */
const $ = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Premium inline SVG line icons (Lucide-style) — no emoji-as-icon in UI chrome.
   Emojis remain only inside message content, reactions and sticker/emoji pickers. */
const ICON_PATHS = {
  chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  hash: '<line x1="4" x2="20" y1="9" y2="9"/><line x1="4" x2="20" y1="15" y2="15"/><line x1="10" x2="8" y1="3" y2="21"/><line x1="16" x2="14" y1="3" y2="21"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  userPlus: '<path d="M2 21a8 8 0 0 1 13.3-6"/><circle cx="10" cy="8" r="5"/><path d="M19 16v6"/><path d="M22 19h-6"/>',
  crown: '<path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  sliders: '<line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  sticker: '<path d="M21 11V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6"/><path d="M14 3v4a2 2 0 0 0 2 2h5"/><path d="M8 13h.01"/><path d="M16 13h.01"/><path d="M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" x2="9.01" y1="9" y2="9"/><line x1="15" x2="15.01" y1="9" y2="9"/>',
  reply: '<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  scroll: '<path d="M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2h4"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  gamepad: '<line x1="6" x2="10" y1="12" y2="12"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="15" x2="15.01" y1="13" y2="13"/><line x1="18" x2="18.01" y1="11" y2="11"/><path d="M17.32 5H6.68a4 4 0 0 0-3.98 3.59C2.35 9.1 2 14.46 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.41-1.41A2 2 0 0 1 9.83 16h4.34a2 2 0 0 1 1.41.59L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.55-.35-6.9-.7-7.41A4 4 0 0 0 17.32 5z"/>',
  film: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>',
  sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
  monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
  laugh: '<circle cx="12" cy="12" r="10"/><path d="M18 13a6 6 0 0 1-6 5 6 6 0 0 1-6-5h12Z"/><line x1="9" x2="9.01" y1="9" y2="9"/><line x1="15" x2="15.01" y1="9" y2="9"/>',
  utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  building: '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
  briefcase: '<rect width="20" height="14" x="2" y="7" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  megaphone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  eraser: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
  arrowLeft: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  skip: '<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" x2="19" y1="5" y2="19"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/>',
  scale: '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3" fill="currentColor" stroke="none"/>',
  pause: '<rect x="5" y="4" width="4.5" height="16" rx="1.2" fill="currentColor" stroke="none"/><rect x="14.5" y="4" width="4.5" height="16" rx="1.2" fill="currentColor" stroke="none"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  bot: '<rect width="18" height="12" x="3" y="8" rx="3"/><path d="M12 8V4"/><circle cx="12" cy="3" r="1"/><circle cx="8.5" cy="13" r=".5" fill="currentColor"/><circle cx="15.5" cy="13" r=".5" fill="currentColor"/><path d="M9.5 16.5h5"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
};
const icon = (name, cls) => '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON_PATHS[name] || ICON_PATHS.chat) + '</svg>';
const CHANNEL_ICONS = { general:'chat', gaming:'gamepad', movies:'film', anime:'sparkles', sports:'trophy', music:'music', study:'book', tech:'monitor', memes:'laugh', food:'utensils', travel:'plane', dhaka:'building', jobs:'briefcase', help:'help' };
const channelIcon = slug => icon(CHANNEL_ICONS[slug] || 'hash', 'ic-lg');
/* Hint under the connected/welcome system line: how to reply + react. */
const gestureHintHtml = () => '<br><span class="muted">' + icon('bulb') + ' Tip: Message slide kore reply dao · Double tap ba press kore dhore rakhle emoji reaction</span>';
/* One clean gear button in chat headers; Report/Block/settings live in its menu. */
function overflowHtml(id, items) {
  return '<span class="overflow-wrap"><button class="icon-btn" id="' + id + '-btn" title="Menu" aria-haspopup="true">' + icon('gear') + '</button>' +
    '<span class="overflow-menu hidden" id="' + id + '-menu">' +
    items.map(i => '<button data-menu-act="' + i.act + '"' + (i.danger ? ' class="danger"' : '') + '>' + icon(i.icon) + esc(i.label) + '</button>').join('') +
    '</span></span>';
}
function bindOverflow(id, handlers) {
  const btn = document.getElementById(id + '-btn'), menu = document.getElementById(id + '-menu');
  if (!btn || !menu) return;
  btn.addEventListener('click', e => { e.stopPropagation(); menu.classList.toggle('hidden'); });
  document.addEventListener('click', e => { if (!menu.contains(e.target)) menu.classList.add('hidden'); });
  $$('[data-menu-act]', menu).forEach(b => b.addEventListener('click', () => {
    menu.classList.add('hidden');
    if (handlers[b.dataset.menuAct]) handlers[b.dataset.menuAct]();
  }));
}

/* Reply quotes + reactions, shared by random chat / channels / friends DM. */
const REACTION_EMOJIS = ['❤️', '😂', '😮', '😢', '👍', '🔥'];
function quoteHtml(q) {
  if (!q) return '';
  return '<div class="quote"><b>' + esc(q.alias || 'Stranger') + '</b><span>' + esc(q.text || '') + '</span></div>';
}
function reactionsHtml(r) {
  const counts = (r && r.counts) || {};
  const keys = REACTION_EMOJIS.filter(e => counts[e]);
  if (!keys.length) return '';
  return '<span class="reactions">' + keys.map(e =>
    '<span class="reaction-pill' + (r.mine === e ? ' mine' : '') + '">' + e +
    (counts[e] > 1 ? ' ' + counts[e] : '') + '</span>').join('') + '</span>';
}
function msgActionsHtml() {
  return '<span class="msg-actions"><button data-act="reply" title="Reply">' + icon('reply') + '</button>' +
    '<button data-act="react" title="React">' + icon('smile') + '</button></span>';
}
function snippetOf(msg) {
  if (msg.type === 'voice') return '🎤 Voice message';
  if (msg.type === 'image') return 'Photo';
  if (msg.type === 'gif') return 'GIF';
  if (msg.type === 'sticker') return 'Sticker';
  return String(msg.body || '').slice(0, 140);
}
/* Messenger-style gestures: swipe to reply (right on theirs, left on own), long-press or double-tap for reactions. */
const SWIPE_THRESHOLD = 60, LONG_PRESS_MS = 450, DOUBLE_TAP_MS = 350;
function buzz() { try { if (navigator.vibrate) navigator.vibrate(10); } catch (e) { /* no haptics */ } }
function closeReactPop() { const p = document.getElementById('react-pop'); if (p) p.remove(); }
function reactPop(msg, onReact, anchorEl, ctx) {
  closeReactPop();
  const mine = msg.reactions && msg.reactions.mine;
  const pop = document.createElement('div');
  pop.id = 'react-pop';
  pop.innerHTML = '<div class="react-pop-back"></div><div class="react-pop-bar">' +
    '<div class="react-pop-emojis">' + REACTION_EMOJIS.map(e =>
      '<button data-react="' + e + '" class="' + (mine === e ? 'mine' : '') + '" title="React ' + e + '">' + e + '</button>').join('') + '</div>' +
    '<div class="react-pop-actions"><button data-pop-act="reply">' + icon('reply') + ' Reply</button>' +
    (ctx && ctx.onReport ? '<button data-pop-act="report" class="danger">' + icon('flag') + ' Report</button>' : '') +
    '</div></div>';
  document.body.appendChild(pop);
  const bar = pop.querySelector('.react-pop-bar');
  const r = anchorEl ? anchorEl.getBoundingClientRect() : { left: innerWidth / 2 - 150, top: innerHeight / 2, bottom: innerHeight / 2, width: 300 };
  const bw = Math.min(320, innerWidth - 24);
  bar.style.width = bw + 'px';
  bar.style.left = Math.max(12, Math.min(r.left + r.width / 2 - bw / 2, innerWidth - bw - 12)) + 'px';
  const bh = bar.offsetHeight || 118;
  bar.style.top = (r.top - bh - 12 >= 10 ? r.top - bh - 12 : Math.min(r.bottom + 12, innerHeight - bh - 12)) + 'px';
  pop.querySelector('.react-pop-back').addEventListener('pointerdown', closeReactPop);
  $$('[data-react]', pop).forEach(b => b.addEventListener('click', () => {
    onReact(b.dataset.react === mine ? '' : b.dataset.react);
    closeReactPop();
  }));
  $$('[data-pop-act]', pop).forEach(b => b.addEventListener('click', () => {
    closeReactPop();
    if (b.dataset.popAct === 'reply' && ctx) ctx.onReply();
    if (b.dataset.popAct === 'report' && ctx && ctx.onReport) ctx.onReport();
  }));
}
function reactSheet(msg, onReact) { reactPop(msg, onReact, null, null); }
function bindMsgActions(el, msg, ctx) {
  if (!el || el.dataset.actionsBound) return;
  el.dataset.actionsBound = '1';
  const slide = el.querySelector('.channel-msg-main') || el;
  $$('[data-act]', el).forEach(b => b.addEventListener('click', e => {
    e.stopPropagation();
    if (b.dataset.act === 'reply') ctx.onReply();
    else reactPop(msg, ctx.onReact, slide, ctx);
  }));
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('dragstart', e => e.preventDefault());
  let startX = 0, startY = 0, dx = 0, mode = '', pressTimer = null, suppressClick = false, fired = false;
  let downAt = 0, lastTapAt = 0, lastTapX = 0, lastTapY = 0;
  const dir = ctx.mine ? -1 : 1; /* own bubbles swipe left, partner bubbles swipe right */
  const iconEl = document.createElement('span');
  iconEl.className = 'swipe-reply-icon' + (ctx.mine ? ' swipe-left' : '');
  iconEl.innerHTML = icon('reply');
  slide.appendChild(iconEl);
  function reset(animate) {
    clearTimeout(pressTimer); pressTimer = null;
    slide.style.transition = animate ? 'transform .22s cubic-bezier(.2,.9,.3,1.2)' : '';
    slide.style.transform = '';
    iconEl.style.opacity = '0'; iconEl.style.transform = 'translateY(-50%) scale(.5)';
    mode = ''; dx = 0; fired = false;
  }
  el.addEventListener('pointerdown', e => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest('button, a, input, textarea, select')) return;
    startX = e.clientX; startY = e.clientY; dx = 0; mode = 'pending'; fired = false; downAt = Date.now();
    slide.style.transition = 'none';
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      if (mode !== 'pending') return;
      mode = 'longpress'; suppressClick = true; buzz();
      slide.classList.add('msg-pressed');
      setTimeout(() => slide.classList.remove('msg-pressed'), 180);
      reactPop(msg, ctx.onReact, slide, ctx);
    }, LONG_PRESS_MS);
  });
  el.addEventListener('pointermove', e => {
    if (!mode || mode === 'longpress' || mode === 'scroll') return;
    const mx = e.clientX - startX, my = e.clientY - startY;
    if (mode === 'pending') {
      if (Math.abs(my) > 12 && Math.abs(my) >= Math.abs(mx)) { mode = 'scroll'; clearTimeout(pressTimer); return; }
      if (mx * dir > 12 && mx * dir > Math.abs(my) * 1.4) { mode = 'swipe'; clearTimeout(pressTimer); }
      else { if (Math.hypot(mx, my) > 12) clearTimeout(pressTimer); return; }
    }
    if (mode === 'swipe') {
      dx = Math.max(0, mx * dir);
      const shift = dx <= SWIPE_THRESHOLD ? dx : SWIPE_THRESHOLD + (dx - SWIPE_THRESHOLD) * 0.3;
      slide.style.transform = 'translateX(' + (dir * Math.min(shift, 88)) + 'px)';
      const p = Math.min(dx / SWIPE_THRESHOLD, 1);
      iconEl.style.opacity = String(p);
      iconEl.style.transform = 'translateY(-50%) scale(' + (0.5 + p * 0.6) + ')';
      iconEl.classList.toggle('ready', dx >= SWIPE_THRESHOLD);
      if (dx >= SWIPE_THRESHOLD && !fired) { fired = true; buzz(); }
      if (dx < SWIPE_THRESHOLD) fired = false;
      e.preventDefault();
    }
  });
  function endGesture(e) {
    if (mode === 'swipe') {
      suppressClick = true;
      const go = dx >= SWIPE_THRESHOLD;
      reset(true);
      if (go) ctx.onReply();
      return;
    }
    const wasPending = mode === 'pending';
    reset(false);
    /* Double-tap / double-click -> reaction bar. A tap is short + nearly still;
       swipe, scroll and long-press never reach here as 'pending'. */
    if (!wasPending || !e || e.clientX === undefined) return;
    if (Date.now() - downAt > 350 || Math.hypot(e.clientX - startX, e.clientY - startY) > 12) { lastTapAt = 0; return; }
    const now = Date.now();
    if (now - lastTapAt <= DOUBLE_TAP_MS && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) <= 40) {
      lastTapAt = 0; suppressClick = true; buzz();
      slide.classList.add('msg-pressed');
      setTimeout(() => slide.classList.remove('msg-pressed'), 180);
      reactPop(msg, ctx.onReact, slide, ctx);
    } else { lastTapAt = now; lastTapX = e.clientX; lastTapY = e.clientY; }
  }
  el.addEventListener('pointerup', endGesture);
  el.addEventListener('pointercancel', () => reset(true));
  el.addEventListener('click', e => {
    if (suppressClick) { suppressClick = false; e.stopPropagation(); e.preventDefault(); }
  }, true);
}
function renderReplyBar(slotId, reply, onCancel) {
  const slot = document.getElementById(slotId);
  if (!slot) return;
  slot.innerHTML = reply
    ? '<div class="reply-bar"><div class="quote"><b>' + icon('reply') + ' ' + esc(reply.alias) + '</b><span>' + esc(reply.text) + '</span></div>' +
      '<button class="icon-btn" id="' + slotId + '-cancel" title="Cancel reply">' + icon('x') + '</button></div>'
    : '';
  const c = document.getElementById(slotId + '-cancel');
  if (c) c.addEventListener('click', onCancel);
}
function updateReactionsEl(el, msg) {
  if (!el) return;
  let r = el.querySelector(':scope > .reactions, :scope .channel-msg-main > .reactions');
  const html = reactionsHtml(msg.reactions);
  if (!html) { if (r) r.remove(); return; }
  if (r) { const t = document.createElement('template'); t.innerHTML = html; r.replaceWith(t.content.firstChild); return; }
  const host = el.querySelector('.channel-msg-main') || el;
  host.insertAdjacentHTML('beforeend', html);
}

/* ---------------- voice messages (Messenger-style) ----------------
   Hold mic to record, release to send, slide left to cancel, slide up to
   lock (then tap send). Playback bubble: gradient play button, waveform,
   progress fill, 1x/1.5x/2x speed. One voice plays at a time. */
const VOICE_MAX_SEC = 60;
const fmtDur = sec => { sec = Math.max(0, Math.round(sec || 0)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
function voiceBars(seed) {
  let h = 2166136261;
  const str = String(seed || 'voice');
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  let out = '';
  for (let i = 0; i < 26; i++) {
    h = Math.imul(h ^ (h >>> 13), 16777619);
    const v = 18 + (Math.abs(h) % 78);
    out += '<span style="height:' + v + '%"></span>';
  }
  return out;
}
function voiceHtml(msg) {
  return '<span class="voice-msg"><button class="voice-play" data-voice-play title="Play voice message" aria-label="Play voice message">' + icon('play') + '</button>' +
    '<span class="voice-wave">' + voiceBars(msg.id) + '</span>' +
    '<span class="voice-dur">' + fmtDur(msg.duration) + '</span>' +
    '<button class="voice-speed" data-voice-speed title="Playback speed">1x</button></span>';
}
let currentVoice = null;
function stopCurrentVoice() {
  if (!currentVoice) return;
  const c = currentVoice; currentVoice = null;
  try { c.audio.pause(); } catch (e) { /* already stopped */ }
  if (c.btn && c.btn.isConnected) c.btn.innerHTML = icon('play');
  if (c.wave) $$('span', c.wave).forEach(b => b.classList.remove('played'));
  if (c.durEl) c.durEl.textContent = fmtDur(c.duration);
}
function bindVoice(el, msg) {
  if (!el || msg.type !== 'voice' || el.dataset.voiceBound) return;
  const btn = el.querySelector('[data-voice-play]');
  if (!btn) return;
  el.dataset.voiceBound = '1';
  const wave = el.querySelector('.voice-wave');
  const durEl = el.querySelector('.voice-dur');
  const speedBtn = el.querySelector('[data-voice-speed]');
  let speed = 1;
  if (speedBtn) speedBtn.addEventListener('click', e => {
    e.stopPropagation();
    speed = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    speedBtn.textContent = speed + 'x';
    if (currentVoice && currentVoice.btn === btn) currentVoice.audio.playbackRate = speed;
  });
  btn.addEventListener('click', e => {
    e.stopPropagation();
    if (currentVoice && currentVoice.btn === btn) {
      if (currentVoice.audio.paused) { currentVoice.audio.play().catch(() => {}); btn.innerHTML = icon('pause'); }
      else { currentVoice.audio.pause(); btn.innerHTML = icon('play'); }
      return;
    }
    stopCurrentVoice();
    const audio = new Audio(msg.body);
    audio.playbackRate = speed;
    const entry = { audio, btn, wave, durEl, duration: msg.duration || 0 };
    currentVoice = entry;
    btn.innerHTML = icon('pause');
    audio.addEventListener('timeupdate', () => {
      const total = audio.duration && isFinite(audio.duration) ? audio.duration : (msg.duration || 0);
      if (!total) return;
      const ratio = Math.min(1, audio.currentTime / total);
      if (wave) $$('span', wave).forEach((b, i, all) => b.classList.toggle('played', i / all.length <= ratio));
      if (durEl) durEl.textContent = fmtDur(audio.currentTime) + ' / ' + fmtDur(total);
    });
    audio.addEventListener('ended', () => { if (currentVoice === entry) stopCurrentVoice(); });
    audio.addEventListener('error', () => { toast('Could not play that voice message.'); if (currentVoice === entry) stopCurrentVoice(); });
    audio.play().catch(() => { toast('Tap play again to listen.'); btn.innerHTML = icon('play'); });
  });
}
function pickVoiceMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/aac'];
  for (const t of types) { try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (e) { /* try next */ } }
  return '';
}
function attachVoiceRecorder(btn, onSend) {
  if (!btn || btn.dataset.voiceBound) return;
  btn.dataset.voiceBound = '1';
  let rec=null,stream=null,chunks=[],startedAt=0,downAt=0,timer=null,ui=null,locked=false,cancelArmed=false,
      releasedEarly=false,startX=0,startY=0,actx=null,analyser=null,waveTimer=null,finishing=false,starting=false,pickedMime='';
  function cleanupUi(){
    clearInterval(timer); clearInterval(waveTimer);
    window.removeEventListener('pointermove',onMove,true);
    window.removeEventListener('pointerup',onUp,true);
    window.removeEventListener('pointercancel',onCancel,true);
    if(ui){ui.remove();ui=null;}
    btn.classList.remove('recording');
    if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}
    if(actx){actx.close().catch(()=>{});actx=null;analyser=null;}
    rec=null;locked=false;cancelArmed=false;finishing=false;starting=false;
  }
  function showUi(){
    ui=document.createElement('div'); ui.className='voice-rec';
    ui.innerHTML='<span class="voice-rec-dot"></span><span class="voice-rec-time">0:00</span>'+
      '<span class="voice-rec-wave">'+'<span></span>'.repeat(14)+'</span>'+
      '<span class="voice-rec-hint">Release to send · slide left cancel · up lock</span>'+
      '<button type="button" class="voice-rec-cancel hidden" title="Cancel recording">'+icon('trash')+'</button>'+
      '<button type="button" class="voice-rec-send hidden" title="Send voice message">'+icon('send')+'</button>';
    document.body.appendChild(ui);
    ui.querySelector('.voice-rec-cancel').addEventListener('click',e=>{e.preventDefault();finish(false);});
    ui.querySelector('.voice-rec-send').addEventListener('click',e=>{e.preventDefault();finish(true);});
  }
  function setLocked(){
    if(locked||!ui)return; locked=true; buzz(); ui.classList.add('locked');
    ui.querySelector('.voice-rec-hint').textContent='Recording — tap send';
    ui.querySelector('.voice-rec-cancel').classList.remove('hidden');
    ui.querySelector('.voice-rec-send').classList.remove('hidden');
  }
  function deliver(blob,duration){
    if(!blob||!blob.size){toast('Voice recording was empty — try again.');return;}
    if(duration<0.4){toast('Hold or tap the mic and speak a little longer.');return;}
    if(blob.size>1500000){toast('Voice message too large.');return;}
    const reader=new FileReader();
    reader.onerror=()=>toast('Could not read the voice recording — try again.');
    reader.onload=()=>{
      let body=String(reader.result||'');
      /* iOS Safari sometimes gives empty/octet mime — normalize to a whitelisted audio mime */
      const mime=(pickedMime||'audio/mp4').split(';')[0];
      if(!/^data:audio\/(webm|ogg|mp4|x-m4a|mpeg|aac|wav|3gpp)/.test(body))
        body=body.replace(/^data:[^;,]*(;base64,)/,'data:'+mime+'$1');
      try{ const r=onSend({body,duration:Math.min(Math.max(duration,0.4),VOICE_MAX_SEC)});
        if(r&&r.catch)r.catch(e=>toast('Voice send failed: '+(e.message||e)));
      }catch(e){toast('Voice send failed: '+(e.message||e));}
    };
    reader.readAsDataURL(blob);
  }
  function finish(send){
    if(finishing)return;
    if(!rec){cleanupUi();return;}
    finishing=true;
    const duration=(Date.now()-startedAt)/1000, r=rec; let done=false;
    const complete=()=>{ if(done)return; done=true;
      const blob=new Blob(chunks,{type:r.mimeType||pickedMime||'audio/mp4'});
      cleanupUi(); if(send)deliver(blob,duration); };
    r.onstop=complete;
    try{ if(r.state!=='inactive')r.stop(); else complete(); }catch(e){ complete(); }
    setTimeout(complete,1800); /* iOS onstop can hang — send what we have */
  }
  async function start(){
    if(rec||starting)return; starting=true;
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||typeof MediaRecorder==='undefined'){
      starting=false; toast('Voice recording is not supported in this browser.'); return; }
    try{ stream=await navigator.mediaDevices.getUserMedia({audio:true}); }
    catch(e){ starting=false; toast('Microphone permission denied — allow mic access to send voice messages.'); return; }
    chunks=[]; pickedMime=pickVoiceMime();
    try{ rec=new MediaRecorder(stream,pickedMime?{mimeType:pickedMime}:undefined); }
    catch(e){ try{rec=new MediaRecorder(stream);}catch(e2){starting=false;cleanupUi();toast('Voice recorder could not start: '+e2.message);return;} }
    rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};
    rec.onerror=e=>{toast('Recording error — try again.');cleanupUi();};
    startedAt=Date.now(); starting=false;
    try{rec.start();}catch(e){try{rec.start(250);}catch(e2){cleanupUi();toast('Voice recorder could not start.');return;}}
    btn.classList.add('recording'); showUi(); buzz();
    window.addEventListener('pointermove',onMove,true);
    window.addEventListener('pointerup',onUp,true);
    window.addEventListener('pointercancel',onCancel,true);
    /* Waveform is decoration only — never let it break/lag recording. 10fps. */
    try{ actx=new (window.AudioContext||window.webkitAudioContext)();
      analyser=actx.createAnalyser(); analyser.fftSize=64;
      actx.createMediaStreamSource(stream).connect(analyser);
    }catch(e){analyser=null;}
    const bars=ui?$$('.voice-rec-wave span',ui):[], data=new Uint8Array(32);
    waveTimer=setInterval(()=>{ if(!ui||document.hidden)return;
      if(analyser)analyser.getByteFrequencyData(data);
      bars.forEach((b,i)=>{const v=analyser?data[i%data.length]/255:0.3+Math.random()*0.4;
        b.style.transform='scaleY('+Math.max(.15,Math.min(1,v*1.3))+')';});
    },100);
    timer=setInterval(()=>{ const sec=(Date.now()-startedAt)/1000;
      const t=ui&&ui.querySelector('.voice-rec-time'); if(t)t.textContent=fmtDur(sec);
      if(sec>=VOICE_MAX_SEC)finish(true); },250);
    if(releasedEarly)setLocked(); /* tap or permission prompt — stay open with Send button */
  }
  function onMove(e){
    if(!rec||locked)return;
    const dx=e.clientX-startX, dy=e.clientY-startY;
    if(dy<-60){setLocked();return;}
    cancelArmed=dx<-60;
    if(ui){ui.classList.toggle('cancel-armed',cancelArmed);
      ui.querySelector('.voice-rec-hint').textContent=cancelArmed?'Release to cancel':'Release to send · slide left cancel · up lock';}
  }
  function onUp(){
    if(locked)return;
    if(!rec){releasedEarly=true;return;}
    /* Quick tap = tap-to-record: lock open with visible Send/Cancel (reliable on iOS).
       Hold then release = send. */
    if(Date.now()-downAt<350 && !cancelArmed){setLocked();return;}
    finish(!cancelArmed);
  }
  function onCancel(){ if(!locked)finish(false); }
  btn.addEventListener('pointerdown',e=>{
    e.preventDefault();
    if(locked){finish(true);return;} /* tap mic again while locked = send */
    if(rec||starting)return;
    startX=e.clientX;startY=e.clientY;downAt=Date.now();cancelArmed=false;releasedEarly=false;
    start();
  });
  btn.addEventListener('contextmenu',e=>e.preventDefault());
}
/* Auto-grow composer textareas (all chats), capped; text stays visible. */
function autoGrow(el){
  if(!el||el.dataset.growBound)return; el.dataset.growBound='1';
  const fit=()=>{el.style.height='auto';el.style.height=Math.min(el.scrollHeight,110)+'px';};
  el.addEventListener('input',fit); fit();
}

const state = {
  user: null, config: { telegramUrl: '', announcement: '', freeDailyConnections: 0, vipDailyConnections: 0 },
  socket: null,
  online: null,
  chat: { status: 'idle', partner: null, partnerOnline: false, roomId: null, msgs: [], typing: false, prefs: null, reply: null },
  inbox: { conversations: [], unread: 0, threadUser: null, threadOnline: false, messages: [], canSend: false, blocked: false, typing: false, reply: null },
  channels: { list: [], current: null, info: null, alias: '', messages: [], presence: 0, typingAlias: '', reply: null },
  bot: { msgs: [], typing: false, reply: null, started: false, name: '', auto: false },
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
    ctx.fillStyle = '#069'; ctx.fillText('AnonChatBD-🛡️', 12, 12);
    ctx.fillStyle = 'rgba(102,204,0,.7)'; ctx.fillText('AnonChatBD-🛡️', 14, 14);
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
    '<div class="crown">' + icon('crown') + '</div><h2>Unlock the Full Stranger Experience</h2>' +
    (message ? '<p><strong style="color:#fbbf24">' + esc(message) + '</strong></p>' : '') +
    '<p>' + icon('lock') + ' Unlock this benefit with Premium — send friend requests, message specific users, get priority matchmaking, exclusive stickers, and the Premium badge. Chat stays unlimited for everyone.</p>' +
    (tg
      ? '<a class="btn btn-gold btn-block" target="_blank" rel="noopener" href="' + esc(tg) + '">' + icon('send') + ' Buy Now Premium</a>'
      : '<a class="btn btn-gold btn-block" href="#/premium" onclick="closeModal()">Buy Now Premium</a>') +
    '<p style="margin:18px 0 0;font-size:13.5px">' +
    (tg ? 'You will be taken to our administrator on Telegram — deal there and send your guest code (shown on the Premium page), and Premium is activated on this device.'
        : 'Contact our administrator on Telegram to buy Premium and send your guest code from the Premium page.') + '</p>' +
    '<p style="margin-top:16px"><button class="btn btn-ghost btn-sm" onclick="closeModal()">Maybe later</button></p>');
}
window.closeModal = closeModal;

function avatarHtml(p, size) {
  size = size || '';
  if (p && p.avatar) return '<img class="avatar ' + size + '" src="' + esc(p.avatar) + '" alt="">';
  const letter = esc(((p && (p.displayName || p.username)) || '?').slice(0, 1).toUpperCase());
  return '<div class="avatar-fallback ' + size + '">' + letter + '</div>';
}
const premiumBadge = p => (p && p.vip) ? '<span class="premium-badge">' + icon('crown') + ' Premium</span>' : '';
/* Real presence only — counts/dots come from live server sockets. */
const presenceDot = online => '<span class="presence-dot ' + (online ? 'on' : 'off') + '" title="' + (online ? 'Online' : 'Offline') + '"></span>';
const countryHtml = p => (p && p.country)
  ? '<span class="country-tag">' + esc(p.flag || '🌐') + ' ' + esc(p.country) + '</span>' : '';
const presenceLabel = online => '<span class="presence-label ' + (online ? 'on' : 'off') + '">' + presenceDot(online) + (online ? 'Online' : 'Offline') + '</span>';
const fmtDate = ts => ts ? new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const fmtTime = ts => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function renderChrome(route) {
  const u = state.user;
  const links =
      '<a href="#/chat" class="' + (route === 'chat' ? 'active' : '') + '">Chat</a>' +
      '<a href="#/channels" class="' + (route.indexOf('channels') === 0 ? 'active' : '') + '">Channels</a>' +
      '<a href="#/inbox" class="' + (route.indexOf('inbox') === 0 ? 'active' : '') + '">Friends' +
        (state.inbox.unread ? ' <span class="pill pill-gold">' + state.inbox.unread + '</span>' : '') + '</a>' +
      '<a href="#/premium" class="' + (route === 'premium' ? 'active' : '') + '">Premium</a>' +
      '<a href="#/safety">Safety</a>' +
      (u && u.role === 'admin' ? '<a href="#/admin" class="' + (route === 'admin' ? 'active' : '') + '">' + icon('shield') + ' Admin</a>' : '') +
      '<a href="#/settings" class="keep">' + (u ? esc(u.guestCode || u.displayName) : '' + icon('sliders') + ' Settings') + '</a>' +
      (u && u.role === 'admin' ? '<a href="#" id="nav-logout" class="keep">Log out</a>' : '');
  $('#topbar').innerHTML = '<div class="nav"><a class="logo" href="#/"><img class="logo-img" src="/logo.png?v=20261219u" alt="AnonChatBD logo" width="40" height="40"><span>AnonChatBD</span></a>' +
    '<nav class="nav-links">' + links + '</nav></div>';
  const lo = $('#nav-logout');
  if (lo) lo.addEventListener('click', async e => {
    e.preventDefault();
    try { await post('/api/logout'); } catch (err) { /* ignore */ }
    state.user = null;
    if (state.socket) { state.socket.disconnect(); state.socket = null; }
    location.hash = '#/';
    render();
  });
  const ann = $('#announcement');
  if (state.config.announcement) { ann.textContent = '' + state.config.announcement; ann.classList.remove('hidden'); }
  else ann.classList.add('hidden');
  $('#bottomnav').innerHTML =
      '<a href="#/chat" class="' + (route === 'chat' ? 'active' : '') + '"><span>' + icon('chat') + '</span>Chat</a>' +
      '<a href="#/channels" class="' + (route.indexOf('channels') === 0 ? 'active' : '') + '"><span>' + icon('hash') + '</span>Channels</a>' +
      '<a href="#/inbox" class="' + (route.indexOf('inbox') === 0 ? 'active' : '') + '"><span>' + icon('users') + '</span>Friends' +
        (state.inbox.unread ? ' (' + state.inbox.unread + ')' : '') + '</a>' +
      '<a href="#/premium" class="' + (route === 'premium' ? 'active' : '') + '"><span>' + icon('crown') + '</span>Premium</a>';
}

function connectSocket() {
  if (state.socket && state.socket.connected) return;
  if (!state.user) return;
  const socket = io({ transports: ['websocket', 'polling'], auth: { deviceId: deviceId() } });
  state.socket = socket;
  socket.on('presence', d => { state.online = d.online; });
  socket.on('partnerPresence', d => {
    state.chat.partnerOnline = !!d.online;
    const el = $('#partner-presence'); if (el) el.innerHTML = presenceLabel(state.chat.partnerOnline);
  });
  socket.on('friendPresence', d => {
    if (route() === 'inbox/' + d.username) {
      state.inbox.threadOnline = !!d.online;
      const el = $('#dm-presence'); if (el) el.innerHTML = dmPresenceHtml();
    }
    $$('[data-friend-presence]').forEach(el => {
      if (el.dataset.friendPresence === d.username) el.innerHTML = presenceLabel(!!d.online);
    });
  });
  socket.on('channelMemberPresence', d => {
    if (state.channels.current !== d.channel) return;
    state.channels.messages.forEach(m => { if (m.alias === d.alias) m.online = !!d.online; });
    $$('[data-alias-dot]').forEach(el => {
      if (el.dataset.aliasDot === d.alias) el.innerHTML = presenceDot(!!d.online);
    });
  });
  socket.on('searching', () => { state.chat.status = 'searching'; if (isChatRoute()) render(); });
  socket.on('searchCancelled', () => { state.chat.status = 'idle'; if (isChatRoute()) render(); });
  socket.on('matched', d => {
    state.chat.status = 'matched'; state.chat.partner = d.partner; state.chat.partnerOnline = true; state.chat.roomId = d.roomId;
    state.chat.msgs = []; state.chat.typing = false; state.chat.reply = null;
    if (state.user && d.usage) state.user.usage = Object.assign({}, state.user.usage, { connections: d.usage.connections });
    toast('Connected with ' + d.partner.displayName + '!');
    beep();
    if (isChatRoute()) render();
    else if (route() === 'bot') render(); /* shows "real stranger found — switch" banner */
  });
  socket.on('partnerLeft', d => {
    state.chat.status = 'left'; state.chat.typing = false; state.chat.partnerOnline = false;
    toast(d.reason || 'Stranger disconnected.');
    if (isChatRoute()) render();
  });
  socket.on('message', msg => {
    state.chat.msgs.push(Object.assign({}, msg, { mine: false }));
    beep();
    if (ui.notifications && document.hidden && Notification.permission === 'granted')
      new Notification('AnonChatBD', { body: 'New message from your stranger' });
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
    if (m) { m.reactions = d.reactions; updateReactionsEl(document.querySelector('[data-mid="' + d.id + '"]'), m); }
  });
  socket.on('botMessage', msg => {
    state.bot.msgs.push(Object.assign({}, msg, { mine: false }));
    beep(); appendBotMessage(msg, false);
  });
  socket.on('botTyping', d => { state.bot.typing = !!d.typing; renderBotTyping(); });
  socket.on('botDelivered', d => {
    const m = state.bot.msgs.find(x => x.id === d.id);
    if (m) { m.status = 'Delivered'; updateBotMsgMeta(d.id); }
  });
  socket.on('botReaction', d => {
    const m = state.bot.msgs.find(x => x.id === d.id);
    if (m) { m.reactions = d.reactions; updateReactionsEl(document.querySelector('[data-bmid="' + d.id + '"]'), m); }
  });
  socket.on('channelReaction', d => {
    if (state.channels.current !== d.channel) return;
    const m = state.channels.messages.find(x => x.id === d.id);
    if (m) { m.reactions = d.reactions; updateReactionsEl(document.querySelector('[data-cmid="' + d.id + '"]'), m); }
  });
  socket.on('dmReaction', d => {
    const m = state.inbox.messages.find(x => x.id === d.id);
    if (m) { m.reactions = d.reactions; updateReactionsEl(document.querySelector('[data-dmid="' + d.id + '"]'), m); }
  });
  socket.on('limitReached', d => {
    state.chat.status = 'idle';
    premiumModal(d.message || 'You have reached your daily chat limit.');
    if (isChatRoute()) render();
  });
  socket.on('premiumRequired', d => premiumModal((d && d.message) || 'That is a Premium-only feature.'));
  socket.on('friendRequestSent', () => toast('Friend request sent — if they accept, you can chat again in Friends.'));
  socket.on('friendRequestReceived', d => {
    showModal('<div class="crown">' + icon('users') + '</div><h2>Friend request</h2><p><b>' + esc(d.alias || 'Stranger') +
      '</b> wants to stay in touch. If you accept, you both appear in each other\'s Friends inbox.</p>' +
      '<button class="btn btn-primary btn-block" id="friend-accept">' + icon('check') + ' Accept</button>' +
      '<p class="mt"><button class="btn btn-ghost btn-sm" id="friend-decline">No thanks</button></p>');
    $('#friend-accept').addEventListener('click', () => { socket.emit('friendAccept'); closeModal(); });
    $('#friend-decline').addEventListener('click', () => { socket.emit('friendDecline'); closeModal(); });
  });
  socket.on('friendAdded', d => toast('Friends! Find them anytime in the Friends inbox.'));
  socket.on('chatError', d => toast('' + d.message));
  socket.on('reported', () => toast('Report sent. Our team will review it. Thank you.'));
  socket.on('blocked', () => { state.chat.status = 'left'; state.chat.partnerOnline = false; toast('Stranger blocked. You will not be matched again.'); if (isChatRoute()) render(); });
  socket.on('requeue', d => { findStranger(d.prefs); });
  socket.on('channelJoined', d => {
    if (state.channels.current !== d.channel.slug) return;
    state.channels.info = d.channel; state.channels.alias = d.alias;
    state.channels.messages = d.messages || []; state.channels.presence = d.channel.presence || 0;
    if (route() === 'channels/' + d.channel.slug) render();
  });
  socket.on('channelMessage', msg => {
    if (state.channels.current !== msg.channel) return;
    if (!state.channels.messages.some(m => m.id === msg.id)) state.channels.messages.push(msg);
    if (route() === 'channels/' + msg.channel) { appendChannelMessage(msg); if (!msg.mine) beep(); }
  });
  socket.on('channelPresence', d => {
    if (state.channels.current === d.channel) {
      state.channels.presence = d.presence;
    }
    const item = state.channels.list.find(c => c.slug === d.channel);
    if (item) item.presence = d.presence;
  });
  socket.on('channelTyping', d => {
    if (state.channels.current !== d.channel) return;
    state.channels.typingAlias = d.typing ? d.alias : '';
    renderChannelTyping();
  });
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
      toast('New friend message');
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
    toast(d.vip ? '' + icon('crown') + ' Premium activated on this device!' : 'Premium has ended — chat stays unlimited and free.');
    render();
  });
  socket.on('forceLogout', d => { toast(d.reason); state.user = null; location.hash = '#/'; render(); });
  socket.on('connect_error', err => {
    if (err.message === 'unauthorized') { state.user = null; }
  });
}
function isChatRoute() { return route() === 'chat'; }
function route() {
  const h = location.hash.replace(/^#\/?/, '').split('?')[0];
  return h || 'chat'; /* chat setup is the first screen on open */
}
function findStranger(prefs) {
  state.bot.autoOptOut = false;
  connectSocket();
  state.chat.prefs = prefs || state.chat.prefs || {};
  state.chat.status = 'searching';
  state.chat.msgs = [];
  state.socket.emit('findStranger', Object.assign({}, state.chat.prefs));
  render();
}

/* ---------------- views: home / auth / dashboard ---------------- */
function footerHtml() {
  return '<footer class="site"><div><a href="#/terms">Terms of Service</a><a href="#/privacy">Privacy Policy</a>' +
    '<a href="#/safety">Safety Center</a><a href="#/contact">Contact</a></div>' +
    '<p style="margin-top:14px">© ' + new Date().getFullYear() + ' AnonChatBD · No signup. Just talk. · 18+ only · <a href="#/admin-login">Admin</a></p></footer>';
}
/* Guest identity: random token + prefs in localStorage. Premium, bans and
   friends persist on this browser; clearing browser data = a new guest. */
function guestStore() { try { return JSON.parse(localStorage.getItem('sx_guest') || '{}'); } catch (e) { return {}; } }
function saveGuestStore(g) { localStorage.setItem('sx_guest', JSON.stringify(g)); }
async function ensureGuest(extra) {
  const g = Object.assign({}, guestStore(), extra || {});
  const d = await post('/api/guest/start', {
    guestToken: g.token || '', deviceId: deviceId(), confirm18: true,
    country: g.country || 'Bangladesh',
  });
  g.token = d.guestToken; g.confirm18 = true;
  delete g.gender; delete g.lookingFor; g.country = d.user.country;
  if (extra && extra.countryScope) g.countryScope = extra.countryScope;
  saveGuestStore(g);
  state.user = d.user;
  connectSocket(); loadInboxUnread();
  return d.user;
}
function guestFormHtml() {
  const g = guestStore();
  const u = state.user;
  const scope = g.countryScope || 'bd';
  return '<div class="card form-card wide setup-card"><div id="form-msg"></div>' + 
    '<div class="row2"><label class="field">Match with<select id="guest-scope">' +
    '<option value="bd"' + (scope === 'bd' ? ' selected' : '') + '>🇧🇩 Only Bangladesh</option>' +
    '<option value="world"' + (scope === 'world' ? ' selected' : '') + '>' + icon('globe') + ' Worldwide</option></select></label>' +
    '<label class="field">My country<select id="guest-country">' + options(COUNTRIES, (u && u.country) || g.country || 'Bangladesh') + '</select></label></div>' +
    '<label class="check"><input type="checkbox" id="guest-18"' + (g.confirm18 ? ' checked' : '') +
    '><span>I confirm I am 18 years or older and I accept the <a href="#/terms" style="color:var(--blue)">Terms</a> and <a href="#/privacy" style="color:var(--blue)">Privacy Policy</a>.</span></label>' +
    '<div class="center" style="margin-top:6px">' +
    '<button id="start-text" class="btn btn-primary btn-block" style="font-size:16.5px;padding:16px">' + icon('chat') + ' Start chatting</button>' +
    '<button id="start-bot" class="btn btn-ghost btn-block bot-entry" style="margin-top:10px">' + icon('bot') + ' Chat with AI Bot</button></div>' +
    '<p class="center muted setup-note">Hidden codename · Random anime avatar · Unlimited</p></div>';
}
function readGuestForm() {
  if (!($('#guest-18') && $('#guest-18').checked)) {
    $('#form-msg').innerHTML = '<div class="error-box">Please confirm you are 18 or older.</div>'; return null;
  }
  return { country: $('#guest-country').value, countryScope: $('#guest-scope').value };
}
async function startGuestChat() {
  const form = readGuestForm();
  if (!form) return;
  try {
    await ensureGuest(form);
    const prefs = { country: form.country,
      countryScope: form.countryScope, language: '', interests: [] };
    localStorage.setItem('sx_prefs', JSON.stringify(prefs));
    location.hash = '#/chat';
    render();
    findStranger(prefs);
  } catch (err) {
    const box = $('#form-msg');
    if (box) box.innerHTML = '<div class="error-box">' + esc(err.message) + '</div>';
    else toast('' + err.message);
  }
}
function bindHome() {
  const t = $('#start-text');
  if (t) t.addEventListener('click', () => startGuestChat());
  const b = $('#start-bot');
  if (b) b.addEventListener('click', async () => {
    const form = readGuestForm();
    if (!form) return;
    try { await ensureGuest(form); location.hash = '#/bot'; render(); }
    catch (err) { const box = $('#form-msg'); if (box) box.innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
}
async function goBot() {
  state.bot.auto = false;
  if (state.chat.status === 'searching' && state.socket) state.socket.emit('cancelSearch');
  state.chat.status = 'idle';
  try { if (!state.user) await ensureGuest({}); } catch (err) { toast('' + err.message); return; }
  location.hash = '#/bot'; render();
}
function viewHome() {
  return '<section class="hero"><img class="hero-logo" src="/logo.png?v=20261219u" alt="AnonChatBD logo">' +
    '<h1>Talk to a stranger.<br><span class="grad">No signup. Just talk.</span></h1>' +
    '<p class="sub">Anonymous text chat, made for Bangladesh. 18+ only.</p></section>' +
    guestFormHtml() +
    '<div class="mini-features">' +
    '<a href="#/channels"><b>' + icon('hash') + ' Channels</b><span>#gaming · #anime · #movies + more</span></a>' +
    '<a href="#/inbox"><b>' + icon('users') + ' Friends</b><span>Keep chatting with people you click with</span></a>' +
    '<a href="#/safety"><b>' + icon('shield') + ' Safety</b><span>Report & block in one tap</span></a>' +
    '</div>' + footerHtml();
}
const COUNTRIES = ['Bangladesh', 'India', 'Pakistan', 'United States', 'United Kingdom', 'Canada', 'Australia', 'Germany', 'France', 'Brazil', 'Indonesia', 'Philippines', 'Nepal', 'Sri Lanka', 'United Arab Emirates', 'Saudi Arabia', 'Malaysia', 'Singapore', 'Japan', 'South Korea', 'Other'];
const LANGUAGES = ['Bangla', 'English', 'Hindi', 'Urdu', 'Spanish', 'Arabic', 'French', 'German', 'Portuguese', 'Indonesian', 'Other'];
const INTERESTS = ['Music', 'Anime', 'Gaming', 'Movies', 'Football', 'Cricket', 'Travel', 'Tech', 'Books', 'Fitness', 'Food', 'Art', 'Photography', 'Cars', 'K-Pop', 'Comedy'];
function options(list, selected, placeholder) {
  return (placeholder ? '<option value="">' + placeholder + '</option>' : '') +
    list.map(x => '<option ' + (x === selected ? 'selected' : '') + '>' + esc(x) + '</option>').join('');
}
/* Discreet admin login + one-time admin claim (setup code from host env).
   There is no public account system. */
function viewAdminLogin() {
  return '<div class="card form-card"><h1>' + icon('shield') + ' Admin</h1><p class="muted">Administrator login only. Visitors chat as guests — no account needed.</p>' +
    '<div id="form-msg"></div><form id="admin-login-form">' +
    '<label class="field">Admin email or username<input name="identifier" required autocomplete="username"></label>' +
    '<label class="field">Password<input name="password" type="password" required autocomplete="current-password"></label>' +
    '<button class="btn btn-primary btn-block" type="submit">Admin log in</button></form>' +
    '<p class="center mt muted"><a href="#" id="show-claim" style="color:var(--blue)">First time? Claim admin with setup code</a></p>' +
    '<div id="claim-box" class="hidden"><form id="claim-form">' +
    '<label class="field">Setup code (ADMIN_SETUP_CODE from Render)<input name="setupCode" required></label>' +
    '<label class="field">Admin username<input name="username" required pattern="[A-Za-z0-9_]{3,24}"></label>' +
    '<label class="field">Admin email<input name="email" type="email" required></label>' +
    '<label class="field">Password (8+ characters)<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>' +
    '<button class="btn btn-gold btn-block" type="submit">Claim admin</button></form></div>' +
    '<p class="center mt muted"><a href="#/" style="color:var(--blue)">← Back to guest chat</a></p></div>';
}
function bindAdminLogin() {
  $('#show-claim').addEventListener('click', e => { e.preventDefault(); $('#claim-box').classList.remove('hidden'); });
  $('#admin-login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await post('/api/login', { identifier: f.get('identifier'), password: f.get('password'), deviceId: deviceId() });
      state.user = d.user; connectSocket(); loadInboxUnread();
      toast('Welcome back, admin ');
      location.hash = '#/admin'; render();
    } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
  $('#claim-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await post('/api/admin/claim', {
        setupCode: f.get('setupCode'), username: f.get('username'),
        email: f.get('email'), password: f.get('password'), deviceId: deviceId(),
      });
      state.user = d.user; connectSocket();
      showModal('<div class="crown">' + icon('crown') + '</div><h2>You are the ADMIN</h2>' +
        '<p>Save your recovery code somewhere safe:</p><p><code class="code" style="font-size:18px">' + esc(d.recoveryCode) + '</code></p>' +
        '<p>You can now remove ADMIN_SETUP_CODE from Render Environment.</p>' +
        '<button class="btn btn-primary btn-block" onclick="closeModal()">Open Admin panel</button>');
      location.hash = '#/admin'; render();
    } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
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

function prefsFormHtml() {
  const p = JSON.parse(localStorage.getItem('sx_prefs') || '{}');
  const g = guestStore();
  const scope = p.countryScope || g.countryScope || 'bd';
  return '<div class="card form-card wide setup-card"><h1>Random Chat</h1>' + 
    '<label class="field">Match with<select id="pref-scope">' +
    '<option value="bd"' + (scope === 'bd' ? ' selected' : '') + '>🇧🇩 Only Bangladesh</option>' +
    '<option value="world"' + (scope === 'world' ? ' selected' : '') + '>' + icon('globe') + ' Worldwide</option></select></label>' +
    '<p class="muted mb">You appear under a hidden codename that changes every match.</p>' +
    '<div class="row2"><label class="field">Preferred country<select id="pref-country">' + options(COUNTRIES, p.country, 'Any country') + '</select></label>' +
    '<label class="field">Preferred language<select id="pref-language">' + options(LANGUAGES, p.language, 'Any language') + '</select></label></div>' +
    '<label class="field">Shared interests (comma separated)<input id="pref-interests" value="' + esc((p.interests || []).join(', ')) + '" placeholder="Anime, Gaming, Music"></label>' +
    '<button class="btn btn-primary btn-block" id="start-find" style="font-size:17px;padding:17px">' +
    '' + icon('zap') + ' Find a stranger</button>' +
    '<button class="btn btn-ghost btn-block bot-entry" id="prefs-bot" style="margin-top:10px">' + icon('bot') + ' Chat with AI Bot</button>' +
    '<p class="center mt muted">18+ only · Be kind · <a href="#/safety" style="color:var(--blue)">Safety rules</a></p></div>';
}
function readPrefs() {
  const prefs = {
    countryScope: $('#pref-scope') ? $('#pref-scope').value : 'world',
    country: $('#pref-country') ? $('#pref-country').value : '',
    language: $('#pref-language') ? $('#pref-language').value : '',
    interests: $('#pref-interests') ? $('#pref-interests').value.split(',').map(s => s.trim()).filter(Boolean) : [],
  };
  localStorage.setItem('sx_prefs', JSON.stringify(prefs));
  return prefs;
}
function searchingHtml() {
  return '<div class="card searching" style="max-width:620px;margin:auto"><div class="radar"><div class="core">' +
    '' + icon('chat') + '</div></div><h2 style="font-size:26px;font-weight:900">Searching for a stranger…</h2>' +
    '<p class="muted mt">Finding someone for you…</p>' + 
    '<p class="muted mt">No one yet? 🤖 AI Bot auto-join korbe koyek second e — ba ekhoni chat koro</p>' +
    '<p class="mt"><button class="btn btn-ghost bot-entry" id="searching-bot">' + icon('bot') + ' Chat with AI Bot</button></p>' +
    '<p class="mt"><button class="next-end-btn" id="cancel-search" title="End searching">' + icon('x') + ' End</button></p></div>';
}
function leftHtml() {
  const p = state.chat.partner || {};
  return '<div class="card searching" style="max-width:620px;margin:auto"><div class="empty-ic">' + icon('chat') + '</div>' +
    '<h2 style="font-size:26px;font-weight:900">Stranger disconnected</h2>' +
    '<p class="mt">' + presenceLabel(false) + (p.alias ? ' <span class="muted">' + esc(p.alias) + ' is offline</span>' : '') + '</p>' +
    '<p class="muted mt">That conversation ended. Ready to meet someone new?</p>' + 
    '<p class="mt"><button class="btn btn-primary" id="find-again" style="font-size:16px;padding:16px 32px">' + icon('zap') + ' Find next stranger</button></p></div>';
}
function chatHeadHtml() {
  const p = state.chat.partner || {};
  return '<div class="chat-head"><div class="avatar-wrap">' +
    avatarHtml(p, 'sm') + '</div>' +
    '<div class="who"><b>' + esc(p.alias || p.displayName || 'Stranger') + ' ' + premiumBadge(p) + '</b>' +
    '<span class="head-sub">' + countryHtml(p) + (p.country ? '<span class="head-sep">·</span>' : '') +
    '<span id="partner-presence">' + presenceLabel(state.chat.partnerOnline) + '</span></span></div>' +
    '<button class="icon-btn" id="friend-btn" title="Send friend request (Premium)">' + icon('userPlus') + '</button>' +
    overflowHtml('chat-menu', [
      { act: 'settings', icon: 'sliders', label: 'Chat settings' },
      { act: 'report', icon: 'flag', label: 'Report' },
      { act: 'block', icon: 'ban', label: 'Block', danger: true },
    ]) + '</div>';
}
function viewChat() {
  const c = state.chat;
  if (c.status === 'searching') return searchingHtml();
  if (c.status === 'left') return leftHtml();
  if (c.status !== 'matched') return prefsFormHtml();
  return '<div class="chat-shell">' + chatHeadHtml() +
    '<div class="messages" id="messages"><div class="sys-msg">' + icon('sparkles') + ' You are connected with ' + esc(c.partner.displayName) + '. Say hi! Be kind — 18+ only.<br><span class="muted">Tap ' + icon('skip') + ' Next, then Confirm, for a new stranger · hold it to end chat</span>' + gestureHintHtml() + '</div></div>' +
    '<div id="picker-slot"></div><div id="chat-reply-slot"></div>' +
    '<div class="composer"><button class="next-end-btn" id="next-end-btn" title="Next stranger — hold to end chat">' + icon('skip') + ' Next</button>' +
    '<button class="icon-btn" id="sticker-btn" title="Stickers">' + icon('sticker') + '</button>' +
    '<button class="icon-btn" id="image-btn" title="Send image">' + icon('image') + '</button>' +
    '<input type="file" id="image-input" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden">' +
    '<textarea id="composer-input" rows="1" placeholder="Type a message…" maxlength="1000"></textarea>' +
    '<button class="icon-btn mic-btn" id="mic-btn" title="Hold to record voice message">' + icon('mic') + '</button>' +
    '<button class="send-btn" id="send-btn" title="Send">' + icon('send') + '</button></div></div>';
}
function msgHtml(msg, mine) {
  let inner = '';
  if (msg.type === 'voice') inner = voiceHtml(msg);
  else if (msg.type === 'sticker') inner = '<span class="sticker">' + esc(msg.body.replace(/^vip-/, '')) + '</span>';
  else if (msg.type === 'image') inner = '<img class="chat-img blurred" src="' + esc(msg.body) + '" alt="Shared image (tap to reveal)"><span class="meta">Tap image to reveal</span>';
  else if (msg.type === 'gif') inner = '<img class="chat-img" src="' + esc(msg.body) + '" alt="GIF">';
  else inner = esc(msg.body).replace(/\n/g, '<br>');
  return '<div class="msg ' + (mine ? 'me' : 'them') + '" data-mid="' + esc(msg.id) + '">' +
    quoteHtml(msg.quote) + inner +
    '<span class="meta" data-meta>' + fmtTime(msg.at) + (mine ? ' · ' + esc(msg.status || 'Sending') : '') + '</span>' +
    reactionsHtml(msg.reactions) + msgActionsHtml() + '</div>';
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
  bindVoice(el, msg);
  bindMsgActions(el, msg, {
    mine: !!mine,
    onReply: () => {
      state.chat.reply = { id: msg.id, alias: mine ? 'You' : (msg.from || (state.chat.partner && state.chat.partner.alias) || 'Stranger'), text: snippetOf(msg) };
      renderChatReplyBar();
      const input = $('#composer-input'); if (input) input.focus();
    },
    onReact: emoji => state.socket.emit('reaction', { id: msg.id, emoji }),
  });
}
function renderChatReplyBar() {
  renderReplyBar('chat-reply-slot', state.chat.reply, () => { state.chat.reply = null; renderChatReplyBar(); });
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
function sendChat(type, body, duration) {
  const reply = state.chat.reply;
  const msg = { id: 'tmp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8), type, body, duration: duration || null, at: Date.now(), status: 'Sending', mine: true,
    quote: reply ? { id: reply.id, alias: reply.alias, text: reply.text } : null, reactions: { counts: {}, mine: null } };
  state.chat.reply = null; renderChatReplyBar();
  state.chat.msgs.push(msg);
  appendMessage(msg, true);
  state.socket.emit('message', { type, body, duration: duration || undefined, clientId: msg.id, replyTo: reply ? reply.id : undefined });
  /* mark delivered optimistically after a tick if server confirms via messageDelivered with server id —
     handled by mapping below */
  setTimeout(() => { if (msg.status === 'Sending') { msg.status = 'Sent'; updateMsgMeta(msg.id); } }, 900);
}
function bindChatCommon() {
  const start = $('#start-find');
  if (start) start.addEventListener('click', async () => {
    const prefs = readPrefs();
    try {
      await ensureGuest({ country: prefs.country || 'Bangladesh', countryScope: prefs.countryScope });
    } catch (err) { toast('' + err.message); return; }
    findStranger(prefs);
  });
  ['prefs-bot', 'searching-bot'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', () => goBot());
  });
  if ($('#cancel-search') && state.chat.status === 'searching') {
    /* AI Bot auto-activates after ~4s with no stranger; queue stays live,
       so a real match can still arrive and offer a switch. */
    setTimeout(() => {
      if (state.chat.status === 'searching' && route() === 'chat' && !state.bot.autoOptOut) {
        state.bot.auto = true;
        location.hash = '#/bot'; render();
      }
    }, 4000);
  }
  const cancel = $('#cancel-search');
  if (cancel) cancel.addEventListener('click', () => { state.socket.emit('cancelSearch'); state.chat.status = 'idle'; render(); });
  const again = $('#find-again');
  if (again) again.addEventListener('click', () => {
    findStranger(state.chat.prefs || {});
  });
  /* One bottom button for Next + End, with accidental-tap protection:
     first tap turns it into "Confirm next?" in place for 3s; a second tap
     in that window goes to the next stranger; timeout or tapping anywhere
     else reverts it. Hold = end chat (works in both states).
     On the searching screen the same button reads "End" (cancel-search). */
  const nextEnd = $('#next-end-btn');
  if (nextEnd) {
    let holdTimer = null, held = false, confirming = false, confirmTimer = null;
    const endChat = () => {
      clearTimeout(confirmTimer);
      state.socket.emit('disconnectChat');
      state.chat.status = 'idle'; state.chat.partner = null; state.chat.partnerOnline = false;
      render();
    };
    const setConfirm = on => {
      confirming = on;
      clearTimeout(confirmTimer);
      nextEnd.classList.toggle('confirming', on);
      nextEnd.innerHTML = on ? icon('alert') + ' Confirm next?' : icon('skip') + ' Next';
      nextEnd.title = on ? 'Tap again to go to the next stranger' : 'Next stranger — hold to end chat';
      if (on) confirmTimer = setTimeout(() => setConfirm(false), 3000);
    };
    const outsideTap = e => { if (confirming && !nextEnd.contains(e.target)) setConfirm(false); };
    document.addEventListener('pointerdown', outsideTap, true);
    nextEnd.addEventListener('pointerdown', () => {
      held = false;
      holdTimer = setTimeout(() => { held = true; nextEnd.innerHTML = icon('x') + ' End'; endChat(); }, 600);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev =>
      nextEnd.addEventListener(ev, () => clearTimeout(holdTimer)));
    nextEnd.addEventListener('contextmenu', e => e.preventDefault());
    nextEnd.addEventListener('click', () => {
      if (held) { held = false; return; }
      if (!confirming) { setConfirm(true); if (navigator.vibrate) navigator.vibrate(10); return; }
      clearTimeout(confirmTimer);
      document.removeEventListener('pointerdown', outsideTap, true);
      state.socket.emit('nextStranger'); state.chat.status = 'searching'; render();
    });
  }
  bindOverflow('chat-menu', {
    settings: chatSettingsModal,
    report: reportModal,
    block: () => {
    showModal('<div class="crown">' + icon('ban') + '</div><h2>Block this stranger?</h2><p>You will never be matched with them again, and this chat will end.</p>' +
      '<button class="btn btn-danger btn-block" id="confirm-block">Block & end chat</button>' +
      '<p class="mt"><button class="btn btn-ghost btn-sm" onclick="closeModal()">Cancel</button></p>');
    $('#confirm-block').addEventListener('click', () => { state.socket.emit('block'); closeModal(); });
    },
  });
  const friendBtn = $('#friend-btn');
  if (friendBtn) friendBtn.addEventListener('click', () => {
    if (!state.chat.partner) return;
    if (!isPremiumUser()) return premiumModal('Sending friend requests is a Premium feature. Free users can accept requests from Premium members.');
    state.socket.emit('friendRequest');
  });
}
function reportModal() {
  showModal('<div class="crown">' + icon('flag') + '</div><h2>Report this stranger</h2>' +
    '<p>Moderators will review a short snapshot of this conversation. False reports may affect your guest access.</p>' +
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
  showModal('<h2 style="margin-top:0">' + icon('sliders') + ' Chat settings</h2>' +
    '<label class="field" style="text-align:left">Theme<select id="cs-theme"><option value="dark">Dark</option><option value="light">Light</option></select></label>' +
    '<label class="field" style="text-align:left">Wallpaper<select id="cs-wall"><option value="none">None</option><option value="nebula">Nebula</option><option value="sunset">Sunset</option><option value="ocean">Ocean</option></select></label>' +
    '<label class="field" style="text-align:left">Font size<select id="cs-font"><option value="14">Small</option><option value="16">Medium</option><option value="18">Large</option><option value="20">Extra large</option></select></label>' +
    '<label class="check"><input type="checkbox" id="cs-sound"><span>Message sounds</span></label>' +
    '<label class="check"><input type="checkbox" id="cs-notif"><span>Browser notifications for new messages</span></label>' +
    '<button class="btn btn-ghost btn-block" id="cs-clear">' + icon('eraser') + ' Clear chat (this device only)</button>' +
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
  bindChatCommon();
  const input = $('#composer-input');
  if (!input) return;
  autoGrow(input);
  state.chat.msgs.forEach(m => appendMessage(m, m.mine));
  renderChatReplyBar();
  let typingTimer = null, lastTyping = 0;
  input.addEventListener('input', () => {
    if (Date.now() - lastTyping > 1200) { lastTyping = Date.now(); state.socket.emit('typing', { typing: true }); }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => state.socket.emit('typing', { typing: false }), 1600);
  });
  const doSend = () => {
    const text = input.value.trim();
    if (!text) return;
    input.value = ''; input.style.height='auto';
    state.socket.emit('typing', { typing: false });
    sendChat('text', text);
  };
  $('#send-btn').addEventListener('click', doSend);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); } });
  attachVoiceRecorder($('#mic-btn'), v => sendChat('voice', v.body, v.duration));
  $('#sticker-btn').addEventListener('click', () => togglePicker('stickers'));
  $('#image-btn').addEventListener('click', () => $('#image-input').click());
  $('#image-input').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 650000) { toast('Image too large (max ~650KB).'); return; }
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
        body.innerHTML = '<p class="muted">GIF search needs a Tenor API key (admin: add TENOR_API_KEY). Animated stickers work right now ' + icon('sparkles') + '</p>';
        return;
      }
      body.innerHTML = '<div style="display:flex;gap:9px;margin-bottom:12px"><input id="gif-q" placeholder="Search GIFs…" style="flex:1;background:var(--card);border:1px solid var(--border);border-radius:13px;padding:11px 14px;color:var(--text)">' +
        '<button class="btn btn-primary btn-sm" id="gif-go">Search</button></div><div class="gif-grid" id="gif-results"></div>';
      const load = async () => {
        try {
          const d = await api('/api/gif?q=' + encodeURIComponent($('#gif-q').value || 'funny'));
          $('#gif-results').innerHTML = d.gifs.map(g => '<img src="' + esc(g) + '" data-gif="' + esc(g) + '" alt="GIF">').join('') || '<p class="muted">No GIFs found.</p>';
          $$('[data-gif]', body).forEach(img => img.addEventListener('click', () => { sendChat('gif', img.dataset.gif); togglePicker('stickers'); }));
        } catch (err) { toast('' + err.message); }
      };
      $('#gif-go').addEventListener('click', load);
      load();
      return;
    }
    const list = cat === 'Premium 👑' ? PREMIUM_STICKERS : STICKERS[cat];
    body.innerHTML = '<div class="picker-grid">' + list.map(s => {
      const vipOnly = s.startsWith('vip-');
      return '<button data-sticker="' + esc(s) + '">' + esc(s.replace(/^vip-/, '')) + (vipOnly && !(state.user && state.user.vip) ? '<span class="lock">' + icon('lock') + '</span>' : '') + '</button>';
    }).join('') + '</div>';
    $$('[data-sticker]', body).forEach(b => b.addEventListener('click', () => {
      if (b.dataset.sticker.startsWith('vip-') && !(state.user && (state.user.vip || state.user.role === 'admin'))) return premiumModal('Exclusive stickers are a Premium feature.');
      sendChat('sticker', b.dataset.sticker);
      togglePicker('stickers');
    }));
  };
  $$('[data-cat]', slot).forEach(b => b.addEventListener('click', () => showCat(b.dataset.cat)));
  showCat(cats[0]);
}

/* ---------------- profile / Premium / settings ---------------- */

/* ---------------- AI bot chat: codename_bot · 🤖 AI Bot (clearly labelled AI) ---------------- */
function viewBot() {
  return '<div class="chat-shell">' +
    '<div class="chat-head"><div class="avatar-wrap"><img class="avatar sm" src="/logo.png?v=20261219u" alt="AI Bot"></div>' +
    '<div class="who"><b><span id="bot-name">' + esc(state.bot.name || 'AI Bot') + '</span> <span class="bot-badge">🤖 AI Bot</span></b>' +
    '<span class="head-sub">' + presenceLabel(true) + '<span class="head-sep">·</span><span class="muted">AI, not a human</span></span></div>' +
    '<button class="icon-btn" id="bot-random" title="Chat with a real stranger">' + icon('chat') + '</button></div>' +
    (state.chat.status === 'matched'
      ? '<div class="bot-switch-banner">🎉 Real stranger found! <button class="btn btn-primary btn-sm" id="bot-switch">Switch to stranger</button></div>' : '') +
    '<div class="messages" id="bot-messages"><div class="sys-msg">' + icon('bot') +
    (state.bot.auto
      ? ' 🤖 AI Bot joined while you wait — real stranger pelei switch korte parba. Ami AI program, manush na!'
      : ' You are chatting with <b>' + esc(state.bot.name || 'AI Bot') + ' · 🤖 AI Bot</b> — an AI program, not a real person. Adda dao, moja koro!') +
    ' 18+ only.' + gestureHintHtml() + '</div></div>' +
    '<div class="bot-chips">' +
    ['Ekta joke bolo', 'Anime niye kotha boli', 'Gaming', 'Premium ki?', 'Mon kharap'].map(c =>
      '<button class="bot-chip" data-bot-chip="' + esc(c) + '">' + esc(c) + '</button>').join('') + '</div>' +
    '<div id="bot-reply-slot"></div>' +
    '<div class="composer"><button class="next-end-btn" id="bot-end" title="End bot chat">' + icon('x') + ' End</button>' +
    '<textarea id="bot-input" rows="1" placeholder="Message AI Bot…" maxlength="1000"></textarea>' +
    '<button class="icon-btn mic-btn" id="bot-mic" title="Hold to record voice message">' + icon('mic') + '</button>' +
    '<button class="send-btn" id="bot-send" title="Send">' + icon('send') + '</button></div></div>';
}
function botMsgHtml(msg, mine) {
  let inner = '';
  if (msg.type === 'voice') inner = voiceHtml(msg);
  else if (msg.type === 'sticker') inner = '<span class="sticker">' + esc(msg.body.replace(/^vip-/, '')) + '</span>';
  else if (msg.type === 'image') inner = '<img class="chat-img" src="' + esc(msg.body) + '" alt="Shared image">';
  else if (msg.type === 'gif') inner = '<img class="chat-img" src="' + esc(msg.body) + '" alt="GIF">';
  else inner = esc(msg.body).replace(/\n/g, '<br>');
  return '<div class="msg ' + (mine ? 'me' : 'them') + '" data-bmid="' + esc(msg.id) + '">' +
    quoteHtml(msg.quote) + inner +
    '<span class="meta" data-meta>' + fmtTime(msg.at) + (mine ? ' · ' + esc(msg.status || 'Sending') : ' · 🤖 AI Bot') + '</span>' +
    reactionsHtml(msg.reactions) + msgActionsHtml() + '</div>';
}
function appendBotMessage(msg, mine) {
  const box = $('#bot-messages');
  if (!box) return;
  const typingEl = $('#bot-typing-el'); if (typingEl) typingEl.remove();
  box.insertAdjacentHTML('beforeend', botMsgHtml(msg, mine));
  bindBotMessageEl(box.lastElementChild, msg, mine);
  box.scrollTop = box.scrollHeight;
  if (state.bot.typing) renderBotTyping();
}
function bindBotMessageEl(el, msg, mine) {
  if (!el) return;
  bindVoice(el, msg);
  bindMsgActions(el, msg, {
    mine: !!mine,
    onReply: () => {
      state.bot.reply = { id: msg.id, alias: mine ? 'You' : ((state.bot.name || 'AI Bot') + ' · 🤖 AI Bot'), text: snippetOf(msg) };
      renderBotReplyBar();
      const input = $('#bot-input'); if (input) input.focus();
    },
    onReact: emoji => state.socket.emit('botReaction', { id: msg.id, emoji }),
  });
}
function renderBotReplyBar() {
  renderReplyBar('bot-reply-slot', state.bot.reply, () => { state.bot.reply = null; renderBotReplyBar(); });
}
function updateBotMsgMeta(id) {
  const el = document.querySelector('[data-bmid="' + id + '"] [data-meta]');
  const msg = state.bot.msgs.find(m => m.id === id);
  if (el && msg) el.textContent = fmtTime(msg.at) + ' · ' + (msg.status || '');
}
function renderBotTyping() {
  const box = $('#bot-messages');
  if (!box) return;
  const existing = $('#bot-typing-el');
  if (state.bot.typing && !existing) {
    box.insertAdjacentHTML('beforeend', '<div class="typing" id="bot-typing-el"><span></span><span></span><span></span><em style="font-style:normal;margin-left:8px">' + esc(state.bot.name || 'AI Bot') + ' · 🤖 AI Bot is typing…</em></div>');
    box.scrollTop = box.scrollHeight;
  } else if (!state.bot.typing && existing) existing.remove();
}
function sendBot(type, body, duration) {
  const reply = state.bot.reply;
  const msg = { id: 'tmp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8), type, body,
    duration: duration || null, at: Date.now(), status: 'Sending', mine: true,
    quote: reply ? { id: reply.id, alias: reply.alias, text: reply.text } : null,
    reactions: { counts: {}, mine: null } };
  state.bot.reply = null; renderBotReplyBar();
  state.bot.msgs.push(msg);
  appendBotMessage(msg, true);
  state.socket.emit('botMessage', { type, body, duration: duration || undefined, clientId: msg.id, replyTo: reply ? reply.id : undefined },
    ack => { if (ack && !ack.ok) { msg.status = 'Failed'; updateBotMsgMeta(msg.id); toast(ack.error || 'Message failed.'); } });
}
function bindBot() {
  connectSocket();
  const input = $('#bot-input');
  if (!input) return;
  autoGrow(input);
  state.bot.msgs.forEach(m => appendBotMessage(m, m.mine));
  renderBotReplyBar();
  renderBotTyping();
  if (!state.bot.started) {
    state.bot.started = true;
    state.socket.emit('botStart', {}, ack => {
      if (ack && ack.ok && ack.bot) {
        state.bot.name = ack.bot.name;
        const el = $('#bot-name'); if (el) el.textContent = ack.bot.name;
      } else if (ack && !ack.ok) toast(ack.error || 'AI Bot unavailable.');
    });
  }
  const doSend = () => {
    const text = input.value.trim();
    if (!text) return;
    input.value = ''; input.style.height = 'auto';
    sendBot('text', text);
  };
  $('#bot-send').addEventListener('click', doSend);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); } });
  attachVoiceRecorder($('#bot-mic'), v => sendBot('voice', v.body, v.duration));
  $$('[data-bot-chip]').forEach(b => b.addEventListener('click', () => sendBot('text', b.dataset.botChip)));
  const switchBtn = $('#bot-switch');
  if (switchBtn) switchBtn.addEventListener('click', () => {
    state.bot.auto = false;
    location.hash = '#/chat'; render();
  });
  $('#bot-end').addEventListener('click', () => {
    if (state.socket) state.socket.emit('botEnd');
    const wasAuto = state.bot.auto;
    if (wasAuto) state.bot.autoOptOut = true;
    state.bot = { msgs: [], typing: false, reply: null, started: false, name: '', auto: false };
    /* Auto bot while searching: End = keep waiting for a real stranger.
       Manual bot: End = back to chat setup. */
    location.hash = '#/chat'; render();
    if (wasAuto && state.chat.status === 'searching') toast('Waiting for a real stranger…');
  });
  $('#bot-random').addEventListener('click', () => { location.hash = '#/chat'; render(); });
}

function viewProfile() {
  const u = state.user;
  return '<div class="card form-card wide center">' + avatarHtml(u, 'lg') +
    '<h1 class="mt">' + esc(u.guestCode || u.username) + ' ' + premiumBadge(u) + '</h1>' +
    '<p class="muted">Your random anime avatar ' + icon('sparkles') + '<br>Guest since ' + fmtDate(u.createdAt) +
    (u.vip ? ' · <span style="color:var(--gold);font-weight:800">Premium until ' + fmtDate(u.vipUntil) + '</span>' : ' · Free guest') + '</p>' +
    '<p class="muted">No profiles here — nobody can view your profile, and you cannot view anyone else\'s. ' +
    'In random chat you appear under a hidden codename with this avatar.</p>' +
    '<p class="mt"><a class="btn btn-primary" href="#/chat">' + icon('chat') + ' Start chatting</a></p>' +
    '<p class="center mt"><a href="#/settings" style="color:var(--blue)">' + icon('sliders') + ' Appearance & guest identity</a></p></div>';
}
function bindProfile() {}
function viewPremium() {
  const u = state.user;
  const tg = state.config.telegramUrl;
  return '<div class="premium-banner" style="margin-top:10px"><div style="font-size:58px">' + icon('crown') + '</div>' +
    '<h2>Unlock the Full Stranger Experience</h2>' +
    '<p>Chat is unlimited for everyone. Upgrade to Premium to send friend requests, message specific users, get priority matchmaking, exclusive stickers, and the Premium badge.</p>' +
    (u && u.vip ? '<p style="color:var(--gold);font-weight:900;font-size:18px">' + icon('crown') + ' You are Premium until ' + fmtDate(u.vipUntil) + '</p>' : '') +
    (tg ? '<a class="btn btn-gold" target="_blank" rel="noopener" href="' + esc(tg) + '" style="font-size:18px;padding:18px 36px">' + icon('send') + ' Buy Now Premium</a>'
      : '<button class="btn btn-gold" id="premium-tg-missing" style="font-size:18px;padding:18px 36px">Buy Now Premium</button>') +
    '<p style="margin-top:16px;font-size:13.5px">' +
    (tg ? 'Tap Buy Now Premium and you will be taken to our administrator on Telegram (@demosbro). Deal there and send your guest code below — Premium is activated on this device, no account needed.'
        : 'Premium is sold by our administrator on Telegram (@demosbro) — send your guest code below.') + '</p></div>' +
    '<div class="grid grid-2 mt">' +
    '<div class="card"><h3>Free</h3><p>' + icon('check') + ' Unlimited random text chat<br>' + icon('check') + ' Unlimited connections & messages<br>' + icon('check') + ' Basic stickers & emoji<br>' + icon('check') + ' Accept friend requests & message friends free<br>' + icon('lock') + ' Cannot send friend requests<br>' + icon('lock') + ' Cannot message specific users first</p></div>' +
    '<div class="card" style="border-color:rgba(251,191,36,.55)"><h3>' + icon('crown') + ' Premium</h3><p>' + icon('check') + ' Everything in Free, still unlimited<br>' + icon('check') + ' Send friend requests ' + icon('users') + '<br>' + icon('check') + ' Message specific users first<br>' + icon('check') + ' Priority matchmaking<br>' + icon('check') + ' Exclusive stickers · Ad-free · Premium badge</p></div></div>' +
    (u && u.guestCode
      ? '<div class="card center mt"><h3>Your guest code</h3><p><code class="code" style="font-size:24px;letter-spacing:2px">' + esc(u.guestCode) + '</code></p>' +
        '<p class="muted">Send this code to the admin on Telegram after paying, or enter a Premium code below. ' +
        'Premium is tied to this browser — clearing browser data creates a new guest.</p>' +
        '<button class="btn btn-ghost btn-sm" id="copy-guest-code">' + icon('copy') + ' Copy guest code</button></div>'
      : '<div class="card center mt"><h3>Your guest code</h3><p class="muted">Start chatting once and your guest code appears here — no signup needed.</p>' +
        '<p class="mt"><a class="btn btn-primary" href="#/">' + icon('chat') + ' Start chatting</a></p></div>') +
    (u
      ? '<div class="card form-card mt"><h1 style="font-size:24px">' + icon('ticket') + ' Activate Premium code</h1><p class="muted">Enter the code you received from the administrator.</p>' +
        '<div id="form-msg"></div><form id="redeem-form"><label class="field">Premium code<input name="code" required placeholder="SX-PREMIUM-2026-XXXXXX" style="text-transform:uppercase;letter-spacing:2px;text-align:center;font-weight:800"></label>' +
        '<button class="btn btn-gold btn-block" type="submit">Activate Premium ' + icon('crown') + '</button></form></div>'
      : '') + footerHtml();
}
function bindPremium() {
  const copyBtn = $('#copy-guest-code');
  if (copyBtn) copyBtn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(state.user.guestCode); toast('Guest code copied'); }
    catch (e) { toast(state.user.guestCode); }
  });
  const missing = $('#premium-tg-missing');
  if (missing) missing.addEventListener('click', () => toast('Message @demosbro on Telegram to buy Premium.'));
  const form = $('#redeem-form');
  if (form) form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await post('/api/premium/redeem', { code: f.get('code') });
      state.user = d.user;
      showModal('<div class="crown">' + icon('crown') + '</div><h2>Premium Activated!</h2><p>' + esc(d.message) + '<br>Premium until <b>' + fmtDate(d.user.vipUntil) + '</b>.</p>' +
        '<a class="btn btn-gold btn-block" href="#/chat" onclick="closeModal()">Start chatting as Premium</a>');
      render();
    } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
}
function viewSettings() {
  const u = state.user;
  const isAdmin = u && u.role === 'admin';
  return '<div class="card form-card"><h1>' + icon('sliders') + ' Settings</h1><p class="muted">Appearance, notifications and guest identity.</p>' +
    (u ? '<p class="mb">' + avatarHtml(u, 'sm') + ' Guest code: <b>' + esc(u.guestCode || u.username) + '</b></p>' : '') +
    '<label class="field">Theme<select id="set-theme"><option value="dark">Dark (premium)</option><option value="light">Light</option></select></label>' +
    '<label class="field">Chat wallpaper<select id="set-wall"><option value="none">None</option><option value="nebula">Nebula</option><option value="sunset">Sunset</option><option value="ocean">Ocean</option></select></label>' +
    '<label class="field">Chat font size<select id="set-font"><option value="14">Small</option><option value="16">Medium</option><option value="18">Large</option><option value="20">Extra large</option></select></label>' +
    '<label class="check"><input type="checkbox" id="set-sound"><span>Message sounds</span></label>' +
    '<label class="check"><input type="checkbox" id="set-notif"><span>Browser notifications</span></label>' +
    (u ? '<hr style="border-color:var(--border);margin:26px 0">' +
    '<h3 style="color:#f87171">Delete guest identity</h3><p class="muted mb">This permanently deletes your guest identity, Premium status, friends and messages on this device. It cannot be undone.</p>' +
    '<div id="form-msg"></div><form id="delete-form">' +
    (isAdmin ? '<label class="field">Confirm your password<input name="password" type="password" required></label>' : '') +
    '<button class="btn btn-danger btn-block" type="submit">Delete my guest identity forever</button></form>' : '') + '</div>';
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
    if (!confirm('Really delete your AnonChatBD guest identity forever?')) return;
    const f = new FormData(e.target);
    try {
      await api('/api/account', { method: 'DELETE', body: JSON.stringify({ password: f.get('password') || '' }) });
      localStorage.removeItem('sx_guest');
      state.user = null;
      if (state.socket) { state.socket.disconnect(); state.socket = null; }
      toast('Guest identity deleted. Take care ');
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
  return '<h1 class="page-title">Friends</h1>' +
    '<p class="muted mb">Premium members send the requests, anyone can accept. Message friends anytime, free.</p>' +
    '<div id="inbox-list"><p class="muted">Loading friends…</p></div>';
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
      countryHtml(c.user) + '<span data-friend-presence="' + esc(c.user.username) + '">' + presenceLabel(!!c.user.online) + '</span>' +
      '<span class="muted dm-last">' + (c.lastMessage.mine ? 'You: ' : '') + esc(c.lastMessage.body) + '</span></span>' +
      '<span class="dm-side"><span class="muted" style="font-size:12px">' + fmtDate(c.updatedAt) + '</span>' +
      (c.unread ? '<span class="pill pill-gold">' + c.unread + ' new</span>' : '') +
      (c.blocked ? '<span class="pill pill-red">Blocked</span>' : '') + '</span></a>').join('')
      : '<div class="card center"><div style="font-size:48px">' + icon('users') + '</div><h3>No friends yet</h3><p>Premium members can send friend requests in random chat ' + icon('users') + ' — accept one and they appear here. Sending requests is a Premium feature.</p>' +
        '<p class="mt"><a class="btn btn-primary" href="#/chat">' + icon('chat') + ' Start chatting</a></p></div>';
  } catch (err) { list.innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
}
function dmMsgHtml(m, mine) {
  return '<div class="msg ' + (mine ? 'me' : 'them') + '" data-dmid="' + esc(m.id) + '">' +
    quoteHtml(m.quote) + (m.type === 'voice' ? voiceHtml(m) : esc(m.body).replace(/\n/g, '<br>')) +
    '<span class="meta">' + fmtTime(m.at) + (mine ? ' · ' + (m.readAt ? 'Seen' : 'Sent') : '') + '</span>' +
    reactionsHtml(m.reactions) + msgActionsHtml() + '</div>';
}
function bindDmMsgEl(el, m, mine, username) {
  bindVoice(el, m);
  bindMsgActions(el, m, {
    mine: !!mine,
    onReply: () => {
      state.inbox.reply = { id: m.id, alias: mine ? 'You' : ((state.inbox.threadUser && state.inbox.threadUser.displayName) || 'Friend'), text: snippetOf(m) };
      renderDmReplyBar();
      const input = $('#dm-input');
  autoGrow(input); if (input) input.focus();
    },
    onReact: async emoji => {
      try {
        const d = await post('/api/inbox/' + encodeURIComponent(username) + '/messages/' + encodeURIComponent(m.id) + '/reaction', { emoji });
        m.reactions = d.reactions;
        updateReactionsEl(document.querySelector('[data-dmid="' + m.id + '"]'), m);
      } catch (err) { toast('' + err.message); }
    },
  });
}
function renderDmReplyBar() {
  renderReplyBar('dm-reply-slot', state.inbox.reply, () => { state.inbox.reply = null; renderDmReplyBar(); });
}
function appendDmMessage(m, mine, username) {
  const box = $('#dm-messages');
  if (!box) return;
  const t = $('#dm-typing-el'); if (t) t.remove();
  if (box.querySelector('[data-dmid="' + m.id + '"]')) return;
  box.insertAdjacentHTML('beforeend', dmMsgHtml(m, mine));
  bindDmMsgEl(box.lastElementChild, m, mine, username || (state.inbox.threadUser && state.inbox.threadUser.username));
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
function dmPresenceHtml() {
  const u = state.inbox.threadUser || {};
  return countryHtml(u) + (u.country ? '<span class="head-sep">·</span>' : '') + presenceLabel(state.inbox.threadOnline);
}
function viewDmThread(username) {
  return '<div class="chat-shell"><div class="chat-head">' +
    '<a class="icon-btn" href="#/inbox" title="Back to inbox" style="text-decoration:none">' + icon('arrowLeft') + '</a>' +
    '<div class="who"><b id="dm-title">' + esc(username) + '</b><span id="dm-presence">' + presenceLabel(false) + '</span></div>' +
    overflowHtml('dm-menu', [
      { act: 'report', icon: 'flag', label: 'Report' },
      { act: 'block', icon: 'ban', label: 'Block', danger: true },
    ]) + '</div>' +
    '<div class="messages" id="dm-messages"><div class="sys-msg">Loading…</div></div>' +
    '<div id="dm-reply-slot"></div>' +
    '<div class="composer"><textarea id="dm-input" rows="1" placeholder="Write a message…" maxlength="1000"></textarea>' +
    '<button class="icon-btn mic-btn" id="dm-mic-btn" title="Hold to record voice message">' + icon('mic') + '</button>' +
    '<button class="send-btn" id="dm-send" title="Send">' + icon('send') + '</button></div></div>';
}
async function bindDmThread(username) {
  const box = $('#dm-messages');
  try {
    const d = await api('/api/inbox/' + encodeURIComponent(username));
    state.inbox.threadUser = d.user;
    state.inbox.messages = d.messages;
    state.inbox.reply = null; renderDmReplyBar();
    state.inbox.canSend = d.canSend;
    state.inbox.blocked = d.blocked;
    $('#dm-title').innerHTML = avatarHtml(d.user, 'sm') + ' ' + esc(d.user.displayName) + ' ' + premiumBadge(d.user);
    state.inbox.threadOnline = !!d.user.online;
    $('#dm-presence').innerHTML = dmPresenceHtml();
    box.innerHTML = d.messages.length
      ? d.messages.map(m => dmMsgHtml(m, m.mine)).join('')
      : '<div class="sys-msg">' + icon('users') + ' Say hi to ' + esc(d.user.displayName) + '!' + gestureHintHtml() + '</div>';
    d.messages.forEach(m => bindDmMsgEl(box.querySelector('[data-dmid="' + m.id + '"]'), m, m.mine, username));
    box.scrollTop = box.scrollHeight;
    loadInboxUnread();
    if (d.blocked) {
      box.insertAdjacentHTML('beforeend', '<div class="sys-msg">' + icon('ban') + ' Blocked — you cannot message this user.</div>');
      $('#dm-input').disabled = true; $('#dm-send').disabled = true; $('#dm-mic-btn').disabled = true;
    } else if (!d.canSend) {
      premiumModal('Messaging specific users first is a Premium feature. Friends can always message each other free.');
      $('#dm-input').disabled = true; $('#dm-send').disabled = true; $('#dm-mic-btn').disabled = true;
      $('#dm-input').placeholder = 'Add as friend in chat, or go Premium…';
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
    const reply = state.inbox.reply;
    try {
      const d = await post('/api/inbox/' + encodeURIComponent(username),
        { body: text, replyTo: reply ? reply.id : undefined });
      state.inbox.reply = null; renderDmReplyBar();
      state.inbox.messages.push(Object.assign({}, d.message, { mine: true }));
      appendDmMessage(d.message, true, username);
    } catch (err) {
      if (/Premium feature/.test(err.message)) premiumModal(err.message);
      else toast('' + err.message);
    }
  };
  attachVoiceRecorder($('#dm-mic-btn'), async v => {
    const reply = state.inbox.reply;
    try {
      const d = await post('/api/inbox/' + encodeURIComponent(username),
        { type: 'voice', body: v.body, duration: v.duration, replyTo: reply ? reply.id : undefined });
      state.inbox.reply = null; renderDmReplyBar();
      state.inbox.messages.push(Object.assign({}, d.message, { mine: true }));
      appendDmMessage(d.message, true, username);
    } catch (err) { toast('' + err.message); }
  });
  $('#dm-send').addEventListener('click', doSend);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); } });
  const dmBlock = () => {
    showModal('<div class="crown">' + icon('ban') + '</div><h2>Block ' + esc(username) + '?</h2><p>They cannot message you or match with you again.</p>' +
      '<button class="btn btn-danger btn-block" id="dm-confirm-block">Block user</button>' +
      '<p class="mt"><button class="btn btn-ghost btn-sm" onclick="closeModal()">Cancel</button></p>');
    $('#dm-confirm-block').addEventListener('click', async () => {
      try { await post('/api/inbox/' + encodeURIComponent(username) + '/block'); toast('Blocked.'); closeModal(); location.hash = '#/inbox'; }
      catch (err) { toast('' + err.message); }
    });
  };
  const dmReport = () => {
    showModal('<div class="crown">' + icon('flag') + '</div><h2>Report ' + esc(username) + '</h2>' +
      '<p>Moderators will review this conversation.</p>' +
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
        toast('Report sent. Thank you.'); closeModal();
      } catch (err) { toast('' + err.message); }
    });
  };
  bindOverflow('dm-menu', { report: dmReport, block: dmBlock });
}


/* ---------------- public channels (Discord-style group chat) ---------------- */
function viewChannels() {
  return '<h1 class="page-title">Channels</h1>' +
    '<p class="muted mb">Group chat under a hidden codename. 18+ · be kind · no spam.</p>' + 
    '<div id="channel-list"><p class="muted">Loading channels…</p></div>' + footerHtml();
}
async function bindChannels() {
  const list = $('#channel-list');
  try {
    const d = await api('/api/channels');
    state.channels.list = d.channels;
    list.innerHTML = '<div class="grid grid-3">' + d.channels.map(c =>
      '<a class="card channel-card" href="#/channels/' + esc(c.slug) + '">' +
      '<div class="icon">' + channelIcon(c.slug) + '</div>' +
      '<h3>#' + esc(c.name) + '</h3><p>' + esc(c.description) + '</p>' +
      '</a>').join('') + '</div>';
  } catch (err) { list.innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
}
function viewChannelGate(slug) {
  const g = guestStore();
  return '<div class="card form-card wide"><h1>' + icon('megaphone') + ' #' + esc(slug) + '</h1>' +
    '<p class="muted">No signup — confirm you are 18+ and enter the channel as a guest under a hidden codename.</p>' +
    '<div id="form-msg"></div>' +
    '<label class="check"><input type="checkbox" id="channel-18"' + (g.confirm18 ? ' checked' : '') +
    '><span>I confirm I am 18 years or older and I accept the <a href="#/terms" style="color:var(--blue)">Terms</a> and <a href="#/privacy" style="color:var(--blue)">Privacy Policy</a>.</span></label>' +
    '<button class="btn btn-primary btn-block" id="channel-enter" style="font-size:16px;padding:16px">' + icon('megaphone') + ' Enter #' + esc(slug) + '</button>' +
    '<p class="center mt muted"><a href="#/channels" style="color:var(--blue)">← All channels</a></p></div>';
}
function bindChannelGate(slug) {
  $('#channel-enter').addEventListener('click', async () => {
    if (!$('#channel-18').checked) {
      $('#form-msg').innerHTML = '<div class="error-box">Please confirm you are 18 or older.</div>'; return;
    }
    try { await ensureGuest({}); render(); }
    catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
}
function channelMsgHtml(m) {
  const initial = esc((m.alias || '?').slice(0, 1).toUpperCase());
  return '<div class="channel-msg' + (m.mine ? ' mine' : '') + '" data-cmid="' + esc(m.id) + '">' +
    '<div class="avatar-wrap">' + (m.avatar ? '<img class="avatar sm" src="' + esc(m.avatar) + '" alt="">' : '<div class="avatar-fallback sm">' + initial + '</div>') +
    '<span data-alias-dot="' + esc(m.alias) + '">' + presenceDot(!!m.online) + '</span></div>' +
    '<div class="channel-msg-main"><div class="channel-msg-head"><b>' + esc(m.alias) + '</b>' + countryHtml(m) +
    (m.vip ? ' <span class="premium-badge">' + icon('crown') + ' Premium</span>' : '') +
    (m.mine ? ' <span class="pill pill-grey">You</span>' : '') +
    '<span class="channel-time">' + fmtTime(m.at) + '</span>' +
    (m.mine ? '' : '<button class="channel-report" data-report-msg="' + esc(m.id) + '" title="Report this message">' + icon('flag') + '</button>') +
    msgActionsHtml() +
    '</div>' + quoteHtml(m.quote) + '<div class="channel-msg-body">' + (m.type === 'voice' ? voiceHtml(m) : esc(m.body).replace(/\n/g, '<br>')) + '</div>' +
    reactionsHtml(m.reactions) + '</div></div>';
}
function appendChannelMessage(m) {
  const box = $('#channel-messages');
  if (!box || box.querySelector('[data-cmid="' + m.id + '"]')) return;
  const empty = $('#channel-empty'); if (empty) empty.remove();
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 160;
  box.insertAdjacentHTML('beforeend', channelMsgHtml(m));
  bindChannelReportButtons(box);
  bindChannelMsgEl(box.lastElementChild, m);
  if (nearBottom || m.mine) box.scrollTop = box.scrollHeight;
}
function renderChannelTyping() {
  const el = $('#channel-typing');
  if (!el) return;
  el.textContent = state.channels.typingAlias ? state.channels.typingAlias + ' is typing…' : '';
}
function bindChannelMsgEl(el, m) {
  bindVoice(el, m);
  bindMsgActions(el, m, {
    mine: !!m.mine,
    onReply: () => {
      state.channels.reply = { id: m.id, alias: m.mine ? 'You' : m.alias, text: snippetOf(m) };
      renderChannelReplyBar();
      const input = $('#channel-input'); if (input) input.focus();
    },
    onReact: emoji => state.socket.emit('channelReaction', { messageId: m.id, emoji },
      res => { if (res && !res.ok) toast('' + res.error); }),
    onReport: m.mine ? null : () => { const b = el.querySelector('[data-report-msg]'); if (b) b.click(); },
  });
}
function renderChannelReplyBar() {
  renderReplyBar('channel-reply-slot', state.channels.reply,
    () => { state.channels.reply = null; renderChannelReplyBar(); });
}
function bindChannelReportButtons(root) {
  $$('[data-report-msg]', root || document).forEach(b => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.addEventListener('click', () => {
      const msgId = b.dataset.reportMsg;
      showModal('<div class="crown">' + icon('flag') + '</div><h2>Report this message</h2>' +
        '<p>Moderators will review it. False reports may affect your guest access.</p>' +
        '<label class="field" style="text-align:left">Reason<select id="channel-report-reason">' +
        '<option>Inappropriate / sexual content</option><option>Harassment or hate</option><option>Spam or scam</option>' +
        '<option>Under 18</option><option>Threats or violence</option><option>Other</option></select></label>' +
        '<label class="field" style="text-align:left">Details (optional)<textarea id="channel-report-details" maxlength="1000"></textarea></label>' +
        '<button class="btn btn-danger btn-block" id="channel-send-report">Send report</button>' +
        '<p class="mt"><button class="btn btn-ghost btn-sm" onclick="closeModal()">Cancel</button></p>');
      $('#channel-send-report').addEventListener('click', () => {
        connectSocket();
        state.socket.emit('channelReport',
          { messageId: msgId, reason: $('#channel-report-reason').value, details: $('#channel-report-details').value },
          res => { if (res && !res.ok) toast('' + res.error); });
        closeModal();
      });
    });
  });
}
function viewChannel(slug) {
  const info = state.channels.info && state.channels.info.slug === slug ? state.channels.info : null;
  const msgs = state.channels.current === slug ? state.channels.messages : [];
  return '<div class="chat-shell"><div class="chat-head">' +
    '<a class="icon-btn" href="#/channels" title="All channels" style="text-decoration:none">' + icon('arrowLeft') + '</a>' +
    '<div class="who"><b>' + channelIcon(slug) + ' #' + esc(info ? info.name : slug) + '</b>' +
    '<span class="muted">Group chat</span></div>' +
    overflowHtml('channel-menu', [
      { act: 'random', icon: 'chat', label: 'Random chat' },
      { act: 'all', icon: 'hash', label: 'All channels' },
      { act: 'settings', icon: 'sliders', label: 'Chat settings' },
    ]) + '</div>' +
    '<div class="messages channel-messages" id="channel-messages">' +
    '<div class="sys-msg">' + icon('megaphone') + ' Welcome to #' + esc(slug) + ' — group chat for everyone. You are ' +
    esc(state.channels.alias || 'a hidden codename') + ' here. 18+ only, be kind, no spam, never share personal info.' + gestureHintHtml() + '</div>' +
    (msgs.length ? msgs.map(channelMsgHtml).join('')
      : '<div class="sys-msg" id="channel-empty">No messages yet — say hi and start the আড্ডা! </div>') +
    '</div><div class="channel-typing" id="channel-typing"></div>' +
    '<div id="channel-picker-slot"></div><div id="channel-reply-slot"></div>' +
    '<div class="composer"><button class="icon-btn" id="channel-emoji-btn" title="Emoji">' + icon('smile') + '</button>' +
    '<textarea id="channel-input" rows="1" placeholder="Message #' + esc(slug) + '…" maxlength="500"></textarea>' +
    '<button class="icon-btn mic-btn" id="channel-mic-btn" title="Hold to record voice message">' + icon('mic') + '</button>' +
    '<button class="send-btn" id="channel-send" title="Send">' + icon('send') + '</button></div></div>';
}
function bindChannel(slug) {
  connectSocket();
  bindOverflow('channel-menu', {
    random: () => { location.hash = '#/chat'; },
    all: () => { location.hash = '#/channels'; },
    settings: chatSettingsModal,
  });
  const box = $('#channel-messages');
  if (box) box.scrollTop = box.scrollHeight;
  bindChannelReportButtons(box);
  if (box) state.channels.messages.forEach(m =>
    bindChannelMsgEl(box.querySelector('[data-cmid="' + m.id + '"]'), m));
  renderChannelReplyBar();
  renderChannelTyping();
  if (state.channels.current !== slug) {
    state.channels.current = slug;
    state.channels.info = null; state.channels.alias = '';
    state.channels.messages = []; state.channels.presence = 0; state.channels.typingAlias = ''; state.channels.reply = null;
    state.socket.emit('channelJoin', { slug }, res => {
      if (res && !res.ok) { toast('' + res.error); location.hash = '#/channels'; }
    });
  }
  const input = $('#channel-input');
  if (!input) return;
  autoGrow(input);
  let typingTimer = null, lastTyping = 0;
  input.addEventListener('input', () => {
    if (Date.now() - lastTyping > 1200) { lastTyping = Date.now(); state.socket.emit('channelTyping', { typing: true }); }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => state.socket.emit('channelTyping', { typing: false }), 1600);
  });
  const doSend = () => {
    const text = input.value.trim();
    if (!text) return;
    input.value = ''; input.style.height='auto';
    state.socket.emit('channelTyping', { typing: false });
    const reply = state.channels.reply;
    state.socket.emit('channelMessage', { slug, body: text, replyTo: reply ? reply.id : undefined }, res => {
      if (res && !res.ok) { toast('' + res.error); input.value = text; }
      else { state.channels.reply = null; renderChannelReplyBar(); }
    });
  };
  attachVoiceRecorder($('#channel-mic-btn'), v => {
    const reply = state.channels.reply;
    state.socket.emit('channelMessage', { slug, type: 'voice', body: v.body, duration: v.duration, replyTo: reply ? reply.id : undefined }, res => {
      if (res && !res.ok) toast('' + res.error);
      else { state.channels.reply = null; renderChannelReplyBar(); }
    });
  });
  $('#channel-send').addEventListener('click', doSend);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); } });
  $('#channel-emoji-btn').addEventListener('click', () => {
    const slot = $('#channel-picker-slot');
    if (slot.innerHTML) { slot.innerHTML = ''; return; }
    slot.innerHTML = '<div class="picker"><div class="picker-grid">' +
      EMOJIS.map(e => '<button data-channel-emoji="' + e + '">' + e + '</button>').join('') + '</div></div>';
    $$('[data-channel-emoji]', slot).forEach(b => b.addEventListener('click', () => {
      input.value += b.dataset.channelEmoji; input.focus();
    }));
  });
}
function leaveChannelIfNeeded(nextRoute) {
  const cur = state.channels.current;
  if (!cur) return;
  if (nextRoute === 'channels/' + cur) return;
  if (state.socket) state.socket.emit('channelLeave');
  state.channels.current = null; state.channels.info = null; state.channels.alias = '';
  state.channels.messages = []; state.channels.presence = 0; state.channels.typingAlias = ''; state.channels.reply = null;
}

/* ---------------- legal / safety / contact ---------------- */
function viewSafety() {
  return '<div class="prose"><h1>' + icon('shield') + ' Safety Center</h1>' +
    '<p>AnonChatBD is for adults only (18+). Random chat is fun when everyone behaves — here is how to stay safe.</p>' +
    '<h2>Golden rules</h2><ul><li>Never share your full name, address, phone number, school/workplace, or financial details.</li>' +
    '<li>Strangers may not be who they claim. Do not send money or gift cards to anyone you meet here.</li>' +
    '<li>Images you receive start blurred — only reveal what you are comfortable seeing.</li>' +
    '<li>Never move a chat to another app just because a stranger asks — scammers do this.</li></ul>' +
    '<h2>Report & block</h2><p>Tap ' + icon('flag') + ' to report or ' + icon('ban') + ' to block at any time during a chat. Blocked users can never match you again. ' +
    'Reports include a short conversation snapshot so moderators can act. Guests that break the rules are suspended or banned by device and IP.</p>' +
    '<h2>Zero tolerance</h2><p>Child safety violations, threats, harassment, hate, scams and non-consensual sexual content lead to immediate bans and, where required, reports to authorities.</p>' +
    '<h2>Recording</h2><p>Recording or screenshotting other users without consent is prohibited. Be aware others may still do it — share only what you are comfortable with.</p>' +
    '<h2>Need help?</h2><p><a href="#/contact" style="color:var(--blue)">Contact the admin</a>' +
    (state.config.telegramUrl ? ' or message us on <a target="_blank" rel="noopener" href="' + esc(state.config.telegramUrl) + '" style="color:var(--blue)">Telegram</a>' : '') + '.</p></div>' + footerHtml();
}
function viewPrivacy() {
  return '<div class="prose"><h1>Privacy Policy</h1><p>Last updated: ' + fmtDate(Date.now()) + '</p>' +
    '<h2>What we collect</h2><ul><li>Guest data: an anonymous guest code, country choice, and a random anime avatar we assign. Your country (detected from your IP address, country only — never your IP) is shown at the top of chat so strangers know where you are chatting from. No email or password for guests.</li>' +
    '<li>Usage data: daily connection/message counts for stats (chat is unlimited), last-seen time, Premium status.</li>' +
    '<li>Safety data: reports you send (including a short snapshot of that conversation), blocks, admin audit logs, your IP address and a hashed device fingerprint used only to enforce bans, and automated abuse-filter flags. New-guest, report and flagged-message alerts may be sent to the administrator\'s private Telegram bot.</li></ul>' +
    '<h2>Conversations</h2><p>Random stranger chats are <strong>not stored permanently</strong> — they exist in server memory during your session only, ' +
    'except the short snapshot attached to a report you choose to send, kept for moderation. ' +
    '<strong>Channel messages are stored</strong> (last messages in each public channel, shown to everyone who enters under your hidden codename) so the group conversation continues. ' +
    '<strong>Friends inbox messages are stored</strong> so you and your friend can read your thread later; they are deleted if you delete your guest identity. ' +
    'Voice messages work the same way: random-chat voice is session-only, channel and Friends voice messages are stored with that conversation. Your microphone is used only while you hold the mic button to record. ' +
    'Automated abuse-filter flags and reports may be sent to the administrator\'s private Telegram bot.</p>' +
    '<h2>No profiles</h2><p>There are no viewable profiles on AnonChatBD. Everyone appears under a hidden codename with a random anime avatar — nobody, free or Premium, can view your profile or personal details.</p>' +
    '<h2>Cookies & local storage</h2><p>One essential session cookie plus a random guest token in your browser keep your guest identity, Premium and friends on this device. Clearing browser data creates a new guest. No advertising trackers.</p>' +
    '<h2>Your rights</h2><p>Edit your guest settings anytime, or delete your guest identity permanently in Settings. For other requests, <a href="#/contact" style="color:var(--blue)">contact us</a>.</p>' +
    '<h2>Age</h2><p>AnonChatBD is strictly 18+. Guests found to be minors are banned.</p></div>' + footerHtml();
}
function viewTerms() {
  return '<div class="prose"><h1>Terms of Service</h1><p>Last updated: ' + fmtDate(Date.now()) + '</p>' +
    '<h2>Eligibility</h2><p>You must be 18 or older to use AnonChatBD.</p>' +
    '<h2>Acceptable use</h2><ul><li>No harassment, hate, threats, or sexual content involving minors — ever.</li>' +
    '<li>No spam, scams, advertising, or bots.</li><li>No recording other users without consent.</li>' +
    '<li>Do not attempt to bypass bans or Premium controls.</li></ul>' +
    '<h2>Premium</h2><p>Premium is activated with codes issued by the administrator and expires automatically at the end of its period. ' +
    'Codes are non-transferable once redeemed. Sending friend requests is a Premium feature; accepting them is free for everyone.</p>' +
    '<h2>Enforcement</h2><p>We may suspend or ban guests (device/IP) that break these terms, with or without notice.</p>' +
    '<h2>Disclaimer</h2><p>The service is provided "as is". You chat with strangers at your own risk; follow the <a href="#/safety" style="color:var(--blue)">Safety Center</a> guidance.</p></div>' + footerHtml();
}
function viewContact() {
  return '<div class="card form-card"><h1>' + icon('mail') + ' Contact</h1><p class="muted">Questions, Premium help, safety concerns — message the admin.</p>' +
    (state.config.telegramUrl ? '<p class="mb"><a class="btn btn-ghost btn-block" target="_blank" rel="noopener" href="' + esc(state.config.telegramUrl) + '">' + icon('send') + ' Telegram (fastest for Premium)</a></p>' : '') +
    '<div id="form-msg"></div><form id="contact-form">' +
    '<label class="field">Your name<input name="name"></label>' +
    '<label class="field">Your email or guest code (optional)<input name="email"></label>' +
    '<label class="field">Message<textarea name="message" required maxlength="2000"></textarea></label>' +
    '<button class="btn btn-primary btn-block" type="submit">Send message</button></form></div>';
}
function bindContact() {
  $('#contact-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await post('/api/contact', { name: f.get('name'), email: f.get('email'), message: f.get('message') });
      $('#form-msg').innerHTML = '<div class="success-box">' + icon('check') + ' Message sent. We will get back to you.</div>';
      e.target.reset();
    } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
  });
}

/* ---------------- admin ---------------- */
let adminTab = 'stats';
function viewAdmin() {
  const tabs = [['stats', '' + icon('chart') + ' Dashboard'], ['codes', '' + icon('ticket') + ' Premium Codes'], ['users', '' + icon('users') + ' Users'], ['bans', '' + icon('ban') + ' Bans'], ['reports', '' + icon('flag') + ' Reports'],
    ['settings', '' + icon('sliders') + ' Settings'], ['contact', '' + icon('mail') + ' Contact'], ['audit', '' + icon('scroll') + ' Audit log'], ['setup', '' + icon('rocket') + ' Setup guide']];
  return '<h1 style="font-size:32px;font-weight:900;margin-bottom:6px">' + icon('shield') + ' Admin Dashboard</h1>' +
    '<p class="muted mb">Full control of AnonChatBD. Every action is written to the audit log.</p>' +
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
        card(s.totalUsers, 'Guests + admin') + card(s.online, 'Online now') + card(s.activeChats, 'Active chats') +
        card(s.vipUsers, 'Premium users') + card(s.expiredVip, 'Expired Premium') + card(s.redeemedCodes, 'Codes redeemed') +
        card(s.openReports, 'Open reports') + card(s.todayConnections, 'Connections today') +
        card(s.todayMessages, 'Messages today') + card(s.contactMessages, 'New contact messages') +
        card(s.bannedUsers || 0, 'Banned users') + card(s.activeBans || 0, 'Active IP/device bans') +
        card(s.flags24h || 0, 'Abuse flags (24h)') + card(s.telegramBot ? (s.telegramClaimed ? 'On' : 'Unclaimed') : 'Off', 'Telegram bot') +
        card((s.matchesToday ? s.matchesToday.total : 0), 'Matches today') + '</div>' +
        '<div class="card"><h3>Quick actions</h3><p class="mb">Generate Premium codes to sell via Telegram, set your Telegram link, and review reports.</p>' +
        '<button class="btn btn-gold" data-goto="codes">' + icon('ticket') + ' Generate Premium codes</button> ' +
        '<button class="btn btn-ghost" data-goto="settings">' + icon('sliders') + ' Set Telegram link</button> ' +
        '<button class="btn btn-ghost" data-goto="reports">' + icon('flag') + ' Review reports</button></div>';
    } else if (adminTab === 'codes') {
      const d = await api('/api/admin/codes');
      body.innerHTML = '<div class="card mb"><h3>Generate Premium codes</h3><div id="form-msg"></div>' +
        '<form id="code-form"><div class="row2">' +
        '<label class="field">How many codes<input name="count" type="number" value="5" min="1" max="100"></label>' +
        '<label class="field">Premium duration (days)<input name="durationDays" type="number" value="30" min="1"></label></div>' +
        '<div class="row2"><label class="field">Uses per code<input name="maxUses" type="number" value="1" min="1"></label>' +
        '<label class="field">Code expiry date (optional)<input name="expiresAt" type="date"></label></div>' +
        '<button class="btn btn-gold" type="submit">' + icon('ticket') + ' Generate codes</button></form><div id="new-codes"></div></div>' +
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
          $('#new-codes').innerHTML = '<div class="success-box mt">' + icon('check') + ' Generated:<br>' +
            made.codes.map(c => '<code class="code">' + esc(c.code) + '</code>').join(' ') + '</div>';
          setTimeout(render, 1600);
        } catch (err) { $('#form-msg').innerHTML = '<div class="error-box">' + esc(err.message) + '</div>'; }
      });
      $$('[data-copy]').forEach(b => b.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(b.dataset.copy); toast('Code copied'); } catch (e) { toast(b.dataset.copy); }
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
        '<label class="field">Search<input id="user-search" placeholder="guest code"></label>' +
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
      body.innerHTML = '<div class="card"><h3>' + icon('ban') + ' Active bans (' + active.length + ')</h3>' +
        '<p class="muted mb">Banning a user blocks their account, known IPs and devices. Remove a single ban here, or unban the user from the Users tab to clear all of theirs.</p>' +
        (active.length ? '<div class="table-wrap"><table><thead><tr><th>Type</th><th>User</th><th>Value</th><th>Via</th><th>Reason</th><th>When</th><th></th></tr></thead><tbody>' +
          active.map(b => '<tr><td><span class="pill pill-red">' + esc(b.type) + '</span></td><td>' + esc(b.username || '—') + '</td>' +
            '<td><code class="code">' + esc(String(b.value).slice(0, 24)) + '</code></td><td>' + esc(b.source) + '</td>' +
            '<td>' + esc(b.reason || '—') + '</td><td>' + fmtDate(b.at) + '</td>' +
            '<td><button class="btn btn-ghost btn-sm" data-remove-ban="' + b._id + '">Remove</button></td></tr>').join('') +
          '</tbody></table></div>' : '<p class="muted">No active bans. ' + icon('sparkles') + '</p>') + '</div>';
      $$('[data-remove-ban]').forEach(b => b.addEventListener('click', async () => {
        await api('/api/admin/bans/' + b.dataset.removeBan, { method: 'DELETE' });
        toast('Ban removed'); render();
      }));
    } else if (adminTab === 'reports') {
      const d = await api('/api/admin/reports');
      body.innerHTML = d.reports.length ? d.reports.map(r =>
        '<div class="card mb"><h3>' + icon('flag') + ' ' + esc(r.reason) + ' <span class="pill ' + (r.status === 'open' ? 'pill-red' : 'pill-grey') + '">' + esc(r.status) + '</span></h3>' +
        '<p class="muted"><b>' + esc(r.reporter) + '</b> reported <b>' + esc(r.reported) + '</b> · ' + esc(r.mode) + ' chat · ' + fmtDate(r.createdAt) + '</p>' +
        (r.details ? '<p class="mt">' + esc(r.details) + '</p>' : '') +
        (r.messages && r.messages.length ? '<details class="mt"><summary style="cursor:pointer;font-weight:800">Conversation snapshot (' + r.messages.length + ')</summary>' +
          '<div class="mt">' + r.messages.map(m => '<p class="muted"><b>' + esc(m.from) + ':</b> ' + esc(m.body) + '</p>').join('') + '</div></details>' : '') +
        '<p class="mt"><button class="btn btn-ghost btn-sm" data-report-status="reviewed" data-id="' + r._id + '">Reviewed</button> ' +
        '<button class="btn btn-ghost btn-sm" data-report-status="actioned" data-id="' + r._id + '">Actioned</button> ' +
        '<button class="btn btn-ghost btn-sm" data-report-status="dismissed" data-id="' + r._id + '">Dismiss</button></p></div>').join('')
        : '<div class="card center"><div style="font-size:48px">' + icon('sparkles') + '</div><h3>No reports</h3><p>Your community is behaving.</p></div>';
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
        '<p class="muted mb">' + icon('zap') + ' Matchmaking is instant and first-available (Bangladesh-only preference respected, Premium priority, blocks/bans respected). No fake profiles.</p>' +
        '<p class="muted mb">' + icon('send') + ' Telegram admin bot: ' + (d.telegramBot ? (d.telegramClaimed ? 'connected ' + icon('check') + ' — new-guest/report/abuse alerts go to your Telegram.' : 'token set but unclaimed — message your bot /start, then set TELEGRAM_ADMIN_CHAT_ID in Render.') : 'off — set TELEGRAM_BOT_TOKEN in Render env to enable alerts + #ban commands (see README).') + '</p>' +
        '<label class="check"><input type="checkbox" name="maintenance"' + (s.maintenance ? ' checked' : '') + '><span>Maintenance mode (guests cannot chat)</span></label>' +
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
            }),
          });
          state.config = Object.assign({}, state.config, r.settings);
          $('#form-msg').innerHTML = '<div class="success-box">' + icon('check') + ' Settings saved.</div>';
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
      body.innerHTML = '<div class="card prose" style="max-width:none"><h2 style="margin-top:0">' + icon('rocket') + ' Go-live checklist</h2>' +
        '<ul><li>' + icon('check') + ' You claimed admin with the setup code — visitors chat as guests, no signup.</li>' +
        '<li>' + icon('send') + ' Settings tab: add your Telegram link so users can buy Premium codes.</li>' +
        '<li>' + icon('ticket') + ' Premium Codes tab: generate codes (e.g. 30 days) and sell them via Telegram.</li>' +
        '<li>' + icon('database') + ' Hosting: set DATABASE_URL (free Neon Postgres) so guests/Premium survive restarts. See README.md.</li>' +
        '<li>' + icon('film') + ' GIFs: add a free TENOR_API_KEY env var.</li>' +
        '<li>' + icon('crown') + ' Premium by guest code: buyers send their SX-XXXXXX code on Telegram; grant with SX-XXXXXX #VIP in your bot.</li>' +
        '<li>' + icon('scale') + ' Before public launch: check your country\'s age-assurance and privacy laws for 18+ chat platforms.</li></ul></div>';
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
      toast('Premium granted for 30 days'); render();
    }));
    $$('[data-user-admin]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Make this user an admin? They get full control.')) return;
      await api('/api/admin/users/' + b.dataset.userAdmin, { method: 'PATCH', body: JSON.stringify({ role: 'admin' }) });
      render();
    }));
  }
}

/* ---------------- router ---------------- */
function renderInner() {
  let r = route();
  if (['login', 'register', 'forgot', 'complete-profile', 'dashboard'].includes(r)) {
    location.hash = '#/chat'; r = 'chat';
  }
  if (r === 'video') { location.hash = '#/chat'; r = 'chat'; }
  /* Full-screen chatbox: conversation screens (matched stranger chat and
     Friends thread) fill the whole viewport; other pages keep normal chrome. */
  document.body.classList.toggle('chat-fullscreen',
    !!state.user && ((r === 'chat' && state.chat.status === 'matched') || r === 'bot' || r.indexOf('inbox/') === 0 || r.indexOf('channels/') === 0));
  leaveChannelIfNeeded(r);
  renderChrome(r);
  const app = $('#app');
  pickerOpen = null;
  const guestRoutes = ['chat', 'profile', 'bot'];
  if ((guestRoutes.includes(r) || r.indexOf('inbox') === 0) && !state.user) {
    app.innerHTML = viewHome(); bindHome();
    toast('No signup — pick who you are and tap Start chatting.');
    return;
  }
  if (r === 'admin' && (!state.user || state.user.role !== 'admin')) {
    app.innerHTML = viewAdminLogin(); bindAdminLogin();
    return;
  }
  switch (r) {
    case 'admin-login': app.innerHTML = viewAdminLogin(); bindAdminLogin(); break;
    case 'chat': app.innerHTML = viewChat(); bindChat(); break;
    case 'bot': app.innerHTML = viewBot(); bindBot(); break;
    case 'profile': app.innerHTML = viewProfile(); bindProfile(); break;
    case 'premium': case 'vip': app.innerHTML = viewPremium(); bindPremium(); break;
    case 'inbox': app.innerHTML = viewInbox(); bindInbox(); break;
    case 'channels': app.innerHTML = viewChannels(); bindChannels(); break;
    case 'settings': app.innerHTML = viewSettings(); bindSettings(); break;
    case 'safety': app.innerHTML = viewSafety(); break;
    case 'privacy': app.innerHTML = viewPrivacy(); break;
    case 'terms': app.innerHTML = viewTerms(); break;
    case 'contact': app.innerHTML = viewContact(); bindContact(); break;
    case 'admin': app.innerHTML = viewAdmin(); bindAdmin(); break;
    default:
      if (r.indexOf('channels/') === 0) {
        const slug = decodeURIComponent(r.slice(9)).toLowerCase();
        if (!state.user) { app.innerHTML = viewChannelGate(slug); bindChannelGate(slug); }
        else { app.innerHTML = viewChannel(slug); bindChannel(slug); }
      } else if (r.indexOf('inbox/') === 0) {
        const uname = decodeURIComponent(r.slice(6));
        app.innerHTML = viewDmThread(uname); bindDmThread(uname);
      } else { app.innerHTML = viewHome(); bindHome(); }
      break;
  }
  if (r !== 'chat' && r !== 'bot' && r.indexOf('inbox/') !== 0 && r.indexOf('channels/') !== 0) window.scrollTo({ top: 0 });
}
function render() {
  try { renderInner(); }
  catch (err) {
    console.error('render failed', err);
    try {
      document.body.classList.remove('chat-fullscreen');
      const app = $('#app');
      app.innerHTML = viewHome(); bindHome();
      toast('Something went wrong — back to start.');
    } catch (e2) {
      const app = $('#app');
      if (app) app.innerHTML = '<div class="card form-card"><h1>AnonChatBD</h1><p class="muted">Please reload the page.</p><button class="btn btn-primary btn-block" onclick="location.reload()">Reload</button></div>';
    }
  }
}
window.addEventListener('hashchange', render);

(async function init() {
  try { state.config = Object.assign({}, state.config, await api('/api/config')); } catch (e) { /* defaults */ }
  if (!state.config.telegramUrl) state.config.telegramUrl = 'https://t.me/demosbro';
  try {
    const d = await api('/api/me');
    state.user = d.user;
    connectSocket();
    loadInboxUnread();
  } catch (e) {
    state.user = null;
    const g = guestStore();
    if (g.token && g.confirm18) {
      try { await ensureGuest({}); } catch (err) { state.user = null; }
    }
  }
  render();
})();
