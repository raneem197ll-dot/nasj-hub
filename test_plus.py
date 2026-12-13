import os;os.environ['NASJ_STRICT_SIGNUP']='0'
import os,tempfile
tmp=tempfile.TemporaryDirectory()
os.environ.update(NASJ_DEMO='0',NASJ_DB=tmp.name+'/plus.sqlite',NASJ_URL='http://testserver')
from store import init,connect,one
from invite import issue
from fastapi.testclient import TestClient
init()
from app import app
H={'x-nasj':'1','origin':'http://testserver'}
def person(email,name,invite=None):
 c=TestClient(app,base_url='http://testserver')
 r=c.post('/api/signup',json=dict(email=email,name=name,password='long-password-1',kind='student',invite=invite),headers=H)
 assert r.status_code==200,r.text;return c
with connect() as db:code=issue(db,'boss@example.test')
boss=person('boss@example.test','المنشئة',code)
lead=person('lead@example.test','القائدة');ana=person('ana@example.test','أنا');other=person('other@example.test','أخرى')
def uid_of(e):
 with connect() as db:return one(db,'SELECT id FROM users WHERE email=?',e)['id']
def get(c):return c.get('/api/nasj/plus').json()
def op(c,**d):return c.post('/api/nasj/plus',json=d,headers=H)
def add(c,kind,data,club=''):return op(c,op='add',kind=kind,data=data,club=club)
# الأندية الخمسة تُنشأ مع أول منشئ
assert [x['id'] for x in get(boss)['clubs']]==['industry','innovation','leadership','finance','culture'] or len(get(boss)['clubs'])==5
club=get(boss)['clubs'][0]['id']
with connect() as db:
 for e,pos in (('lead@example.test','قائدة'),('ana@example.test','عضوة')):
  db.execute('INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,?,?)',(club,uid_of(e),club,pos,'2026-01-01'))
 db.execute('UPDATE clubs SET owner=? WHERE id=?',(uid_of('lead@example.test'),club))
# الزائر يقرأ الأخبار فقط ولا يكتب
assert add(ana,'news',{'title':'خبر','body':'نص'}).status_code==403
assert add(boss,'news',{'title':'تقويمي الجديد','body':'افتحيه من القائمة'}).status_code==200
anon=TestClient(app,base_url='http://testserver')
v=anon.get('/api/nasj/plus').json();assert v['me'] is None and [i['kind'] for i in v['items']]==['news'] and v['clubs']==[]
assert op(anon,op='add',kind='post',data={'title':'x','type':'رسالة'}).status_code==401
assert ana.post('/api/nasj/plus',json={'op':'add'},headers={'origin':'http://testserver'}).status_code==403  # بلا ترويسة الحماية
# المجتمع
assert add(ana,'post',{'title':'إعلان مزيف','type':'إعلان'},club).status_code==403
assert add(lead,'post',{'title':'لقاء الأربعاء','type':'إعلان'},club).status_code==200
p=add(ana,'post',{'title':'خلصت مشروعي','type':'إنجاز'}).json()['id']
assert add(ana,'post',{'title':'رابط','type':'رسالة','link':'javascript:alert(1)'}).status_code==422
assert add(other,'comment',{'body':'مبروك','parent':p}).status_code==200
assert op(other,op='like',id=p).status_code==200 and [i for i in get(ana)['items'] if i['id']==p][0]['likes']==1
assert op(other,op='remove',id=p).status_code==403
# المشروع خاص، حتى عن المنشئ
pr=add(ana,'project',{'title':'لوحة','source':'النادي'}).json()['id']
assert all(i['id']!=pr for i in get(boss)['items']) and op(boss,op='remove',id=pr).status_code==404
# المهارة: تراها القائدة وتعتمدها، ولا تعتمدها صاحبتها ولا غيرها
s=add(ana,'skill',{'title':'تحليل','what':'لوحة متابعة'}).json()['id']
assert all(i['id']!=s for i in get(other)['items'])
assert op(ana,op='update',id=s,data={'state':'موثّقة'}).status_code==403
assert op(lead,op='update',id=s,data={'state':'موثّقة'}).status_code==200
assert [i for i in get(ana)['items'] if i['id']==s][0]['data']['state']=='موثّقة'
# مهام النادي
assert add(ana,'clubtask',{'title':'مهمة','to':uid_of('ana@example.test')},club).status_code==403
assert add(lead,'clubtask',{'title':'مهمة','to':uid_of('other@example.test')},club).status_code==422
t=add(lead,'clubtask',{'title':'تصميم البوستر','to':uid_of('ana@example.test'),'due':'2026-12-20'},club).json()['id']
assert any(i['id']==t for i in get(ana)['items']) and all(i['id']!=t for i in get(other)['items'])
assert op(ana,op='update',id=t,data={'done':True}).status_code==200
assert add(boss,'clubtask',{'title':'من المنشئ','to':uid_of('ana@example.test')},club).status_code==200  # المنشئ يدخل أي نادٍ
# التسليمات
assert add(other,'submission',{'title':'ت','committee':'التصميم','body':'x'},club).status_code==403
sb=add(ana,'submission',{'title':'تغطية','committee':'الإعلام','body':'صور'},club).json()['id']
assert op(ana,op='update',id=sb,data={}).status_code==403 and op(lead,op='update',id=sb,data={}).status_code==200
# مهام الشركة وتفضيلات اللوحة
assert add(ana,'companytask',{'title':'x'}).status_code==403
assert add(lead,'prefs',{'hidden':['att']},club).status_code==200 and add(lead,'prefs',{'hidden':[]},club).status_code==200
assert len([i for i in get(lead)['items'] if i['kind']=='prefs'])==1 and all(i['kind']!='prefs' for i in get(ana)['items'])
# حذف المنشور يحذف تعليقاته
assert op(ana,op='remove',id=p).status_code==200 and all(i['data'].get('parent')!=p for i in get(boss)['items'])
# المهام الشخصية خاصة بصاحبها، وسجلات النادي بحسب الصلاحية
mt=add(ana,'mytask',{'title':'مذاكرة','due':'2026-12-30'}).json()['id']
assert all(i['id']!=mt for i in get(boss)['items']) and op(boss,op='update',id=mt,data={'done':True}).status_code==404
assert op(ana,op='update',id=mt,data={'done':True}).status_code==200
assert all(r['kind']!='member' or r['owner']==uid_of('ana@example.test') for r in get(ana)['records'])
assert any(r['kind']=='member' for r in get(lead)['records'])
assert get(TestClient(app))['records']==[]
print('PASS plus: news, community, privacy, skill approval, club tasks, submissions, company, prefs, clubs seeding')
