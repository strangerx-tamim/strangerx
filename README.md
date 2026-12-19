# AnonChatBD — Meet. Chat. Connect. 👑

A complete random stranger chat platform: **guest-only — no signup, just talk.**
One-tap random **text** matchmaking (text-only — no video), optional guest photo/privacy
settings, **Premium activation codes** you sell via Telegram, unlimited chat for free and
Premium guests, mutual-consent friends inbox, Discord-style public **channels**,
report/block moderation, and a full **admin dashboard**.
18+ only.

> Rebranded from STRANGERX to **AnonChatBD** (2026-12-19). Internal identifiers intentionally unchanged so existing guests/Premium keep working: guest codes stay `SX-XXXXXX`, DB tables stay `sx_*`, localStorage keys and the session cookie keep their names, and the existing GitHub repo / Render service keep their `strangerx` names.

## 👤 Guest mode (current, "apadoto")

- **No public signup/login.** Homepage: pick *Only Bangladesh / Worldwide* + your
  country, confirm 18+, tap **Start chatting**. No email, password, gender question,
  profile picture or profile completion blocks chat.
- **Guest identity persists on the device:** a random guest token in `localStorage` plus the
  session cookie. Premium status, bans, abuse flags and friends survive reloads on the same
  browser. **Clearing browser data = a new guest** (new guest code, Premium/friends lost) —
  this is stated on the Premium and Privacy pages.
- Every guest gets a short **guest code** (`SX-XXXXXX`, shown on the Premium page). Buyers
  send that code to the admin on Telegram (**@demosbro** is the default Buy Now Premium
  target); grant with `SX-XXXXXX #VIP` in the admin bot, remove with `SX-XXXXXX #notVIP`,
  or sell a Premium activation code they redeem on the Premium page.
- **Admin access:** discreet `#/admin-login` route (footer "Admin" link). An existing admin
  account keeps working there. **If no admin exists yet:** set `ADMIN_SETUP_CODE` (any secret)
  in Render → Environment, open `#/admin-login` → "Claim admin with setup code", create the
  admin username/email/password once, then remove `ADMIN_SETUP_CODE` from Render. Claiming is
  impossible once an admin exists, and public registration (`POST /api/register`) is rejected.
- **Friends:** sending friend requests (🤝 in random chat) is **Premium-only**
  (server-enforced); accepting/declining a received request is free for everyone.
  Friends appear in each other's Friends inbox and can message later for free.
  Premium guests can also message specific users first. There is no identity search.
- **Replies & reactions:** every message in random chat, channels and the
  Friends inbox has ↩ reply (quoted preview above the composer, quoted block
  in the sent message) and ☺ reactions (❤️ 😂 😮 😢 👍 🔥 — tap to add/change,
  tap again to remove; counts sync in realtime). Server validates the quoted
  message belongs to the same room/channel/thread and the emoji is whitelisted;
  quotes carry only alias + snippet. Channel/DM quotes and reactions persist
  with history; random-chat ones live for the session.
- **Country + presence:** the chat header shows the stranger's country with flag
  (e.g. 🇧🇩 Bangladesh) detected server-side from their IP via ip-api (cached,
  2.5s timeout; private/localhost or lookup failure falls back to their selected
  "My country") plus one clean online/offline dot. Country only — IP addresses
  are never sent to other users. Country also shows in Friends/DM and channels.
- **Premium SVG icons:** all UI chrome (composer, nav, channel cards, buttons,
  Premium crown) uses inline Lucide-style SVG line icons; emojis remain only in
  message content, reactions and sticker/emoji pickers.
- **No profiles:** nobody can view anyone's profile anywhere (free or Premium).
  Every guest gets a **random anime avatar** (`public/avatars/avatar-1..4.png`,
  assigned once, stable per guest) shown in chat/friends/channels/settings.



## 🤖 AI Bot chat (codename_bot)

- **Clearly labelled AI, never a fake human:** entry buttons say "Chat with
  AI Bot", the header shows a random codename with `_bot` suffix (e.g.
  `SilentFox_bot`) plus a **🤖 AI Bot** badge, and the system line states it
  is an AI program. No gendered persona.
- **Auto-join while waiting:** if no stranger is found within ~4 seconds of
  searching, the bot chat opens automatically ("🤖 AI Bot joined while you
  wait — real stranger pelei switch korte parba"). The matchmaking queue
  stays live; when a real stranger matches, a "Real stranger found! Switch
  to stranger" banner appears. End returns to waiting (bot won't auto-rejoin
  that search) or to chat setup for manual bot chat.
- **Brain:** local rule-based engine in `server.js` (`botReply`) — no
  external API key. Easy Banglish (Romanized Bangla) primarily, matching the
  user's language (Bangla script / English too): greetings, name memory,
  jokes, anime/gaming/movies/sports/music/food/study/tech topics with
  follow-ups, feelings, site/Premium/channel help, typing delay 0.8–2s.
  Abuse/sexual/romantic roleplay gets a polite deflection. Voice messages
  get a text reply (bot can't listen yet). Reply/react gestures work.
- **Honest limit:** rule-based, not ChatGPT-level. Upgrade path: swap
  `botReply()` for an LLM API call if an API key is added later.

## 📢 Public channels (Discord-style group chat)

- **14 broad-sector channels** (seeded in `server.js`): **💬 #general, 🎮 #gaming,
  🎬 #movies, 🍥 #anime, 🏆 #sports, 🎵 #music, 📚 #study, 💻 #tech, 😂 #memes,
  🍔 #food, ✈️ #travel, 🏙️ #dhaka, 💼 #jobs, 🆘 #help**. Broad sectors only —
  no sub-sector duplicates (no #free-fire/#pubg-mobile under gaming, no
  #cricket/#football under sports). Routes: `#/channels` (list) and `#/channels/<slug>` (full-screen group chat);
  "Channels" is in the top nav and the mobile bottom nav.
- Everyone can enter as a guest (18+ confirmation, same guest identity — no signup)
  and group-chat in realtime (Socket.IO rooms). Sender is shown only under a **hidden
  codename alias** that is stable for that guest inside that channel and different in
  other channels; real name/guest code/user id are never sent to other guests.
- **History:** last 50 messages per channel are loaded on join, persisted in the
  auto-created `sx_channel_messages` table (local `data/state.json` fallback); storage
  is pruned to the newest 500 messages per channel. Deleting a guest identity also
  deletes their channel messages.
- **Honest counts:** the only number shown is the real count of guests currently inside
  a channel. No fake messages, no fake online/member counts.

## ✨ Minimal design + real online/offline presence (2026-12-19)

- Clean minimal dark glass design (violet→cyan, matching the logo), mobile-first,
  floating pill bottom nav, chat-first landing with a simple setup card.
- **Real presence only:** green Online / grey Offline dots for the random-chat
  stranger (flips live when they disconnect), friends (list + DM header) and
  channel members (avatar dots + per-channel online count).
- The setup/home shows a live **"N people online now"** pill from actual connected
  guest sockets (`GET /api/presence` + socket `presence` broadcasts) — never faked.
- **Safety:** same abuse filter as random chat/DM (flagged channel messages alert the
  admin Telegram bot and count toward auto-suspend), banned/suspended guests cannot
  join or post, anti-spam rate limit (min ~0.6s between posts, 30/min, max 500 chars),
  and a 🚩 report button on every message (goes to the same admin reports queue with a
  snapshot; ban from Telegram with `#ban SX-XXXXXX` as usual).

**Stack:** Node.js + Express + Socket.IO (realtime text chat) + PostgreSQL.
One single app — no build step. Runs on free hosting.

---

## 🚀 Deploy free in ~10 minutes (recommended: Render + Neon)

You need two free accounts (both sign up with GitHub/Google, no card):

### Step 1 — Free database (Neon)
1. Go to **neon.tech** → sign up → **Create project** (name: `anonchatbd`).
2. On the project dashboard, copy the **connection string**. It looks like:
   `postgresql://user:password@ep-xxxx.aws.neon.tech/neondb?sslmode=require`
3. Keep it for Step 3. (Tables are created automatically on first boot.)

### Step 2 — Put the code on GitHub
1. Go to **github.com** → **New repository** → name it `anonchatbd` → Create.
2. Upload this whole folder's contents (GitHub → **uploading an existing file** →
   drag everything in), or with git:
   ```bash
   git init && git add . && git commit -m "AnonChatBD"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/anonchatbd.git
   git push -u origin main
   ```
   ⚠️ Never upload a real `.env` file or the `data/` folder.

### Step 3 — Free web hosting (Render)
1. Go to **render.com** → sign up with GitHub.
2. **New + → Web Service** → connect your `anonchatbd` repository.
3. Settings: **Runtime** Node · **Build command** `npm install` ·
   **Start command** `npm start` · **Instance type** Free.
   (Or choose **New + → Blueprint** — the included `render.yaml` fills this in.)
4. In **Environment**, add:
   | Key | Value |
   |---|---|
   | `DATABASE_URL` | the Neon connection string from Step 1 |
   | `SESSION_SECRET` | any long random text (40+ characters) |
   | `APP_URL` | your Render URL, e.g. `https://anonchatbd.onrender.com` |
5. Click **Create Web Service**. First deploy takes a few minutes.
6. Open your URL — visitors chat as guests immediately. To become admin, set `ADMIN_SETUP_CODE` in Render Environment, open `#/admin-login`, and claim admin once (see Guest mode above). 👑

### Step 4 — Set up your business
1. Admin login (`#/admin-login`) → **Admin → Settings** → your **Telegram link**
   (defaults to `https://t.me/demosbro`). Buy Now Premium sends buyers there.
2. **Admin → Premium Codes** → generate codes (e.g. 30 days, 1 use each).
3. When a user pays you (bKash/Nagad/etc. via Telegram), send them one code.
   They enter it at **Premium → Activate** (or you grant by guest code in the bot) and Premium turns on instantly, server-side, tied to their guest identity/device.
4. Share your Render link with friends. 🎉

### Free-tier honest limits
- **Render free** sleeps after ~15 min without visitors; the next visitor waits
  ~30–60 seconds for wake-up. Fine for starting; upgrade (~$7/mo) removes sleep.
- **Neon free** is plenty for thousands of users at this scale.
- GIF search needs a free **Tenor API key** (`TENOR_API_KEY`).
- Guests have no email/password at all. Only the admin account has a password
  (recovery code shown at admin claim).
- A custom domain (e.g. `anonchatbd.com`) can be added in Render → Settings →
  Custom Domains once you buy one.

### Alternatives
- **Railway** (railway.app): deploy from GitHub, add the same env vars; free trial
  credit, then usage-based. Add a Railway Postgres or keep Neon.
- **Fly.io / Koyeb**: similar Docker/Node deploys; set the same env vars.
- **Vercel is NOT recommended** for this app: Socket.IO needs a long-running
  server, which Vercel's serverless functions don't provide.

---

## 💻 Run locally (testing)

```bash
npm install
npm start
# open http://localhost:3000
```
Without `DATABASE_URL`, data is stored in `data/state.json` (fine for testing,
**not** for public hosting — most free hosts wipe the disk on restart).
To test with Postgres locally, copy `.env.example` to `.env`… note: this app reads
real environment variables, so either export them or run:
`DATABASE_URL=postgresql://... npm start`

**Test the full flow:** open the site in one browser and a private/incognito window →
both confirm 18+ and tap **Start chatting** → you are matched as
guests. Claim admin via `ADMIN_SETUP_CODE` + `#/admin-login`, generate a Premium code in
Admin, and redeem it as a guest.

---

## 🔐 What's inside

- **Guest auth:** anonymous guest token (hashed server-side) + HttpOnly session cookie,
  18+ confirmation, rate limiting. Public registration is rejected by the server; the only
  password login is the discreet admin login (scrypt-hashed, recovery code).
- **Matchmaking:** realtime queue, instant first-available matching — no gender
  or looking-for questions. *Only Bangladesh / Worldwide* scope is respected both
  ways; shared country/language/interests and Premium priority break ties,
  longest-waiting first among equals. Never self-match, blocks/bans respected,
  duplicate/abandoned sessions cleaned up, no fake profiles.
- **Chat:** typing indicator, delivered/seen, timestamps, emoji picker, sticker
  packs (Funny/Love/Reactions/Memes/Animals/Gaming/Animated + Premium-only),
  GIF search (Tenor, optional), image sharing (blurred until tapped),
  reactions, copy, clear chat, themes/wallpapers/font size/sound/notifications.
- **Premium:** codes `SX-PREMIUM-YYYY-XXXXXX` (old `SX-VIP-YYYY-XXXXXX` codes still redeem), admin-configured duration/uses/expiry,
  server-side atomic redemption, auto-expiry,
  sending friend requests, messaging specific users first (friends always message free), priority matching, badge, exclusive stickers, ad-free. The **Buy Now Premium** button forwards buyers to your Telegram link (default @demosbro; Admin → Settings → "Your Telegram link"), where they send their guest code.
- **Unlimited chat:** free and Premium users both chat without daily connection/message caps (admin limit fields treat 0 as unlimited; defaults are 0).
- **Voice messages (Messenger-style):** hold the mic button in the composer to
  record (release to send, slide left to cancel, slide up to lock), max 60s /
  ~1.5MB, in random chat, channels and Friends DM. Playback bubble has
  play/pause, waveform, progress and 1x/1.5x/2x speed; reply/reaction/report
  work on voice bubbles. Server validates audio mime + duration + size.
  Microphone is used only while recording (`microphone=(self)`). There is
  still no video/voice *call*: old video clients are rejected cleanly
  (`#/video` redirects to text chat, `/api/ice` returns 410, WebRTC `signal`
  events are refused, never relayed).
- **Random anime avatars:** every guest is assigned one of 4 anime avatars;
  there is no photo upload and no profile viewing for anyone.
- **Hidden codenames:** in random text chat your real name/username is
  never shown — partners see a random alias (e.g. “Silent Fox #4821”) that
  changes every match, in headers, typing indicator and system messages.
  Partner payloads contain alias + anime avatar + Premium badge only —
  no profile/username/bio/country, for free and Premium viewers alike.
- **Admin:** live stats (real counts only, incl. matches today),
  Premium code management, user
  suspend/ban/role/Premium grant, reports queue with conversation snapshots,
  Telegram link, chat-limit fields (0 = unlimited), announcement, maintenance mode, contact inbox, audit log.
- **Safety:** 18+ gate, report/block, anti-spam rate limits, image type/size
  checks, no permanent chat storage (only report snapshots), Terms/Privacy/Safety pages.

## 🗄️ Database
Tables auto-create on boot: `sx_users`, `sx_sessions`, `sx_vip_codes`,
`sx_reports`, `sx_blocks`, `sx_usage`, `sx_audit`, `sx_contact_messages`, `sx_friends`,
`sx_settings`, `sx_bans`, `sx_flags`, `sx_dm_messages` (JSONB rows — simple and reliable at this scale; see
`schema.sql` for the relational layout if you outgrow it).

## ⚖️ Before public launch
Check your country's laws for 18+ chat platforms (age assurance, privacy,
content moderation). Add automated image/text moderation and a real email
service as you grow. This code is a strong starting point, not legal advice.


---

## ✈️ Telegram admin bot + high-security moderation

Get instant Telegram alerts and ban abusers from your phone:

- **Alerts:** every new guest (guest code, country, IP), admin
  logins, reports filed (with conversation snapshot), flagged abusive/harassing
  messages, Premium code redemptions, and ban/unban actions.
- **Abuse filter:** chat messages are scanned server-side for English + Bangla
  (script and romanized) profanity, sexual harassment/solicitation, threats,
  and contact-info sharing (phone numbers, WhatsApp/Telegram handles, emails).
  Flagged messages alert you instantly; repeat offenders are **auto-suspended**
  (default: 3 flags in 24h — change it in Admin → Settings).
- **Bans that stick:** banning a guest (Admin panel or Telegram `#ban SX-XXXXXX`)
  blocks their **account + known IPs + device fingerprints**. Guest start and socket connections from a banned IP/device are rejected. Manage bans in
  Admin → Bans. (Determined users can still switch network/device/VPN — no
  website can fully prevent that — but casual ban evasion is blocked.)

### Setup (5 minutes, free)
1. In Telegram, open **@BotFather** → send `/newbot` → pick a name and a
   username ending in `bot` → copy the **bot token**.
2. Render → your service → **Environment** → add
   `TELEGRAM_BOT_TOKEN` = the token → deploy/restart.
3. Open your new bot in Telegram and send `/start`. It replies with **your
   chat ID**.
4. Render → Environment → add `TELEGRAM_ADMIN_CHAT_ID` = that ID → redeploy.
   Now only your chat receives alerts and can run commands.
5. Send `/help` to the bot. Commands: `#ban SX-XXXXXX`, `/ban`, `/unban`,
   `/user`, `/users`, `/online`, `/stats`, `/reports`.

### 👑 Grant / remove Premium from Telegram (by guest code)
When a buyer pays you on Telegram, ask for the **guest code** shown on their
Premium page (`SX-XXXXXX`), then send your bot one line:

- `SX-AB12CD #VIP` → Premium for **30 days**
- `SX-AB12CD #Premium 90` → Premium for **90 days** (any number of days)
- `SX-AB12CD #notVIP` → remove Premium immediately
  (also `#notPremium`, `#removePremium`, `/premium SX-AB12CD [days]`, `/unpremium SX-AB12CD`)

The bot replies confirming the guest code and expiry date, and the guest's
site updates to Premium instantly if they are online. Unknown codes get a
"not found" reply. Only your admin chat can do this. (Legacy email-based
commands still work for old accounts.)

The bot uses long polling, so no webhook/public URL setup is needed and it
works on Render's free tier (alerts pause while the free service sleeps and
resume on wake). If `TELEGRAM_BOT_TOKEN` is unset, the bot is off and the
site works normally.

**Privacy note:** alerts go only to your private admin chat. They contain
guest codes, IPs, report snapshots, and excerpts of flagged messages — that is the point of moderation alerts, so keep your
Telegram account secure (enable two-step verification). Guests never see
each other's IPs in the chat UI. The privacy page discloses the IP /
hashed device fingerprint / Telegram alerts to users.
