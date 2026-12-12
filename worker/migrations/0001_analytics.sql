-- Additive migration: does not alter park data, submissions or moderation history.
CREATE TABLE IF NOT EXISTS analytics_daily (
  day TEXT NOT NULL,
  park_id TEXT NOT NULL,
  event TEXT NOT NULL CHECK(event IN ('park_open','directions_click')),
  count INTEGER NOT NULL DEFAULT 0 CHECK(count >= 0),
  PRIMARY KEY(day,park_id,event)
);
