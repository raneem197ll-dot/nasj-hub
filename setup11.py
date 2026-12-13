from store import init,connect,one,TEST
from invite import issue
import re
def setup():
 if TEST:raise RuntimeError('workspace requires NASJ_DEMO=0')
 init()
 with connect() as db:
  if not one(db,'SELECT person FROM founder_invites WHERE person IS NOT NULL'):
   email=input('اكتبي بريد المنشئة لتجهيز دعوة محلية خاصة ثم اضغطي إدخال\n').strip().lower()
   if not re.fullmatch('[^ @]+@[^ @]+[.][^ @]+',email) or one(db,'SELECT id FROM users WHERE email=?',email):
    raise SystemExit('اختاري بريدًا صالحًا غير مسجّل.')
   print('اختاري حساب جديد ثم عندي دعوة منشئ. استخدمي هذا الرمز خلال نصف ساعة واحتفظي به لنفسك.\n',issue(db,email))
if __name__=='__main__':setup()
