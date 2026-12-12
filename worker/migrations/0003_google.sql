CREATE TABLE IF NOT EXISTS member_google_identities (
  subject TEXT PRIMARY KEY,
  member_id TEXT NOT NULL UNIQUE REFERENCES members(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS member_google_flows (
  token_hash TEXT PRIMARY KEY,
  nonce_hash TEXT NOT NULL,
  member_id TEXT REFERENCES members(id) ON DELETE CASCADE,
  session_hash TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS member_google_flow_expiry ON member_google_flows(expires_at);
