-- Tournaments: everybody plays everybody once. They go 90 days after their day, as results do.
CREATE TABLE cups (
  id TEXT PRIMARY KEY,           -- the organiser's secret, made by their phone: never sent out
  ref TEXT NOT NULL UNIQUE,      -- what others know it by: skoor.ee/t/<ref>
  scorer TEXT NOT NULL,          -- the secret in the link for those who keep the scores
  court TEXT NOT NULL,
  sport TEXT NOT NULL,
  name TEXT NOT NULL,
  day TEXT NOT NULL,             -- 2027-06-05
  start INTEGER NOT NULL,        -- minutes after midnight
  minutes INTEGER NOT NULL,      -- from one turn to the next
  format TEXT NOT NULL,          -- JSON: {}, {bestOf, to} or {per: {periods, minutes}}
  teams TEXT NOT NULL,           -- JSON: names
  games TEXT NOT NULL,           -- JSON: [first team, second team, turn, court], as src/cup.mjs worked them out that day
  at INTEGER NOT NULL,
  masked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX cups_court ON cups (court, day);
CREATE TABLE cup_results (
  cup TEXT NOT NULL,             -- cups.ref
  n INTEGER NOT NULL,            -- which of its games
  sa INTEGER NOT NULL,
  sb INTEGER NOT NULL,
  sets TEXT,
  PRIMARY KEY (cup, n)
);
-- Which tournament's game a live one is: "<ref>/<n>".
ALTER TABLE live ADD COLUMN cup TEXT;
