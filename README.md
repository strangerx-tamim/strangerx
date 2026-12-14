# STRANGERX — Meet. Chat. Connect. 👑

A complete random stranger chat platform: real accounts, random **text** and **video**
(WebRTC) matchmaking, profiles with privacy controls, **VIP activation codes** you sell
via Telegram, daily limits, report/block moderation, and a full **admin dashboard**.
18+ only.

**Stack:** Node.js + Express + Socket.IO (realtime + WebRTC signaling) + PostgreSQL.
One single app — no build step. Runs on free hosting.

---

## 🚀 Deploy free in ~10 minutes (recommended: Render + Neon)

You need two free accounts (both sign up with GitHub/Google, no card):

### Step 1 — Free database (Neon)
1. Go to **neon.tech** → sign up → **Create project** (name: `strangerx`).
2. On the project dashboard, copy the **connection string**. It looks like:
   `postgresql://user:password@ep-xxxx.aws.neon.tech/neondb?sslmode=require`
3. Keep it for Step 3. (Tables are created automatically on first boot.)

### Step 2 — Put the code on GitHub
1. Go to **github.com** → **New repository** → name it `strangerx` → Create.
2. Upload this whole folder's contents (GitHub → **uploading an existing file** →
   drag everything in), or with git:
   ```bash
   git init && git add . && git commit -m "STRANGERX"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/strangerx.git
   git push -u origin main
   ```
   ⚠️ Never upload a real `.env` file or the `data/` folder.

### Step 3 — Free web hosting (Render)
1. Go to **render.com** → sign up with GitHub.
2. **New + → Web Service** → connect your `strangerx` repository.
3. Settings: **Runtime** Node · **Build command** `npm install` ·
   **Start command** `npm start` · **Instance type** Free.
   (Or choose **New + → Blueprint** — the included `render.yaml` fills this in.)
4. In **Environment**, add:
   | Key | Value |
   |---|---|
   | `DATABASE_URL` | the Neon connection string from Step 1 |
   | `SESSION_SECRET` | any long random text (40+ characters) |
   | `APP_URL` | your Render URL, e.g. `https://strangerx.onrender.com` |
5. Click **Create Web Service**. First deploy takes a few minutes.
6. Open your URL — **register the first account: that account becomes ADMIN.** 👑

### Step 4 — Set up your business
1. Log in → **Admin → Settings** → add your **Telegram link** (`https://t.me/yourusername`).
   This is where users message you to buy VIP.
2. **Admin → VIP Codes** → generate codes (e.g. 30 days, 1 use each).
3. When a user pays you (bKash/Nagad/etc. via Telegram), send them one code.
   They enter it at **VIP → Activate** and VIP turns on instantly, server-side.
4. Share your Render link with friends. 🎉

### Free-tier honest limits
- **Render free** sleeps after ~15 min without visitors; the next visitor waits
  ~30–60 seconds for wake-up. Fine for starting; upgrade (~$7/mo) removes sleep.
- **Neon free** is plenty for thousands of users at this scale.
- Video uses free Google STUN. Some networks (strict NAT/mobile data) need a
  **TURN server**: get free credentials at **metered.ca** (free tier) and set
  `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` in Render → Environment.
- GIF search needs a free **Tenor API key** (`TENOR_API_KEY`).
- Email verification/reset emails need an SMTP service. Until then, users reset
  passwords with the **recovery code** shown at registration.
- A custom domain (e.g. `strangerx.com`) can be added in Render → Settings →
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

**Test the full flow:** register account A (becomes admin) in one browser and
account B in a private/incognito window → both tap **Start Random Chat → Find a
stranger** → you are matched. In Admin, generate a VIP code and redeem it as B.

---

## 🔐 What's inside

- **Auth:** scrypt-hashed passwords, HttpOnly session cookies, recovery-code reset,
  account deletion, rate limiting, 18+ confirmation. First account = admin.
- **Matchmaking:** realtime queue, country/language/interest preferences, VIP
  priority, never self-match, blocks respected both ways, duplicate/abandoned
  sessions cleaned up.
- **Chat:** typing indicator, delivered/seen, timestamps, emoji picker, sticker
  packs (Funny/Love/Reactions/Memes/Animals/Gaming/Animated + VIP-only),
  GIF search (Tenor, optional), image sharing (blurred until tapped),
  reactions, copy, clear chat, themes/wallpapers/font size/sound/notifications.
- **VIP:** codes `SX-VIP-YYYY-XXXXXX`, admin-configured duration/uses/expiry,
  server-side atomic redemption, auto-expiry, profile viewing (privacy-respecting),
  higher daily limits, priority matching, badge, exclusive stickers.
- **Daily limits:** connections + messages per day, free vs VIP, reset midnight
  UTC, enforced on the server. Limit hit → VIP upgrade modal.
- **Video:** WebRTC with server signaling, camera/mic toggles, switch camera,
  fullscreen, connection + network-quality indicator. Camera/mic only after the
  user taps Start. STUN built in, TURN via env vars.
- **Admin:** live stats (real counts only), VIP code management, user
  suspend/ban/role/VIP grant, reports queue with conversation snapshots,
  Telegram link, limits, announcement, maintenance mode, contact inbox, audit log.
- **Safety:** 18+ gate, report/block, anti-spam rate limits, image type/size
  checks, no permanent chat storage (only report snapshots), Terms/Privacy/Safety pages.

## 🗄️ Database
Tables auto-create on boot: `sx_users`, `sx_sessions`, `sx_vip_codes`,
`sx_reports`, `sx_blocks`, `sx_usage`, `sx_audit`, `sx_contact_messages`,
`sx_settings` (JSONB rows — simple and reliable at this scale; see
`schema.sql` for the relational layout if you outgrow it).

## ⚖️ Before public launch
Check your country's laws for 18+ chat platforms (age assurance, privacy,
content moderation). Add automated image/text moderation and a real email
service as you grow. This code is a strong starting point, not legal advice.
