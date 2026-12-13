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
