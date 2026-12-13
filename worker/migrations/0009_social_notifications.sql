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
