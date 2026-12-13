from documents import *
import continuity
import re,math,statistics,copy
from fastapi import APIRouter,Request,UploadFile,Form,Depends
from fastapi.responses import Response
from docx.shared import Inches
from docx.text.paragraph import Paragraph
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from lxml import etree
from decimal import Decimal
from collections import defaultdict
from pathlib import PurePath

ops={'program','event','plan','task'}
metrics={'attendance':'مرات الحضور','unique':'معرفات المستفيدين الموثوقة','hours':'الساعات','budget':'الميزانية','spend':'المصروفات','media':'التفاعلات','survey':'الرضا','goals':'تحقيق الهدف'}
types=['text','number','ids','ratio','files','photo']
standard=['title','day','year','term','type','org','club','events','outputs','photos','index','summary','members','author']+list(metrics)
def num(v,lo=0,hi=10**10):
 try:a=Decimal(str(v));require(a.is_finite() and lo<=a<=hi,'راجعي القيمة الرقمية',422);return a
 except HTTPException:raise
 except:raise HTTPException(422,'قيمة رقمية غير صالحة')
def integer(v,lo=1,hi=500):
 a=num(v,lo,hi);require(int(a)==a,'أدخلي عددًا صحيحًا',422);return int(a)
def date(v):
 try:return dt.date.fromisoformat(v).isoformat()
 except:raise HTTPException(422,'أكملي التاريخ')
def name(x,u):return next((m['name'] for m in x.ms if m['user']==u),x.owner if u==x.owner else '')
def label(x,k):return x.club['name'] if k==x.c else x.nodes[k]['name']
def active(x,k):
 return k==x.c or (k in x.nodes and x.nodes[k]['kind'] not in ops and not json.loads(x.nodes[k]['info']).get('retired'))
def org(x):
 return [v for v in x.nodes.values() if active(x,v['id'])]
def template(x,k,kind=None):
 t=one(x.db,'SELECT * FROM hub_templates WHERE c=? AND id=?',x.c,k)
 require(t and (not kind or t['kind']==kind),'القالب غير متاح');t['config']=json.loads(t['config']);return t
def save(x,kind,title,config,source=None):
 k=uid();x.db.execute('INSERT INTO hub_templates VALUES(?,?,?,?,?,?,?)',(k,x.c,kind,txt(title),js(config),source,now()));return k
def restructure(x,d):
 require(x.superuser or x.u==x.owner);db,c=x.db,x.c;a=d['a'];k=d.get('id');dest=d.get('parent',c)
 require(active(x,dest))
 nodes=org(x)
 if a=='orgSave':return save(x,'org',d['title'],dict(root=c,nodes=nodes))
 db.execute('INSERT INTO org_history VALUES(?,?,?,?,?)',(uid(),c,x.u,now(),js(dict(nodes=nodes,members=x.ms,grants=x.grants))))
 if a=='orgApply':
  cfg=template(x,k,'org')['config'];mapping={cfg['root']:dest}
  todo=list(cfg['nodes'])
  while todo:
   before=len(todo)
   for n in todo[:]:
    if n['parent'] in mapping:
     mapping[n['id']]=unit(db,c,mapping[n['parent']],n['kind'],n['name'],json.loads(n['info']));todo.remove(n)
   require(len(todo)<before,'قالب غير صالح',422)
  return dest
 if k:require(k!=c and active(x,k) and k not in x.path(dest),'لا يمكن إنشاء حلقة في الهيكل',422)
 if a=='orgEdit':
  info=dict(level=txt(d['level']),rank=integer(d.get('rank',1),1,100000))
  kind='branch' if d.get('branch') else 'unit'
  if not k:return unit(db,c,dest,kind,txt(d['title']),info)
  db.execute('UPDATE units SET kind=?,parent=?,name=?,info=? WHERE id=?',(kind,dest,txt(d['title']),js(info),k))
 else:
  require(k)
  if a=='orgDelete':dest=x.nodes[k]['parent']
  require(active(x,dest))
  db.execute('UPDATE units SET parent=? WHERE c=? AND parent=?',(dest,c,k))
  for m in x.ms:
   if m['unit']==k:
    db.execute('INSERT OR IGNORE INTO members VALUES(?,?,?,?,?,?,?)',(c,m['user'],dest,m['position'],m['since'],m['until'],m['state']))
  db.execute('DELETE FROM members WHERE unit=? AND c=?',(k,c))
  db.execute('UPDATE grants SET revoked=1 WHERE scope=? AND c=?',(k,c))
  db.execute('UPDATE programs SET org=? WHERE org=? AND c=?',(dest,k,c))
  for r in rows(db,'SELECT id,scope FROM releases WHERE c=?',c):
   scopes=json.loads(r['scope'])
   if k in scopes:db.execute('UPDATE releases SET scope=? WHERE id=?',(js([dest if key==k else key for key in scopes]),r['id']))
  for item in rows(db,"SELECT o.* FROM outputs o JOIN programs p ON p.id=o.p WHERE p.c=? AND o.state!='approved'",c):
   spec=json.loads(item['spec'])
   if spec['assignee']=='unit:'+k:
    spec['assignee']='unit:'+dest
    db.execute('UPDATE outputs SET spec=?,version=version+1 WHERE id=?',(js(spec),item['id']))
  db.execute('UPDATE records SET scope=? WHERE c=? AND scope=? AND state NOT IN ("approved","issued")',(dest,c,k))
  db.execute('UPDATE units SET info=?,name=? WHERE id=?',(js(dict(retired=True,previous=label(x,k))),label(x,k)+' · مؤرشفة '+k[:5],k))
 return k
def getp(x,i):
 p=one(x.db,'SELECT * FROM programs WHERE c=? AND id=?',x.c,i);require(p);p['meta']=json.loads(p['meta']);return p
def geto(x,i):
 row=one(x.db,'SELECT * FROM outputs WHERE id=?',i);require(row)
 row['body']=json.loads(row['body']);row['spec']=json.loads(row['spec']);return getp(x,row['p']),row
def assignees(x,spec):
 tag,key=spec['assignee'].split(':',1)
 if tag=='person':return {key}&x.active
 return {m['user'] for m in x.ms if m['user'] in x.active and key in x.path(m['unit'])}
def validate(x,s):
 tag,_,key=txt(s['assignee']).partition(':');require((tag=='unit' and active(x,key)) or (tag=='person' and key in x.active),'اختاري جهة نشطة',422)
 require(s['reviewer'] in x.active and s['type'] in types)
 require(tag!='person' or key!=s['reviewer'],'المراجع يجب أن يكون شخصًا آخر',422)
 field=txt(s['field'],80);require(re.fullmatch(r'[\w.-]+',field) and field not in set(standard)-metrics.keys(),'اختاري مفتاح حقل غير محجوز',422)
 if field in metrics:require(s['type']==('ratio' if field in ['goals','survey'] else 'ids' if field=='unique' else 'number'),'نوع البيانات لا يطابق المؤشر',422)
 exts=[t.strip().lower().strip('.') for t in s.get('ext','').split(',') if t.strip()]
 require(set(exts)<={'pdf','jpg','jpeg','png','webp','docx','xlsx','csv','mp4','mov','pptx','zip'},'امتداد غير مدعوم',422)
 if s['type'] in ('number','ratio'):require(integer(s.get('count',1))==1,'المؤشر العددي يتطلب قيمة واحدة',422)
 if s['type']=='photo':exts=['png','jpg','jpeg','webp']
 return dict(title=txt(s['title']),type=s['type'],field=field,due=date(s['due']),assignee=s['assignee'],reviewer=s['reviewer'],count=integer(s.get('count',1),1,50),required=bool(s.get('required')),ext=','.join(exts))
def add_output(x,p,s,event=None):
 s=validate(x,s);i=uid()
 if event:require(one(x.db,'SELECT id FROM program_events WHERE p=? AND id=?',p,event))
 require(not one(x.db,"SELECT id FROM outputs WHERE p=? AND event IS ? AND json_extract(spec,'$.field')=?",p,event or None,s['field']),'هذا الحقل مرتبط مسبقًا بنفس المستوى',409)
 other=rows(x.db,"SELECT event FROM outputs WHERE p=? AND json_extract(spec,'$.field')=?",p,s['field'])
 if other:require(event and all(t['event'] for t in other),'لا تجمعي قيمة البرنامج وإجمالي فعالياته لنفس الحقل',409)
 x.db.execute("INSERT INTO outputs VALUES(?,?,?,?,'open','{}',1)",(i,p,event or None,js(s)));return i
def body_value(x,o,d):
 s=o['spec'];k=s['type'];v=d.get('value');files=d.get('files',[])
 if k in ['files','photo']:
  require(isinstance(files,list) and s['count']<=len(set(files))==len(files)<=50,'عدد المرفقات غير كافٍ أو مكرر',422)
  for f in files:require(one(x.db,'SELECT id FROM evidence_files WHERE o=? AND author=? AND id=?',o['id'],x.u,f))
  v=len(files)
 elif k=='number':
  v=str(num(v))
  if s['field'] in ['attendance','media']:v=str(integer(v,0,10**10))
 elif k=='ratio':
  total=integer(d.get('base'),1,10**9);v=[integer(v,0,total),total]
 elif k=='ids':
  v=list(dict.fromkeys(k for k in re.split(r'[\s،,;]+',txt(v,12000)) if k));require(len(v)>=s['count'],'المعرّفات ناقصة',422)
 else:
  v=txt(v,8000);require(len([l for l in v.splitlines() if l.strip()])>=s['count'],'أدخلي كل عنصر في سطر',422)
 return dict(value=v,files=files if k in ['files','photo'] else [],by=x.u,author=name(x,x.u),stamp=now(),org=label(x,s['assignee'][5:]) if s['assignee'].startswith('unit:') else name(x,s['assignee'][7:]),positions=[m['position'] for m in x.ms if m['user']==x.u])
def modify(x,d):
 db=x.db;a=d['a'];i=d.get('id')
 if a.startswith('org'):return restructure(x,d)
 if a=='program':
  parent=d['org'];require(active(x,parent));x.need('programs',parent)
  k=uid();day=date(d['day']);meta=dict(goal=txt(d.get('goal',''),1500,False),original=label(x,parent),creator=x.u)
  db.execute('INSERT INTO programs VALUES(?,?,?,?,?,?,?,?,?,?,?)',(k,x.c,parent,txt(d['title']),txt(d['ptype']),txt(d['year']),txt(d['term']),day,'planned','pending',js(meta)))
  if d.get('distribution'):
   for s in template(x,d['distribution'],'distribution')['config']:
    s['due']=(dt.date.fromisoformat(day)+dt.timedelta(days=s.pop('offset'))).isoformat();add_output(x,k,s)
  if d.get('template'):
   for field in template(x,d['template'],'report')['config']['fields']:
    if not one(db,"SELECT id FROM outputs WHERE p=? AND json_extract(spec,'$.field')=?",k,field):
     typ='ratio' if field in ['survey','goals'] else 'ids' if field=='unique' else 'number' if field in metrics else 'photo' if field=='images' else 'text'
     add_output(x,k,dict(title=metrics.get(field,'صور البرنامج' if field=='images' else field),field=field,due=day,type=typ,required=True,assignee='unit:'+parent,reviewer=x.u))
  return k
 if a in ['event','output','distribution','stage','approveProgram','editProgram']:
  p=getp(x,i);x.need('programs',p['org'])
  if a=='approveProgram':
   require(p['year']!='غير محددة' and p['term']!='غير محدد' and p['day'],'حددي تاريخ البرنامج والسنة والفصل أولًا',409)
   x.need('approve',p['org']);require(snapshot(x,p)['ready'],'استكملي المخرجات الإلزامية أولًا',409)
   db.execute("UPDATE programs SET approval='approved' WHERE id=?",(i,));return i
  if a=='distribution':
   specs=[]
   for r in rows(db,'SELECT spec FROM outputs WHERE p=? AND event IS NULL',i):
    s=json.loads(r['spec']);s['offset']=(dt.date.fromisoformat(s['due'])-dt.date.fromisoformat(p['day'])).days;specs.append(s)
   require(specs,'لا توجد مخرجات على مستوى البرنامج',422);return save(x,a,d['title'],specs)
  db.execute("UPDATE programs SET approval='pending' WHERE id=?",(i,))
  if a=='event':
   k=uid();db.execute('INSERT INTO program_events VALUES(?,?,?,?)',(k,i,txt(d['title']),date(d['day'])));return k
  if a=='stage':
   require(d['stage'] in ['planned','live','done','cancelled']);db.execute('UPDATE programs SET stage=? WHERE id=?',(d['stage'],i));return i
  if a=='editProgram':
   db.execute('UPDATE programs SET title=?,ptype=?,day=?,year=?,term=? WHERE id=?',(txt(d['title']),txt(d['ptype']),date(d['day']),txt(d['year']),txt(d['term']),i));return i
  return add_output(x,i,d,d.get('event'))
 p,o=geto(x,i);s=o['spec'];b=o['body'];state=o['state'];manager=x.can('programs',p['org'])
 require(o['version']==d.get('version'),'تم تعديل المخرج، حدّثي البيانات',409)
 if a in ['remind','task']:
  require(continuity.followup(x,p,o,a,assignees),'سبق تنفيذ الإجراء لهذا الإصدار',409)
  return i
 if a=='changeReviewer':
  require(manager and state!='approved' and d['reviewer'] in x.active and d['reviewer']!=b.get('by'))
  s['reviewer']=d['reviewer']
 elif a=='editOutput':
  require(manager and state in ['open','returned']);s=validate(x,d)
  require(s['field']==o['spec']['field'],'لا تغيّري مفتاح مخرج موجود',422)
 elif a=='submit':
  require(state in ['open','returned'] and x.u in assignees(x,s) and x.u!=s['reviewer']);b=body_value(x,o,d);state='submitted'
 elif a in ['accept','return']:
  require(state=='submitted' and s['reviewer']==x.u and x.u in x.active and x.u!=b['by'],'يجب أن يراجع التسليم شخص آخر')
  if a=='return':b['feedback']=txt(d.get('reason'),800);state='returned'
  else:
   b.update(reviewer=name(x,x.u),approved=now());state='approved'
   db.execute("UPDATE records SET state='approved',rev=rev+1,body=json_set(body,'$.earned',0,'$.approvedAt',?,'$.approvedBy',?) WHERE c=? AND json_extract(body,'$.output')=? AND target=?",(today(),b['reviewer'],x.c,i,b['by']))
   db.execute("UPDATE records SET deleted=1 WHERE c=? AND json_extract(body,'$.output')=? AND target!=?",(x.c,i,b['by']))
 else:raise HTTPException(422)
 db.execute('DELETE FROM inbox WHERE c=? AND o=?',(x.c,i))
 if a in ('submit','return','changeReviewer','editOutput'):
  if a in ('changeReviewer','editOutput'):
   db.execute("UPDATE records SET deleted=1 WHERE c=? AND json_extract(body,'$.output')=? AND state!='approved'",(x.c,i))
  if state=='submitted' or a=='return':
   dest=s['reviewer'] if state=='submitted' else b['by']
   msg=('طلب مراجعة' if state=='submitted' else 'مطلوب تعديل')+' · '+s['title']+' · '+p['title']
   db.execute('INSERT INTO inbox VALUES(?,?,?,?,?,?)',(uid(),x.c,dest,i,msg,now()))
  continuity.sync_task(x,p,o,b,state)
 db.execute('INSERT INTO output_history VALUES(?,?,?,?,?)',(uid(),i,x.u,now(),js(o)))
 db.execute('UPDATE outputs SET spec=?,body=?,state=?,version=version+1 WHERE id=?',(js(s),js(b),state,i))
 db.execute("UPDATE programs SET approval='pending' WHERE id=?",(p['id'],));return i
def bridge(db,c):
 x=Context(db,c,one(db,'SELECT owner FROM clubs WHERE id=?',c)['owner'])
 for node in x.nodes.values():
  if node['kind']!='program' or one(db,'SELECT id FROM programs WHERE id=?',node['id']):continue
  key=node['id'];info=json.loads(node['info'])
  parent=next((k for k in reversed(x.path(key)) if active(x,k)),c)
  db.execute('INSERT OR IGNORE INTO programs VALUES(?,?,?,?,?,?,?,?,?,?,?)',(key,c,parent,node['name'],'برنامج سابق','غير محددة','غير محدد',info.get('due') or '','planned','pending',js(dict(original=label(x,parent),goal=info.get('goal',''),legacy=True))))
  for child in x.nodes.values():
   if child['kind']=='event' and key in x.path(child['id']):
    db.execute('INSERT OR IGNORE INTO program_events VALUES(?,?,?,?)',(child['id'],key,child['name'],json.loads(child['info']).get('due','')))
def snapshot(x,p):
 p=copy.deepcopy(p);p['unitName']=label(x,p['org']);p['club']=x.club['name'];p['path']=x.path(p['org']);p['events']=rows(x.db,'SELECT * FROM program_events WHERE p=? ORDER BY day,rowid',p['id'])
 outputs=rows(x.db,'SELECT * FROM outputs WHERE p=? ORDER BY rowid',p['id'])
 for r in outputs:
  s=r['spec']=json.loads(r['spec']);b=r['body']=json.loads(r['body'])
  r['assigned']=b.get('org') or (name(x,s['assignee'][7:]) if s['assignee'].startswith('person:') else label(x,s['assignee'][5:]))
  r['reviewer']=b.get('reviewer') or name(x,s['reviewer'])
  r['canSubmit']=x.u in assignees(x,s) and x.u!=s['reviewer'];r['canReview']=x.u==s['reviewer'] and x.u!=b.get('by')
 required=[r for r in outputs if r['spec']['required']]
 p['outputs']=outputs;p['missing']=[r['id'] for r in required if r['state']!='approved'];p['needed']=len(required) or 1
 p['ready']=bool(outputs) and not p['missing']
 p['percent']=round(100*(1-len(p['missing'])/p['needed'])) if outputs else 0
 p['legacyTasks']=[]
 if p['meta'].get('legacy'):
  for row in rows(x.db,"SELECT id,scope,target,title,state,body FROM records WHERE c=? AND kind='task' AND state='approved' AND deleted=0",x.c):
   if p['id'] in x.path(row['scope']):
    b=json.loads(row['body']);p['legacyTasks'].append(dict(id=row['id'],person=row['target'],name=name(x,row['target']),title=row['title'],skill=b.get('skill','')))
 p['manager']=x.can('programs',p['org']);p['report']=x.can('reports',p['org']) and x.can('export',p['org'])
 return p
def stats(ps):
 fields=defaultdict(list);members={};n=0;total=0;done=0;missing=0;pending=0;unique_complete=True
 for p in ps:
  total+=p['needed'];done+=p['needed']-len(p['missing']) if p['outputs'] else 0
  covered=set();att=set()
  for task in p['legacyTasks']:members[task['person']]=task['name'];n+=1
  for o in p['outputs']:
   s=o['spec'];b=o['body'];k=s['field']
   if o['state']!='approved':
    if o['state']=='submitted':pending+=1
    if s['required'] and s['type'] in ['photo','files']:missing+=max(0,s['count']-len(b.get('files',[])))
    continue
   if k=='unique':covered.add(o['event'])
   if k=='attendance':att.add(o['event'])
   fields[k].append(b['value']);members[b['by']]=b['author'];n+=1
  if not covered or (att-covered and None not in covered):unique_complete=False
 out=dict(programs=len(ps),events=sum(len(p['events']) for p in ps),members=len(members),contributions=n,complete=sum(int(p['ready']) for p in ps),progress=round(100*done/total) if total else 0,missing=missing,pending=pending,uniqueComplete=unique_complete)
 for k in metrics:
  vals=fields[k]
  if not vals:out[k]=None
  elif k=='unique':out[k]=len(set(v for bucket in vals for v in bucket))
  elif k in ('survey','goals'):out[k]=round(100*sum(v[0] for v in vals)/sum(v[1] for v in vals),2)
  else:out[k]=float(sum(Decimal(v) for v in vals))
 return out
labels=dict(programs='البرامج',events='الفعاليات',members='الأعضاء المساهمون',contributions='المساهمات المعتمدة',progress='نسبة الإنجاز',**metrics)
def display(k,v):
 if v is None:return 'غير متاح'
 if isinstance(v,list):return str(len(set(v))) if k=='unique' else str(round(v[0]*100/v[1],2))+'%'
 return str(v)+('%' if k in ('progress','goals','survey') else '')
def summary(t):
 return ' · '.join(labels[k]+' '+display(k,t[k])+(' (تغطية جزئية)' if k=='unique' and not t['uniqueComplete'] and t[k]!=None else '') for k in labels)
def tabledata(p):
 events={v['id']:v['title'] for v in p['events']}
 return [['الفعالية','المخرج','الجهة','المساهم','القيمة']]+[[events.get(r['event'],'البرنامج'),r['spec']['title'],r['assigned'],r['body'].get('author','—'),display(r['spec']['field'],r['body']['value']) if r['state']=='approved' else 'غير معتمد'] for r in p['outputs']]+[['سجل سابق',v['title'],p['meta']['original'],v['name'],v['skill']] for v in p['legacyTasks']]
def attachments(db,p,onlypics=False):
 for r in p['outputs']:
  if r['state']!='approved' or (onlypics and r['spec']['type']!='photo'):continue
  for fid in r['body']['files']:
   f=one(db,'SELECT * FROM evidence_files WHERE id=? AND o=?',fid,r['id']);require(f,'مرفق ناقص',409)
   yield f
def picture(f):
 im=Image.open(io.BytesIO(f['raw']));im.thumbnail((1350,1000));out=io.BytesIO();im.convert('RGB').save(out,'JPEG',quality=88);return out.getvalue()
def render_report(db,ps,title,status,version,kind):
 t=stats(ps);head=esc(ps[0]['club'])+' · '+esc(status)+' · إصدار '+str(version)+' · '+today()
 blocks=['<header>'+head+'</header><h1>'+esc(title)+'</h1><h2>المؤشرات المجمعة</h2><p>'+esc(summary(t))+'</p><h2>فهرس البرامج</h2>']
 for j,p in enumerate(ps):blocks.append(f'<p><a href="#p{j}">'+esc(p['title'])+' · '+p['day']+'</a></p>')
 if kind!='stats':
  for j,p in enumerate(ps):
   blocks.append(f'<section id="p{j}"><header>'+head+'</header><h1>'+esc(p['title'])+'</h1><small>'+esc(' · '.join([p['day'],p['term'],p['year'],p['unitName'],p['ptype']]))+'</small><p>'+esc(p['meta'].get('goal',''))+'</p><p>'+esc(summary(stats([p])))+'</p>')
   blocks.append('<p>'+esc(' · '.join(v['title']+' '+v['day'] for v in p['events']))+'</p><table>')
   for idx,row in enumerate(tabledata(p)):
    tag='th' if idx==0 else 'td';blocks.append('<tr>'+''.join('<'+tag+'>'+esc(cell)+'</'+tag+'>' for cell in row)+'</tr>')
   blocks.append('</table>')
   for f in attachments(db,p,True):blocks.append('<img src="'+uri(picture(f),'image/jpeg')+'">')
   blocks.append('</section>')
 css=BASE+'section{break-before:page}a{color:#723326;text-decoration:none}a:after{content:" .... " target-counter(attr(href), page)}img{float:none;width:47%;margin:1%;height:55mm;object-fit:contain} @page{@top-center{content:"'+status+'";color:#922}}'
 return pdf('<html lang="ar" dir="rtl"><style>'+css+'</style>'+''.join(blocks)+'</html>')
def getdoc(raw):
 try:
  with zipfile.ZipFile(io.BytesIO(raw)) as z:
   require(sum(f.file_size for f in z.infolist())<=28000000 and len(z.infolist())<700,'حجم القالب كبير',422)
   for f in z.namelist():
    require(not f.lower().endswith(('.bin','.exe')) and not 'embeddings/' in f,'القالب يحتوي كائنات مضمّنة',422)
    if f.endswith('.rels'):require(b'External' not in z.read(f),'احذفي الروابط الخارجية من القالب',422)
  return Document(io.BytesIO(raw))
 except HTTPException:raise
 except:raise HTTPException(422,'ملف Word غير صالح')
def tokens(doc):
 return list(dict.fromkeys(re.findall(r'\{\{([\w.-]+)\}\}', ''.join(t.text or '' for t in doc._element.xpath('.//w:t')))))
def doc_report(db,ps,t,status,version):
 doc=getdoc(t['source']);body=doc._element.body
 originals=[v for v in body if v.tag!=qn('w:sectPr')]
 def plain(v):return ''.join(n.text or '' for n in v.xpath('.//w:t')).strip()
 starts=[j for j,v in enumerate(originals) if plain(v)=='{{#programs}}'];stops=[j for j,v in enumerate(originals) if plain(v)=='{{/programs}}']
 require((not starts and not stops) or (len(starts)==len(stops)==1 and starts[0]<stops[0]),'راجعي علامات التكرار',422)
 start=starts[0]+1 if starts else 0;end=stops[0] if stops else len(originals)
 for v in originals:body.remove(v)
 total=stats(ps);globalvals={'index':'\n'.join(f"{j+1}. {v['title']}" for j,v in enumerate(ps)),'summary':summary(total),'club':ps[0]['club'],**{k:display(k,total[k]) for k in metrics}}
 def insert(nodes,p):
  vals=globalvals.copy()
  if p:
   vals.update(title=p['title'],term=p['term'],year=p['year'],day=p['day'],type=p['ptype'],org=p['unitName'],events='\n'.join(v['title'] for v in p['events']),members=str(stats([p])['members']),author=', '.join(dict.fromkeys(o['body']['author'] for o in p['outputs'] if o['state']=='approved')))
   for o in p['outputs']:
    k=o['spec']['field']
    if k not in metrics:vals[k]=vals.get(k,'')+(' · ' if k in vals else '')+(display(k,o['body']['value']) if o['state']=='approved' else '—')
   vals.update({k:display(k,stats([p])[k]) for k in metrics})
  for original in nodes:
   item=copy.deepcopy(original);text=plain(item)
   if p and text=='{{outputs}}':
    tab=doc.add_table(rows=0,cols=5);tab._tbl.tblPr.append(OxmlElement('w:bidiVisual'))
    for row in tabledata(p):
     for cell,v in zip(tab.add_row().cells,row):cell.text=str(v)
    continue
   if p and text=='{{photos}}':
    for f in attachments(db,p,True):doc.add_picture(io.BytesIO(picture(f)),width=Inches(3.7))
    continue
   body.insert_element_before(item,'w:sectPr')
   paragraphs=[item] if item.tag==qn('w:p') else item.xpath('.//w:p')
   for line in paragraphs:
    ns=line.xpath('.//w:t');whole=''.join(n.text or '' for n in ns)
    for m in reversed(list(re.finditer(r'\{\{([\w.-]+)\}\}',whole))):
     v=vals.get(t['config']['map'].get(m[1],m[1]),'—')
     offset=0
     for n in ns:
      old=n.text or '';l=len(old)
      if offset<m.end() and offset+l>m.start():n.text=old[:max(0,m.start()-offset)]+(str(v) if offset<=m.start() else '')+old[max(0,m.end()-offset):]
      offset+=l
 if starts:insert(originals[:start-1],None)
 for j,p in enumerate(ps):
  if j:doc.add_page_break()
  insert(originals[start:end],p)
 if stops:insert(originals[end+1:],None)
 footer=doc.sections[-1].footer.add_paragraph(status+' · '+str(version)+' · ')
 fld=OxmlElement('w:fldSimple');fld.set(qn('w:instr'),'PAGE');footer._p.append(fld)
 out=io.BytesIO();doc.save(out);return out.getvalue()
def selected(x,d):
 ids=d.get('ids');require(isinstance(ids,list) and 1<=len(ids)<=250 and len(ids)==len(set(ids)),'اختاري برامج دون تكرار',422)
 ps=[]
 for i in ids:
  p=getp(x,i);x.need('reports',p['org']);x.need('export',p['org']);ps.append(snapshot(x,p))
 return ps
def write_release(x,d):
 db=x.db;kind=txt(d['mode']);cert=kind=='cert'
 final=bool(d.get('final'));status='معتمد' if final else 'مسودة غير معتمدة'
 title=txt(d['title']);i=uid()
 version=one(db,'SELECT coalesce(max(version),0)+1 n FROM releases WHERE c=?',x.c)['n']
 t=template(x,d['template'],'cert' if cert else 'report') if d.get('template') else None
 ps=selected(x,d) if d.get('ids') or not cert else []
 scopes={p['org'] for p in ps} or {d.get('scope',x.c)}
 for scope in scopes:
  x.need('export',scope)
  if cert:x.need('issue',scope)
  if final:x.need('approve',scope)
 if kind=='event':
  require(len(ps)==1,'اختاري برنامجًا واحدًا',422)
  p=ps[0];p['events']=[v for v in p['events'] if v['id']==d.get('event')]
  require(p['events'],'حددي الفعالية',422);p['title']=p['events'][0]['title'];p['day']=p['events'][0]['day'];p['legacyTasks']=[]
  p['outputs']=[o for o in p['outputs'] if o['event']==d['event']]
  p['needed']=max(1,sum(bool(o['spec']['required']) for o in p['outputs']))
  p['missing']=[o['id'] for o in p['outputs'] if o['spec']['required'] and o['state']!='approved']
  p['ready']=bool(p['outputs']) and not p['missing']
 for p in ps:
  if final:require(p['ready'] and p['approval']=='approved','يتطلب الاعتماد اكتمال كل برنامج واعتماده',409)
 snap=dict(programs=ps,mode=kind,scopes=list(scopes),stats=stats(ps),options=d,template=t and t['config'],date=today(),version=version)
 if cert:
  require(t and final,'اختاري قالب الشهادة والاعتماد',422)
  recipients_by_page=[];pairs=[];method=d['method']
  require(method in ('manual','members','combined','each') and bool(ps)==(method in ('combined','each')),'راجعي نوع الشهادات والبرامج المحددة',422)
  if method=='manual':pairs=[(txt(n,100),'') for n in d['names'].splitlines() if n.strip()]
  elif method=='members':
   group=d.get('scope',x.c);x.need('members',group);x.need('issue',group)
   by_id={m['user']:m['name'] for m in x.ms if m['state']=='active' and group in x.path(m['unit'])}
   recipients_by_page=list(by_id);pairs=[(v,'') for v in by_id.values()]
  else:
   recipients=defaultdict(list);names={}
   for p in ps:
    for v in p['legacyTasks']:
     names[v['person']]=v['name']
     if p['id'] not in recipients[v['person']]:recipients[v['person']].append(p['id'])
    for o in p['outputs']:
     if o['state']=='approved':
      b=o['body'];names[b['by']]=b['author']
      if p['id'] not in recipients[b['by']]:recipients[b['by']].append(p['id'])
   titles={p['id']:p['title'] for p in ps}
   for key,programs in recipients.items():
    recipients_by_page.extend([key]*(len(programs) if method=='each' else 1))
    if method=='each':pairs.extend((names[key],titles[pid]) for pid in programs)
    else:pairs.append((names[key],' · '.join(titles[pid] for pid in programs)))
  require(0<len(pairs)<=300,'اختاري من ١ إلى ٣٠٠ مستحق',422)
  cfg=t['config'];snap['people']=pairs
  ext='zip' if d.get('zip') else 'pdf'
  payload=certificates(t['source'],[p[0] for p in pairs],cfg['x'],cfg['y'],cfg['size'],cfg['color'],ext=='pdf',[p[1] for p in pairs],cfg['line'])
 else:
  if final and t:
   for p in ps:
    missing=set(t['config']['fields'])-{r['spec']['field'] for r in p['outputs'] if r['state']=='approved'}
    if any(r['spec']['type']=='photo' and r['state']=='approved' for r in p['outputs']):missing.discard('images')
    require(not missing,'حقول القالب الناقصة · '+', '.join(sorted(missing)),409)
  ext='docx' if t else 'pdf'
  def render_part(parts):return doc_report(db,parts,t,status,version) if t else render_report(db,parts,title,status,version,kind)
  if kind in ['separate','zip']:
   stream=io.BytesIO()
   with zipfile.ZipFile(stream,'w',zipfile.ZIP_DEFLATED) as z:
    for j,p in enumerate(ps):
     z.writestr(str(j+1)+'/report.'+ext,render_part([p]))
     if kind=='zip':
      for f in attachments(db,p):z.writestr(str(j+1)+'/'+f['id']+'.'+f['ext'],f['raw'])
    if kind=='zip':z.writestr('combined.'+ext,render_part(ps))
   payload=stream.getvalue();ext='zip'
  else:payload=render_part(ps)
 db.execute('INSERT INTO releases VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',(i,x.c,js(list(scopes)),version,x.u,now(),status,title,js(snap),t['source'] if t else (BASE+'\n'+Path(__file__).read_text().split('def render_report(')[1].split('def getdoc')[0]).encode(),ext,payload))
 if cert:
  for page,person in enumerate(recipients_by_page):
   db.execute('INSERT INTO personal_certs VALUES(?,?,?,?,?)',(uid(),i,person,page,pairs[page][1]))
 return i
def release_allowed(x,r):
 scopes=json.loads(r['scope'])
 return all(x.can('export',s) and x.can('issue' if r['kind']=='cert' else 'reports',s) for s in scopes)
def state3(x):
 db=x.db;allps=[];people={};ismanager=False
 for row in rows(db,'SELECT id FROM programs WHERE c=? ORDER BY day DESC,rowid DESC',x.c):
  p=snapshot(x,getp(x,row['id']))
  if not (p['manager'] or p['report']):
   p['legacyTasks']=[v for v in p['legacyTasks'] if v['person']==x.u]
   p['outputs']=[o for o in p['outputs'] if o['canSubmit'] or o['canReview'] or o['body'].get('by')==x.u]
   if not p['outputs'] and not p['legacyTasks']:continue
  else:ismanager=True
  allps.append(p)
 manager=any(x.can('programs',k) for k in [x.c,*x.nodes])
 if manager:people={u:name(x,u) for u in sorted(x.active)}
 ts=rows(db,'SELECT id,kind,title,config FROM hub_templates WHERE c=? ORDER BY created DESC',x.c) if manager or any(x.can('reports',k) or x.can('issue',k) for k in [x.c,*x.nodes]) else []
 for t in ts:t['config']=json.loads(t['config']) if t['kind'] in ('report','cert') else {}
 releases=[r for r in rows(db,"SELECT id,title,version,scope,status,stamp,ext,json_extract(snapshot,'$.mode') kind FROM releases WHERE c=? ORDER BY version DESC",x.c) if release_allowed(x,r)]
 notices=rows(db,"SELECT i.* FROM inbox i JOIN outputs o ON i.o=o.id WHERE i.c=? AND i.person=? AND o.state!='approved' ORDER BY i.created DESC LIMIT 40",x.c,x.u)
 return dict(programs=allps,org=org(x),manager=manager,people=people,templates=ts,releases=releases,inbox=notices)
def routes(app,conn,who,binary):
 path='/api/nasj/core'
 def context(db,request,c):return Context(db,c,who(request,db)['id'])
 @app.get(path)
 def info(request:Request,club:str,db=Depends(conn)):
  return state3(context(db,request,club))
 @app.post(path)
 def post(request:Request,d:dict,db=Depends(conn)):
  db.execute('BEGIN IMMEDIATE');x=context(db,request,txt(d.get('club')));a=txt(d.get('a'))
  try:
   if a=='batch':return continuity.batch(x,d,geto,assignees)
   if a=='summary':
    ps=selected(x,d);return dict(stats=stats(ps))
   if a=='launch':i=continuity.launch(x,d,modify)
   elif a=='release':i=write_release(x,d)
   elif a=='estimate':
    ps=selected(x,d);return dict(pages=len(fitz.open(stream=render_report(x.db,ps,'تقرير البرامج','مسودة غير معتمدة',1,'combined'),filetype='pdf')))
   elif a=='map':
    x.need('reports',x.c);t=template(x,d['id'],'report');config=t['config']
    config['map']={k:txt(d.get('map',{}).get(k,k),80) for k in config['tokens']}
    config['fields']=list(dict.fromkeys(v for v in config['map'].values() if v not in set(standard)-metrics.keys()))
    if 'photos' in config['tokens'] and 'images' not in config['fields']:config['fields'].append('images')
    i=save(x,'report',d['title'],config,t['source'])
   else:i=modify(x,d)
  except (KeyError,TypeError,ValueError,IndexError):raise HTTPException(422,'تحققي من الحقول والقالب')
  log(db,x.c,x.u,a,i);return dict(id=i)
 @app.post(path+'/upload')
 def upload(request:Request,club:str=Form(),kind:str=Form(),file:UploadFile=...,meta:str=Form('{}'),db=Depends(conn)):
  x=context(db,request,club);raw=file.file.read();ext=PurePath(file.filename).suffix.lower().strip('.')
  require(0<len(raw)<=8000000,'الحد ٨ ميجابايت',413)
  try:
   d=json.loads(meta)
   if kind=='evidence':
    p,o=geto(x,d['id']);s=o['spec'];require(x.u in assignees(x,s) and o['state'] in ('open','returned'))
    require(s['type'] in ['photo','files'] and ext in (s['ext'] or 'pdf,png,jpg,jpeg,docx,xlsx,mp4,csv').split(','),'نوع الملف غير مقبول',422)
    if s['type']=='photo':
     im=Image.open(io.BytesIO(raw));require(im.width*im.height<18000000);im.verify()
    i=uid();db.execute('INSERT INTO evidence_files VALUES(?,?,?,?,?)',(i,o['id'],x.u,ext,raw))
   elif kind=='report':
    x.need('reports',x.c);keys=tokens(getdoc(raw));require(keys,'أضيفي حقولًا بين قوسين مزدوجين للقالب',422)
    i=save(x,kind,d['title'],dict(levels=txt(d['levels']),map={},tokens=keys,fields=[k for k in keys if k not in set(standard)-metrics.keys()]+(['images'] if 'photos' in keys else [])),raw)
   else:
    x.need('issue',x.c);require(kind=='cert' and re.fullmatch('#[a-fA-F0-9]{6}',d['color']))
    cfg={k:float(num(d[k],0.05,0.95)) for k in ['x','y','line']};cfg.update(size=float(num(d['size'],.01,.10)),color=d['color'])
    certificates(raw,['اختبار'],cfg['x'],cfg['y'],cfg['size'],cfg['color'],True)
    i=save(x,kind,d['title'],cfg,raw)
  except HTTPException:raise
  except Exception:raise HTTPException(422,'تعذر قراءة الملف أو إعداداته')
  log(db,x.c,x.u,'upload '+kind,i);return dict(id=i)
 @app.get(path+'/mine/{i}')
 def mine(i:str,request:Request,db=Depends(conn)):
  u=who(request,db)['id']
  r=one(db,'SELECT pc.page,b.ext,b.artifact FROM personal_certs pc JOIN releases b ON b.id=pc.batch WHERE pc.id=? AND pc.person=?',i,u)
  require(r,'الشهادة غير متاحة',404)
  if r['ext']=='zip':
   with zipfile.ZipFile(io.BytesIO(r['artifact'])) as z:data=z.read(z.infolist()[r['page']])
  else:
   src=fitz.open(stream=r['artifact'],filetype='pdf');dst=fitz.open()
   dst.insert_pdf(src,from_page=r['page'],to_page=r['page'])
   data=dst.tobytes(garbage=4,deflate=True)
  return binary(data,'Nasj-certificate.pdf','application/pdf',True)
 @app.get(path+'/download/{i}')
 def download(i:str,request:Request,club:str,db=Depends(conn)):
  x=context(db,request,club)
  r=one(db,"SELECT *,json_extract(snapshot,'$.mode') kind FROM releases WHERE c=? AND id=?",club,i)
  if r:
   require(release_allowed(x,r));return binary(r['artifact'],'Nasj-'+str(r['version'])+'.'+r['ext'])
  f=one(db,'SELECT * FROM evidence_files WHERE id=?',i);require(f)
  p,o=geto(x,f['o']);require(i in o['body'].get('files',[]) and (x.can('programs',p['org']) or x.can('reports',p['org']) or x.u in [o['body'].get('by'),o['spec']['reviewer']]))
  return binary(f['raw'],'evidence.'+f['ext'])
