"""الأنشطة: التصنيف والاهتمامات، التسجيل والقبول، تذكرة QR والحضور، والتذكيرات.
الصلاحيات تُفحص هنا على الخادم: «البرامج/الإضافة» للنشر، و«الاعتماد» لمراجعة المسجلين."""
import re,base64
from fastapi import Request,Depends,Response
from store import *
import access
from documents import qr

TYPES=dict(meetup='لقاء',workshop='ورشة',course='دورة',hackathon='هاكاثون',conference='مؤتمر',volunteer='تطوع',contest='مسابقة',other='نشاط')
TOPICS=['التقنية','ريادة الأعمال','التصميم','الإعلام','الإدارة والقيادة','العلوم والبحث','الصحة','الثقافة','المسؤولية المجتمعية']
LIVE=('pending','accepted','waitlist')

def tomorrow():return (dt.date.fromisoformat(today())+dt.timedelta(days=1)).isoformat()
def date_(v,required=True):
 v=txt(v if v is not None else '',10,required)
 if v:
  try:dt.date.fromisoformat(v)
  except ValueError:require(False,'التاريخ غير صحيح',422)
 return v
def clock(v):
 v=txt(v or '',5,False);require(not v or re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d',v),'الوقت غير صحيح',422);return v
def num_(v,lo,hi,msg):
 v=str(v if v not in (None,'') else 0);require(v.isdigit() and lo<=int(v)<=hi,msg,422);return int(v)

def notify(db,user,key,title,body,link):
 """مفتاح فريد لكل مستخدم: إعادة التشغيل لا تكرر الإشعار."""
 db.execute('INSERT OR IGNORE INTO notifications(id,user,key,title,body,link,created) VALUES(?,?,?,?,?,?,?)',(uid(),user,key,title,body,link,now()))

def prefs(db,u):
 r=one(db,'SELECT * FROM interests WHERE user=?',u)
 if not r:return dict(types=[],topics=[],reminders=True,chosen=False)
 return dict(types=json.loads(r['types']),topics=json.loads(r['topics']),reminders=bool(r['reminders']),chosen=True)
def matches(p,a):return a['type'] in p['types'] or bool(set(p['topics'])&set(json.loads(a['topics'])))
def members_of(db,c):
 return {r['user'] for r in rows(db,"SELECT user FROM members WHERE c=? AND state='active' AND (until='' OR until>=?)",c,today())}|{one(db,'SELECT owner FROM clubs WHERE id=?',c)['owner']}
def interested(db,a):
 if a['audience']!='public':return set()
 return {r['user'] for r in rows(db,'SELECT user FROM interests WHERE reminders=1') if matches(prefs(db,r['user']),a)}

def when(a):return ' · '.join(v for v in [TYPES[a['type']],a['day'],a['start'],a['place']] if v)
def link(a):return '?view=overview&tab=activity&id='+a['id']

def announce(db,a):
 """تذكير أساسي لأعضاء النادي، وآخر لمن يطابق النشاط اهتمامه."""
 for u in interested(db,a)-{a['author']}:notify(db,u,'new:'+a['id'],'يطابق اهتمامك: '+a['title'],when(a),link(a))
 for u in members_of(db,a['c'])-{a['author']}:notify(db,u,'new:'+a['id'],'نشاط جديد في ناديك: '+a['title'],when(a),link(a))

def tick(db):
 """تذكيرات اليوم السابق. تعمل عند فتح الإشعارات أو الأنشطة، وآمنة للتكرار."""
 for a in rows(db,"SELECT * FROM activities WHERE state='open' AND day BETWEEN ? AND ?",today(),tomorrow()):
  regs={r['user']:r['state'] for r in rows(db,'SELECT user,state FROM registrations WHERE activity=?',a['id'])}
  for u,s in regs.items():
   if s=='accepted':notify(db,u,'soon:'+a['id'],'موعدك قريب: '+a['title'],when(a),link(a))
  open_=a['deadline']>=today()
  for u in members_of(db,a['c'])-set(regs)-{a['author']}:notify(db,u,'soon:'+a['id'],'نشاط ناديك قريب: '+a['title'],when(a),link(a))
  if open_:
   for u in interested(db,a)-set(regs)-{a['author']}:notify(db,u,'soon:'+a['id'],'قريبًا وضمن اهتمامك: '+a['title'],when(a),link(a))

def get(db,i):
 a=one(db,'SELECT a.*,c.name club FROM activities a JOIN clubs c ON c.id=a.c WHERE a.id=?',i);require(a,'النشاط غير موجود',404);return a
def visible(db,a,u):return a['audience']=='public' or u in members_of(db,a['c'])
def powers(db,a,u):
 x=Context(db,a['c'],u)
 return dict(edit=x.can('programs',a['scope']) or x.can('add',a['scope']),review=x.can('approve',a['scope']))
def accepted(db,i):return one(db,"SELECT count(*) n FROM registrations WHERE activity=? AND state='accepted'",i)['n']

def view(db,a,u,p,pw=None):
 pw=pw or powers(db,a,u)
 r=one(db,'SELECT id,state,attended,answer FROM registrations WHERE activity=? AND user=?',a['id'],u)
 n=accepted(db,a['id'])
 out=dict(a,topics=json.loads(a['topics']),typeName=TYPES[a['type']],taken=n,left=max(a['capacity']-n,0) if a['capacity'] else None,
  mine=r,match=matches(p,a),canEdit=pw['edit'],canReview=pw['review'],closed=a['state']!='open' or a['deadline']<today())
 if pw['review']:out['pending']=one(db,"SELECT count(*) n FROM registrations WHERE activity=? AND state='pending'",a['id'])['n']
 out.pop('author')
 return out

def publisher_clubs(db,u):
 out=[]
 for c in rows(db,'SELECT id,name FROM clubs ORDER BY name'):
  x=Context(db,c['id'],u);units=access.directory(x)
  scopes=[dict(id=k,name=v) for k,v in {c['id']:'على مستوى النادي',**units}.items() if (k==c['id'] or x.nodes[k]['kind']!='task') and (x.can('programs',k) or x.can('add',k))]
  if scopes:out.append(dict(c=c['id'],club=c['name'],scopes=scopes,
   programs=rows(db,'SELECT e.id,e.title,e.day,p.title program FROM program_events e JOIN programs p ON p.id=e.p WHERE p.c=? AND e.day>=? ORDER BY e.day',c['id'],today())))
 return out

def listing(db,u):
 tick(db);p=prefs(db,u);since=(dt.date.fromisoformat(today())-dt.timedelta(days=92)).isoformat()
 items=[]
 for a in rows(db,'SELECT a.*,c.name club FROM activities a JOIN clubs c ON c.id=a.c WHERE a.day>=? ORDER BY a.day,a.start',since):
  mine=one(db,'SELECT id FROM registrations WHERE activity=? AND user=?',a['id'],u)
  pw=powers(db,a,u)
  if not (visible(db,a,u) or mine or pw['edit'] or pw['review']):continue
  if a['state']!='open' and not (mine or pw['edit']):continue
  items.append(view(db,a,u,p,pw))
 past=rows(db,"SELECT r.id,a.title,a.day,a.type,c.name club,a.c,r.attended FROM registrations r JOIN activities a ON a.id=r.activity JOIN clubs c ON c.id=a.c WHERE r.user=? AND r.attended>0 ORDER BY a.day DESC",u)
 return dict(items=items,interests=p,types=TYPES,topics=TOPICS,publish=publisher_clubs(db,u),attended=past,today=today(),
  unread=one(db,'SELECT count(*) n FROM notifications WHERE user=? AND read=0',u)['n'])

def detail(db,u,i):
 tick(db);a=get(db,i);pw=powers(db,a,u)
 mine=one(db,'SELECT id FROM registrations WHERE activity=? AND user=?',i,u)
 require(visible(db,a,u) or mine or pw['edit'] or pw['review'],'هذا النشاط لأعضاء النادي',403)
 out=view(db,a,u,prefs(db,u),pw)
 if pw['review']:
  out['registrants']=rows(db,"SELECT r.id,r.state,r.answer,r.attended,u.name,u.email FROM registrations r JOIN users u ON u.id=r.user WHERE r.activity=? AND r.state!='cancelled' ORDER BY r.created",i)
 return out

def confirm(db,a,u,reg):
 extra=' أظهر رمز QR عند الدخول.' if a['qr'] else ''
 notify(db,u,'in:'+reg+':'+str(now()),'تأكّد حضورك: '+a['title'],when(a)+'.'+extra,link(a))
def promote(db,a):
 """عند إلغاء مقعد في القبول التلقائي يدخل أقدم من في قائمة الانتظار."""
 if a['approval']!='auto' or a['state']!='open':return
 for r in rows(db,"SELECT id,user FROM registrations WHERE activity=? AND state='waitlist' ORDER BY created,rowid",a['id']):
  if a['capacity'] and accepted(db,a['id'])>=a['capacity']:break
  db.execute("UPDATE registrations SET state='accepted',decided=? WHERE id=?",(now(),r['id']));confirm(db,a,r['user'],r['id'])

def register_(db,u,a,answer):
 require(visible(db,a,u),'التسجيل لأعضاء النادي',403)
 require(a['state']=='open' and a['deadline']>=today(),'انتهى التسجيل',409)
 answer=txt(answer or '',500,bool(a['question']))
 old=one(db,'SELECT id,state FROM registrations WHERE activity=? AND user=?',a['id'],u)
 require(not old or old['state'] not in LIVE,'أنت مسجل بالفعل',409)
 require(not old or old['state']!='rejected','سبق الاعتذار عن طلبك',409)
 full=a['capacity'] and accepted(db,a['id'])>=a['capacity']
 state='pending' if a['approval']=='manual' else 'waitlist' if full else 'accepted'
 i=old['id'] if old else uid()
 if old:db.execute('UPDATE registrations SET state=?,answer=?,created=?,code=? WHERE id=?',(state,answer,now(),secrets.token_urlsafe(18),i))
 else:db.execute('INSERT INTO registrations(id,activity,user,state,answer,code,created) VALUES(?,?,?,?,?,?,?)',(i,a['id'],u,state,answer,secrets.token_urlsafe(18),now()))
 if state=='accepted':confirm(db,a,u,i)
 return dict(id=i,state=state)

def act(db,u,d):
 action=d.get('action')
 if action=='interests':
  types=d.get('types',[]);topics=d.get('topics',[])
  require(isinstance(types,list) and isinstance(topics,list) and set(types)<=set(TYPES) and set(topics)<=set(TOPICS),'اختيار غير معروف',422)
  db.execute('INSERT OR REPLACE INTO interests VALUES(?,?,?,?,?)',(u,js(types),js(topics),int(d.get('reminders',True) is True),now()));return dict(ok=True)
 if action in ('create','update'):
  old=get(db,txt(d.get('id'))) if action=='update' else None
  c=old['c'] if old else txt(d.get('club'));x=Context(db,c,u);s=old['scope'] if old else txt(d.get('scope') or c);x.path(s)
  require(x.can('programs',s) or x.can('add',s),'لا تملك صلاحية نشر نشاط هنا',403)
  kind=d.get('type');require(kind in TYPES,'اختر نوع النشاط',422)
  topics=d.get('topics') or [];require(isinstance(topics,list) and set(topics)<=set(TOPICS),'اهتمام غير معروف',422)
  day=date_(d.get('day'));require(old or day>=today(),'تاريخ النشاط في الماضي',422)
  deadline=date_(d.get('deadline') or day);require(deadline<=day,'آخر موعد للتسجيل بعد النشاط',422)
  start=clock(d.get('start'));finish=clock(d.get('finish'));require(not (start and finish) or finish>start,'وقت النهاية قبل البداية',422)
  cap=num_(d.get('capacity'),0,100000,'العدد غير صحيح')
  approval=d.get('approval','auto');audience=d.get('audience','public');require(approval in ('auto','manual') and audience in ('public','members'),'اختيار غير صالح',422)
  program=txt(d.get('program') or '',60,False)
  require(not program or one(db,'SELECT e.id FROM program_events e JOIN programs p ON p.id=e.p WHERE e.id=? AND p.c=?',program,c),'الفعالية ليست من برامج النادي',422)
  values=(kind,js(topics),txt(d.get('title'),100),txt(d.get('details') or '',3000,False),day,start,finish,txt(d.get('place') or '',150,False),cap,approval,audience,int(bool(d.get('qr'))),txt(d.get('question') or '',200,False),deadline)
  if old:
   require(old['state']=='open','النشاط ملغي',409);require(not cap or cap>=accepted(db,old['id']),'العدد أقل من المقبولين',409)
   db.execute('UPDATE activities SET type=?,topics=?,title=?,details=?,day=?,start=?,finish=?,place=?,capacity=?,approval=?,audience=?,qr=?,question=?,deadline=? WHERE id=?',(*values,old['id']))
   a=get(db,old['id'])
   if (old['day'],old['start'],old['place'])!=(a['day'],a['start'],a['place']):
    for r in rows(db,"SELECT user FROM registrations WHERE activity=? AND state IN ('pending','accepted','waitlist')",a['id']):
     notify(db,r['user'],'moved:'+a['id']+':'+digest(when(a))[:8],'تغيّر الموعد: '+a['title'],when(a),link(a))
   promote(db,a)
  else:
   i=uid()
   db.execute('INSERT INTO activities(id,c,scope,author,type,topics,title,details,day,start,finish,place,capacity,approval,audience,qr,question,deadline,state,program,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(i,c,s,u,*values,'open',program,now()))
   a=get(db,i);announce(db,a)
  log(db,c,u,'activity.'+action,a['id']);return dict(id=a['id'])
 if action=='checkin' and d.get('code'):
  r=one(db,'SELECT * FROM registrations WHERE code=?',txt(d.get('code'),60));require(r,'الرمز غير صالح',404)
  return attend(db,u,r)
 a=get(db,txt(d.get('id')))
 if action=='register':return register_(db,u,a,d.get('answer'))
 if action=='withdraw':
  r=one(db,'SELECT * FROM registrations WHERE activity=? AND user=?',a['id'],u)
  require(r and r['state'] in LIVE and not r['attended'],'لا يوجد تسجيل لإلغائه',409)
  db.execute("UPDATE registrations SET state='cancelled',decided=? WHERE id=?",(now(),r['id']))
  if r['state']=='accepted':promote(db,a)
  return dict(state='cancelled')
 pw=powers(db,a,u)
 if action=='cancel':
  require(pw['edit']);require(a['state']=='open','النشاط ملغي',409)
  db.execute("UPDATE activities SET state='cancelled' WHERE id=?",(a['id'],))
  for r in rows(db,"SELECT user FROM registrations WHERE activity=? AND state IN ('pending','accepted','waitlist')",a['id']):
   notify(db,r['user'],'off:'+a['id'],'أُلغي النشاط: '+a['title'],when(a),link(a))
  log(db,a['c'],u,'activity.cancel',a['id']);return dict(ok=True)
 require(pw['review'],'مراجعة المسجلين تحتاج صلاحية الاعتماد',403)
 if action in ('accept','reject'):
  ids=d.get('registrations');require(isinstance(ids,list) and ids and len(ids)<=500 and all(isinstance(v,str) for v in ids),'اختر مسجلين',422)
  done=0
  for i in ids:
   r=one(db,'SELECT * FROM registrations WHERE id=? AND activity=?',i,a['id'])
   require(r and r['state'] in LIVE and not r['attended'],'تغيّرت القائمة، حدّث الصفحة',409)
   require(r['user']!=u,'لا يمكنك مراجعة طلبك',403)
   state='accepted' if action=='accept' else 'rejected'
   if r['state']==state:continue
   if state=='accepted':require(a['state']=='open' and (not a['capacity'] or accepted(db,a['id'])<a['capacity']),'اكتمل العدد. ارفع السعة أولًا',409)
   db.execute('UPDATE registrations SET state=?,decided=? WHERE id=?',(state,now(),i));done+=1
   if state=='accepted':confirm(db,a,r['user'],i)
   else:notify(db,r['user'],'no:'+i,'اعتذار عن: '+a['title'],'لم يُقبل تسجيلك هذه المرة.',link(a))
  log(db,a['c'],u,'activity.'+action,a['id'],str(done));return dict(done=done)
 if action=='checkin':
  r=one(db,'SELECT * FROM registrations WHERE id=? AND activity=?',txt(d.get('registration')),a['id']);require(r,'التسجيل غير موجود',404)
  return attend(db,u,r)
 require(False,'إجراء غير متاح',422)

def attend(db,u,r):
 a=get(db,r['activity']);require(powers(db,a,u)['review'],'تسجيل الحضور للمنظمين فقط',403)
 require(r['state']=='accepted','هذا الحساب غير مقبول في النشاط',409)
 require(a['state']=='open' and a['day']<=today(),'الحضور يُسجّل يوم النشاط',409)
 name=one(db,'SELECT name FROM users WHERE id=?',r['user'])['name']
 if not r['attended']:
  db.execute('UPDATE registrations SET attended=? WHERE id=?',(now(),r['id']));log(db,a['c'],u,'activity.attend',a['id'])
 return dict(name=name,title=a['title'],repeated=bool(r['attended']))

def csv_cell(v):
 v=str(v or '');return "'"+v if v[:1] in '=+-@\t\r' else v

def register(app,conn,who,base,prefix):
 def locked(db):db.execute('BEGIN IMMEDIATE')
 @app.get(prefix+'/activities')
 def activities_list(request:Request,db=Depends(conn)):
  u=who(request,db)['id'];locked(db);return listing(db,u)
 @app.get(prefix+'/activities/{i}')
 def activity_detail(i:str,request:Request,db=Depends(conn)):
  u=who(request,db)['id'];locked(db);return detail(db,u,i)
 @app.post(prefix+'/activities')
 def activity_action(request:Request,d:dict,db=Depends(conn)):
  locked(db);u=who(request,db)['id'];return act(db,u,d)
 @app.get(prefix+'/ticket/{i}')
 def ticket(i:str,request:Request,db=Depends(conn)):
  u=who(request,db)['id']
  r=one(db,"SELECT code FROM registrations WHERE id=? AND user=? AND state='accepted'",i,u);require(r,'لا توجد تذكرة',404)
  url=base+'/?view=overview&tab=checkin&code='+r['code']
  return Response(base64.b64decode(qr(url).split(',')[1]),media_type='image/png')
 @app.get(prefix+'/activities/{i}/names.csv')
 def names(i:str,request:Request,db=Depends(conn)):
  import csv,io
  u=who(request,db)['id'];a=get(db,i);require(powers(db,a,u)['review'])
  out=io.StringIO();w=csv.writer(out);w.writerow(['الاسم','البريد','الإجابة','حضر'])
  for r in rows(db,"SELECT u.name,u.email,r.answer,r.attended FROM registrations r JOIN users u ON u.id=r.user WHERE r.activity=? AND r.state='accepted' ORDER BY u.name",i):
   w.writerow([csv_cell(r['name']),csv_cell(r['email']),csv_cell(r['answer']),'نعم' if r['attended'] else ''])
  log(db,a['c'],u,'activity.export',i)
  return Response('﻿'+out.getvalue(),media_type='text/csv; charset=utf-8',headers={'Content-Disposition':'attachment; filename="registrations.csv"'})
 @app.get(prefix+'/notifications')
 def notifications(request:Request,db=Depends(conn)):
  u=who(request,db)['id'];locked(db);tick(db)
  return dict(items=rows(db,'SELECT id,title,body,link,created,read FROM notifications WHERE user=? ORDER BY created DESC,rowid DESC LIMIT 60',u))
 @app.post(prefix+'/notifications')
 def seen(request:Request,d:dict,db=Depends(conn)):
  u=who(request,db)['id']
  if d.get('id'):db.execute('UPDATE notifications SET read=1 WHERE user=? AND id=?',(u,txt(d['id'])))
  else:db.execute('UPDATE notifications SET read=1 WHERE user=?',(u,))
  return dict(ok=True)
