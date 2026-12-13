"""مساحة الشركات: امتداد لنظام firms/challenges/entries الموجود، لا نظام ثانٍ.

هوية الشركة هي firms.user (كما في V11). كل استعلام مقيّد بها، والصلاحيات تُفحص هنا لا في الواجهة.
"""
import re,json,secrets
from urllib.parse import quote
from fastapi import Request,Depends,UploadFile,File,Form,Response
from store import *
import ai,activities as act_,community
from company import alias,breakdown

ROLES={'admin':('مدير الشركة',{'team','create','assign','review','approve','analytics','partners','reports'}),
 'manager':('مدير تحديات',{'create','assign','review','analytics','partners','reports'}),
 'approver':('معتمد نهائي',{'review','approve','analytics'}),
 'reviewer':('مقيّم',{'review'}),
 'viewer':('مطّلع',{'analytics','reports'})}
TYPES={'file':'ملف','sheet':'جدول','design':'تصميم','video':'فيديو','code':'كود','text':'نص','link':'رابط'}
MODES={'manual':'يدوي بمعايير موزونة','hybrid':'هجين: مطابقة آلية تساعد المقيّم','auto':'آلي: مطابقة نصية','staged':'مرحلتان: تقييم ثم اعتماد'}
EXT={'pdf','png','jpg','jpeg','webp','txt','md','csv','xlsx','docx','pptx','zip','py','js','java','c','cpp','css','html','json','sql','ipynb','mp4','webm','mov'}
FREE_MAIL={'gmail.com','hotmail.com','outlook.com','yahoo.com','icloud.com','live.com','proton.me','protonmail.com'}
TERMS='يبقى العمل ملكًا لصاحبه. للشركة حق الاطلاع عليه لغرض التقييم، ولا تستخدمه تجاريًا دون اتفاق مكتوب منه.'
MAX_FILE=6_000_000
LATE=48*3600

# ───── عام ─────
def j(s,d):
 try:return json.loads(s) if s else d
 except ValueError:return d
def flag(db):
 r=one(db,"SELECT value FROM platform_settings WHERE key='companies_open'")
 return bool(r and r['value']=='1')
def firms_of(db,u):
 out={}
 for r in rows(db,'SELECT f.user firm,f.name FROM firms f WHERE f.user=?',u):out[r['firm']]=dict(r,role='admin')
 for r in rows(db,'SELECT m.firm,f.name,m.role FROM company_members m JOIN firms f ON f.user=m.firm WHERE m.user=? AND m.active=1',u):out[r['firm']]=r
 for f in out.values():
  c=one(db,'SELECT sandbox FROM companies WHERE firm=?',f['firm']);f['sandbox']=bool(c and c['sandbox'])
 return list(out.values())
def visible(db,u,is_founder):
 """مغلقة = المنشئة، ومن فعّلت لهم بنفسها (شركة أو عضو أو وصول تجريبي)."""
 return bool(is_founder or flag(db) or firms_of(db,u) or one(db,'SELECT user FROM work_access WHERE user=?',u))
def is_sandbox(db,firm):
 r=one(db,'SELECT sandbox FROM companies WHERE firm=?',firm);return bool(r and r['sandbox'])
def company_row(db,firm):
 r=one(db,'SELECT c.*,f.name FROM firms f LEFT JOIN companies c ON c.firm=f.user WHERE f.user=?',firm)
 r['firm']=firm;r['skills']=j(r.get('skills'),[]);r['sandbox']=bool(r.get('sandbox'));r['retention']=r.get('retention') or 365
 r['logo']=bool(r.get('logo'));r.pop('owner',None)
 return r
class Ctx:
 def __init__(self,db,u,firm,is_founder=False):
  mine={f['firm']:f for f in firms_of(db,u)}
  if not firm and mine:firm=sorted(mine,key=lambda k:(mine[k]['sandbox'],mine[k]['name']))[0]
  require(firm in mine,'غير متاح',404)
  self.db,self.u,self.firm=db,u,firm
  self.sandbox=mine[firm]['sandbox']
  require(not self.sandbox or one(db,'SELECT firm FROM companies WHERE firm=? AND (owner=? OR owner IS NULL)',firm,u),'غير متاح',404)
  self.role=mine[firm]['role']
  if self.sandbox:
   p=prefs(db,u,firm);self.role=p.get('as_role') if p.get('as_role') in ROLES else 'admin'
  self.perms=ROLES.get(self.role,('',set()))[1]
  self.name=mine[firm]['name']
 def need(self,p):require(p in self.perms,'دورك لا يتيح هذا الإجراء',403)
def prefs(db,u,firm):
 r=one(db,'SELECT data FROM company_prefs WHERE user=? AND firm=?',u,firm);return j(r['data'],{}) if r else {}
def audit(x,action,target='',detail=''):
 x.db.execute('INSERT INTO company_audit(firm,actor,action,target,detail,stamp) VALUES(?,?,?,?,?,?)',(x.firm,x.u,action,target,str(detail)[:300],now()))
def members(db,firm):
 out=rows(db,'SELECT m.user,u.name,u.email,m.role,m.specialties,m.capacity,m.active FROM company_members m JOIN users u ON u.id=m.user WHERE m.firm=? ORDER BY u.name',firm)
 if not is_sandbox(db,firm) and not any(m['user']==firm for m in out):
  o=one(db,'SELECT name,email FROM users WHERE id=?',firm)
  if o:out.insert(0,dict(user=firm,name=o['name'],email=o['email'],role='admin',specialties='[]',capacity=40,active=1))
 for m in out:
  m['specialties']=j(m['specialties'],[]);m['roleName']=ROLES[m['role']][0]
 return out
def with_perm(db,firm,p):return [m for m in members(db,firm) if m['active'] and p in ROLES[m['role']][1]]
def note(db,user,key,title,body,link):
 act_.notify(db,user,key,title,body,link)

# ───── التحديات ─────
def meta(db,challenge):
 m=one(db,'SELECT * FROM challenge_meta WHERE challenge=?',challenge)
 if m:
  d=j(m['data'],{});d.update(status=m['status'],publish_at=m['publish_at'],version=m['version'],managed=True);return d
 b=one(db,'SELECT info FROM briefs WHERE id=?',challenge);i=j(b['info'],{}) if b else {}
 t=one(db,'SELECT answer FROM challenges WHERE id=?',challenge)
 return dict(skills=[i['skill']] if i.get('skill') else [],types=['text'],level=i.get('level',''),effort=i.get('effort',''),deliver=i.get('deliver',''),
  blind=bool(i.get('blind')),mode='auto' if t and t['answer'] else 'manual',pass_mark=60,levels=[],status='published',publish_at='',version=1,managed=False)
def phase(t,m,paused):
 if m['status']=='archived':return 'archived'
 if m['publish_at'] and m['publish_at']>today():return 'scheduled'
 if t['due']<today():return 'ended'
 return 'paused' if paused else 'active'
PHASES={'active':'نشط','scheduled':'مجدول','paused':'متوقف','ended':'منتهٍ','archived':'مؤرشف'}
def challenge_view(db,t,full=False):
 m=meta(db,t['id']);paused=bool(one(db,'SELECT challenge FROM paused WHERE challenge=?',t['id']))
 c=one(db,'SELECT count(*) n,sum(CASE WHEN result IS NULL THEN 0 ELSE 1 END) done FROM entries WHERE challenge=?',t['id'])
 p=phase(t,m,paused)
 out=dict(id=t['id'],title=t['title'],due=t['due'],rubric=j(t['rubric'],[]),phase=p,phaseName=PHASES[p],entries=c['n'],done=c['done'] or 0,
  **{k:m.get(k) for k in ['skills','types','level','effort','deliver','blind','mode','pass_mark','levels','publish_at','version','managed','approval','autoassign']})
 if full:out.update(details=t['details'],answer=t['answer'],history=rows(db,'SELECT v.version,v.stamp,u.name actor FROM challenge_versions v JOIN users u ON u.id=v.actor WHERE challenge=? ORDER BY version DESC',t['id']))
 return out
def quality(d):
 """فحص قبل النشر: errors تمنع، warnings تنبّه."""
 errors=[];warnings=[]
 if len(d['title'])<8:warnings.append('العنوان قصير. اذكري المشكلة والمخرج.')
 if len(d['details'])<120:warnings.append('الوصف أقل من ١٢٠ حرفًا. أضيفي السياق والقيود.')
 if len(d['deliver'])<15:errors.append('حدّدي المخرجات المطلوبة.')
 if not d['types']:errors.append('اختاري نوع تسليم واحدًا على الأقل.')
 if not d['skills']:errors.append('حدّدي مهارة مستهدفة.')
 if not d['effort']:warnings.append('لم تحدّدي الوقت المتوقع.')
 if d['mode']!='auto' and not any(d.get('levels') or []):warnings.append('لا توجد مستويات أداء للمعايير. تقل دقة التقييم بين المقيّمين.')
 if d['mode'] in ('auto','hybrid') and not d['answer']:errors.append('أدخلي الإجابة المرجعية.')
 if d['mode']=='auto' and set(d['types'])-{'text'}:errors.append('التصحيح الآلي للتسليم النصي فقط.')
 if d['due']<today():errors.append('الموعد مضى.')
 elif (dt.date.fromisoformat(d['due'])-dt.date.fromisoformat(today())).days<3:warnings.append('المهلة أقل من ثلاثة أيام.')
 return dict(errors=errors,warnings=warnings)
def clean_list(v,n,size=60):
 require(isinstance(v,list) and len(v)<=n,'قائمة غير صالحة',422)
 return list(dict.fromkeys(txt(x,size) for x in v if str(x).strip()))
def day(v):
 try:return dt.date.fromisoformat(txt(v,10)).isoformat()
 except ValueError:require(False,'تاريخ غير صالح',422)
def parse_challenge(d):
 rubric=d.get('rubric');require(isinstance(rubric,list) and 1<=len(rubric)<=12,'أضيفي معيارًا إلى ١٢ معيارًا',422)
 rules=[];levels=[]
 for row in rubric:
  require(isinstance(row,dict),'معيار غير صالح',422)
  name=txt(row.get('name'),90);w=act_.num_(row.get('weight'),1,100,'وزن المعيار من ١ إلى ١٠٠')
  lv=[]
  for l in (row.get('levels') or [])[:6]:
   lv.append(dict(label=txt(l.get('label'),120),points=act_.num_(l.get('points'),0,w,'درجة المستوى لا تتجاوز وزن المعيار')))
  rules.append([name,w]);levels.append(sorted(lv,key=lambda l:l['points']))
 require(sum(w for _,w in rules)==100,'مجموع الأوزان يجب أن يساوي ١٠٠',422)
 require(len({n for n,_ in rules})==len(rules),'لا تكرري اسم المعيار',422)
 mode=d.get('mode','manual');require(mode in MODES,'نمط تقييم غير معروف',422)
 types=clean_list(d.get('types') or [],7,10);require(set(types)<=set(TYPES),'نوع تسليم غير معروف',422)
 due=day(d.get('due'))
 publish_at=txt(d.get('publish_at') or '',10,False)
 if publish_at:
  publish_at=day(publish_at);require(publish_at<=due,'تاريخ النشر بعد موعد الإغلاق',422)
 return dict(title=txt(d.get('title'),120),details=txt(d.get('details'),5000),answer=txt(d.get('answer') or '',500,False),due=due,publish_at=publish_at,
  rules=rules,levels=levels,mode=mode,types=types,skills=clean_list(d.get('skills') or [],6),level=txt(d.get('level') or '',20,False),effort=txt(d.get('effort') or '',60,False),
  deliver=txt(d.get('deliver') or '',1500,False),blind=d.get('blind') is True,approval=mode=='staged' or d.get('approval') is True,
  autoassign=d.get('autoassign') is True,pass_mark=act_.num_(d.get('pass_mark',60),0,100,'حد الاجتياز من ٠ إلى ١٠٠'))
META=['levels','mode','types','skills','level','effort','deliver','blind','approval','autoassign','pass_mark']
def owned_challenge(x,i):
 t=one(x.db,'SELECT * FROM challenges WHERE id=? AND issuer=?',txt(i),x.firm);require(t,'التحدي غير موجود',404);return t
def publish(x,d):
 x.need('create');db=x.db
 p=parse_challenge(d);q=quality(dict(p,levels=p['levels']))
 require(not q['errors'],' · '.join(q['errors']),422)
 old=d.get('id')
 data=js({k:p[k] for k in META})
 if old:
  t=owned_challenge(x,old);m=meta(db,t['id']);has=one(db,'SELECT id FROM entries WHERE challenge=? LIMIT 1',t['id'])
  require(d.get('version')==m['version'],'عُدّل التحدي من نافذة أخرى. حدّثي الصفحة',409)
  if has:
   require(p['rules']==j(t['rubric'],[]) and p['levels']==(m.get('levels') or p['levels']) and p['mode']==m['mode'] and p['answer']==t['answer'],'المعايير ثابتة بعد استقبال المشاركات',409)
   require(p['due']>=t['due'],'لا يمكن تقديم الموعد بعد استقبال المشاركات',409)
  if not one(db,'SELECT version FROM challenge_versions WHERE challenge=?',t['id']):
   db.execute('INSERT INTO challenge_versions VALUES(?,?,?,?,?)',(t['id'],m['version'],x.u,now(),js(dict(t,meta=m))))
  i=t['id'];version=m['version']+1
  db.execute('UPDATE challenges SET title=?,details=?,rubric=?,due=?,answer=? WHERE id=?',(p['title'],p['details'],js(p['rules']),p['due'],p['answer'],i))
  db.execute('INSERT OR REPLACE INTO challenge_meta VALUES(?,?,?,?,?,?)',(i,data,'published',p['publish_at'],version,now()))
  if has:
   for r in rows(db,'SELECT student FROM entries WHERE challenge=?',i):
    note(db,r['student'],'challenge:'+i+':'+str(version),'تحديث على تحدٍ شاركت فيه',p['title'],'?view=overview&tab=challenge&id='+i)
  audit(x,'تعديل تحدٍ',i,version)
 else:
  nonce=txt(d.get('key') or '',80,False)
  if nonce:
   prior=one(db,'SELECT challenge FROM published_once WHERE issuer=? AND nonce=?',x.firm,nonce)
   if prior:return dict(id=prior['challenge'],repeated=True)
  i=uid();version=1
  db.execute('INSERT INTO challenges VALUES(?,?,?,?,?,?,?)',(i,x.firm,p['title'],p['details'],js(p['rules']),p['due'],p['answer']))
  db.execute('INSERT INTO challenge_meta VALUES(?,?,?,?,?,?)',(i,data,'published',p['publish_at'],1,now()))
  if nonce:
   db.execute('INSERT INTO published_once VALUES(?,?,?)',(x.firm,nonce,i))
   db.execute('DELETE FROM company_notes WHERE issuer=? AND key=?',(x.firm,nonce))
  audit(x,'نشر تحدٍ',i,p['title'])
 db.execute('INSERT OR REPLACE INTO briefs VALUES(?,?)',(i,js(dict(skill='، '.join(p['skills'])[:120],deliver=p['deliver'][:650],effort=p['effort'],level=p['level'],blind=p['blind'],auto=p['mode']=='auto'))))
 db.execute('INSERT INTO challenge_versions VALUES(?,?,?,?,?)',(i,version,x.u,now(),js(p)))
 return dict(id=i,warnings=q['warnings'])

# ───── التقييم ─────
def state_of(db,entry):
 r=one(db,'SELECT * FROM review_state WHERE entry=?',entry)
 return r or dict(entry=entry,assignee=None,state='new',rev=0,data=None,seconds=0,updated=0,reason='',submitted_by=None)
STATE_NAMES={'new':'غير موزعة','assigned':'موزعة','draft':'مسودة','submitted':'بانتظار الاعتماد','returned':'معادة للمقيّم','done':'معتمدة'}
def put_state(db,s):
 db.execute('INSERT OR REPLACE INTO review_state VALUES(?,?,?,?,?,?,?,?,?)',(s['entry'],s['assignee'],s['state'],s['rev'],s['data'],s['seconds'],now(),s['reason'],s['submitted_by']))
def entry_of(x,i,need_review=True):
 e=one(x.db,'SELECT e.*,c.title,c.rubric,c.issuer,c.details,c.answer,c.due FROM entries e JOIN challenges c ON c.id=e.challenge WHERE e.id=? AND c.issuer=?',txt(i),x.firm)
 require(e,'المشاركة غير موجودة',404)
 s=state_of(x.db,e['id'])
 if need_review:
  x.need('review')
  require({'assign','approve'}&x.perms or s['assignee']==x.u,'هذه المشاركة ليست ضمن ما وُزّع عليك',403)
 return e,s
def queue(x,f):
 x.need('review')
 sql=('FROM entries e JOIN challenges c ON c.id=e.challenge JOIN users u ON u.id=e.student '
  'LEFT JOIN review_state s ON s.entry=e.id LEFT JOIN shortlist h ON h.entry=e.id WHERE c.issuer=?')
 args=[x.firm]
 if not {'assign','approve'}&x.perms:sql+=' AND s.assignee=?';args.append(x.u)
 if f.get('challenge'):sql+=' AND c.id=?';args.append(f['challenge'])
 st=f.get('state') or 'open'
 if st=='open':sql+=' AND e.result IS NULL'
 elif st=='done':sql+=' AND e.result IS NOT NULL'
 elif st=='late':sql+=' AND e.result IS NULL AND e.created<?';args.append(now()-LATE)
 elif st=='shortlist':sql+=' AND h.selected=1'
 elif st=='new':sql+=' AND e.result IS NULL AND s.assignee IS NULL'
 elif st in ('assigned','draft','submitted','returned'):sql+=' AND e.result IS NULL AND s.state=?';args.append(st)
 who_=f.get('assignee')
 if who_=='me':sql+=' AND s.assignee=?';args.append(x.u)
 elif who_=='none':sql+=' AND s.assignee IS NULL'
 elif who_:sql+=' AND s.assignee=?';args.append(who_)
 q=str(f.get('q') or '').strip()[:60]
 if q:
  # لا بحث بالاسم في المجهول حتى لا تنكشف الهوية.
  sql+=" AND (c.title LIKE ? OR (instr(COALESCE((SELECT data FROM challenge_meta m WHERE m.challenge=c.id),'{}'),'\"blind\":true')=0 AND u.name LIKE ?))";args+=['%'+q+'%']*2
 total=one(x.db,'SELECT count(*) n '+sql,*args)['n']
 order={'new':'e.created DESC','high':"CAST(json_extract(e.result,'$.total') AS INTEGER) DESC,e.created"}.get(f.get('sort'),'e.created,e.id')
 page=max(1,int(f.get('page') or 1));size=50
 names={m['user']:m['name'] for m in members(x.db,x.firm)};cache={};items=[]
 for r in rows(x.db,'SELECT e.id,e.challenge,e.created,e.result,c.title,u.name,s.assignee,s.state,h.selected '+sql+' ORDER BY '+order+' LIMIT ? OFFSET ?',*args,size,(page-1)*size):
  blind=cache.setdefault(r['challenge'],meta(x.db,r['challenge'])['blind'])
  res=j(r['result'],None);s='done' if res else r['state'] or 'new'
  items.append(dict(id=r['id'],challenge=r['challenge'],title=r['title'],name=alias(r['id']) if blind and not res else r['name'],state=s,stateName=STATE_NAMES[s],
   assignee=r['assignee'],assigneeName=names.get(r['assignee'],''),hours=max(0,(now()-r['created'])//3600),late=not res and now()-r['created']>LATE,total=res and res.get('total'),selected=bool(r['selected'])))
 done=one(x.db,"SELECT count(*) n FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND s.submitted_by=? AND s.updated>?",x.firm,x.u,now()-12*3600)['n']
 secs=sorted(r['seconds'] for r in rows(x.db,'SELECT s.seconds FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND s.seconds>10 ORDER BY s.updated DESC LIMIT 100',x.firm))
 median=secs[len(secs)//2] if secs else 0
 mine=one(x.db,'SELECT count(*) n FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND s.assignee=? AND e.result IS NULL AND s.state<>?',x.firm,x.u,'submitted')['n']
 return dict(items=items,total=total,page=page,pages=max(1,(total+size-1)//size),session=dict(done=done,mine=mine,median=median,left=median*(mine or total) if st=='open' else median*mine))
def files_of(db,entry,blind,texts=False):
 out=[]
 for n,f in enumerate(rows(db,'SELECT id,name,ext,size'+(',raw' if texts else '')+' FROM entry_files WHERE entry=? ORDER BY created,id',entry),1):
  item=dict(id=f['id'],name='ملف %d.%s'%(n,f['ext']) if blind else f['name'],ext=f['ext'],size=f['size'])
  if texts:item['text']=ai.extract(f['raw'],f['ext'])
  out.append(item)
 return out
def review_view(x,i):
 e,s=entry_of(x,i);db=x.db;m=meta(db,e['challenge']);res=j(e['result'],None)
 blind=m['blind'] and not res
 extra=one(db,'SELECT * FROM entry_meta WHERE entry=?',e['id']) or {}
 files=files_of(db,e['id'],blind,True)
 u=one(db,'SELECT name FROM users WHERE id=?',e['student'])
 text=e['work']+'\n'+'\n'.join(f.get('text','') for f in files)
 links=j(extra.get('links'),[])
 cal=rows(db,'SELECT c.user,u.name,c.total,c.scores FROM calibration c JOIN users u ON u.id=c.user WHERE c.firm=? AND c.entry=? ORDER BY c.stamp',x.firm,e['id'])
 mine_cal=next((c for c in cal if c['user']==x.u),None)
 show_cal={'assign','approve'}&x.perms or mine_cal
 names={p['user']:p['name'] for p in members(db,x.firm)}
 return dict(id=e['id'],challenge=e['challenge'],title=e['title'],details=e['details'],deliver=m['deliver'],types=m['types'],mode=m['mode'],pass_mark=m['pass_mark'],
  rubric=j(e['rubric'],[]),levels=m.get('levels') or [],name=alias(e['id']) if blind else u['name'],blind=blind,work=e['work'],links=links,files=files,created=e['created'],
  auto_match=(e['work'].strip().casefold()==e['answer'].casefold()) if m['mode']=='hybrid' and e['answer'] else None,
  state='done' if res else s['state'],stateName=STATE_NAMES['done' if res else s['state']],rev=s['rev'],assignee=s['assignee'],assigneeName=names.get(s['assignee'],''),
  draft=j(s['data'],{}),reason=s['reason'],result=res,submitted_by=names.get(s['submitted_by'],''),
  annotations=rows(db,'SELECT a.id,a.anchor,a.note,a.created,u.name author,a.author author_id FROM annotations a JOIN users u ON u.id=a.author WHERE a.entry=? ORDER BY a.created',e['id']),
  canned=rows(db,'SELECT id,text FROM canned WHERE firm=? ORDER BY text',x.firm),
  selected=bool(one(db,'SELECT entry FROM shortlist WHERE entry=? AND selected=1',e['id'])),
  calibration=[dict(name=c['name'],total=c['total'],scores=j(c['scores'],[])) for c in cal] if show_cal else [],calibrated=bool(mine_cal),
  history=rows(db,'SELECT v.version,v.stamp,u.name actor,v.reason,v.result FROM evaluation_versions v JOIN users u ON u.id=v.actor WHERE v.entry=? ORDER BY v.version DESC',e['id']),
  assistant=ai.assist(m['deliver'],[r[0] for r in j(e['rubric'],[])],text,m['types'],[f['name'] for f in files],links),
  can=dict(approve='approve' in x.perms,assign='assign' in x.perms))
def scores_of(e,d):
 rules=j(e['rubric'],[]);scores=d.get('scores');comments=d.get('comments') or []
 require(isinstance(scores,list) and len(scores)==len(rules) and isinstance(comments,list),'راجعي بطاقة التقييم',422)
 out=[];notes=[]
 for k,(name,limit) in enumerate(rules):
  v=scores[k]
  if v in (None,''):out.append(None)
  else:out.append(act_.num_(v,0,limit,'درجة «%s» من ٠ إلى %d'%(name,limit)))
  notes.append(txt(comments[k] if k<len(comments) else '',400,False))
 return dict(scores=out,comments=notes,note=txt(d.get('note') or '',2000,False))
def finalise(x,e,s,data,actor):
 db=x.db;m=meta(db,e['challenge'])
 version=one(db,'SELECT COALESCE(max(version),0) n FROM evaluation_versions WHERE entry=?',e['id'])['n']+1
 total=sum(data['scores'])
 ann=rows(db,'SELECT anchor,note FROM annotations WHERE entry=? ORDER BY created',e['id'])
 result=js(dict(scores=data['scores'],comments=data['comments'],total=total,note=data['note'],version=version,passed=total>=m['pass_mark'],annotations=ann))
 db.execute('INSERT INTO evaluation_versions(entry,version,actor,stamp,result,rubric) VALUES(?,?,?,?,?,?)',(e['id'],version,actor,now(),result,e['rubric']))
 db.execute('UPDATE entries SET result=? WHERE id=?',(result,e['id']))
 put_state(db,dict(s,state='done',rev=s['rev']+1,data=js(data)))
 if not x.sandbox:note(db,e['student'],'result:'+e['id']+':'+str(version),'وصل تقييمك',e['title'],'?view=overview&tab=challenge&id='+e['challenge'])
def evaluate(x,d):
 a=d['action'];db=x.db;e,s=entry_of(x,d.get('id'))
 require(e['result'] is None,'المشاركة معتمدة. إعادة فتحها تكون بالاعتراض أو من إدارة نسج',409)
 require(d.get('rev')==s['rev'],'عدّل شخص آخر هذا التقييم. حدّثي الصفحة قبل الحفظ',409)
 m=meta(db,e['challenge'])
 if a=='approve':
  x.need('approve');require(s['state']=='submitted','لا يوجد تقييم بانتظار الاعتماد',409)
  require(x.sandbox or s['submitted_by']!=x.u,'الاعتماد النهائي لشخص غير من قيّم',403)
  finalise(x,e,s,j(s['data'],{}),x.u);audit(x,'اعتماد نهائي',e['id']);return dict(state='done')
 if a=='return':
  x.need('approve');require(s['state']=='submitted','لا يوجد تقييم لإعادته',409)
  reason=txt(d.get('reason'),300)
  put_state(db,dict(s,state='returned',rev=s['rev']+1,reason=reason))
  if s['submitted_by']:note(db,s['submitted_by'],'return:'+e['id']+':'+str(s['rev']),'أُعيد تقييم للمراجعة',reason,'?view=overview&tab=company&s=review&entry='+e['id'])
  audit(x,'إعادة للمقيّم',e['id'],reason);return dict(state='returned')
 require(s['state']!='submitted','التقييم بانتظار الاعتماد',409)
 require(s['assignee'] in (None,x.u) or 'assign' in x.perms,'المشاركة موزعة على مقيّم آخر',409)
 data=scores_of(e,d)
 seconds=s['seconds']+min(1800,max(0,int(d.get('seconds') or 0)))
 s=dict(s,assignee=s['assignee'] or x.u,data=js(data),seconds=seconds)
 if a=='save':
  put_state(db,dict(s,state='returned' if s['state']=='returned' else 'draft',rev=s['rev']+1));return dict(rev=s['rev']+1)
 require(a=='submit','إجراء غير معروف',422)
 require(all(v is not None for v in data['scores']),'أكملي درجة كل معيار',422)
 require(data['note'],'اكتبي ملاحظة ختامية للطالب',422)
 s['submitted_by']=x.u
 if m.get('approval') and not (x.sandbox and 'approve' in x.perms):
  put_state(db,dict(s,state='submitted',rev=s['rev']+1,reason=''))
  for p in with_perm(db,x.firm,'approve'):
   if p['user']!=x.u:note(db,p['user'],'approve:'+e['id']+':'+str(s['rev']),'تقييم بانتظار اعتمادك',e['title'],'?view=overview&tab=company&s=review&entry='+e['id'])
  audit(x,'رفع للاعتماد',e['id']);return dict(state='submitted')
 finalise(x,e,s,data,x.u);audit(x,'اعتماد تقييم',e['id']);return dict(state='done')

# ───── التوزيع ─────
def loads(db,firm):
 return {r['assignee']:r['n'] for r in rows(db,'SELECT s.assignee,count(*) n FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND e.result IS NULL AND s.assignee IS NOT NULL GROUP BY s.assignee',firm)}
def distribute(db,firm,ids):
 """الأولوية لمن يطابق تخصصه مهارة التحدي، ثم الأقل عبئًا مقارنة بسعته."""
 people=[m for m in with_perm(db,firm,'review') if m['capacity']>0]
 load=loads(db,firm);skills={};done=0;left=0
 for i in ids:
  e=one(db,'SELECT e.id,e.challenge FROM entries e JOIN challenges c ON c.id=e.challenge WHERE e.id=? AND c.issuer=? AND e.result IS NULL',i,firm)
  if not e:continue
  want=skills.setdefault(e['challenge'],set(meta(db,e['challenge'])['skills']))
  free=[m for m in people if load.get(m['user'],0)<m['capacity']]
  if not free:left+=1;continue
  best=min(free,key=lambda m:(not want&set(m['specialties']),load.get(m['user'],0)/m['capacity'],m['name']))
  s=state_of(db,e['id'])
  put_state(db,dict(s,assignee=best['user'],state='assigned' if s['state'] in ('new','assigned') else s['state'],rev=s['rev']+1))
  load[best['user']]=load.get(best['user'],0)+1;done+=1
 return dict(done=done,left=left)
def release(db,firm,user):
 """سحب المعلّق من عضو أُوقف أو فقد صلاحية التقييم. تبقى مسودته محفوظة."""
 ids=[r['id'] for r in rows(db,"SELECT e.id FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND s.assignee=? AND e.result IS NULL",firm,user)]
 db.execute('UPDATE review_state SET assignee=NULL,state=CASE WHEN state=\'submitted\' THEN state ELSE \'new\' END,rev=rev+1 WHERE assignee=? AND entry IN (SELECT e.id FROM entries e JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND e.result IS NULL)',(user,firm))
 return ids

# ───── الفريق ─────
def team_view(x):
 load=loads(x.db,x.firm);people=members(x.db,x.firm)
 for m in people:
  m['load']=load.get(m['user'],0)
  r=one(x.db,"SELECT count(*) n,avg(s.seconds) t,avg(json_extract(e.result,'$.total')) score FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND s.submitted_by=? AND e.result IS NOT NULL",x.firm,m['user'])
  m.update(reviewed=r['n'],minutes=round((r['t'] or 0)/60,1),average=r['score'] and round(r['score']))
  if not {'team','assign'}&x.perms:m.pop('email')
 calib=[]
 for r in rows(x.db,'SELECT entry,count(*) n,max(total)-min(total) spread,avg(total) mean FROM calibration WHERE firm=? GROUP BY entry ORDER BY max(stamp) DESC LIMIT 10',x.firm):
  calib.append(dict(r,mean=round(r['mean'])))
 invites=rows(x.db,'SELECT email,role,expires FROM company_invites WHERE firm=? AND used IS NULL AND expires>? ORDER BY expires DESC',x.firm,now()) if 'team' in x.perms else []
 return dict(members=people,roles={k:v[0] for k,v in ROLES.items()},invites=invites,calibration=calib)
def team_act(x,d,base):
 a=d['action'];db=x.db
 if a=='invite':
  x.need('team');email=txt(d.get('email'),200).lower();role=d.get('role');require(role in ROLES,'دور غير معروف',422)
  require(re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',email),'بريد غير صالح',422)
  c=company_row(db,x.firm)
  require(not c.get('domain') or email.endswith('@'+c['domain']),'استخدمي بريدًا على نطاق الشركة: '+str(c.get('domain')),422)
  code=secrets.token_urlsafe(18)
  db.execute('DELETE FROM company_invites WHERE firm=? AND email=? AND used IS NULL',(x.firm,email))
  db.execute('INSERT INTO company_invites VALUES(?,?,?,?,?,?,?,NULL)',(digest(code),x.firm,email,role,js(clean_list(d.get('specialties') or [],8)),act_.num_(d.get('capacity',40),0,500,'السعة من ٠ إلى ٥٠٠'),now()+7*86400))
  audit(x,'دعوة موظف',email,role)
  return dict(url=base+'/?view=overview&tab=company&invite='+code)
 if a=='member':
  x.need('team');i=txt(d.get('user'));role=d.get('role');require(role in ROLES,'دور غير معروف',422)
  require(i!=x.firm and i!=x.u,'لا يمكن تعديل مالك الحساب أو نفسك',409)
  old=one(db,'SELECT * FROM company_members WHERE firm=? AND user=?',x.firm,i);require(old,'العضو غير موجود',404)
  active=int(d.get('active') is not False)
  db.execute('UPDATE company_members SET role=?,specialties=?,capacity=?,active=? WHERE firm=? AND user=?',(role,js(clean_list(d.get('specialties') or [],8)),act_.num_(d.get('capacity',40),0,500,'السعة من ٠ إلى ٥٠٠'),active,x.firm,i))
  moved=[]
  if not active or 'review' not in ROLES[role][1]:moved=release(db,x.firm,i)
  result=distribute(db,x.firm,moved) if moved and d.get('redistribute') else dict(done=0,left=len(moved))
  audit(x,'تعديل صلاحيات موظف',i,role+(' موقوف' if not active else ''))
  return dict(released=len(moved),moved=result['done'])
 if a in ('assign','auto'):
  x.need('assign')
  if a=='auto':
   ids=d.get('ids') or [r['id'] for r in rows(db,"SELECT e.id FROM entries e JOIN challenges c ON c.id=e.challenge LEFT JOIN review_state s ON s.entry=e.id WHERE c.issuer=? AND e.result IS NULL AND s.assignee IS NULL ORDER BY e.created LIMIT 2000",x.firm)]
   require(isinstance(ids,list) and len(ids)<=2000,'قائمة غير صالحة',422)
   r=distribute(db,x.firm,ids);audit(x,'توزيع تلقائي','',r['done']);return r
  ids=d.get('ids');require(isinstance(ids,list) and 1<=len(ids)<=500,'حدّدي المشاركات',422)
  to=txt(d.get('to') or '',64,False);require(not to or any(m['user']==to for m in with_perm(db,x.firm,'review')),'المقيّم ليس من فريق الشركة',422)
  n=0
  for i in ids:
   e=one(db,'SELECT e.id FROM entries e JOIN challenges c ON c.id=e.challenge WHERE e.id=? AND c.issuer=? AND e.result IS NULL',i,x.firm)
   if not e:continue
   s=state_of(db,i)
   if s['state']=='submitted':continue
   put_state(db,dict(s,assignee=to or None,state=('assigned' if to else 'new') if s['state'] in ('new','assigned') else s['state'],rev=s['rev']+1));n+=1
  if to and n:note(db,to,'assign:'+digest(js(ids))[:12],'وُزّعت عليك مشاركات',str(n)+' للمراجعة','?view=overview&tab=company&s=review')
  audit(x,'توزيع يدوي',to,n);return dict(done=n)
 require(False,'إجراء غير معروف',422)

def work_act(x,d):
 """عمليات صغيرة داخل استوديو التقييم والتحديات."""
 a=d['action'];db=x.db
 if a in ('pause','resume','archive'):
  x.need('create');t=owned_challenge(x,d.get('id'))
  if a=='archive':
   m=meta(db,t['id']);keep={k:m.get(k) for k in META}
   db.execute('INSERT OR REPLACE INTO challenge_meta VALUES(?,?,?,?,?,?)',(t['id'],js(keep),'archived',m['publish_at'],m['version'],now()))
  else:db.execute('INSERT OR IGNORE INTO paused VALUES(?)' if a=='pause' else 'DELETE FROM paused WHERE challenge=?',(t['id'],))
  audit(x,{'pause':'إيقاف استقبال','resume':'استئناف استقبال','archive':'أرشفة'}[a],t['id']);return dict(ok=True)
 if a=='star':
  e,_=entry_of(x,d.get('id'))
  db.execute('INSERT OR REPLACE INTO shortlist VALUES(?,?)',(e['id'],int(bool(d.get('selected')))));return dict(ok=True)
 if a=='annotate':
  e,_=entry_of(x,d.get('id'));i=uid()
  db.execute('INSERT INTO annotations VALUES(?,?,?,?,?,?)',(i,e['id'],x.u,txt(d.get('anchor'),200),txt(d.get('note'),600),now()));return dict(id=i)
 if a=='unannotate':
  x.need('review');r=one(db,'SELECT a.id,a.author,e.result FROM annotations a JOIN entries e ON e.id=a.entry JOIN challenges c ON c.id=e.challenge WHERE a.id=? AND c.issuer=?',txt(d.get('id')),x.firm)
  require(r and r['result'] is None and (r['author']==x.u or 'approve' in x.perms),'لا يمكن حذف هذه الملاحظة',403)
  db.execute('DELETE FROM annotations WHERE id=?',(r['id'],));return dict(ok=True)
 if a=='canned':
  x.need('review')
  if d.get('remove'):db.execute('DELETE FROM canned WHERE id=? AND firm=?',(txt(d['remove']),x.firm));return dict(ok=True)
  require(one(db,'SELECT count(*) n FROM canned WHERE firm=?',x.firm)['n']<60,'الحد ٦٠ تعليقًا',409)
  db.execute('INSERT INTO canned VALUES(?,?,?)',(uid(),x.firm,txt(d.get('text'),300)));return dict(ok=True)
 if a=='calibrate':
  e,_=entry_of(x,d.get('id'),False);x.need('review');data=scores_of(e,d)
  require(all(v is not None for v in data['scores']),'أكملي درجة كل معيار',422)
  db.execute('INSERT OR REPLACE INTO calibration VALUES(?,?,?,?,?,?)',(x.firm,e['id'],x.u,js(data['scores']),sum(data['scores']),now()));return dict(ok=True)
 if a=='appeal':
  x.need('approve');r=one(db,'SELECT p.*,e.result,c.title,e.student,e.challenge,c.rubric FROM appeals p JOIN entries e ON e.id=p.entry JOIN challenges c ON c.id=e.challenge WHERE p.entry=? AND c.issuer=?',txt(d.get('id')),x.firm)
  require(r and r['state']=='open','لا يوجد اعتراض مفتوح',409)
  decision=d.get('decision');require(decision in ('uphold','reopen'),'اختاري القرار',422);reply=txt(d.get('reply'),600)
  db.execute('UPDATE appeals SET state=?,reply=?,decided=? WHERE entry=?',('upheld' if decision=='uphold' else 'reopened',reply,now(),r['entry']))
  if decision=='reopen':
   db.execute("UPDATE evaluation_versions SET reason=? WHERE entry=? AND version=(SELECT max(version) FROM evaluation_versions WHERE entry=?)",('اعتراض: '+reply,r['entry'],r['entry']))
   db.execute('UPDATE entries SET result=NULL WHERE id=?',(r['entry'],))
   s=state_of(db,r['entry']);put_state(db,dict(s,state='returned',rev=s['rev']+1,reason='أعيد بعد اعتراض: '+reply))
  note(db,r['student'],'appeal:'+r['entry']+':'+decision,'رد على اعتراضك',r['title'],'?view=overview&tab=challenge&id='+r['challenge'])
  audit(x,'قرار اعتراض',r['entry'],decision);return dict(ok=True)
 require(False,'إجراء غير معروف',422)

# ───── الطالب ─────
def student_challenge(db,u,i):
 t=one(db,'SELECT c.*,f.name firm FROM challenges c JOIN firms f ON f.user=c.issuer WHERE c.id=?',txt(i))
 require(t,'التحدي غير موجود',404)
 sandbox=is_sandbox(db,t['issuer'])
 require(not sandbox or one(db,'SELECT firm FROM companies WHERE firm=? AND owner=?',t['issuer'],u),'التحدي غير موجود',404)
 m=meta(db,t['id']);paused=bool(one(db,'SELECT challenge FROM paused WHERE challenge=?',t['id']))
 p=phase(t,m,paused)
 mine=one(db,'SELECT * FROM entries WHERE challenge=? AND student=?',t['id'],u)
 require(mine or p in ('active','paused','ended'),'التحدي غير موجود',404)
 return t,m,p,mine,sandbox
def student_list(db,u,remaining):
 items=[]
 for t in rows(db,'SELECT c.*,f.name firm FROM challenges c JOIN firms f ON f.user=c.issuer LEFT JOIN companies co ON co.firm=c.issuer WHERE COALESCE(co.sandbox,0)=0 OR co.owner=? ORDER BY c.due DESC LIMIT 200',u):
  m=meta(db,t['id']);p=phase(t,m,bool(one(db,'SELECT challenge FROM paused WHERE challenge=?',t['id'])))
  mine=one(db,'SELECT id,result FROM entries WHERE challenge=? AND student=?',t['id'],u)
  if not mine and p!='active':continue
  res=j(mine and mine['result'],None)
  items.append(dict(id=t['id'],title=t['title'],firm=t['firm'],due=t['due'],skills=m['skills'],level=m['level'],effort=m['effort'],phase=p,entered=bool(mine),total=res and res.get('total'),sandbox=is_sandbox(db,t['issuer'])))
 return dict(items=items,left=remaining,terms=TERMS,types=TYPES,today=today())
def student_view(db,u,i,remaining):
 t,m,p,mine,sandbox=student_challenge(db,u,i)
 out=dict(id=t['id'],title=t['title'],firm=t['firm'],details=t['details'],due=t['due'],rubric=j(t['rubric'],[]),levels=m.get('levels') or [],phase=p,phaseName=PHASES[p],
  skills=m['skills'],types=m['types'],typeNames=TYPES,level=m['level'],effort=m['effort'],deliver=m['deliver'],blind=m['blind'],mode=m['mode'],pass_mark=m['pass_mark'],
  left=remaining,terms=TERMS,sandbox=sandbox,entry=None,drafts=rows(db,'SELECT id,name,size FROM entry_files WHERE challenge=? AND student=? AND entry IS NULL ORDER BY created',t['id'],u))
 if mine:
  extra=one(db,'SELECT * FROM entry_meta WHERE entry=?',mine['id']) or {}
  ap=one(db,'SELECT reason,state,reply FROM appeals WHERE entry=?',mine['id'])
  res=j(mine['result'],None)
  out['entry']=dict(id=mine['id'],work=mine['work'],created=mine['created'],result=res,links=j(extra.get('links'),[]),rating=extra.get('rating'),
   files=files_of(db,mine['id'],False),appeal=ap,canAppeal=bool(res and not ap and now()-(one(db,'SELECT max(stamp) s FROM evaluation_versions WHERE entry=?',mine['id'])['s'] or now())<14*86400))
 return out
def submit(db,u,d,remaining,week):
 t,m,p,mine,sandbox=student_challenge(db,u,d.get('id'))
 require(not mine,'لك محاولة واحدة في كل تحدٍ',409)
 require(p=='active','التحدي لا يستقبل مشاركات الآن',409)
 require(not any(f['firm']==t['issuer'] for f in firms_of(db,u)) or sandbox,'فريق الشركة لا يشارك في تحدياتها',403)
 require(sandbox or remaining>0,'استخدمت فرصك الثلاث هذا الأسبوع',409)
 require(d.get('terms') is True,'وافق على شروط المشاركة',422)
 files=d.get('files') or [];require(isinstance(files,list) and len(files)<=5,'الحد ٥ ملفات',422)
 links=clean_list(d.get('links') or [],5,500)
 require(all(re.match(r'https://[^\s]+$',l) for l in links),'الروابط تبدأ بـ https://',422)
 work=txt(d.get('work') or '',15000,False)
 require(work or files or links,'أضف نصًا أو ملفًا أو رابطًا',422)
 i=uid();result=None
 if m['mode']=='auto' and t['answer']:
  ok=work.casefold()==t['answer'].casefold();total=100 if ok else 0
  result=js(dict(total=total,note='مطابقة نصية للإجابة المرجعية التي حدّدتها الشركة',passed=total>=m['pass_mark'],version=1,auto=True))
 db.execute('INSERT INTO entries VALUES(?,?,?,?,?,?,?)',(i,t['id'],u,work,'sandbox' if sandbox else week,now(),result))
 for f in files:
  require(db.execute('UPDATE entry_files SET entry=? WHERE id=? AND student=? AND challenge=? AND entry IS NULL',(i,f,u,t['id'])).rowcount,'ملف غير متاح',409)
 db.execute('INSERT INTO entry_meta VALUES(?,?,?,?,NULL)',(i,m['version'],t['rubric'],js(links)))
 if not result and m.get('autoassign'):distribute(db,t['issuer'],[i])
 return dict(id=i,result=j(result,None))

def add_file(db,u,challenge,name,raw):
 t,m,p,mine,_=student_challenge(db,u,challenge)
 require(not mine and p=='active','لا يمكن إرفاق ملفات الآن',409)
 name=re.sub(r'[\x00-\x1f\\/:*?"<>|]','_',str(name))[-100:]
 ext=name.rsplit('.',1)[-1].lower() if '.' in name else ''
 require(ext in EXT,'نوع الملف غير مقبول',422)
 require(0<len(raw)<=MAX_FILE,'حجم الملف حتى ٦ ميجابايت',422)
 magic={'pdf':b'%PDF','png':b'\x89PNG','jpg':b'\xff\xd8','jpeg':b'\xff\xd8','zip':b'PK','docx':b'PK','xlsx':b'PK','pptx':b'PK','webp':b'RIFF'}
 require(ext not in magic or raw.startswith(magic[ext]),'محتوى الملف لا يطابق امتداده',422)
 require(one(db,'SELECT count(*) n FROM entry_files WHERE challenge=? AND student=?',t['id'],u)['n']<5,'الحد ٥ ملفات',409)
 i=uid();db.execute('INSERT INTO entry_files VALUES(?,NULL,?,?,?,?,?,?,?)',(i,t['id'],u,name,ext,len(raw),raw,now()))
 return dict(id=i,name=name,size=len(raw))
INLINE={'pdf':'application/pdf','png':'image/png','jpg':'image/jpeg','jpeg':'image/jpeg','webp':'image/webp','mp4':'video/mp4','webm':'video/webm'}
def get_file(db,u,i):
 f=one(db,'SELECT * FROM entry_files WHERE id=?',i);require(f,'الملف غير موجود',404)
 name=f['name']
 if f['student']!=u:
  t=one(db,'SELECT issuer FROM challenges WHERE id=?',f['challenge'])
  require(f['entry'],'الملف غير موجود',404)
  x=Ctx(db,u,t['issuer']);e,_=entry_of(x,f['entry'])
  if meta(db,f['challenge'])['blind'] and not e['result']:name='file.'+f['ext']
 mime=INLINE.get(f['ext']) or ('text/plain; charset=utf-8' if f['ext'] in ai.TEXT_EXT else 'application/octet-stream')
 head={'Content-Disposition':('inline' if mime!='application/octet-stream' else 'attachment')+"; filename*=UTF-8''"+quote(name)}
 if f['ext']!='pdf':head['Content-Security-Policy']="sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'"
 return Response(f['raw'],media_type=mime,headers=head)
def purge(db,firm):
 """حذف ملفات المشاركات المعتمدة بعد مدة الاحتفاظ. تبقى النتيجة والنص."""
 days=company_row(db,firm)['retention']
 db.execute('DELETE FROM entry_files WHERE entry IN (SELECT e.id FROM entries e JOIN challenges c ON c.id=e.challenge JOIN evaluation_versions v ON v.entry=e.id WHERE c.issuer=? AND e.result IS NOT NULL AND c.due<? GROUP BY e.id HAVING max(v.stamp)<?)',(firm,(dt.date.fromisoformat(today())-dt.timedelta(days=days)).isoformat(),now()-days*86400))

# ───── التسجيل وتفعيل المنشئة ─────
def apply(db,u,d):
 require(flag(db),'غير متاح',404)
 require(not firms_of(db,u),'حسابك مرتبط بشركة',409)
 require(not one(db,"SELECT id FROM company_applications WHERE user=? AND state='pending'",u),'طلبك قيد المراجعة',409)
 require(not one(db,'SELECT id FROM entries WHERE student=?',u),'لهذا الحساب مشاركات طالب. أنشئ حسابًا مستقلًا ببريد الشركة',409)
 email=one(db,'SELECT email FROM users WHERE id=?',u)['email'].lower();domain=email.split('@')[-1]
 require(domain not in FREE_MAIL,'سجّل ببريد الشركة، لا ببريد شخصي',422)
 data=dict(company=txt(d.get('company'),120),sector=txt(d.get('sector'),60),website=txt(d.get('website') or '',200,False),rep=txt(d.get('rep'),100),
  title=txt(d.get('title'),100),about=txt(d.get('about') or '',1000,False),skills=clean_list(d.get('skills') or [],12),domain=domain,email=email)
 i=uid();db.execute("INSERT INTO company_applications VALUES(?,?,?,'pending','',?,0,NULL)",(i,u,js(data),now()))
 for f in community.founders(db):note(db,f,'company-app:'+i,'طلب تسجيل شركة',data['company'],'?view=overview&tab=companies')
 return dict(id=i)
def decide(db,admin,d):
 a=one(db,"SELECT * FROM company_applications WHERE id=? AND state='pending'",txt(d.get('id')));require(a,'الطلب غير موجود',404)
 data=j(a['data'],{});ok=d.get('approve') is True;why=txt(d.get('note') or '',300,not ok)
 if ok:
  require(txt(d.get('confirm') or '',200).lower()==data['email'],'اكتبي بريد ممثل الشركة بعد التحقق منه',422)
  require(not one(db,'SELECT user FROM firms WHERE user=?',a['user']),'الشركة مفعّلة',409)
  require(not one(db,'SELECT id FROM entries WHERE student=?',a['user']),'للحساب مشاركات طالب',409)
  db.execute('INSERT INTO firms VALUES(?,?)',(a['user'],data['company']))
  db.execute('INSERT OR REPLACE INTO companies(firm,sector,about,website,domain,skills,sandbox,owner,created) VALUES(?,?,?,?,?,?,0,NULL,?)',(a['user'],data['sector'],data['about'],data['website'],data['domain'],js(data['skills']),now()))
  db.execute("INSERT OR IGNORE INTO company_members VALUES(?,?,'admin','[]',40,1,?)",(a['user'],a['user'],now()))
 db.execute('UPDATE company_applications SET state=?,note=?,decided=?,decider=? WHERE id=?',('approved' if ok else 'rejected',why,now(),admin,a['id']))
 db.execute('INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)',(admin,'company-approve' if ok else 'company-reject',a['user'],data['company'],now()))
 note(db,a['user'],'company-decision:'+a['id'],'فُعّلت مساحة شركتك' if ok else 'لم يُقبل طلب الشركة',why,'?view=overview&tab=company')
 return dict(ok=True)
def accept_invite(db,u,code):
 r=one(db,'SELECT * FROM company_invites WHERE code=? AND used IS NULL AND expires>?',digest(txt(code,100)),now());require(r,'الدعوة غير صالحة أو منتهية',404)
 email=one(db,'SELECT email FROM users WHERE id=?',u)['email'].lower()
 require(email==r['email'],'سجّل الدخول بالبريد الذي وصلته الدعوة',403)
 require(not one(db,'SELECT id FROM entries WHERE student=?',u),'لهذا الحساب مشاركات طالب. استخدم حسابًا مستقلًا',409)
 db.execute('INSERT OR REPLACE INTO company_members VALUES(?,?,?,?,?,1,?)',(r['firm'],u,r['role'],r['specialties'],r['capacity'],now()))
 db.execute('UPDATE company_invites SET used=? WHERE code=?',(now(),r['code']))
 db.execute('INSERT INTO company_audit(firm,actor,action,target,detail,stamp) VALUES(?,?,?,?,?,?)',(r['firm'],u,'قبول دعوة',u,r['role'],now()))
 return dict(firm=r['firm'])
