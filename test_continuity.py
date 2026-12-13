import os;os.environ['NASJ_STRICT_SIGNUP']='0'
import test_core as T
from test_core import *
T.c=c='industry'
def state():
 return client.get(P+'/state',params={'club':c}).json()
def draft(title):
 r=client.post(P+'/do',json=dict(action='draft',club=c,title=title,content='private-phrase',due='2027-02-01',editors=['deputy']))
 assert r.status_code==200,r.text
 return r.json()['id']
def flow():
 login3('owner');i=draft('معسكر التصميم')
 fields=dict(id=i,revision=1,org=c,ptype='معسكر',year='1448',term='الثاني',goal='تطبيق عملي')
 login3('deputy');api3('launch',403,**fields)
 login3('owner');p=api3('launch',**fields);api3('launch',409,**fields)
 image=output(p,'images','photo','person:camera')
 hours=output(p,'hours','number','person:student')
 assert next(v for v in state()['plans'] if v['id']==i)['linked']['program']==p
 login3('student');assert 'private-phrase' not in js(info3())
 api3('batch',403,kind='task',items={hours:1})
 login3('owner')
 api3('batch',409,kind='task',items={hours:1,image:7})
 assert not one(connect(),'SELECT id FROM inbox WHERE o=?',hours)
 assert api3('batch',kind='task',items={hours:1,image:1})['count']==2
 assert api3('batch',kind='task',items={hours:1,image:1})['count']==0
 login3('student');assert len(info3()['inbox'])==1
 api3('submit',id=hours,version=1,value='12')
 login3('owner');assert len(info3()['inbox'])==1
 api3('return',id=hours,version=2,reason='حدّثي الرقم')
 login3('student');assert 'تعديل' in info3()['inbox'][0]['msg']
 api3('submit',id=hours,version=3,value=13)
 login3('camera')
 raw=upload3('evidence','test.png',picture(3),id=image)
 api3('submit',id=image,version=1,files=[raw])
 login3('owner');api3('accept',id=hours,version=4);api3('accept',id=image,version=2)
 api3('approveProgram',id=p)
 tpl=upload3('cert','template.png',certificate(),title='قالب تجريبي',x=.5,y=.45,line=.6,size=.04,color='#372544')
 for archive in [True,False]:
  release([p],'cert',final=True,template=tpl,method='combined',zip=archive)
 login3('student');mine=state()['mine'];assert len(mine)==2
 for r in mine:
  doc=client.get(P+'/core/mine/'+r['id']);assert doc.status_code==200
  pages=fitz.open(stream=doc.content,filetype='pdf');assert len(pages)==1
  assert 'لمار' not in pages[0].get_text()
 login3('camera');assert client.get(P+'/core/mine/'+mine[0]['id']).status_code==404
 login3('owner');release([],'cert',final=True,template=tpl,method='manual',names='رنيم الحربي')
 login3('student');assert len(state()['mine'])==2
 print('PASS launch, version conflicts, batch rollback, duplicate follow-up, review round-trip, private PDF and ZIP delivery, manual isolation')
 return p
if __name__=='__main__':flow()
