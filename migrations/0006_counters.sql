-- 'played' goes up whenever a court's number of games changes, so a page fetches the list of played courts only then.
CREATE TABLE counters (name TEXT PRIMARY KEY, n INTEGER NOT NULL);
INSERT INTO counters VALUES ('played', 1);
CREATE TRIGGER played_insert AFTER INSERT ON court_stats BEGIN UPDATE counters SET n = n + 1 WHERE name = 'played'; END;
CREATE TRIGGER played_update AFTER UPDATE ON court_stats BEGIN UPDATE counters SET n = n + 1 WHERE name = 'played'; END;
