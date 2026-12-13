"""جديد نَسْج والمجتمع والمهارات والمشاريع ومهام النادي: تخزين وصلاحيات من الخادم.
كل قاعدة وصول هنا؛ الواجهة تعرض فقط ما يرجع من هذا الملف."""
import json,os,re
from fastapi import Request,Depends,HTTPException
from store import *

KINDS={'news','post','comment','skill','project','clubtask','submission','prefs','companytask','mytask'}
POST_TYPES={'إعلان','إنجاز','رسالة','مهارة'}
# الحقول المسموحة لكل نوع: (الاسم، أقصى طول، مطلوب)
FIELDS={
 'news':[('title',120,True),('body',600,True),('link',300,False),('go',40,False)],
 'post':[('title',160,True),('body',800,False),('link',300,False),('type',20,True)],
 'comment':[('body',400,True),('parent',40,True)],
 'skill':[('title',120,True),('what',600,True),('where',80,False),('link',300,False),('learned',600,False)],
 'project':[('title',160,True),('source',120,True),('link',300,False)],
 'clubtask':[('title',160,True),('to',40,True),('due',10,False),('body',600,False)],
 'submission':[('title',160,True),('committee',80,True),('body',1500,True),('link',300,False)],
 'companytask':[('title',160,True),('to',80,False),('due',10,False)],
 'mytask':[('title',160,True),('due',10,True),('time',5,False)],
}

def clean(kind,d):
 require(isinstance(d,dict),'بيانات غير صالحة',422)
 out={k:txt(d.get(k) or '',n,req) for k,n,req in FIELDS[kind]}
 if out.get('link'):require(re.match(r'https?://[^\s]+$',out['link']),'الرابط يبدأ بـ https://',422)
 if out.get('due'):require(re.match(r'\d{4}-\d\d-\d\d$',out['due']),'التاريخ غير صحيح',422)
 if kind=='post':require(out['type'] in POST_TYPES,'نوع غير معروف',422)
 return out

def register(app,conn,who,founder,prefix,limit,has_work):
 def viewer(request,db):
  u=who(request,db)
  boss=bool(founder(request,u['id'],db))
  clubs=rows(db,'SELECT id,name,owner FROM clubs ORDER BY rowid')
  leads=[];mine=[]
  for c in clubs:
   x=Context(db,c['id'],u['id'])
   if boss or x.can('approve',c['id']) or x.can('add',c['id']):leads.append(c['id'])
   if u['id'] in x.active:mine.append(c['id'])
  # حساب ببريد شركة، والشركات مفتوحة، وما ارتبط بشركة بعد: نُبقي له طريقًا ثابتًا لطلب التسجيل
  from enterprise import flag,firms_of,FREE_MAIL
  mail=one(db,'SELECT email FROM users WHERE id=?',u['id'])['email'] or ''
  apply=bool(not boss and '@' in mail and mail.split('@')[1].lower() not in FREE_MAIL and flag(db) and not firms_of(db,u['id']))
  return dict(id=u['id'],name=u['name'],founder=boss,leads=leads,member=mine,companyApply=apply,company=bool(has_work(db,u['id']))),clubs

 def active_in(db,person,club):
  return bool(one(db,"SELECT user FROM members WHERE c=? AND user=? AND state='active'",club,person))

 def can_see(db,me,r,d):
  k=r['kind']
  if k=='news':return True
  if not me:return False
  mine=r['owner']==me['id']
  if k in ('post','comment'):return True
  if k in ('project','prefs','mytask'):return mine          # خاصة بصاحبتها حتى عن المنشئ
  if k=='skill':return mine or me['founder'] or any(active_in(db,r['owner'],c) for c in me['leads'])
  if k=='clubtask':return mine or d.get('to')==me['id'] or r['club'] in me['leads']
  if k=='submission':return mine or r['club'] in me['leads']
  if k=='companytask':return me['founder'] or me['company']
  return False

 def shape(db,me,r):
  d=json.loads(r['data'])
  name=one(db,'SELECT name FROM users WHERE id=?',r['owner'])
  out=dict(id=r['id'],kind=r['kind'],club=r['club'],by=name['name'] if name else '',mine=bool(me and r['owner']==me['id']),data=d,at=r['created'])
  if r['kind']=='post':
   out['likes']=one(db,'SELECT COUNT(*) n FROM plus_likes WHERE item=?',r['id'])['n']
   out['liked']=bool(me and one(db,'SELECT user FROM plus_likes WHERE item=? AND user=?',r['id'],me['id']))
  if r['kind']=='clubtask':
   to=one(db,'SELECT name FROM users WHERE id=?',d.get('to',''))
   out['toName']=to['name'] if to else ''
  return out

 def records(db,me):
  """برامج أنديتي، وتسجيلاتي ومهامي. قيادة النادي ترى سجلات ناديها فقط."""
  out=[];names={};day=today();u=me['id']
  for c in dict.fromkeys(me['member']+me['leads']):
   lead=c in me['leads']
   for a in rows(db,'SELECT id,title,day,start,place,state FROM activities WHERE c=?',c):
    state='cancelled' if a['state']=='cancelled' else 'completed' if a['day']<day else 'published'
    out.append(dict(kind='program',id=a['id'],club=c,state=state,data=dict(title=a['title'],date=a['day'],time=a['start'],location=a['place'])))
   for p in rows(db,"SELECT id,title,day FROM programs WHERE c=? AND day!=''",c):
    out.append(dict(kind='program',id=p['id'],club=c,state='completed' if p['day']<day else 'published',data=dict(title=p['title'],date=p['day'])))
   for t in rows(db,"SELECT id,title,target,state,body FROM records WHERE c=? AND kind='task' AND deleted=0",c):
    if lead or t['target']==u:
     out.append(dict(kind='task',id=t['id'],club=c,owner=t['target'],state=t['state'],data=dict(title=t['title'],date=json.loads(t['body']).get('due',''))))
   if lead:
    for m in rows(db,"SELECT DISTINCT user FROM members WHERE c=? AND state='active'",c):
     out.append(dict(kind='member',id=c+m['user'],club=c,owner=m['user'],state='active',data={}))
  for g in rows(db,'SELECT g.id,g.user,g.state,g.attended,g.activity,a.c FROM registrations g JOIN activities a ON a.id=g.activity'):
   if g['user']==u or g['c'] in me['leads']:
    out.append(dict(kind='registration',id=g['id'],club=g['c'],owner=g['user'],state='present' if g['attended'] else g['state'],data=dict(program=g['activity'])))
  for c in me['member']:
   if c not in me['leads']:out.append(dict(kind='member',id=c+u,club=c,owner=u,state='active',data={}))
  for r in out:
   o=r.get('owner')
   if o and o not in names:
    n=one(db,'SELECT name FROM users WHERE id=?',o);names[o]=n['name'] if n else ''
  return out,names

 @app.get(prefix+'/plus')
 def listing(request:Request,db=Depends(conn)):
  try:me,clubs=viewer(request,db)
  except HTTPException as e:
   if e.status_code!=401:raise
   me,clubs=None,[]
  items=[]
  for r in rows(db,'SELECT * FROM plus ORDER BY created DESC,rowid DESC LIMIT 1000'):
   if can_see(db,me,r,json.loads(r['data'])):items.append(shape(db,me,r))
  members={c:rows(db,"SELECT DISTINCT u.id,u.name FROM members m JOIN users u ON u.id=m.user WHERE m.c=? AND m.state='active'",c) for c in (me['leads'] if me else [])}
  recs,names=records(db,me) if me else ([],{})
  return dict(me=me,items=items,records=recs,names=names,clubs=[dict(id=c['id'],name=c['name']) for c in clubs],members=members)

 @app.post(prefix+'/plus')
 def change(request:Request,d:dict,db=Depends(conn)):
  me,clubs=viewer(request,db);u=me['id']
  limit(db,'plus'+u,120)
  db.execute('BEGIN IMMEDIATE')
  op=txt(d.get('op'),20)
  if op=='add':
   kind=txt(d.get('kind'),20);require(kind in KINDS,'نوع غير معروف',422)
   club=txt(d.get('club') or '',40,False)
   if club:require(any(c['id']==club for c in clubs),'النادي غير موجود',404)
   if kind=='prefs':
    raw=d.get('data');require(isinstance(raw,dict) and len(js(raw))<=4000,'بيانات غير صالحة',422)
    db.execute("DELETE FROM plus WHERE kind='prefs' AND owner=? AND club=?",(u,club))
    data=raw
   else:data=clean(kind,d.get('data'))
   if kind=='news':require(me['founder'],'نشر جديد نَسْج للمنشئ فقط')
   if kind=='post' and data['type']=='إعلان':
    require(me['founder'] or (club in me['leads'] if club else bool(me['leads'])),'الإعلان لقادة الأندية والمنشئ')
   if kind=='comment':
    require(one(db,"SELECT id FROM plus WHERE id=? AND kind='post'",data['parent']),'المنشور غير موجود',404)
   if kind=='clubtask':
    require(club in me['leads'],'إعطاء المهام لقيادة النادي فقط')
    require(active_in(db,data['to'],club),'يلزم اختيار عضو من هذا النادي',422)
    data['done']=False
   if kind=='submission':
    require(club and (club in me['leads'] or club in me['member']),'التسليم لأعضاء النادي')
    data['state']='بانتظار الجودة'
   if kind=='skill':data['state']='بانتظار الاعتماد'
   if kind=='mytask':data['done']=False;club=''
   if kind=='companytask':
    require(me['founder'] or me['company'],'مهام الشركة لموظفيها فقط');data['done']=False
   i=uid();db.execute('INSERT INTO plus VALUES(?,?,?,?,?,?,?)',(i,kind,club,u,js(data),now(),now()))
   return dict(id=i)
  i=txt(d.get('id'),40)
  r=one(db,'SELECT * FROM plus WHERE id=?',i)
  require(r,'غير موجود',404)
  data=json.loads(r['data'])
  require(can_see(db,me,r,data),'غير موجود',404)
  mine=r['owner']==u;lead=r['club'] in me['leads']
  if op=='like':
   require(r['kind']=='post','لا ينطبق',422)
   if not db.execute('DELETE FROM plus_likes WHERE item=? AND user=?',(i,u)).rowcount:db.execute('INSERT INTO plus_likes VALUES(?,?)',(i,u))
   return dict(ok=True)
  if op=='remove':
   allowed={'news':me['founder'],'post':mine or me['founder'],'comment':mine or me['founder'],'skill':mine,'project':mine,'mytask':mine,'clubtask':lead,'submission':mine or lead,'companytask':mine or me['founder'],'prefs':mine}[r['kind']]
   require(allowed)
   if r['kind']=='post':db.execute("DELETE FROM plus WHERE kind='comment' AND json_extract(data,'$.parent')=?",(i,))
   db.execute('DELETE FROM plus WHERE id=?',(i,))
   return dict(ok=True)
  require(op=='update','عملية غير معروفة',422)
  patch=d.get('data');require(isinstance(patch,dict),'بيانات غير صالحة',422)
  if r['kind']=='clubtask':
   require(lead or data.get('to')==u);data['done']=bool(patch.get('done'))
  elif r['kind']=='mytask':
   require(mine);data['done']=bool(patch.get('done'))
  elif r['kind']=='companytask':
   require(me['founder'] or me['company']);data['done']=bool(patch.get('done'))
  elif r['kind']=='submission':
   require(lead,'الاستلام لقيادة النادي');data['state']='استلمته الجودة'
  elif r['kind']=='skill':
   require(not mine and (me['founder'] or any(active_in(db,r['owner'],c) for c in me['leads'])),'الاعتماد لقيادة نادي العضو')
   state=txt(patch.get('state'),30);require(state in ('موثّقة','تحتاج تعديل'),'حالة غير معروفة',422);data['state']=state
  else:require(False,'لا يمكن تعديل هذا العنصر')
  db.execute('UPDATE plus SET data=?,updated=? WHERE id=?',(js(data),now(),i))
  return dict(ok=True)

def seed_clubs(db,owner):
 """أول منشئ على قاعدة فارغة: تُنشأ الأندية الخمسة المعتمدة."""
 if os.getenv('NASJ_SEED_CLUBS','1')=='0' or one(db,'SELECT id FROM clubs'):return
 for key,c in json.loads((ROOT/'clubs.json').read_text()).items():
  db.execute('INSERT INTO clubs VALUES(?,?,?,?,1)',(key,c['name'],owner,js(dict(university='جامعة طيبة',term='١٤٤٨ هـ',description=c.get('vision','')))))
  db.execute('INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,?,?)',(key,owner,key,'إدارة نسج',today()))
  from core import bridge
  bridge(db,key)
