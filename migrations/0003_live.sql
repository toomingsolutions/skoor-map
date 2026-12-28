-- Games whose players chose to show them live. A row goes when the game ends; one not heard from for 5 minutes is not shown.
CREATE TABLE live (
  id TEXT PRIMARY KEY,           -- the phone's secret for this game: never sent out
  ref TEXT NOT NULL,             -- what others may know it by
  court TEXT NOT NULL,
  sport TEXT NOT NULL,
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  sa INTEGER NOT NULL,
  sb INTEGER NOT NULL,
  at INTEGER NOT NULL,
  masked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX live_at ON live (at);
CREATE INDEX live_court ON live (court);
