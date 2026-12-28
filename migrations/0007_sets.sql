-- Games kept by a sport's own rules: the sets as JSON pairs, and for a live one the points as shown ("40", "Ad").
ALTER TABLE results ADD COLUMN sets TEXT;
ALTER TABLE live ADD COLUMN sets TEXT;
ALTER TABLE live ADD COLUMN pts TEXT;
