-- إضافات فقط: لا حذف ولا إعادة بناء لأي جدول
-- بريد صاحب الشهادة، لتُربط بحسابه إن سجّل بعد إصدارها
ALTER TABLE certificates ADD COLUMN email TEXT NOT NULL DEFAULT '';
CREATE INDEX certificate_unclaimed ON certificates(email) WHERE person IS NULL;
-- رمز استعادة حساب لمرة واحدة: يربط الحساب نفسه بحساب Google جديد
CREATE TABLE account_recovery(code TEXT PRIMARY KEY,user TEXT NOT NULL REFERENCES users,email TEXT NOT NULL,issuer TEXT NOT NULL,expires INTEGER NOT NULL,used INTEGER);
