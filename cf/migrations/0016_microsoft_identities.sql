CREATE TABLE microsoft_identities (sub TEXT PRIMARY KEY, user TEXT NOT NULL UNIQUE REFERENCES users(id));
