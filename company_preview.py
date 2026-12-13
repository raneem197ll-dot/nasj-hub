import os,tempfile
tmp=tempfile.TemporaryDirectory()
os.environ.update(NASJ_DEMO='1',NASJ_DB=tmp.name+'/demo.sqlite')
from seed import *
from app import *
from fastapi.testclient import TestClient
init()
with connect() as db:seed(db)
with connect() as db:
 for n in range(1,5):
  person="sampleperson"+str(n);db.execute("INSERT INTO users VALUES(?,?,?,?,NULL)",(person,person+"@example.test","طالب "+str(n),str(n)))
  db.execute("INSERT INTO entries VALUES(?,?,?,?,?,?,?)",("sample"+str(n),"first",person,"أقترح مقارنة أوقات الانتظار في فترتين، ثم قياس أثر تغيير مسار الدخول على رضا الزوار.",week(),now()-72000*n,None))
 db.execute("INSERT OR IGNORE INTO briefs VALUES(?,?)",("first",js({"blind":True})))
 for n,scores in enumerate([[28,23,22],[34,27,21],[29,25,25],[31,29,20]],5):
  person='participant'+str(n)
  db.execute('INSERT INTO users VALUES(?,?,?,?,NULL)',(person,person+'@example.test','مشاركة '+str(n),str(n)))
  db.execute('INSERT INTO entries VALUES(?,?,?,?,?,?,?)',('graded'+str(n),'first',person,'قياس الرضا قبل وبعد تغيير توزيع الأجنحة مع توثيق عدد الإجابات لكل فترة.',week(),now()-360000*n,js(dict(scores=scores,total=sum(scores),note='أضيفي توضيحًا لطريقة اختيار العينة.'))))
 db.execute("INSERT INTO company_notes VALUES('firm','review-sample2',1,?,?)",(now(),js({'g0':'25','feedback0':'تحديد واضح للمشكلة'})))
 db.execute("INSERT INTO evaluation_versions VALUES('sample1',1,'firm',?,?,?,?)",(now(),js({'total':80}),js([]),'راجع تفسير حجم العينة قبل إعادة الاعتماد.'))
 db.execute("INSERT INTO shortlist VALUES('graded6',1)")
samples={}
for role in ["multi","founder","owner","firm"]:
 b=TestClient(app,headers={'X-Nasj':'1'})
 b.get('/review?key='+REVIEW)
 assert b.post(P+'/login',json={'demo':role}).is_success
 payload={}
 for path in [*(["work"] if role=="firm" else []),'session','access',*[prefix+'?club='+club for club in ['innovation','industry'] for prefix in ['state','core']]]:
  r=b.get(P+'/'+path);assert r.is_success
  payload[path]=r.json()
 samples[role]=payload
from integrate import render
page=render(samples).replace("query.get('sample')||'multi'","query.get('sample')||'firm'").replace("window.nasjParams=new URLSearchParams(query)","window.nasjParams=new URLSearchParams(query);if(role==='firm'){active=true;window.nasjParams.set('ops','work')}")
Path('NasjHub-v11.html').write_text(page.replace("query.get('sample')||'firm'","query.get('sample')||'multi'"))
