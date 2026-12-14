-- إضافات فقط: الإدارة العليا، الإعدادات بإصداراتها، الأحداث، السجل الأمني، البلاغات، التراجع عن الاستيراد
CREATE TABLE user_meta(user TEXT PRIMARY KEY REFERENCES users,created INTEGER NOT NULL DEFAULT 0,last_login INTEGER NOT NULL DEFAULT 0);
CREATE TABLE admin_roles(id TEXT PRIMARY KEY,name TEXT UNIQUE NOT NULL,perms TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE admins(user TEXT PRIMARY KEY REFERENCES users,level TEXT NOT NULL,role TEXT REFERENCES admin_roles,added_by TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE mfa(user TEXT PRIMARY KEY REFERENCES users,nonce TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 0,last_step INTEGER NOT NULL DEFAULT 0,recovery TEXT NOT NULL DEFAULT '[]');
CREATE TABLE mfa_sessions(session TEXT PRIMARY KEY,until INTEGER NOT NULL);
CREATE TABLE settings_versions(seq INTEGER PRIMARY KEY,value TEXT NOT NULL,actor TEXT NOT NULL,reason TEXT NOT NULL,ts INTEGER NOT NULL);
CREATE TABLE club_flags(c TEXT PRIMARY KEY REFERENCES clubs,suspended INTEGER NOT NULL DEFAULT 0,reason TEXT NOT NULL DEFAULT '',actor TEXT NOT NULL,ts INTEGER NOT NULL);
-- أحداث تشغيلية بلا محتوى ولا عناوين شبكة. dedup يمنع الاحتساب مرتين
CREATE TABLE events(seq INTEGER PRIMARY KEY,ts INTEGER NOT NULL,day TEXT NOT NULL,name TEXT NOT NULL,actor TEXT NOT NULL DEFAULT '',club TEXT NOT NULL DEFAULT '',entity TEXT NOT NULL DEFAULT '',n INTEGER NOT NULL DEFAULT 1,dedup TEXT UNIQUE);
CREATE INDEX events_name ON events(name,ts);
CREATE INDEX events_actor ON events(actor,name);
CREATE TABLE event_daily(day TEXT NOT NULL,name TEXT NOT NULL,club TEXT NOT NULL DEFAULT '',n INTEGER NOT NULL,PRIMARY KEY(day,name,club)) WITHOUT ROWID;
CREATE TABLE active_daily(day TEXT NOT NULL,user TEXT NOT NULL,PRIMARY KEY(day,user)) WITHOUT ROWID;
-- السجل الأمني منفصل عن التحليلات
CREATE TABLE security_log(seq INTEGER PRIMARY KEY,ts INTEGER NOT NULL,kind TEXT NOT NULL,user TEXT NOT NULL DEFAULT '',actor TEXT NOT NULL DEFAULT '',detail TEXT NOT NULL DEFAULT '');
CREATE INDEX security_user ON security_log(user,ts);
CREATE TABLE tickets(id TEXT PRIMARY KEY,user TEXT NOT NULL REFERENCES users,kind TEXT NOT NULL,feature TEXT NOT NULL DEFAULT '',rating INTEGER NOT NULL DEFAULT 0,severity TEXT NOT NULL DEFAULT '',priority TEXT NOT NULL DEFAULT '',message TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'new',reply TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL,updated INTEGER NOT NULL);
CREATE INDEX ticket_user ON tickets(user,created);
CREATE INDEX ticket_state ON tickets(state,created);
CREATE TABLE import_runs(id TEXT PRIMARY KEY,c TEXT NOT NULL REFERENCES clubs,kind TEXT NOT NULL,author TEXT NOT NULL,ts INTEGER NOT NULL,added INTEGER NOT NULL,undo TEXT NOT NULL,undone INTEGER);
CREATE INDEX import_club ON import_runs(c,ts);
