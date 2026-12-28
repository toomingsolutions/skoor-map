CREATE TABLE results (
  id TEXT PRIMARY KEY,           -- made by the phone, so a retried save cannot count twice
  court TEXT NOT NULL,
  sport TEXT NOT NULL,
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  sa INTEGER NOT NULL,
  sb INTEGER NOT NULL,
  at INTEGER NOT NULL,           -- ms; only the day is ever sent out
  masked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX results_court_at ON results (court, at DESC);
CREATE INDEX results_at ON results (at);
-- One row per court at most, so the map never reads the results table.
CREATE TABLE court_stats (
  court TEXT PRIMARY KEY,
  matches INTEGER NOT NULL DEFAULT 0,
  sign INTEGER NOT NULL DEFAULT 0,    -- 1 once a QR sign is up (set by hand)
  hidden INTEGER NOT NULL DEFAULT 0   -- 1 takes the court off the map (set by hand)
);
CREATE TABLE court_reports (
  court TEXT NOT NULL,
  kind TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 1,
  last_at INTEGER NOT NULL,
  PRIMARY KEY (court, kind)
);
