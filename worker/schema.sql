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

-- Optional Google accounts. No email or profile data retained.
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  leaderboard_visible INTEGER NOT NULL DEFAULT 0 CHECK(leaderboard_visible IN (0,1))
);
CREATE UNIQUE INDEX IF NOT EXISTS member_public_alias ON members(lower(alias)) WHERE leaderboard_visible=1;
CREATE TABLE IF NOT EXISTS member_sessions (
  token_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS member_sessions_expiry ON member_sessions(expires_at);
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

CREATE TABLE IF NOT EXISTS visit_answers (
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  park_id TEXT NOT NULL,
  question TEXT NOT NULL CHECK(question IN ('surface','restrooms','fenced','kids','walking','parking','shade')),
  answer TEXT NOT NULL CHECK((question='shade' AND answer IN ('present','full','partial','none')) OR (question<>'shade' AND answer IN ('sand','rubber','yes','no'))),
  period TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  UNIQUE(member_id,park_id,question,period)
);
CREATE INDEX IF NOT EXISTS visit_answers_recent ON visit_answers(submitted_at,park_id,question);
CREATE TABLE IF NOT EXISTS visit_guard(ok INTEGER NOT NULL CONSTRAINT visit_queue_full CHECK(ok=1));
CREATE TABLE IF NOT EXISTS member_share_links (
 member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
 code TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS member_share_visits (
 member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 visitor_hash TEXT NOT NULL,
 ip_hash TEXT NOT NULL,
 day TEXT NOT NULL,
 points INTEGER NOT NULL DEFAULT 2 CHECK(points=2),
 PRIMARY KEY(member_id,visitor_hash),
 UNIQUE(member_id,ip_hash,day)
);

CREATE TABLE IF NOT EXISTS social_friend_invites (
 code TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS social_invite_owner ON social_friend_invites(owner_id,expires_at);
CREATE TABLE IF NOT EXISTS social_friends (
 a TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 b TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 created_at INTEGER NOT NULL, PRIMARY KEY(a,b), CHECK(a<b)
);
CREATE TABLE IF NOT EXISTS social_trips (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 title TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL,
 final_park TEXT
);
CREATE TABLE IF NOT EXISTS social_trip_members (
 trip_id TEXT NOT NULL REFERENCES social_trips(id) ON DELETE CASCADE,
 member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 status TEXT NOT NULL CHECK(status IN ('pending','joined')),
 preferences TEXT, vote TEXT, PRIMARY KEY(trip_id,member_id)
);
CREATE INDEX IF NOT EXISTS social_members_owner ON social_trip_members(member_id,trip_id);
CREATE TABLE IF NOT EXISTS social_guard(ok INTEGER NOT NULL CONSTRAINT social_stale CHECK(ok=1));

CREATE TABLE IF NOT EXISTS social_friend_requests (
 id TEXT PRIMARY KEY,
 invite_code TEXT NOT NULL REFERENCES social_friend_invites(code) ON DELETE CASCADE,
 sender_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 recipient_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','rejected')),
 created_at INTEGER NOT NULL,
 UNIQUE(invite_code,sender_id,recipient_id),CHECK(sender_id<>recipient_id)
);
CREATE TABLE IF NOT EXISTS social_notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 recipient_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 actor_id TEXT REFERENCES members(id) ON DELETE SET NULL,
 kind TEXT NOT NULL CHECK(kind IN ('friend_request','friend_accepted','trip_invite','trip_joined','trip_vote','trip_finalized','trip_preferences')),
 trip_id TEXT REFERENCES social_trips(id) ON DELETE CASCADE,
 request_id TEXT REFERENCES social_friend_requests(id) ON DELETE CASCADE,
 event_key TEXT NOT NULL UNIQUE,
 created_at INTEGER NOT NULL,read_at INTEGER
);
CREATE INDEX IF NOT EXISTS social_notifications_owner ON social_notifications(recipient_id,id DESC);
CREATE INDEX IF NOT EXISTS social_requests_owner ON social_friend_requests(recipient_id,status);
