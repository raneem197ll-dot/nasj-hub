-- الدخول بحساب Google: المعرّف الثابت sub لا البريد
CREATE TABLE identities(sub TEXT PRIMARY KEY, user TEXT NOT NULL UNIQUE REFERENCES users);
CREATE INDEX sessions_user ON sessions(user);
CREATE INDEX attempts_key ON attempts(ip,ts);
