import os;os.environ['NASJ_STRICT_SIGNUP']='0'
# بيانات مشتركة لاختبارات مسار الشركات القديم (test_company و test_quality). فحص المتصفح: check_enterprise_ui.py
from test_core import *
def fixtures():
 with connect() as db:
  for n in range(1,8):
   u='demo'+str(n)
   db.execute('INSERT INTO users VALUES(?,?,?,?,NULL)',(u,u+'@example.test','طالب تجريبي '+str(n),str(n)))
   db.execute('INSERT INTO entries VALUES(?,?,?,?,?,?,?)',('sample'+str(n),'first',u,'أقترح سؤالًا واحدًا عن الرضا عند الخروج، ثم سؤالًا مفتوحًا عن أكبر عائق. أقارن النتائج حسب الفترة وأعرض عدد الردود بجانب كل نسبة.',week(),now()-3600*n,js({'scores':[31,35,20],'total':86,'note':'منهج واضح، أضيفي حجم العينة.'}) if n<=3 else None))
   if n<=2:db.execute('INSERT INTO shortlist VALUES(?,1)',('sample'+str(n),))
  db.execute("INSERT INTO briefs VALUES('first',?)",(js({'blind':True,'deliver':'ملخص التحليل','level':'متوسط','skill':'تحليل البيانات','effort':'ساعتان'}),))
