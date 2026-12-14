-- تقارير العمادة: مسودة ثم اعتماد بلقطة ثابتة من الأرقام
CREATE TABLE reports(id TEXT PRIMARY KEY,c TEXT NOT NULL REFERENCES clubs,scope TEXT NOT NULL,title TEXT NOT NULL,template TEXT NOT NULL DEFAULT '',
  filters TEXT NOT NULL,fields TEXT NOT NULL,photos TEXT NOT NULL DEFAULT '[]',status TEXT NOT NULL DEFAULT 'draft',snapshot TEXT,
  author TEXT NOT NULL REFERENCES users,approver TEXT,created INTEGER NOT NULL,updated INTEGER NOT NULL,rev INTEGER NOT NULL DEFAULT 1);
CREATE INDEX reports_club ON reports(c,updated);
