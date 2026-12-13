import os;os.environ['NASJ_STRICT_SIGNUP']='0'
from test_access import *
creator=admin
def call(b,a,i,status=200,**kw):
 r=b.post(P+'/platform',json=dict(action=a,id=i,reason='تصحيح بيانات تجريبية',**kw))
 assert r.status_code==status,r.text
def clubstate(b,c):
 return b.get(P+'/state',params={'club':c}).json()
multi=browser('multi')
# test_access transferred industry in this fixture, so its grants have been revoked.
assert {r['id'] for r in read(multi)['live']}=={'innovation'}
for b in [multi,owner,user,other]:
 assert not read(b)['platform']
 call(b,'signout','other',403)
for c in ('innovation','industry'):
 x=clubstate(creator,c)
 assert set(x['scope'][c])==set(rights)
 before=x['club']
 body=dict(action='settings',club=c,title='اسم بديل',university='طيبة',term='١',open=True)
 assert creator.post(P+'/do',json=body).is_success
 after=clubstate(creator,c)['club']
 assert after['owner']==before['owner'] and after['name']=='اسم بديل'
 call(creator,'restore',c)
 assert clubstate(creator,c)['club']==before
 call(creator,'restore',c,409)
call(creator,'pause','first')
assert any(t['paused'] for f in read(creator)['platform']['firms'] for t in f['challenges'])
call(creator,'resume','first')
call(creator,'enable','multi')
assert multi.get(P+'/work').is_success
call(creator,'disable','multi')
assert multi.get(P+'/work').status_code==404
call(creator,'signout','multi')
assert multi.get(P+'/access').status_code==401
print('PASS creator, protected actions, settings undo, cross-club revocation, company visibility, session termination')
