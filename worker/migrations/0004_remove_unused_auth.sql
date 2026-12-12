-- One-time cleanup before launch. Refuse to reset a populated account table.
CREATE TABLE auth_cleanup_guard(ok INTEGER CHECK(ok=1));
INSERT INTO auth_cleanup_guard SELECT CASE WHEN (SELECT COUNT(*) FROM members)=0 THEN 1 ELSE 0 END;
DROP TABLE IF EXISTS member_credentials;
DROP TABLE IF EXISTS member_challenges;
DROP TABLE members;
CREATE TABLE members (
  id TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
DROP TABLE auth_cleanup_guard;
