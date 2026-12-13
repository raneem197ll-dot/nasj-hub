import os;os.environ['NASJ_STRICT_SIGNUP']='0'
from test_company import *
from app import app,REVIEW
from fastapi.testclient import TestClient
admin=TestClient(app,headers={'X-Nasj':'1'})
admin.get('/review?key='+REVIEW)
assert admin.post(P+'/login',json={'demo':'founder'}).is_success
login3('firm')
def control(action,i,**kw):
 return admin.post(P+'/platform',json=dict(action=action,id=i,reason='تصحيح',**kw))
d=admin.get(P+'/access').json()['platform']['decisions']
v=next(x for x in d if x['id']=='sample7')['version']
assert control('reopen','sample7',version=v).is_success
assert control('reopen','sample7',version=v).status_code==409
assert client.post(P+'/platform',json=dict(action='hold',id='student',reason='x')).status_code==403
assert control('hold','founder').status_code==403
assert control('hold','student').is_success
assert control('release','student').is_success
r=call('inspect',id='sample7',g0='30',g1='400',version=1)
assert len(r['missing'])==2
call('grade',409,id='sample7',g0=30,g1=32,g2=25,note='abc')
call('grade',id='sample7',g0=30,g1=32,g2=25,note='abc',version=1)
assert len(next(x for x in admin.get(P+'/access').json()['platform']['decisions'] if x['id']=='sample7')['history'])==2
print('PASS return, history, moderation, protected founder, rubric checks')
from invite import issue
from store import connect
with connect() as db:token=issue(db,'team@example.test')
new=TestClient(app,headers={'X-Nasj':'1'})
form=dict(name='مدير',kind='student',password='test-only-abcdefgh',invite=token)
assert new.post('/api/signup',json=dict(form,email='wrong@example.test')).status_code==403
assert new.post('/api/signup',json=dict(form,email='team@example.test')).is_success
assert new.get(P+'/access').json()['admin']
with connect() as db:assert db.execute('SELECT count(*) FROM founder_invites WHERE person IS NULL').fetchone()[0]==0
print('PASS founder invitation restricted to selected address')
