ALTER TABLE live ADD COLUMN clock TEXT;   -- JSON: which period, how much of it was played when the phone last wrote, and whether it runs
-- What the players call their part of the court ("Väljak 2"). Hidden together with the names.
ALTER TABLE live ADD COLUMN label TEXT;
ALTER TABLE results ADD COLUMN label TEXT;
