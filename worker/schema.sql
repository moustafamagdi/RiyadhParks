-- RiyadhParks Community API schema (Cloudflare D1)
CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('correction','new_park','review')),
  park_id TEXT,
  payload TEXT NOT NULL,               -- JSON: {fields} | {park} | {rating,text,author}
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  note TEXT NOT NULL DEFAULT '',
  submitted_at TEXT NOT NULL,
  decided_at TEXT,
  approved_target TEXT
);
CREATE INDEX IF NOT EXISTS idx_sub_status ON submissions(status, submitted_at DESC);

CREATE TABLE IF NOT EXISTS overrides (
  park_id TEXT NOT NULL,
  field TEXT NOT NULL,
  value TEXT NOT NULL,                 -- JSON-encoded value
  PRIMARY KEY (park_id, field)
);

CREATE TABLE IF NOT EXISTS added_parks (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,                  -- JSON park object
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  park_id TEXT NOT NULL,
  author TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text TEXT NOT NULL,
  ts TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reviews_park ON reviews(park_id);

CREATE TABLE IF NOT EXISTS history (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  actor TEXT NOT NULL,
  kind TEXT NOT NULL,
  target TEXT,
  summary TEXT,
  ref_id TEXT,
  before_json TEXT,
  after_json TEXT,
  reverted INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_history_target ON history(target,seq);

CREATE TABLE IF NOT EXISTS rate_limits (
  ip_hash TEXT NOT NULL,
  bucket TEXT NOT NULL,                -- e.g. "h:123456" / "d:12345"
  count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (ip_hash, bucket)
);

CREATE INDEX IF NOT EXISTS idx_rate_expires ON rate_limits(expires_at);
CREATE INDEX IF NOT EXISTS idx_review_latest ON reviews(park_id,ts DESC,id DESC);

-- Optimistic revision check inside every admin write transaction. A false
-- guard triggers a constraint error, so no later statement can take effect.
CREATE TABLE IF NOT EXISTS admin_revision (
  id INTEGER PRIMARY KEY CHECK (id=1),
  rev INTEGER NOT NULL
);
INSERT OR IGNORE INTO admin_revision VALUES (1,0);
CREATE TABLE IF NOT EXISTS transaction_guard (
  ok INTEGER NOT NULL CONSTRAINT stale_admin_revision CHECK (ok=1)
);

-- Anonymous daily action totals. No event-level visitor records.
CREATE TABLE IF NOT EXISTS analytics_daily (
  day TEXT NOT NULL,
  park_id TEXT NOT NULL,
  event TEXT NOT NULL CHECK(event IN ('park_open','directions_click')),
  count INTEGER NOT NULL DEFAULT 0 CHECK(count >= 0),
  PRIMARY KEY(day,park_id,event)
);
