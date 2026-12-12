ALTER TABLE members ADD COLUMN leaderboard_visible INTEGER NOT NULL DEFAULT 0 CHECK(leaderboard_visible IN (0,1));
CREATE UNIQUE INDEX member_public_alias ON members(lower(alias)) WHERE leaderboard_visible=1;
