import os;os.environ['NASJ_STRICT_SIGNUP']='0'
from check_company import fixtures,login3,client,P,connect,one,rows,today,io,load_workbook
fixtures()
def call(action,code=200,**kw):
 r=client.post(P+'/work',json=dict(action=action,**kw));assert r.status_code==code,(r.text,code)
 return r.json()
login3('firm')
r=client.get(P+'/work').json()
queue=[v for t in r['tasks'] for v in t['entries'] if not v['result']]
assert len(set(v['name'] for v in queue))==4 and all('طالب' not in v['name'] for v in queue)
assert 'طالب تجريبي 7' not in str(list(load_workbook(io.BytesIO(client.get(P+'/results').content)).active.values))
key='draft-123';call('save',key=key,rev=0,data={'title':'اختبار'})
call('save',409,key=key,rev=0,data={})
fields=dict(title='اختبار',details='المطلوب',due=today(),blind=True,key=key,rev=1)
call('create',422,rubric=[['دقة',101]],**fields)
call('create',422,rubric=[['دقة',50],['دقة',50]],**fields)
i=call('create',rubric=[['دقة',100]],**fields)['id']
assert call('create',rubric=[['دقة',100]],**fields)['id']==i
login3('student');call('save',403,key=key,rev=0,data={});assert not client.get(P+'/work').json()['notes']
login3('firm');call('save',key='review-sample7',rev=0,data={'note':'ملاحظة'})
call('grade',409,id='sample7',g0=34,g1=32,g2=23,note='تقييم',rev=0)
call('grade',id='sample7',g0=34,g1=32,g2=23,note='تقييم',rev=1)
call('grade',403,id='sample7',g0=34,g1=32,g2=23,note='تقييم',rev=1)
with connect() as db:db.execute("INSERT INTO firms VALUES('other','شركة ثانية')")
login3('other');assert client.get(P+'/work').json()['tasks']==[]
call('star',403,id='sample6',selected=True);call('save',409,key='review-sample6',rev=0,data={})
print('PASS blind export, pseudonyms, stale drafts, duplicate prevention, cross-firm isolation')
