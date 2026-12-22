-- دخول يدوي (بريد + كلمة مرور) للمنشئين وأصحاب الشركات فقط. الكلمة تُخزَّن مشتقّة PBKDF2 مع ملح لكل حساب.
CREATE TABLE IF NOT EXISTS manual_login(user TEXT PRIMARY KEY REFERENCES users,salt TEXT NOT NULL,hash TEXT NOT NULL,made INTEGER NOT NULL);
