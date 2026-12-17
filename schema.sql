-- STRANGERX database schema (auto-applied on boot by server.js).
-- Collections are stored as JSONB documents for simplicity at small/medium scale.
-- If you outgrow this, migrate each JSONB field to typed columns using the
-- field lists in README.md / server.js (users, vip_codes, reports, ...).

CREATE TABLE IF NOT EXISTS sx_users            (id TEXT PRIMARY KEY, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS sx_sessions         (id TEXT PRIMARY KEY, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS sx_vip_codes        (id TEXT PRIMARY KEY, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS sx_reports          (id TEXT PRIMARY KEY, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS sx_blocks           (id TEXT PRIMARY KEY, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS sx_usage            (id TEXT PRIMARY KEY, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS sx_audit            (id TEXT PRIMARY KEY, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS sx_contact_messages (id TEXT PRIMARY KEY, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS sx_settings         (id TEXT PRIMARY KEY, data JSONB NOT NULL);

CREATE INDEX IF NOT EXISTS idx_sx_users_email    ON sx_users ((data->>'email'));
CREATE INDEX IF NOT EXISTS idx_sx_users_username ON sx_users ((lower(data->>'username')));
CREATE INDEX IF NOT EXISTS idx_sx_codes_code     ON sx_vip_codes ((data->>'code'));
CREATE INDEX IF NOT EXISTS idx_sx_reports_status ON sx_reports ((data->>'status'));
CREATE TABLE IF NOT EXISTS sx_bans             (id TEXT PRIMARY KEY, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS sx_flags            (id TEXT PRIMARY KEY, data JSONB NOT NULL);
-- bans: {type: account|ip|device, value, userId, username, source, reason, at, active}
-- flags: {userId, username, partner, categories[], excerpt, at}
-- Telegram polling offset lives in sx_settings data (telegramOffset).
CREATE TABLE IF NOT EXISTS sx_dm_messages      (id TEXT PRIMARY KEY, data JSONB NOT NULL);
-- dm_messages: {threadId, fromId, toId, body, at, readAt} — Premium-started direct inbox threads.
CREATE TABLE IF NOT EXISTS sx_matches         (id TEXT PRIMARY KEY, data JSONB NOT NULL);
-- matches: {date, at, mode, pair: mf|mm|ff|other, genders[]} — admin matchmaking stats.
-- users also carry gender + lookingFor (female|male|anyone); settings carry
-- oppositeGenderMatching / oppositeGenderTargetPct / preferredWaitSeconds.
CREATE TABLE IF NOT EXISTS sx_friends          (id TEXT PRIMARY KEY, data JSONB NOT NULL);
-- friends: {aId, bId, at} — mutual-consent friends from random chat (guest identities).
-- users in guest mode: {guest:true, guestCode:'SX-XXXXXX', guestTokenHash, gender, lookingFor, country, vipUntil, ...}
-- Public signup/login is disabled; only the admin account has email/password.
