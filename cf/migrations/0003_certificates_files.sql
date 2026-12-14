-- الملفات: البيانات الوصفية في D1 (متسقة فورًا)، والمحتوى في KV بمفتاح من بصمة المحتوى فلا يتغير أبدًا
CREATE TABLE stored_files(id TEXT PRIMARY KEY,c TEXT NOT NULL REFERENCES clubs,scope TEXT NOT NULL,author TEXT NOT NULL REFERENCES users,
  purpose TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,hash TEXT NOT NULL,created INTEGER NOT NULL,deleted INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX stored_dedupe ON stored_files(c,author,hash,purpose) WHERE deleted=0;
CREATE INDEX stored_club ON stored_files(c,deleted,created);
CREATE INDEX stored_author ON stored_files(author,deleted);
CREATE TABLE certificate_batches(id TEXT PRIMARY KEY,c TEXT NOT NULL REFERENCES clubs,scope TEXT NOT NULL,title TEXT NOT NULL,layout TEXT NOT NULL,
  template TEXT REFERENCES stored_files,issuer TEXT NOT NULL REFERENCES users,request TEXT NOT NULL,created INTEGER NOT NULL,UNIQUE(c,request));
CREATE TABLE certificates(token TEXT PRIMARY KEY,batch TEXT NOT NULL REFERENCES certificate_batches,position INTEGER NOT NULL,name TEXT NOT NULL,
  person TEXT REFERENCES users,revoked INTEGER NOT NULL DEFAULT 0,reason TEXT NOT NULL DEFAULT '',replaces TEXT,issued INTEGER NOT NULL);
CREATE INDEX certificate_batch ON certificates(batch,position);
CREATE INDEX certificate_person ON certificates(person,revoked);
CREATE INDEX leadership_user ON leadership(user,state);
CREATE INDEX records_state ON records(state,deleted,updated);
CREATE INDEX members_user ON members(user,state);
CREATE INDEX audit_club ON audit(c,seq);
