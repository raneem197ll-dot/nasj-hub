import os;os.environ['NASJ_STRICT_SIGNUP']='0'
"""مقترحات شهد: اهتمامات وتذكيرات، تسجيل وقبول وQR وحضور، ملف النادي، دعم، رعايات، إحصائية، مشاركة."""
import os,tempfile,datetime as dt
tmp=tempfile.TemporaryDirectory()
os.environ.update(NASJ_DEMO='1',NASJ_DB=tmp.name+'/demo.sqlite')
from seed import *
from app import *
from fastapi.testclient import TestClient
init()
with connect() as db: seed(db)
def browser(role=None):
 b=TestClient(app,headers={'X-Nasj':'1'})
 if role:
  b.get('/review?key='+REVIEW);assert b.post(P+'/login',json=dict(demo=role)).is_success
 return b
def ok(r,status=200):assert r.status_code==status,(r.status_code,r.text);return r.json()
def signup(email,name):
 b=browser();ok(b.post('/api/signup',json=dict(email=email,name=name,password='local-123456',kind='student')));return b
def act(b,status=200,**kw):return ok(b.post(P+'/activities',json=kw),status)
def notes(b):return [n['title'] for n in ok(b.get(P+'/notifications'))['items']]
def day(n):return (dt.date.fromisoformat(today())+dt.timedelta(days=n)).isoformat()
founder=browser('founder');owner=browser('owner');c='industry'
a,b_,d_=signup('a@example.org','أروى'),signup('b@example.org','بدور'),signup('d@example.org','دانة')

act(a,action='interests',types=['hackathon'],topics=['التقنية'])
act(a,422,action='interests',types=['bogus'])
base_=dict(action='create',club=c,type='hackathon',topics=['التقنية'],title='هاكاثون الصناعة',day=day(1),start='16:00',place='قاعة ١',capacity=1,approval='auto',audience='public',qr=True)
act(a,403,**base_)                                       # طالبة بلا صلاحية
act(owner,422,**{**base_,'day':day(-1),'deadline':day(-1)})
act(owner,422,**{**base_,'deadline':day(5)})
hack=act(owner,**base_)['id']
assert any('يطابق اهتمامك' in t for t in notes(a)) and not notes(b_)   # تذكير حسب الاهتمام
assert any('قريبًا وضمن اهتمامك' in t for t in notes(a))
before=len(notes(a));assert len(notes(a))==before                     # لا تكرار

first=act(a,action='register',id=hack);assert first['state']=='accepted'
act(a,409,action='register',id=hack)
second=act(b_,action='register',id=hack);assert second['state']=='waitlist'
assert any('تأكّد حضورك' in t for t in notes(a))
assert a.get(P+'/ticket/'+first['id']).headers['content-type']=='image/png'
assert b_.get(P+'/ticket/'+first['id']).status_code==404               # تذكرة غيرك
assert b_.get(P+'/ticket/'+second['id']).status_code==404              # قائمة انتظار بلا تذكرة
assert 'registrants' not in ok(a.get(P+'/activities/'+hack))
assert a.get(P+'/activities/'+hack+'/names.csv').status_code==403
act(a,403,action='accept',id=hack,registrations=[first['id']])
act(owner,409,action='accept',id=hack,registrations=[second['id']])     # العدد مكتمل
act(a,action='withdraw',id=hack)                                        # ترقية تلقائية
assert ok(b_.get(P+'/activities/'+hack))['mine']['state']=='accepted' and any('تأكّد حضورك' in t for t in notes(b_))
act(owner,409,action='checkin',id=hack,registration=second['id'])        # ليس يوم النشاط
with connect() as db: db.execute('UPDATE activities SET day=?,deadline=? WHERE id=?',(today(),today(),hack));code=one(db,'SELECT code FROM registrations WHERE id=?',second['id'])['code']
act(a,403,action='checkin',code=code)
assert act(owner,action='checkin',code=code)['repeated'] is False
assert act(owner,action='checkin',code=code)['repeated'] is True
act(owner,404,action='checkin',code='nope')
names=owner.get(P+'/activities/'+hack+'/names.csv').text;assert 'بدور' in names and 'أروى' not in names
assert ok(b_.get(P+'/activities'))['attended'][0]['title']=='هاكاثون الصناعة'

# قبول يدوي، سؤال إلزامي، أعضاء فقط، إلغاء
man=act(owner,**{**base_,'title':'لقاء الأعضاء','type':'meetup','topics':[],'capacity':0,'approval':'manual','audience':'members','question':'لماذا؟','day':day(3)})['id']
assert d_.get(P+'/activities/'+man).status_code==403
assert man not in [x['id'] for x in ok(d_.get(P+'/activities'))['items']]
pub=act(owner,**{**base_,'title':'ورشة عامة','type':'workshop','topics':[],'capacity':0,'approval':'manual','question':'خبرتك؟','day':day(3)})['id']
act(d_,422,action='register',id=pub)
r=act(d_,action='register',id=pub,answer='=cmd')
assert r['state']=='pending' and ok(owner.get(P+'/activities/'+pub))['pending']==1
assert act(owner,action='accept',id=pub,registrations=[r['id']])['done']==1
assert "'=cmd" in owner.get(P+'/activities/'+pub+'/names.csv').text       # حماية من صيغ الجداول
act(owner,action='update',**{k:v for k,v in {**base_,'title':'ورشة عامة','type':'workshop','topics':[],'capacity':0,'approval':'manual','question':'خبرتك؟','day':day(4),'id':pub}.items() if k!='action'})
assert any('تغيّر الموعد' in t for t in notes(d_))
act(d_,403,action='cancel',id=pub);act(owner,action='cancel',id=pub)
assert any('أُلغي النشاط' in t for t in notes(d_));act(a,409,action='register',id=pub)

# ملف النادي
p=ok(a.get(P+'/club/'+c));assert not p['canEdit']
ok(a.post(P+'/club/'+c,json=dict(goals='x')),403)
ok(owner.post(P+'/club/'+c,json=dict(email='bad')),422)
ok(owner.post(P+'/club/'+c,json=dict(goals='ربط الطلبة بالصناعة',vision='رؤية',joining='طلب ثم مقابلة',email='club@example.org',phone='0500000000')))
assert ok(a.get(P+'/club/'+c))['profile']['phone']=='0500000000'
assert browser().get(P+'/club/'+c).status_code==401                       # التواصل لا يظهر للزائر

# الدعم
t=ok(a.post(P+'/support',json=dict(action='send',kind='complaint',message='الزر لا يعمل',rating=4)))['id']
assert not ok(owner.get(P+'/inbox'))['tickets']                             # شكوى المنصة لا تصل لقائد النادي
ok(owner.post(P+'/support',json=dict(action='handle',id=t,state='done')),403)
ok(founder.post(P+'/support',json=dict(action='handle',id=t,state='done',reply='تم الإصلاح')))
assert ok(a.get(P+'/support'))['mine'][0]['reply']=='تم الإصلاح' and any('تحديث على رسالتك' in n for n in notes(a))

# الرعايات (بلا حساب)
anon=browser();assert anon.get('/partners.html').is_success and ok(anon.get('/api/partners'))['offers']
offer=dict(org='شركة',person='مها',email='m@example.org',kind='sponsor',message='رعاية',club=c)
ok(anon.post('/api/partners',json={**offer,'email':'x'}),422);ok(anon.post('/api/partners',json=offer))
assert TestClient(app).post('/api/partners',json=offer).status_code==403    # بلا ترويسة الموقع
box=ok(owner.get(P+'/inbox'));assert box['partners'][0]['org']=='شركة'
ok(a.post(P+'/inbox',json=dict(id=box['partners'][0]['id'],state='accepted')),403)
ok(owner.post(P+'/inbox',json=dict(id=box['partners'][0]['id'],state='contacted')))
assert not ok(a.get(P+'/inbox'))['manages'] and not ok(a.get(P+'/inbox'))['partners']
assert 429 in [anon.post('/api/partners',json=offer).status_code for _ in range(6)]

# إحصائية
s=ok(founder.get(P+'/inbox'))['stats'];row=next(x for x in s['clubs'] if x['c']==c)
assert row['attended']==1 and s['support']['total']==1 and s['support']['rating']==4.0 and s['partners']['total']>=1
prev=(dt.date.fromisoformat(today()).replace(day=1)-dt.timedelta(days=1)).isoformat()
with connect() as db: db.execute('UPDATE activities SET day=? WHERE id=?',(prev,hack))
assert ok(founder.get(P+'/inbox?month='+prev[:7]))['stats']['frozen']
assert any('إحصائية' in n for n in notes(founder))

# المشاركة: الموثّق فقط، وللصاحب فقط
ok(a.post(P+'/share',json=dict(action='create',kind='activity',ref=first['id'])),403)   # لم تحضر
ok(a.post(P+'/share',json=dict(action='create',kind='activity',ref=second['id'])),403)  # ليست لها
url=ok(b_.post(P+'/share',json=dict(action='create',kind='activity',ref=second['id'])))['url']
path=url[url.index('/s/'):]
page=browser().get(path);assert page.status_code==200 and 'هاكاثون الصناعة' in page.text and 'b@example.org' not in page.text
ok(b_.post(P+'/share',json=dict(action='revoke',kind='activity',ref=second['id'])))
assert browser().get(path).status_code==404
ok(a.post(P+'/share',json=dict(action='create',kind='role',ref=c)),403)
print('PASS activities: interests, reminders, capacity/waitlist, QR check-in, manual review, privacy, profile, support, partners, stats, sharing')
