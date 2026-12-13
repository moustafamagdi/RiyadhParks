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
