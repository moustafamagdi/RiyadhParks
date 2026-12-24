-- D1 runs migrations transactionally. The old answers and both cascade links survive the table replacement.
CREATE TABLE visit_answers_next (
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  park_id TEXT NOT NULL,
  question TEXT NOT NULL CHECK(question IN ('surface','restrooms','fenced','kids','walking','parking','shade')),
  answer TEXT NOT NULL CHECK((question='shade' AND answer IN ('present','full','partial','none')) OR (question<>'shade' AND answer IN ('sand','rubber','yes','no'))),
  period TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  UNIQUE(member_id,park_id,question,period)
);
INSERT INTO visit_answers_next (submission_id,member_id,park_id,question,answer,period,submitted_at)
SELECT submission_id,member_id,park_id,question,answer,period,submitted_at FROM visit_answers;
DROP TABLE visit_answers;
ALTER TABLE visit_answers_next RENAME TO visit_answers;
CREATE INDEX visit_answers_recent ON visit_answers(submitted_at,park_id,question);
