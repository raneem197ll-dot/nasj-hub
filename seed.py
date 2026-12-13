from operations import *
def setup_demo(db):
 db.execute("INSERT OR IGNORE INTO users VALUES('founder','founder@example.test','إدارة نسج · طلبات القيادة','',NULL)")
 if not one(db,"SELECT id FROM users WHERE id='multi'"):
  db.execute("INSERT INTO users VALUES('multi','multi@example.test','سارة · قيادة عدة أندية','440071',NULL)")
  for c in ('industry','innovation'):
   owner=one(db,'SELECT owner FROM clubs WHERE id=?',c)['owner']
   for scope,title in [(c,'نائبة النادي'),*(([(one(db,"SELECT id FROM units WHERE c=? AND name='ينبع'",c)['id'],'قائدة ينبع')]) if c=='industry' else [])]:
    db.execute("INSERT INTO members(c,user,unit,position,since) VALUES(?,'multi',?,'عضو',?)",(c,scope,today()))
    g=uid();role=uid()
    db.execute('INSERT INTO roles VALUES(?,?,?,?)',(role,c,title+' · '+role[:6],js(['view','add','approve','members','issue','programs','reports'] if scope==c else ['view','score'])))
    db.execute("INSERT INTO grants VALUES(?,?,'multi',?,?,?,0,0)",(g,c,scope,role,owner))
    db.execute('INSERT INTO teams VALUES(?,?)',(g,'deputy' if scope==c else 'leader'))
 if not one(db,"SELECT id FROM users WHERE id='yanDeputy'"):
  db.execute("INSERT INTO users VALUES('yanDeputy','yanDeputy@example.test','نائبة ينبع','440099',NULL)")
  yan=one(db,"SELECT id FROM units WHERE c='industry' AND name='ينبع' AND kind='branch'")['id']
  db.execute("INSERT INTO members(c,user,unit,position,since) VALUES('industry','yanDeputy',?,'نائبة',?)",(yan,today()))
  role=uid()
  db.execute('INSERT INTO roles VALUES(?,?,?,?)',(role,'industry','نائبة ينبع',js(['view','programs','add','members','score'])))
  db.execute("INSERT INTO grants VALUES(?,'industry','yanDeputy',?,?,'owner',0,0)",(uid(),yan,role))
 db.execute("INSERT OR IGNORE INTO work_access VALUES('student')")
 db.execute("INSERT OR IGNORE INTO teams SELECT id, CASE WHEN user='leader' THEN 'leader' ELSE 'deputy' END FROM grants WHERE user IN ('deputy','leader','yanDeputy') AND c='industry'")
def demo_folders(c,folder):
 if c=='industry':
  p=c
  for n in ['التقارير الأقسام','التقارير','الجودة والامتثال','تقارير الأقسام']:p=folder(p,n)
  for j,n in enumerate(['التدشين والتكريم','معرض حكاية من التاريخ','ملتقى الأندية','اللقاء التعريفي','بوابتك للصناعة – المدينة','بوابتك للصناعة – ينبع · لقاء محمد لقمان','المجلس المهني – المدينة']):
   sub=folder(p,n,j)
   for k,t in enumerate(['التنظيم','التصميم','الإعلام','الابتكار']):folder(sub,t,k)
def seed(db):
 require(TEST and Path(DB).name.startswith('demo') and not one(db,'SELECT id FROM users'))
 names={'firm':'شركة أثر التجريبية','owner':'وسن الأحمدي','deputy':'نائبة المدينة','leader':'الأستاذ لقمان','student':'رنيم الحربي','supervisor':'مشرف النادي','admin':'إدارة الأنشطة','other':'قائدة الابتكار','camera':'لمار العوفي'}
 for i,(u,n) in enumerate(names.items()):db.execute('INSERT INTO users VALUES(?,?,?,?,NULL)',(u,u+'@example.test',n,'44000'+str(i)))
 db.execute('INSERT INTO firms VALUES(?,?)',('firm','شركة أثر التجريبية'))
 db.execute('INSERT INTO challenges VALUES(?,?,?,?,?,?,?)',('first','firm','تحليل تجربة زوار المعرض','قدّمي اقتراحًا عمليًا لقياس رضا الزوار وكيفية تفسير النتائج.',js([['فهم المشكلة',35],['التحليل',40],['وضوح العرض',25]]),(dt.date.fromisoformat(today())+dt.timedelta(days=14)).isoformat(),''))
 for c,title,u in [('industry','نادي رواد الصناعة','owner'),('innovation','نادي الابتكار وريادة الأعمال','other')]:
  db.execute('INSERT INTO clubs VALUES(?,?,?,?,1)',(c,title,u,js({'university':'جامعة طيبة','term':'١٤٤٨ هـ','finance':True,'description':'مساحة تشغيل النادي وقياس مساهمات الطلبة'})))
  city=unit(db,c,c,'branch','المدينة المنورة')
  dept=unit(db,c,city,'department','التسويق والإعلام')
  cam=unit(db,c,dept,'committee','التصوير والمونتاج')
  yan=unit(db,c,c,'branch','ينبع')
  plan=unit(db,c,city,'plan','خطة الفصل الأول')
  event=unit(db,c,cam,'program','بوابتك للصناعة' if c=='industry' else 'معسكر الابتكار',{'goal':'توثيق دور الطلبة في الزيارات','due':today(),'location':'جامعة طيبة'})
  second=unit(db,c,yan,'program','المجلس المهني' if c=='industry' else 'مختبر الأفكار')
  staff=[(u,c,'قائدة النادي'),('student',cam,'عضوة التصوير'),('camera',cam,'عضوة المونتاج')]
  if c=='industry':staff.extend([('deputy',city,'نائبة'),('leader',yan,'قائد ينبع'),('supervisor',c,'مشرف'),('admin',c,'إدارة الأنشطة')])
  for person,s,p in staff:db.execute('INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,?,?)',(c,person,s,p,'2026-09-01'))
  if c=='industry':
   for who,s,ps in [('deputy',city,['view','add','edit','approve','reject','score','programs','reports','files','members','issue','roles','export']),('leader',yan,['view','add','edit','approve','reject','programs','files','reports','score','members']),('supervisor',c,['view','approve','reject','issue','reports']),('admin',c,['view','reports','export','audit'])]:
    i=uid();db.execute('INSERT INTO roles VALUES(?,?,?,?)',(i,c,names[who],js(ps)));db.execute('INSERT INTO grants VALUES(?,?,?,?,?,?,0,0)',(uid(),c,who,s,i,u))
  for j,(person,s,t,skill) in enumerate([('student',event,'توثيق اللقاء بالصور','التكوين البصري'),('camera',event,'مونتاج ملخص الفعالية','تحرير الفيديو'),('student',event,'تسليم تقرير التغطية','تحليل البيانات'),(u,second,'اعتماد جدول الزيارة','التخطيط')]):
   state=['active','submitted','approved','open'][j]
   day=(dt.date.fromisoformat(today())+dt.timedelta(days=[0,1,-2,4][j])).isoformat()
   b={'due':day,'skill':skill,'priority':'عالية' if not j else 'متوسطة','points':5,'details':'راجعي دليل النادي وأرفقي الناتج النهائي.','start':today()+'T16:00','end':today()+'T17:00'}
   if j in (1,2):b.update(evidence='سجل فريق التغطية ومخرجات اللقاء التجريبية',submitted=day)
   if j==2:b.update(earned=8,approvedBy=names[u],approvedAt=day,reason='التنفيذ ٥، الجودة ٣')
   record(db,c,s,'task',t,person,u,b,state)
  record(db,c,city,'meeting','اجتماع قادة اللجان',None,u,{'start':today()+'T10:00','end':today()+'T11:00','due':today()})
  if c=='industry':
   record(db,c,cam,'document','وثيقة ختامية','student','student',{},'requested')
   record(db,c,yan,'task','تنسيق لقاء مرشدي الصناعة','leader',u,{'due':today(),'skill':'التواصل','points':5})
   record(db,c,event,'finance','تجهيز الضيافة','owner',u,{'amount':320,'category':'مصروفات'})
  archive(db,c,demo_folders)
  from core import bridge
  bridge(db,c)
 setup_demo(db)
if __name__=='__main__':
 init()
 with connect() as db: seed(db)
