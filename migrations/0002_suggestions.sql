-- What visitors say is wrong or missing. Read by a person, then written into data/edits.json; rows go when handled.
CREATE TABLE suggestions (
  id TEXT PRIMARY KEY,
  court TEXT,                    -- NULL: a court that is missing
  kind TEXT NOT NULL,            -- add, name, sport, place, gone, private, other
  lat REAL,
  lon REAL,
  sports TEXT,                   -- JSON list of indexes into src/sports.mjs
  name TEXT,
  note TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX suggestions_at ON suggestions (at);
DROP TABLE court_reports;
