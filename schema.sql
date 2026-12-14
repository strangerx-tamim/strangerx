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
