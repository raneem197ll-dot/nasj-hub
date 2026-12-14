-- صور أعمال الطلاب في المهارات والمجتمع (البايتات في KV)
CREATE TABLE IF NOT EXISTS plus_photos(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users,size INTEGER NOT NULL,created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS plus_photos_owner ON plus_photos(owner);
