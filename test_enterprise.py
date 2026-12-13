import os;os.environ['NASJ_STRICT_SIGNUP']='0'
"""مساحة الشركات: الإخفاء، التسجيل، الأدوار، العزل، التزامن، الحدود، وحمل ١٠×١٠٠×١٥."""
import os,json,time,io,threading
os.environ.update(NASJ_DEMO='1',NASJ_DB='/tmp/demo_ent.sqlite',NASJ_URL='http://testserver',NASJ_REVIEW_KEY='k')
for f in ('/tmp/demo_ent.sqlite','/tmp/demo_ent.sqlite-wal','/tmp/demo_ent.sqlite-shm'):
 if os.path.exists(f):os.remove(f)
from seed import init,seed
init()
from fastapi.testclient import TestClient
from app import app
from store import connect,one,rows,ph,now,js,today,uid
with connect() as db:seed(db)
import datetime as dt
P='/api/nasj';H={'X-Nasj':'1','Origin':'http://testserver'}
def client(email=None,founder=False):
 c=TestClient(app,headers=H)
 if founder:
  assert c.get('/review?key=k',follow_redirects=False).status_code in (302,307)
  r=c.post(P+'/login',json={'demo':'founder'});assert r.status_code==200,r.text
 elif email:
  r=c.post('/api/login',json={'email':email,'password':'local-123456'});assert r.status_code==200,r.text
 return c
def user(i,email,name):
 with connect() as db:db.execute('INSERT OR IGNORE INTO users(id,email,name,student,password) VALUES(?,?,?,?,?)',(i,email,name,i,ph.hash('local-123456')))
def get(c,path,code=200):
 r=c.get(P+path);assert r.status_code==code,(path,r.status_code,r.text[:300]);return r.json() if 'json' in r.headers.get('content-type','') else r
def post(c,path,expect=200,/,**d):
 r=c.post(P+path,json=d);assert r.status_code==expect,(path,d.get('action'),r.status_code,r.text[:300]);return r.json()
user('rep','hr@acme-co.example','ممثلة الشركة');user('free','someone@gmail.com','بريد شخصي')
for i in range(1,8):user('st%d'%i,'st%d@uni.example'%i,'طالبة %d'%i)
user('rev','rev@acme-co.example','مقيّمة');user('apr','apr@acme-co.example','معتمد');user('rep2','hr@other-co.example','ممثل ثانٍ')
F=client(founder=True);rep=client('hr@acme-co.example');free=client('someone@gmail.com');S=client('st1@uni.example')

# ١) الإخفاء
for c in (rep,S):
 get(c,'/challenges',404);assert get(c,'/companies')['visible'] is False;get(c,'/company',404);post(c,'/companies',404,action='apply',company='x')
 post(c,'/companies',404,action='toggle',open=True);get(c,'/companies/admin',404)
assert get(F,'/companies')['visible']
# ٢) تجربة المنشئة المعزولة قبل الإطلاق
sb=post(F,'/companies',action='sandbox')['firm']
d=get(F,'/company?firm=%s&s=dashboard&days=0'%sb);assert d['sandbox'] and d['data']['kpis']
q=get(F,'/company?firm=%s&s=queue'%sb)['data'];assert q['total']>0
for s in ('challenges','builder','team','insights','partners','reports','settings','appeals'):get(F,'/company?firm=%s&s=%s'%(sb,s))
post(F,'/company',firm=sb,action='prefs',as_role='reviewer');assert get(F,'/company?firm=%s'%sb)['role']=='reviewer'
post(F,'/company',403,firm=sb,action='auto');post(F,'/company',firm=sb,action='prefs',as_role='admin')
assert any(c['sandbox'] for c in get(F,'/challenges')['items'])
get(F,'/challenges');assert post(F,'/companies',action='sandbox',reset=True)['firm']==sb
print('PASS مخفية، وتجربة المنشئة معزولة وقابلة لإعادة الضبط')

# ٣) الفتح والتسجيل والتوثيق
post(F,'/companies',action='toggle',open=True)
assert not any(c['sandbox'] for c in get(S,'/challenges')['items']);get(S,'/challenges/%s-ch0'%sb,404)
info=dict(action='apply',company='أكمي',sector='تقنية',rep='ممثلة',title='موارد بشرية',skills=['التسويق'])
post(free,'/companies',422,**info);a=post(rep,'/companies',**info)['id'];post(rep,'/companies',409,**info)
post(F,'/companies',422,action='decide',id=a,approve=True,confirm='wrong@x.y')
post(F,'/companies',action='decide',id=a,approve=True,confirm='hr@acme-co.example')
assert get(rep,'/company')['role']=='admin'
# ٤) الدعوات والأدوار
post(rep,'/company',422,action='invite',email='x@gmail.com',role='reviewer')
link=post(rep,'/company',action='invite',email='rev@acme-co.example',role='reviewer',specialties=['التسويق'],capacity=300)['url']
code=link.split('invite=')[1]
post(S,'/companies',403,action='accept',code=code)
rev=client('rev@acme-co.example');firm=post(rev,'/companies',action='accept',code=code)['firm'];post(rev,'/companies',404,action='accept',code=code)
code=post(rep,'/company',action='invite',email='apr@acme-co.example',role='approver')['url'].split('invite=')[1]
apr=client('apr@acme-co.example');post(apr,'/companies',action='accept',code=code)
print('PASS تسجيل بريد الشركة، تفعيل يدوي، دعوة بالبريد نفسه وعلى نطاق الشركة')

# ٥) منشئ التحديات
due=(dt.date.fromisoformat(today())+dt.timedelta(days=10)).isoformat()
base=dict(action='publish',title='خطة نمو لمنتج طلابي',details='وصف مفصل للمشكلة والسياق والقيود المطلوبة من المشارك.',deliver='تحليل الجمهور وخطة وقياس',types=['text','file','link'],
 skills=['التسويق'],due=due,mode='staged',blind=True,pass_mark=60,autoassign=True,rubric=[{'name':'فهم الجمهور','weight':40,'levels':[{'label':'ضعيف','points':10},{'label':'ممتاز','points':40}]},{'name':'واقعية الخطة','weight':60}])
post(rep,'/company',422,**dict(base,rubric=[{'name':'أ','weight':90}]))
post(rep,'/company',422,**dict(base,rubric=[{'name':'أ','weight':100,'levels':[{'label':'x','points':101}]}]))
post(rep,'/company',422,**dict(base,types=[]))
post(rev,'/company',403,**base);post(S,'/company',404,**base)
i=post(rep,'/company',key='draft-1',**base)['id'];assert post(rep,'/company',key='draft-1',**base)['repeated']
assert post(rep,'/company',action='check',**{k:v for k,v in base.items() if k!='action'})['errors']==[]
sched=post(rep,'/company',**dict(base,title='تحدٍ مجدول للمستقبل',publish_at=(dt.date.fromisoformat(today())+dt.timedelta(days=2)).isoformat()))['id']
assert sched not in [c['id'] for c in get(S,'/challenges')['items']];get(S,'/challenges/'+sched,404)
up=post(rep,'/company',**dict(base,title='مسودة مستوردة',)) ['id']
r=rep.post(P+'/company/import',data={'firm':firm},files={'file':('c.csv','دقة,60\nوضوح,40','text/csv')});assert r.json()['rubric'][0]['weight']==60,r.text
assert post(rep,'/company',action='assist-draft',brief='نريد رفع تسجيل الطلاب في ورشنا.',template='business')['rubric']
print('PASS فحص الأوزان والمستويات على الخادم، منع التكرار، الجدولة، الاستيراد')

# ٦) المشاركة والملفات والحدود
def upload(c,ch,name,raw,code=200):
 r=c.post(P+'/challenges/%s/file'%ch,files={'file':(name,raw,'application/octet-stream')});assert r.status_code==code,(name,r.text);return r.json()
upload(S,i,'x.exe',b'MZ',422);upload(S,i,'x.png',b'not png',422);upload(S,i,'big.txt',b'a'*6_000_001,422)
fid=upload(S,i,'خطة-طالبة 1.txt','تحليل الجمهور: طلاب. خطة وقياس أسبوعي.'.encode())['id']
upload(S,i,'p.html',b'<script>alert(1)</script>');
S2=client('st2@uni.example');post(S2,'/challenges',409,action='submit',id=i,work='x',files=[fid],terms=True)
post(S,'/challenges',422,action='submit',id=i,work='x');post(S,'/challenges',422,action='submit',id=i,links=['javascript:1'],terms=True)
e=post(S,'/challenges',action='submit',id=i,work='تحليل الجمهور وخطة تسويق أسبوعية بمؤشرات واضحة للقياس.',files=[fid],terms=True)['id']
post(S,'/challenges',409,action='submit',id=i,work='ثانية',terms=True)
post(S,'/challenges',action='submit',id=up,work='x',terms=True)
third=post(rep,'/company',**dict(base,title='تحدٍ ثالث للحدود'))['id'];fourth=post(rep,'/company',**dict(base,title='تحدٍ رابع للحدود'))['id']
post(S,'/challenges',action='submit',id=third,work='x',terms=True);post(S,'/challenges',409,action='submit',id=fourth,work='x',terms=True)
r=S.get(P+'/submission-file/'+fid);assert r.status_code==200 and 'text/plain' in r.headers['content-type'] and 'sandbox' in r.headers['content-security-policy']
get(S2,'/submission-file/'+fid,404)
v=get(rev,'/company?s=review&entry='+e)['data'];assert v['blind'] and 'طالبة' not in v['name']+json.dumps(v['files'],ensure_ascii=False).replace(v['files'][0].get('text',''),'')
assert v['assignee']=='rev' and v['assistant']['provider']
r=rev.get(P+'/submission-file/'+fid);assert r.status_code==200 and 'st' not in r.headers['content-disposition'].lower() and '%D8%B7%D8%A7%D9%84' not in r.headers['content-disposition']
print('PASS نوع الملف وحجمه، عدم تشغيل المحتوى، محاولة واحدة، ثلاث أسبوعيًا، إخفاء الهوية')

# ٧) التقييم على مرحلتين والتعارض
sc=dict(action='save',id=e,rev=v['rev'],scores=[30,None],comments=['جيد',''],note='',seconds=60)
rv=post(rev,'/company',**sc)['rev'];post(rev,'/company',409,**sc)
post(rev,'/company',422,action='submit',id=e,rev=rv,scores=[30,None],note='n')
post(rev,'/company',422,action='submit',id=e,rev=rv,scores=[41,50],note='n')
assert post(rev,'/company',action='submit',id=e,rev=rv,scores=[30,50],comments=['جيد','حدّد الميزانية'],note='عمل جيد',seconds=30)['state']=='submitted'
assert get(S,'/challenges/'+i)['entry']['result'] is None
rv=get(apr,'/company?s=review&entry='+e)['data']['rev']
post(rev,'/company',403,action='approve',id=e,rev=rv)
post(apr,'/company',action='return',id=e,rev=rv,reason='راجعي معيار الخطة')
rv=get(rev,'/company?s=review&entry='+e)['data']['rev']
post(rev,'/company',action='submit',id=e,rev=rv,scores=[30,55],comments=['',''],note='عمل جيد',seconds=20)
rv=get(apr,'/company?s=review&entry='+e)['data']['rev']
post(rev,'/company',action='annotate',id=e,anchor='خطة تسويق',note='وضّح القناة')
post(apr,'/company',action='approve',id=e,rev=rv)
res=get(S,'/challenges/'+i)['entry'];assert res['result']['total']==85 and res['result']['annotations'] and res['canAppeal']
post(rev,'/company',409,action='save',id=e,rev=rv+1,scores=[1,1])
print('PASS مسودة، تعارض ٤٠٩، حدود الدرجات، رفع ثم إعادة ثم اعتماد من شخص آخر')

# ٨) اعتراض واسترجاع
post(S,'/challenges',action='rate',id=e,rating=4);post(S,'/challenges',action='appeal',id=e,reason='أرى أن المعيار الثاني يستحق أكثر')
post(S,'/challenges',409,action='appeal',id=e,reason='مرة أخرى')
post(rev,'/company',403,action='appeal',id=e,decision='reopen',reply='x')
post(apr,'/company',action='appeal',id=e,decision='reopen',reply='سنعيد المراجعة')
v=get(rev,'/company?s=review&entry='+e)['data'];assert v['state']=='returned' and v['history'][0]['result'] and 'اعتراض' in v['history'][0]['reason']
assert v['draft']['scores']==[30,55]
post(rep,'/company',409,**dict(base,id=i,version=1,rubric=[{'name':'جديد','weight':100}]))
post(rep,'/company',**dict(base,id=i,version=1,details='توضيح إضافي للمطلوب دون تغيير المعايير المعلنة للمشاركين.'))
post(rep,'/company',409,**dict(base,id=i,version=1))
print('PASS اعتراض خلال المهلة، إعادة فتح مع حفظ الإصدار، تثبيت المعايير وإدارة الإصدارات')

# ٩) عزل شركتين
a2=post(client('hr@other-co.example'),'/companies',**info)['id'];post(F,'/companies',action='decide',id=a2,approve=True,confirm='hr@other-co.example')
B=client('hr@other-co.example')
assert get(B,'/company?s=queue')['data']['total']==0
get(B,'/company?firm=%s'%firm,404);get(B,'/company?s=review&entry='+e,404);get(B,'/company?s=challenge&id='+i,404);get(B,'/submission-file/'+fid,404)
for d in (dict(action='assign',ids=[e],to='rep2'),dict(action='auto',ids=[e])):assert post(B,'/company',**d)['done']==0
post(B,'/company',404,action='star',id=e,selected=True);post(B,'/company',404,action='pause',id=i);post(B,'/company',404,**dict(base,id=i,version=2))
post(B,'/company',404,action='save',id=e,rev=0,scores=[1,1])
assert get(B,'/company?s=insights')['data']['sample']==0 and not get(B,'/company?s=partners')['data']['items']
legacy=rep.post(P+'/work',json={'action':'grade','id':e});assert legacy.status_code in (404,409),legacy.text
print('PASS عزل كامل بين شركتين، والمسار القديم لا يتجاوز القواعد')

# ١٠) حمل: ١٠ تحديات، ١٠٠٠ مشاركة، ١٥ موظفًا
with connect() as db:
 for k in range(12):
  user('m%d'%k,'m%d@acme-co.example'%k,'موظف %d'%k)
 for k in range(12):db.execute("INSERT INTO company_members VALUES(?,?,?,?,?,1,?)",(firm,'m%d'%k,['reviewer','reviewer','reviewer','manager','viewer'][k%5],js(['التسويق'] if k%2 else ['البرمجة']),120,now()))
with connect() as db:ids=[r['id'] for r in rows(db,'SELECT id FROM challenges WHERE issuer=?',firm)]
while len(ids)<10:ids.append(post(rep,'/company',**dict(base,title='تحدي الحمل %d'%len(ids),autoassign=False))['id'])
with connect() as db:
 n=0
 for s in range(100):
  su='load%d'%s;db.execute('INSERT INTO users(id,email,name,student) VALUES(?,?,?,?)',(su,su+'@load.invalid','مشارك %d'%s,su))
  for c,ch in enumerate(ids):
   db.execute("INSERT INTO entries VALUES(?,?,?,?,'load',?,NULL)",('L%d-%d'%(s,c),ch,su,'تحليل وخطة وقياس '*20,now()-(n%200)*3600));n+=1
def timed(label,fn,limit):
 t=time.perf_counter();r=fn();ms=(time.perf_counter()-t)*1000;print('  %s: %.0f ms'%(label,ms));assert ms<limit,(label,ms);return r
team=get(rep,'/company?s=team')['data'];assert len(team['members'])==15,len(team['members'])
r=timed('توزيع تلقائي لـ١٠٠٠',lambda:post(rep,'/company',action='auto'),8000);print('   ',r)
team=get(rep,'/company?s=team')['data']
assert all(m['load']<=m['capacity'] for m in team['members']) and not any(m['load'] and m['role'] in ('viewer',) for m in team['members'])
q=timed('قائمة المراجعة (صفحة ٥٠)',lambda:get(rep,'/company?s=queue&state=all'),1500)['data'];assert q['total']>=1000 and len(q['items'])==50 and q['pages']>=20
timed('لوحة المؤشرات',lambda:get(rep,'/company?s=dashboard&days=0'),2500)
timed('رؤى المهارات',lambda:get(rep,'/company?s=insights'),2500)
timed('تقرير سنوي',lambda:get(rep,'/company?s=reports&period='+today()[:4]),3000)
for fmt,magic in (('xlsx',b'PK'),('pdf',b'%PDF')):
 r=timed('تصدير '+fmt,lambda:rep.get(P+'/company/report.%s?period=%s'%(fmt,today()[:4])),15000);assert r.status_code==200 and r.content.startswith(magic),r.text[:200]
# تقييم متزامن على المشاركة نفسها: ينجح واحد فقط
target=q['items'][0]['id'];cur=get(rep,'/company?s=review&entry='+target)['data'];codes=[]
cs=[client('hr@acme-co.example') for _ in range(8)]
def go(c):codes.append(c.post(P+'/company',json=dict(action='save',id=target,rev=cur['rev'],scores=[1,2])).status_code)
ts=[threading.Thread(target=go,args=(c,)) for c in cs];[t.start() for t in ts];[t.join() for t in ts]
assert codes.count(200)==1 and codes.count(409)==7,codes
# تغيير الصلاحيات أثناء العمل
m=next(m for m in get(rep,'/company?s=team')['data']['members'] if m['load']>0 and m['user'].startswith('m'))
r=post(rep,'/company',action='member',user=m['user'],role='viewer',capacity=0,redistribute=True);assert r['released']==m['load'],(r,m)
M=client(m['email']);get(M,'/company?s=queue',403)
r=post(rep,'/company',action='member',user='rev',role='reviewer',active=False);get(rev,'/company',404)
with connect() as db:assert one(db,"SELECT data FROM review_state WHERE entry=?",e)['data'],'المسودة محفوظة'
assert get(rep,'/company?s=queue&q=%D9%85%D8%B4%D8%A7%D8%B1%D9%83')['data']['total']<=q['total']
log=get(rep,'/company?s=settings')['data']['audit'];assert any(a['action']=='تعديل صلاحيات موظف' for a in log)
print('PASS ١٠ تحديات و%d مشاركة و١٥ موظفًا: توزيع ضمن السعة، تزامن، تغيير صلاحيات، سجل'%q['total'])
# مدة الاحتفاظ: تُحذف الملفات بعد إغلاق التحدي وانتهاء المدة فقط
def files():
 with connect() as db:return one(db,'SELECT count(*) n FROM entry_files WHERE entry=?',e)['n']
with connect() as db:
 db.execute("UPDATE review_state SET state='done' WHERE entry=?",(e,));db.execute("UPDATE entries SET result='{\"total\":85}' WHERE id=?",(e,))
 db.execute('UPDATE evaluation_versions SET stamp=? WHERE entry=?',(now()-500*86400,e))
had=files();get(rep,'/company');assert had and files()==had
with connect() as db:db.execute("UPDATE challenges SET due='2000-01-01' WHERE id=?",(i,))
get(rep,'/company');assert files()==0
print('PASS مدة الاحتفاظ بالملفات')
post(F,'/companies',action='toggle',open=False);get(client('st3@uni.example'),'/challenges',404);assert get(rep,'/company')['role']=='admin'
print('PASS enterprise')
