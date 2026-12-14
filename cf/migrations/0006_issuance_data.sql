-- نظام الإصدار (مسودة ثم اعتماد) ومركز البيانات. إضافة فقط.
ALTER TABLE certificate_batches ADD COLUMN status TEXT NOT NULL DEFAULT 'issued';
ALTER TABLE certificate_batches ADD COLUMN activity TEXT NOT NULL DEFAULT '';
ALTER TABLE certificate_batches ADD COLUMN program TEXT NOT NULL DEFAULT '';
ALTER TABLE certificate_batches ADD COLUMN held TEXT NOT NULL DEFAULT '';
ALTER TABLE certificate_batches ADD COLUMN skills TEXT NOT NULL DEFAULT '[]';
ALTER TABLE certificate_batches ADD COLUMN approver TEXT;
ALTER TABLE certificates ADD COLUMN program TEXT NOT NULL DEFAULT '';
ALTER TABLE certificates ADD COLUMN shown INTEGER NOT NULL DEFAULT 0;
CREATE INDEX certificate_program ON certificates(program,email,name) WHERE program<>'';
CREATE INDEX certificate_club ON certificate_batches(c,created);
CREATE TABLE certificate_drafts(batch TEXT NOT NULL REFERENCES certificate_batches,position INTEGER NOT NULL,name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',person TEXT REFERENCES users,PRIMARY KEY(batch,position)) WITHOUT ROWID;
CREATE TABLE club_settings(c TEXT NOT NULL REFERENCES clubs,key TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(c,key));
CREATE TABLE export_templates(id TEXT PRIMARY KEY,c TEXT NOT NULL REFERENCES clubs,name TEXT NOT NULL,dataset TEXT NOT NULL,config TEXT NOT NULL,
  author TEXT NOT NULL REFERENCES users,created INTEGER NOT NULL,UNIQUE(c,name));
CREATE TABLE custom_fields(id TEXT PRIMARY KEY,c TEXT NOT NULL REFERENCES clubs,label TEXT NOT NULL,type TEXT NOT NULL,options TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL,UNIQUE(c,label));
CREATE TABLE custom_values(field TEXT NOT NULL REFERENCES custom_fields,user TEXT NOT NULL REFERENCES users,value TEXT NOT NULL,PRIMARY KEY(field,user)) WITHOUT ROWID;
CREATE TABLE pending_members(c TEXT NOT NULL REFERENCES clubs,email TEXT NOT NULL,unit TEXT NOT NULL,position TEXT NOT NULL DEFAULT '',
  extra TEXT NOT NULL DEFAULT '{}',author TEXT NOT NULL REFERENCES users,created INTEGER NOT NULL,PRIMARY KEY(c,email,unit));
CREATE INDEX pending_email ON pending_members(email);
