-- results.id is now the saving phone's secret (it may hide or delete its game); others know a game by ref.
ALTER TABLE results ADD COLUMN ref TEXT;
UPDATE results SET ref = lower(hex(randomblob(16))), id = lower(hex(randomblob(16)));
CREATE INDEX results_ref ON results (ref);
-- masked, in results and live: 0 names shown, 1 hidden, 2 shown and checked by us (reports no longer hide them).
CREATE TABLE reports (
  ref TEXT NOT NULL,
  who TEXT NOT NULL,             -- keyed hash of the address and this game: only tells two people apart
  at INTEGER NOT NULL,
  PRIMARY KEY (ref, who)
);
CREATE TABLE secrets (name TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO secrets VALUES ('reports', lower(hex(randomblob(32))));
