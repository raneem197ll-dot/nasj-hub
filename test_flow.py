import os;os.environ['NASJ_STRICT_SIGNUP']='0'
import os,tempfile
tmp=tempfile.TemporaryDirectory()
os.environ.update(NASJ_DEMO='1',NASJ_DB=tmp.name+'/demo.sqlite')
from seed import *
from app import *
from fastapi.testclient import TestClient
init()
with connect() as db:seed(db)
client=TestClient(app,headers={'X-Nasj':'1'})
client.get('/review?key='+REVIEW)
def post(path,d,code=200):
 r=client.post(P+path,json=d);assert r.status_code==code,(d,r.status_code,r.text[:100]);return r.json()
def loginas(person):post('/login',dict(demo=person))
def do(a,code=200,**kw):return post('/do',dict(club=c,action=a,**kw),code).get('id')
def state():
 r=client.get(P+'/state',params={'club':c});assert r.status_code==200;return r.json()
c='industry'
loginas('owner')
city,yan=[t['id'] for t in state()['units'] if t['kind']=='branch']
g=do('grant',scope=city,title='مدير',target='camera',rights=['roles','view','add'])
loginas('camera')
do('grant',403,scope=yan,title='مرفوض',target='student',rights=['view'])
do('grant',403,scope=city,title='مرفوض',target='student',rights=['finance'])
do('grant',scope=city,title='تفويض متفرع',target='student',rights=['view'])
loginas('student');assert 'view' in state()['scope'][city]
loginas('owner');do('revoke',id=g)
loginas('student');assert 'view' not in state()['scope'][city]
loginas('leader');assert 'add' in state()['scope'][yan] and 'add' not in state()['scope'][city]
do('unit',403,scope=city,title='لا',kind='program')
loginas('owner');c=do('club',title='اختبار',term='الأول',university='طيبة')
branch=do('unit',title='ينبع',kind='branch')
for t in ['deputy','student']:do('member',email=t+'@example.test',position='عضو',scope=branch)
do('grant',title='نائب',scope=branch,target='deputy',rights=['view','members','programs','add','score','approve','issue','reports','export'])
loginas('deputy')
event=do('unit',title='بوابتك',scope=branch,kind='program')
task=do('new',title='تصوير اللقاء',skill='التصوير',kind='task',target='student',scope=event,due=today())
loginas('student')
do('submit',id=task,rev=1,evidence='دليل')
do('approve',403,id=task,rev=2)
doc=do('new',title='وثيقة ختامية',kind='document',scope=branch)
loginas('deputy');do('approve',id=task,rev=2,quality=4)
do('approve',409,id=task,rev=2,quality=4)
assert next(r for r in state()['records'] if r['id']==task)['body']['earned']==9
for f in ['pdf','docx','xlsx']:
 res=client.get(P+'/export',params=dict(club=c,scope=branch,fmt=f));assert res.content.startswith(b'PK' if f!='pdf' else b'%PDF')
do('issue',id=doc,rev=1)
loginas('student');durl=P+'/doc/'+doc+'?club='+c
data=client.get(durl).content;assert data.startswith(b'%PDF')
token=next(r for r in state()['records'] if r['id']==doc)['token']
assert 'ساري' in client.get('/verify/'+token).text
loginas('other');assert client.get(durl).status_code==403
loginas('deputy');do('cancel',id=doc,rev=2,reason='تصحيح')
assert 'ملغى' in client.get('/verify/'+token).text
assert client.get(durl).status_code==410
res=client.post(P+'/names',files={'file':('sheet.csv','الوقت,الاسم الكامل\n10,سارة\n11,نور'.encode())})
assert res.json()['names']==['سارة','نور']
for mode in ['pdf','zip','preview']:
 res=client.post(P+'/cert',files={'file':('template.pdf',data)},data=dict(club=c,scope=branch,mode=mode,x=.5,y=.5,size=.035,color='#212121',people='سارة\nنور'))
 assert res.status_code==200,res.text[:100]
 if mode=='zip':assert len(zipfile.ZipFile(io.BytesIO(res.content)).namelist())==2
 else:assert len(fitz.open(stream=res.content,filetype='pdf'))==(1 if mode=='preview' else 2)
print('PASS club, scope, nested revocation, submission, points, exports, document, delivery, cancellation, CSV and batch certificates')
loginas('firm');ids=[]
for j in range(4):ids.append(post('/work',dict(action='create',title='تحدي',details='المطلوب',due=today(),rubric=[['المعيار',100]],answer='42' if j==2 else ''))['id'])
loginas('student')
for j,i in enumerate(ids):
 trial=dict(action='enter',id=i,work='42')
 ent=post('/work',trial,200 if j<3 else 409)
 if not j:
  eid=ent['id'];post('/work',trial,409)
  grade=dict(action='grade',id=eid,g0=89,note='جيد');post('/work',grade,403)
loginas('firm');post('/work',grade);post('/work',grade,403)
loginas('student')
assert sorted(json.loads(r['result'])['total'] for t in client.get(P+'/work').json()['tasks'] for r in t['entries'] if r['result'])==[89,100]
print('PASS company-only grading, single attempt, weekly cap, auto grading')
loginas('owner');c='industry'
res=client.post(P+'/import',files={'file':('sheet.csv','المهمة,الاسم,البرنامج,الفرع,المهارة,التاريخ\nتجهيز العرض,الأستاذ لقمان,المجلس المهني,ينبع,التواصل,2027-01-31'.encode())},data=dict(club=c,scope=c))
items=res.json()['items'];assert items[0]['target']=='leader' and items[0]['scope']
post('/batch',dict(club=c,items=items*2),409)
post('/batch',dict(club=c,items=items))
post('/batch',dict(club=c,items=items),409)
print('PASS column matching, branch routing, rollback, duplicate rejection')
cred={'email':'member@example.test','password':'example password only','kind':'student','name':'تجربة','studentId':'999'}
assert client.post('/api/signup',json=cred).status_code==200
assert client.get('/api/me').json()['profile']['studentId']=='999'
assert client.post('/api/logout',json={}).status_code==200
assert client.get('/api/me').status_code==401
assert client.post('/api/login',json=cred).status_code==200
assert client.post(P+'/login',json={'demo':client.get('/api/me').json()['profile']['id']}).status_code==403
print('PASS local signup, password login, logout and demo isolation')
assert not client.get(P+'/session').json()['demo']
assert client.get(P+'/work').status_code==404 and client.post(P+'/work',json={'action':'enter'}).status_code==404
assert client.get('/original').status_code==404
assert len(state()['folders'])==0
client.get('/review?key='+REVIEW)
loginas('owner');c='industry'
folders=state()['folders'];assert len(folders)>=39
i=do('points',scope=city,target='student',delta='3',reason='مبادرة');do('undo',id=i,reason='تكرار');do('undo',409,id=i,reason='تكرار')
d=dict(title='مسودة خاصة',content='معلومات داخلية',due=today())
j=do('draft',editors=['other','leader'],**d)
loginas('student');assert not state()['plans'] and not state()['feed']
do('publish',403,id=j,revision=1,audience=['members'])
loginas('other');c='innovation';assert state()['plans'][0]['id']==j
do('draft',id=j,revision=1,**d);do('publish',403,id=j,revision=2,audience=['members'])
loginas('owner');c='industry';do('draft',409,id=j,revision=1,**d)
do('publish',id=j,revision=2,audience=['deputy-'+city])
loginas('deputy');assert state()['feed'][0]['id']==j;do('seen',id=j)
loginas('leader');assert not state()['feed']
loginas('owner');d['content']='تعديل غير منشور';do('draft',id=j,revision=3,editors=['other'],**d)
loginas('deputy');assert state()['feed'][0]['content']=='معلومات داخلية'
loginas('owner');do('withdraw',id=j,revision=4)
loginas('deputy');assert not state()['feed']
loginas('firm');post('/work',dict(action='pause',id='first'))
post('/work',dict(action='star',id=eid,selected=True));assert client.get(P+'/results').content.startswith(b'PK')
loginas('student');post('/work',dict(action='enter',id='first',work='sample'),409)
print('PASS hidden company, points reversal, studio, cross-club collaboration, branch targeting, unpublished changes, withdrawal, shortlist')
loginas('owner')
alpha=do('folder',title='الفصل الأول',parent=c)
do('rename',id=alpha,title='فصل ١')
do('arrange',id=alpha,rank='1')
assert [f for f in state()['folders'] if f['parent']==c][0]['id']==alpha
file=client.post(P+'/upload',files={'file':('example.csv',b'test-file')},data={'club':c}).json()['id']
item=do('new',kind='file',title='مرجع',file=file,folder=alpha)
do('move',id=item,folder=c,rev=1)
assert client.get(P+'/file/'+item+'?club='+c).content==b'test-file'
loginas('student')
assert client.get(P+'/file/'+item+'?club='+c).status_code==403
loginas('owner')
do('publish',id=j,revision=5,audience=['deputy-'+yan])
loginas('yanDeputy');assert state()['feed'][0]['id']==j
loginas('deputy');assert not state()['feed']
print('PASS folder order, file routing and visibility, Yanbu recipients')
