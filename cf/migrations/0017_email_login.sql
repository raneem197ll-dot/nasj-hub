CREATE TABLE email_login_links (
  digest TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  email_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  requested_at INTEGER NOT NULL,
  consumed_at INTEGER
);
CREATE INDEX email_login_requested ON email_login_links(requested_at);
CREATE INDEX email_login_email_requested ON email_login_links(email_hash, requested_at);
CREATE INDEX email_login_ip_requested ON email_login_links(ip_hash, requested_at);
