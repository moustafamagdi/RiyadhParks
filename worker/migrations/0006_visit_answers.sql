CREATE TABLE IF NOT EXISTS visit_answers (
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  park_id TEXT NOT NULL,
  question TEXT NOT NULL CHECK(question IN ('surface','restrooms','fenced')),
  answer TEXT NOT NULL CHECK(answer IN ('sand','rubber','yes','no')),
  period TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  UNIQUE(member_id,park_id,question,period)
);
CREATE INDEX IF NOT EXISTS visit_answers_recent ON visit_answers(submitted_at,park_id,question);
CREATE TABLE IF NOT EXISTS visit_guard(ok INTEGER NOT NULL CONSTRAINT visit_queue_full CHECK(ok=1));
