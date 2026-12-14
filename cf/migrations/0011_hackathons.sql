-- الهاكاثونات «قريبًا»: من يريد إشعار الإطلاق، واقتراحات الفرص، وعدد المشاهدين
CREATE TABLE IF NOT EXISTS hack_interest(user TEXT PRIMARY KEY REFERENCES users,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS hack_tips(id TEXT PRIMARY KEY,user TEXT NOT NULL REFERENCES users,url TEXT NOT NULL,url_key TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',state TEXT NOT NULL DEFAULT 'new',created INTEGER NOT NULL,updated INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS hack_tips_once ON hack_tips(user,url_key);
CREATE INDEX IF NOT EXISTS hack_tips_key ON hack_tips(url_key);
CREATE TABLE IF NOT EXISTS hack_views(user TEXT NOT NULL REFERENCES users,day TEXT NOT NULL,PRIMARY KEY(user,day));
