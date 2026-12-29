-- A live game that is being filmed right now: shown as a small camera, without the video or its link.
ALTER TABLE live ADD COLUMN filmed INTEGER NOT NULL DEFAULT 0;
