-- Optional pseudonymous passkey accounts. No email, password or biometric data.
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  recovery_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS member_credentials (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL,
  transports TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS member_credentials_owner ON member_credentials(member_id);
CREATE TABLE IF NOT EXISTS member_sessions (
  token_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS member_sessions_expiry ON member_sessions(expires_at);
CREATE TABLE IF NOT EXISTS member_challenges (
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('register','login','recover')),
  challenge TEXT NOT NULL,
  payload TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS member_challenges_expiry ON member_challenges(expires_at);
CREATE TABLE IF NOT EXISTS member_submissions (
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS member_submissions_owner ON member_submissions(member_id);
CREATE TABLE IF NOT EXISTS member_rewards (
  submission_id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  action_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('correction','new_park','review')),
  target TEXT NOT NULL,
  points INTEGER NOT NULL CHECK(points IN (5,15,30)),
  day TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  UNIQUE(member_id,action_key)
);
CREATE INDEX IF NOT EXISTS member_rewards_owner ON member_rewards(member_id,active);
CREATE TABLE IF NOT EXISTS member_guard (
  ok INTEGER NOT NULL CONSTRAINT member_race CHECK(ok=1)
);
