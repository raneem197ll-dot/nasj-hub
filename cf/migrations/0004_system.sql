-- عدّادات يومية للأحداث المكلفة (بتوقيت UTC مثل حصص Cloudflare)، وسجل أخطاء بلا بيانات مستخدمين
CREATE TABLE usage_daily(day TEXT NOT NULL,k TEXT NOT NULL,n INTEGER NOT NULL,PRIMARY KEY(day,k));
CREATE TABLE error_log(seq INTEGER PRIMARY KEY,ts INTEGER NOT NULL,route TEXT NOT NULL,error TEXT NOT NULL);
-- اللوحة تقرأ الاجتماعات والمنتظِرات فقط دون مسح كل السجلات
CREATE INDEX records_meeting ON records(deleted,c) WHERE kind='meeting';
