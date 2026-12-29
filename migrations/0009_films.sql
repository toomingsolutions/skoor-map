-- Games that somebody films with EasySportStream: the match there and the key that may change its score. Goes after a week, as it does there.
CREATE TABLE films (
  id TEXT PRIMARY KEY,           -- the game's id, the scoring phone's secret
  match TEXT NOT NULL,
  key TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX films_at ON films (at);
