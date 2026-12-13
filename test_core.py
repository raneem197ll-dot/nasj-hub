import os;os.environ['NASJ_STRICT_SIGNUP']='0'
import tempfile,os,sys
tmp=tempfile.TemporaryDirectory()
os.environ.update(NASJ_DEMO='1',NASJ_DB=tmp.name+'/demo.sqlite')
from app import *
from seed import *
from fastapi.testclient import TestClient
from PIL import ImageDraw
init()
with connect() as db:seed(db)
client=TestClient(app,headers={'X-Nasj':'1'})
client.get('/review?key='+REVIEW)
def login3(u):assert client.post(P+'/login',json=dict(demo=u)).status_code==200
def api3(a,code=200,**kw):
 r=client.post(P+'/core',json=dict(club=c,a=a,**kw));assert r.status_code==code,(a,r.status_code,r.text[:300])
 return r.json().get('id') or r.json()
def upload3(kind,filename,data,**kw):
 r=client.post(P+'/core/upload',files={'file':(filename,data)},data=dict(kind=kind,club=c,meta=js(kw)));assert r.status_code==200,(filename,r.text);return r.json()['id']
def download(i):
 r=client.get(P+'/core/download/'+i,params={'club':c});assert r.status_code==200;return r.content
def info3():return client.get(P+'/core',params={'club':c}).json()
def picture(j):
 im=Image.new('RGB',(500,290),(20+j*7,40,95));dr=ImageDraw.Draw(im);dr.ellipse((80,60,250,240),fill='#fbb650');dr.text((320,115),str(j),fill='white',font_size=60)
 out=io.BytesIO();im.save(out,'PNG');return out.getvalue()
def doc_template():
 doc=Document();doc.sections[0].header.paragraphs[0].text='NASJ  /  نموذج اختباري للعمادة'
 for v in ['{{club}}','{{summary}}','{{index}}','{{#programs}}','{{title}}','{{day}} · {{org}} · {{term}} · {{year}}','{{events}}','الحضور  {{attendance}}','{{outputs}}','{{photos}}','{{/programs}}']:
  p=doc.add_paragraph(v);p.alignment=2
  if v=='{{title}}':p.style='Heading 1'
 out=io.BytesIO();doc.save(out);return out.getvalue()
def certificate():
 img=Image.new('RGB',(1200,840),'#fffbf5');draw=ImageDraw.Draw(img)
 draw.rectangle((30,30,1170,810),outline='#51263c',width=8);draw.rectangle((55,55,1145,785),outline='#e7934e',width=3)
 draw.text((600,200),'NASJ    /    PARTICIPATION',fill='#51263c',anchor='mm',font_size=40)
 out=io.BytesIO();img.save(out,'PNG');return out.getvalue()
def release(ids,mode='combined',code=200,**kw):
 return api3('release',code,ids=ids,title='تقرير أنشطة النادي · بيانات اختبار',mode=mode,**kw)
def output(p,key,typ,assign,**kw):
 return api3('output',id=p,field=key,type=typ,title=core.metrics.get(key,'التوثيق'),assignee=assign,reviewer='owner',required=True,due='2026-12-01',**kw)
topics=['مهارات التقديم','ورشة النمذجة','رحلة التصميم','الملتقى المهني','التصوير الميداني','مبادرة التطوع','يوم المشاريع']
def test_case(j):
 global c
 login3('owner')
 c=client.post(P+'/do',json=dict(action='club',title=['نادي الأفق','نادي الفنون','فريق التطوع'][j],term='الأول',university='جامعة تجريبية')).json()['id']
 dest=c
 if j==0:
  for lev in ['فرع','قطاع','لجنة']:dest=api3('orgEdit',parent=dest,title=lev+' ١',level=lev,branch=lev=='فرع')
  other=api3('orgEdit',parent=c,title='الفرع الثاني',level='فرع',branch=True)
  api3('orgEdit',422,id=other,parent=other,title='حلقة',level='فرع')
 if j==1:
  for lev in ['الفنون','الخط']:dest=api3('orgEdit',parent=c,title=lev,level='لجنة')
 assert len(info3()['org'])==[4,2,0][j]
 assert client.post(P+'/do',json=dict(action='member',club=c,email='student@example.test',scope=dest,position='مساهم')).status_code==200
 assign='person:student' if j==2 else 'unit:'+dest
 template=upload3('report','report.docx',doc_template(),title='قالب العمادة',levels='فصلي وسنوي')
 cert=upload3('cert','cert.png',certificate(),title='شهادة',x=.5,y=.45,line=.65,size=.047,color='#482334')
 ids=[];dist=None
 for n in range(1,8):
  p=api3('program',title=topics[n-1],year='1448',term='الأول',day='2026-10-0'+str(n),ptype='ورشة',org=dest,template=template,distribution=dist)
  ids.append(p)
  event=api3('event',id=p,day='2026-10-0'+str(n),title='لقاء '+str(n))
  if n==1:
   api3('approveProgram',409,id=p)
   release([p],code=409,final=True)
   draft=download(release([p],final=False));assert draft.startswith(b'%PDF')
   first=info3()['programs'][0]['outputs'][0];assert first['spec']['field']=='attendance'
   for k in ['hours','budget','spend','media','survey','goals','unique']:
    output(p,k,'ratio' if k in ['survey','goals'] else 'ids' if k=='unique' else 'number',assign)
   dist=api3('distribution',id=p,title='نموذج المهام')
  if n==1:
   out=next(v for v in info3()['programs'][0]['outputs'] if v['spec']['field']=='images')
   assert out['spec']['type']=='photo'
  output(p,'eventphotos','photo',assign,event=event,count=2)
  outs=info3()['programs'][0]['outputs']
  assert len(outs)==10,len(outs)
  if n==1:
   api3('task',id=outs[1]['id'],version=1);api3('remind',id=outs[1]['id'],version=1)
  login3('student')
  if n==1:assert info3()['inbox']
  for o in outs:
   k=o['spec']['field'];val={'attendance':n+10,'unique':'shared member'+str(n),'survey':n,'goals':n,'hours':'1.5','budget':10,'spend':8,'media':100,'images':'','eventphotos':''}[k]
   files=[upload3('evidence','photo.png',picture((n-1)*4+i+(2 if k=="eventphotos" else 0)),id=o['id']) for i in (0,1)] if k in ('images','eventphotos') else []
   api3('submit',id=o['id'],version=1,value=val,base=2*n+1,files=files)
  login3('owner')
  for o in outs:api3('accept',id=o['id'],version=2)
  api3('approveProgram',id=p)
  individual=download(release([p],final=True));assert len(fitz.open(stream=individual,filetype='pdf'))>=2
 for subset in [ids[:2],[ids[0],ids[2]],ids]:
  st=api3('summary',ids=subset)['stats'];assert st['members']==1 and st['unique']==len(subset)+1 and st['progress']==100
  rel=release(subset,'term' if len(subset)==7 else 'combined',final=True,template=template)
  doc=download(rel);word=Document(io.BytesIO(doc));assert len(word.tables)==len(subset) and len(word.inline_shapes)==4*len(subset)
  heads=[p.text for p in word.paragraphs if p.style.name=='Heading 1'];assert heads==[topics[ids.index(key)] for key in subset],heads
  assert word.sections[0].header.paragraphs[0].text.startswith('NASJ')
 assert st['attendance']==98 and st['survey']==round(100*28/63,2) and st['hours']==10.5 and st['spend']==56 and st['media']==700 and st['events']==7 and st['contributions']==70
 package=download(release(ids,'zip',final=True));assert len(zipfile.ZipFile(io.BytesIO(package)).namelist())==36
 for method,total in [('each',7),('combined',1)]:
  certificates=download(release(ids,'cert',final=True,template=cert,method=method));assert len(fitz.open(stream=certificates,filetype='pdf'))==total
 if j==0:
  assert api3('estimate',ids=ids)['pages']>=8
  for mode in ['monthly','mid','stats','custom']:
   assert download(release(ids[:2],mode,final=True)).startswith(b'%PDF')
  assert download(release(ids[:1],'event',event=next(v for v in info3()['programs'] if v['id']==ids[0])['events'][0]['id'],final=True)).startswith(b'%PDF')
  Path('Example-Term.docx').write_bytes(doc);Path('Example-Summary.pdf').write_bytes(download(release(ids,'term',final=True)))
  api3('editProgram',id=p,title=topics[-1],day='2027-02-02',year='1448',term='الثاني',ptype='ورشة')
  api3('approveProgram',id=p);assert download(release(ids,'year',final=True)).startswith(b'%PDF')
  api3('orgMerge',id=dest,parent=other)
  assert download(rel)==doc
 if j==1:
  tpl=api3('orgSave',title='لجان');api3('orgDelete',id=dest);assert download(rel)==doc
  existing=info3()['org'][0]['id'];api3('orgApply',id=tpl,parent=existing);assert len(info3()['org'])==3
 print('PASS',j,st,flush=True)
if __name__=='__main__':
 for j in range(3):test_case(j)
 Path('Deanery-template.docx').write_bytes(doc_template())
 if os.getenv('MAKE_EXAMPLE')=='1':
  db=connect();db.execute('DELETE FROM sessions');db.execute('DELETE FROM attempts');db.commit()
  path=Path('Example.sqlite')
  if path.exists():path.unlink()
  dest=sqlite3.connect(path);db.backup(dest);dest.close();db.close()
