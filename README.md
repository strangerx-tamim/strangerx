# STRANGERX — Meet. Chat. Connect. 👑

A complete random stranger chat platform: real accounts, random **text** and **video**
(WebRTC) matchmaking, profiles with privacy controls, **Premium activation codes** you sell
via Telegram, unlimited chat for free and Premium users, report/block moderation, and a full **admin dashboard**.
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
   This is where users message you to buy Premium.
2. **Admin → Premium Codes** → generate codes (e.g. 30 days, 1 use each).
3. When a user pays you (bKash/Nagad/etc. via Telegram), send them one code.
   They enter it at **Premium → Activate** and Premium turns on instantly, server-side.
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
stranger** → you are matched. In Admin, generate a Premium code and redeem it as B.

---

## 🔐 What's inside

- **Auth:** scrypt-hashed passwords, HttpOnly session cookies, recovery-code reset,
  account deletion, rate limiting, 18+ confirmation. First account = admin.
- **Matchmaking:** realtime queue, **Looking for** (Female/Male/Anyone, default
  opposite gender) with opposite-gender-weighted matching — males looking for
  females (and vice versa) are matched first, waiting a few seconds for a
  preferred partner before falling back to anyone available, so most matches
  follow the preference depending on who is online (no fake profiles, no
  guaranteed ratio). Country/language/interest preferences, Premium
  priority within tiers, never self-match, blocks respected both ways, duplicate/abandoned
  sessions cleaned up.
- **Chat:** typing indicator, delivered/seen, timestamps, emoji picker, sticker
  packs (Funny/Love/Reactions/Memes/Animals/Gaming/Animated + Premium-only),
  GIF search (Tenor, optional), image sharing (blurred until tapped),
  reactions, copy, clear chat, themes/wallpapers/font size/sound/notifications.
- **Premium:** codes `SX-PREMIUM-YYYY-XXXXXX` (old `SX-VIP-YYYY-XXXXXX` codes still redeem), admin-configured duration/uses/expiry,
  server-side atomic redemption, auto-expiry,
  profile viewing (privacy-respecting), **direct inbox messages** to specific users (free users can reply, only Premium can start), priority matching, badge, exclusive stickers, ad-free. The **Buy Now Premium** button forwards buyers to your Telegram link (Admin → Settings → "Your Telegram link").
- **Unlimited chat:** free and Premium users both chat without daily connection/message caps (admin limit fields treat 0 as unlimited; defaults are 0).
- **Video:** WebRTC with server signaling, camera/mic toggles, switch camera,
  fullscreen, connection + network-quality indicator. Camera/mic only after the
  user taps Start. STUN built in, TURN via env vars.
- **Complete your profile (mandatory):** after signup — and on login for
  existing incomplete accounts — users must add country, a profile picture,
  gender and display name before random chat/video/DM unlock. Admins complete
  it too but always keep Admin panel access. Partner photos are blurred for
  free users (placeholder only; the clear photo is never sent to them) —
  tapping shows “Unlock this benefit with Premium” + Buy Now Premium.
  Premium sees the clear photo only if the partner's privacy allows it.
- **Hidden codenames:** in random text/video chat your real name/username is
  never shown — partners see a random alias (e.g. “Silent Fox #4821”) that
  changes every match, in headers, typing indicator and system messages.
  Identity is revealed only via Premium profile viewing (privacy-allowed
  fields) and the Premium DM inbox. Free partners' API payloads contain the
  alias only.
- **Admin:** live stats (real counts only, incl. matches today by gender pair
  and opposite-gender %), opposite-gender matching toggle/target %/wait
  seconds in Settings, Premium code management, user
  suspend/ban/role/Premium grant, reports queue with conversation snapshots,
  Telegram link, chat-limit fields (0 = unlimited), announcement, maintenance mode, contact inbox, audit log.
- **Safety:** 18+ gate, report/block, anti-spam rate limits, image type/size
  checks, no permanent chat storage (only report snapshots), Terms/Privacy/Safety pages.

## 🗄️ Database
Tables auto-create on boot: `sx_users`, `sx_sessions`, `sx_vip_codes`,
`sx_reports`, `sx_blocks`, `sx_usage`, `sx_audit`, `sx_contact_messages`,
`sx_settings`, `sx_bans`, `sx_flags`, `sx_dm_messages` (JSONB rows — simple and reliable at this scale; see
`schema.sql` for the relational layout if you outgrow it).

## ⚖️ Before public launch
Check your country's laws for 18+ chat platforms (age assurance, privacy,
content moderation). Add automated image/text moderation and a real email
service as you grow. This code is a strong starting point, not legal advice.


---

## ✈️ Telegram admin bot + high-security moderation

Get instant Telegram alerts and ban abusers from your phone:

- **Alerts:** every new signup (username, email, country, age, IP), every login
  (username, IP, time), reports filed (with conversation snapshot), flagged
  abusive/harassing messages, Premium code redemptions, and ban/unban actions.
- **Abuse filter:** chat messages are scanned server-side for English + Bangla
  (script and romanized) profanity, sexual harassment/solicitation, threats,
  and contact-info sharing (phone numbers, WhatsApp/Telegram handles, emails).
  Flagged messages alert you instantly; repeat offenders are **auto-suspended**
  (default: 3 flags in 24h — change it in Admin → Settings).
- **Bans that stick:** banning a user (Admin panel or Telegram `#ban username`)
  blocks their **account + known IPs + device fingerprints**. Register, login
  and socket connections from a banned IP/device are rejected. Manage bans in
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
5. Send `/help` to the bot. Commands: `#ban <username>`, `/ban`, `/unban`,
   `/user`, `/users`, `/online`, `/stats`, `/reports`.

### 👑 Grant / remove Premium from Telegram (by email)
When a buyer pays you on Telegram, ask for the **email they signed up with**,
then send your bot one line:

- `buyer@mail.com #VIP` → Premium for **30 days**
- `buyer@mail.com #Premium 90` → Premium for **90 days** (any number of days)
- `buyer@mail.com #notVIP` → remove Premium immediately
  (also `#notPremium`, `#removePremium`, `/premium <email> [days]`, `/unpremium <email>`)

The bot replies confirming the username, email and expiry date, and the
user's site updates to Premium instantly if they are online. Unknown emails
get a "not found" reply. Only your admin chat can do this.

The bot uses long polling, so no webhook/public URL setup is needed and it
works on Render's free tier (alerts pause while the free service sleeps and
resume on wake). If `TELEGRAM_BOT_TOKEN` is unset, the bot is off and the
site works normally.

**Privacy note:** alerts go only to your private admin chat. They contain
signup/login details (including email and IP), report snapshots, and excerpts
of flagged messages — that is the point of moderation alerts, so keep your
Telegram account secure (enable two-step verification). Other users never see
each other's emails or IPs in the chat UI. The privacy page discloses the IP /
hashed device fingerprint / Telegram alerts to users.
