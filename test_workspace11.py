import os;os.environ['NASJ_STRICT_SIGNUP']='0'
import os,tempfile
tmp=tempfile.TemporaryDirectory()
os.environ.update(NASJ_DEMO='0',NASJ_SEED_CLUBS='0',  # هذا الاختبار يبدأ من قاعدة بلا أندية
 NASJ_DB=tmp.name+'/clean.sqlite')
from app import *
from invite import issue
from fastapi.testclient import TestClient
init()
def client():return TestClient(app,headers={'X-Nasj':'1'})
a=client();b=client()
with connect() as db:code=issue(db,'founder@example.test')
def signup(t,email,invite=''):
 return t.post('/api/signup',json=dict(name='اختبار',kind='student',email=email,password='test-only!9988123',studentId='777',invite=invite))
assert signup(b,'student@example.test',code).status_code>=400
assert signup(a,'founder@example.test',code).is_success
assert a.get(P+'/access').json()['admin']
assert signup(b,'student@example.test').is_success
assert not b.get(P+'/access').json()['admin']
assert not b.get(P+'/session').json()['work']
assert b.get(P+'/access',headers={'X-Account':'other'}).status_code==409
for n in range(5):
 r=a.post(P+'/do',json=dict(action='club',title=f'نادي {n}',university='طيبة',term='الأول'))
 assert r.is_success,r.text
assert len(a.get(P+'/access').json()['live'])==5
assert not b.get(P+'/access').json()['live']
assert b.post(P+'/login',json={'demo':'founder'}).status_code==403
print('PASS empty DB, invite binding, creator, five simultaneous clubs, student separation')
firm=client()
assert signup(firm,'firm@example.test').is_success
payload=dict(action='company',name='شركة اختبار',reason='موافقة تجريبية',confirm='firm@example.test',id=firm.get(P+'/session').json()['user']['id'])
assert b.post(P+'/platform',json=payload).status_code==403
assert a.post(P+'/platform',json={**payload,'confirm':'wrong@example.test'}).status_code==422
assert a.post(P+'/platform',json=payload).is_success
assert not firm.get(P+'/session').json()['user']
assert firm.post(P+'/login',json=dict(email='firm@example.test',password='test-only!9988123')).is_success
assert firm.get(P+'/work').json()['firm']
assert a.post(P+'/platform',json=payload).status_code==409
print('PASS creator-only company activation, email check, session rotation, firm dashboard, duplicate prevention')
