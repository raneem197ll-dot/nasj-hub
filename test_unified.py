import os;os.environ['NASJ_STRICT_SIGNUP']='0'
"""حساب واحد وأدوار متعددة: 5 قيادات و3 نيابات وعضويتان، عبر مسارات القيادة الثلاثة."""
import os,tempfile,datetime as dt
tmp=tempfile.TemporaryDirectory()
os.environ.update(NASJ_DEMO='1',NASJ_DB=tmp.name+'/demo.sqlite')
from seed import *
from app import *
import me as me_api
from fastapi.testclient import TestClient
init()
with connect() as db: seed(db)
def browser(role=None):
 b=TestClient(app,headers={'X-Nasj':'1'})
 if role:
  b.get('/review?key='+REVIEW);assert b.post(P+'/login',json=dict(demo=role)).is_success
 return b
def ok(r,status=200):assert r.status_code==status,(r.status_code,r.text);return r.json()
def do(b,status=200,**kw):return ok(b.post(P+'/do',json=kw),status)
def access_(b,status=200,**kw):return ok(b.post(P+'/access',json=kw),status)
def path(b,status=200,**kw):return ok(b.post(P+'/paths',json=kw),status)
def summ(b):return ok(b.get(P+'/me/summary'))
def club_of(s,c):return next((x for x in s['clubs'] if x['c']==c),None)

founder=browser('founder')
def signup(email,name):
 b=browser();ok(b.post('/api/signup',json=dict(email=email,name=name,password='local-123456',kind='student')));return b
student=signup('raneem@example.org','رنيم');peer=signup('peer@example.org','زميلة')
today=me_api.today_();later=(dt.date.fromisoformat(today)+dt.timedelta(days=90)).isoformat()
assert summ(student)['clubs']==[]

clubs=[do(founder,action='club',title=f'نادي {i}',university='طيبة',term='الأول')['id'] for i in range(1,11)]
units={c:do(founder,action='unit',club=c,scope=c,kind='department',title='قسم الإعلام')['id'] for c in clubs}

# المسار 1: فرصة شاغرة (3 قيادات)
for c in clubs[:3]:
 o=path(founder,action='open',club=c,kind='leader',scope=units[c],title='رئيسة قسم',details='قيادة القسم',deadline=later,seats=1,until=later)['id']
 assert any(x['id']==o for x in ok(student.get(P+'/paths'))['openings'])
 lead=path(student,action='apply',id=o,note='لدي خبرة')['id']
 path(student,409,action='apply',id=o)
 access_(student,403,action='approve',id=lead,checked=True,rights=['view'],title='قائدة')   # لا اعتماد ذاتي
 access_(peer,403,action='approve',id=lead,checked=True,rights=['view'],title='قائدة')
 access_(founder,action='approve',id=lead,checked=True,rights=['view','add','approve'],title='قائدة الإعلام',until=later)
# المسار 2: إثبات منصب قائم (قيادتا ناديين)
for c in clubs[3:5]:
 lead=access_(student,action='apply',club=c,kind='owner',scope=c,reference='قرار تكليف 1')['id']
 access_(founder,action='approve',id=lead,checked=True,confirm=next(x['name'] for x in ok(founder.get(P+'/access'))['clubs'] if x['id']==c))
# المسار 3: دعوة مباشرة (3 نيابات)
for c in clubs[5:8]:
 assert path(founder,action='invite',club=c,email='raneem@example.org',title='نائبة القائد',kind='deputy',scope=c,rights=['view','add'],until=later)=={'sent':True}
# لا نكشف وجود البريد
assert path(founder,action='invite',club=clubs[5],email='nobody@example.org',title='x',kind='deputy',scope=clubs[5])=={'sent':True}
inv=ok(student.get(P+'/paths'))['invitations'];assert len(inv)==3
path(peer,403,action='accept',id=inv[0]['id'])
for i in inv:path(student,action='accept',id=i['id'])
path(student,409,action='accept',id=inv[0]['id'])
path(peer,403,action='invite',club=clubs[0],email='raneem@example.org',title='x',kind='deputy',scope=clubs[0])
path(founder,422,action='invite',club=clubs[8],email='raneem@example.org',title='x',kind='deputy',scope=clubs[8],until='2000-01-01')
# عضويتان
for c in clubs[8:]:
 r=do(student,action='new',club=c,scope=c,kind='application',title='طلب انضمام')['id']
 with connect() as db: rev=one(db,'SELECT rev FROM records WHERE id=?',r)['rev']
 do(founder,action='approve',club=c,id=r,rev=rev)

s=summ(student)
assert len(s['clubs'])==10,len(s['clubs'])
assert sum(1 for c in s['clubs'] if c['leading'])==8,[c['roles'] for c in s['clubs']]
assert sum(1 for c in s['clubs'] if not c['leading'])==2
assert any(r['until']==later for c in s['clubs'] for r in c['roles'])
# عزل الصلاحيات: قائدة وحدة لا تضيف على مستوى النادي ولا في ناد تنتمي إليه فقط
st=ok(student.get(P+'/state?club='+clubs[0]))
assert 'add' in st['scope'][units[clubs[0]]] and 'add' not in st['scope'][clubs[0]]
do(student,403,action='new',club=clubs[8],scope=clubs[8],kind='announcement',title='لا يحق')

# مهام واجتماعان متعارضان في ناديين
me_id=ok(founder.get(P+'/state?club='+clubs[0]))
sid=next(m['user'] for m in me_id['members'] if m.get('name')=='رنيم') if 'members' in me_id else None
with connect() as db: sid=one(db,"SELECT id FROM users WHERE email='raneem@example.org'")['id']
for c in clubs[:2]:
 do(founder,action='new',club=c,scope=units[c],kind='task',title='تغطية',target=sid,due=today,skill='التصوير')
 do(founder,action='new',club=c,scope=c,kind='meeting',title='اجتماع',due=today,start='18:00')
s=summ(student)
assert len([t for t in s['tasks'] if t['due']==today])==2 and len([m for m in s['meetings'] if m['start']=='18:00'])==2
assert summ(peer)['tasks']==[] and summ(peer)['clubs']==[] and summ(peer)['certificates']==[]

# سحب دور واحد لا يمس غيره
g=next(x for x in ok(founder.get(P+'/state?club='+clubs[5]))['grants'] if x['user']==sid)['id']
do(founder,action='revoke',club=clubs[5],id=g)
s=summ(student)
assert club_of(s,clubs[5]) and not club_of(s,clubs[5])['leading'] and sum(1 for c in s['clubs'] if c['leading'])==7
assert any(e['revoked'] for e in s['ended'])
# انتهاء المدة
with connect() as db: db.execute('UPDATE grants SET expires=? WHERE c=? AND user=?',(now()-10,clubs[6],sid))
s=summ(student);assert sum(1 for c in s['clubs'] if c['leading'])==6 and len(s['ended'])==2

# جهازان: الجلسة الثانية ترى نفس الأدوار
second=browser();ok(second.post('/api/login',json=dict(email='raneem@example.org',password='local-123456')))
assert len(summ(second)['clubs'])==len(s['clubs'])
# التصدير: بياناتي فقط
x=student.get(P+'/me/export');assert x.is_success and 'attachment' in x.headers['content-disposition'] and 'inbox' not in x.json() and x.json()['account']['email']=='raneem@example.org'
assert browser().get(P+'/me/export').status_code==401
assert browser().get(P+'/paths').status_code==401
# الشركات والتحديات غير ظاهرة لها
body=str(s)+str(ok(student.get(P+'/paths')))
assert 'challenge' not in body and 'company' not in body
# حد محاولات الاسترداد
codes=[browser().post('/api/nasj/recover',json=dict(email='peer@example.org',code='x',password='another-123456')).status_code for _ in range(8)]
assert 429 in codes,codes
print('PASS unified: 5 leaderships, 3 deputyships, 2 memberships, 3 paths, isolation, revoke, expiry, two sessions, export, rate limit')
