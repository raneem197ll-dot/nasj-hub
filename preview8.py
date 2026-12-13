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
Path('NasjHub-Overview.html').write_text(render(samples))
