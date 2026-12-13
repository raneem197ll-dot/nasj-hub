"""«أنا» — كل ما يخص الحساب الواحد عبر الأندية: ملخص اللوحة، التصدير، ومسارات القيادة.
لا يُقبل أي معرّف مستخدم من العميل: كل استعلام مقيّد بصاحب الجلسة."""
from zoneinfo import ZoneInfo
from fastapi import Request,Depends
from fastapi.responses import JSONResponse
from store import *
import access

RIYADH=ZoneInfo('Asia/Riyadh')
def today_():return dt.datetime.now(RIYADH).date().isoformat()
def day_of(ts):return dt.datetime.fromtimestamp(ts,RIYADH).date().isoformat() if ts else ''
def end_of(day):
 """نهاية يوم التكليف بتوقيت الرياض؛ فارغ يعني بلا تاريخ نهاية."""
 if not day:return 0
 try:d=dt.date.fromisoformat(day)
 except ValueError:raise HTTPException(422,'تاريخ النهاية غير صحيح')
 require(day>=today_(),'تاريخ النهاية في الماضي',422)
 return int(dt.datetime.combine(d,dt.time(23,59,59),RIYADH).timestamp())

def summary(db,u,name,admin):
 today=today_();roles=access.overview(db,u,admin)
 tasks=[]
 for r in rows(db,"SELECT r.id,r.c,c.name club,r.scope,r.title,r.state,r.body FROM records r JOIN clubs c ON c.id=r.c WHERE r.target=? AND r.kind='task' AND r.deleted=0",u):
  b=json.loads(r.pop('body'));done=r['state']=='approved'
  tasks.append(dict(r,due=b.get('due',''),skill=b.get('skill',''),earned=b.get('earned',0) if done else 0,approved=b.get('approvedAt','') if done else ''))
 attendance=[dict(c=r['c'],day=json.loads(r['body']).get('due','')) for r in rows(db,"SELECT r.c,r.body FROM records r WHERE r.kind='meeting' AND r.deleted=0 AND EXISTS(SELECT 1 FROM json_each(r.body,'$.attendance') WHERE value=?)",u)]
 # أنديتي: أي علاقة حالية (قيادة، تكليف ساري، أو عضوية نشطة). انتهاء علاقة لا يلمس غيرها.
 members=rows(db,"SELECT m.c,c.name club,m.position,m.unit,m.since FROM members m JOIN clubs c ON c.id=m.c WHERE m.user=? AND m.state='active' AND (m.until='' OR m.until>=?)",u,today)
 ids={m['c'] for m in members}|{r['id'] for r in roles['live']}
 clubs=[];meetings=[];waiting=[]
 for c in ids:
  x=Context(db,c,u);units=access.directory(x);label=x.club['name']
  where=lambda s:units.get(s,'على مستوى النادي' if s==c else '')
  mine=[]
  if x.owner==u:mine.append(dict(title='قيادة النادي',unit='على مستوى النادي',scope=c,until=''))
  for g in x.valid.values():
   if g['user']==u:mine.append(dict(title=g['name'].split(' · ')[0],unit=where(g['scope']),scope=g['scope'],until=day_of(g['expires'])))
  held=[m for m in members if m['c']==c]
  clubs.append(dict(c=c,club=label,roles=mine,leading=bool(mine),
   positions=[dict(title=m['position'],unit=where(m['unit']),scope=m['unit']) for m in held if m['position'] not in ('قيادة النادي',)]))
  for r in rows(db,"SELECT * FROM records WHERE c=? AND kind='meeting' AND deleted=0",c):
   b=json.loads(r['body'])
   if b.get('due','')>=today and x.ownunit(r['scope']):
    meetings.append(dict(id=r['id'],c=c,club=label,title=r['title'],due=b['due'],start=b.get('start',''),scope=r['scope']))
 for r in roles['pending']:
  x=Context(db,r['c'],u);waiting.append(dict(r,unit=access.directory(x).get(r['scope'],'على مستوى النادي')))
 # سجل التكليفات المنتهية أو المسحوبة يبقى للطالب.
 ended=[dict(club=g['club'],title=g['name'].split(' · ')[0],until=day_of(g['expires']),revoked=bool(g['revoked'])) for g in
  rows(db,'SELECT g.*,r.name,c.name club FROM grants g JOIN roles r ON r.id=g.role JOIN clubs c ON c.id=g.c WHERE g.user=? AND (g.revoked=1 OR (g.expires>0 AND g.expires<=?))',u,now())]
 return dict(name=name,today=today,admin=admin,tasks=tasks,attendance=attendance,clubs=clubs,meetings=meetings,waiting=waiting,
  inbox=[dict(id=r['id'],c=r['c'],club=r['club'],name=r['name'],kind=r['kind'],unit=r['label']) for r in roles['inbox']],
  points=dict(manual=one(db,'SELECT coalesce(sum(delta),0) n FROM points WHERE person=?',u)['n'],tasks=sum(t['earned'] or 0 for t in tasks)),
  requests=roles['mine'],ended=ended,
  certificates=rows(db,'SELECT pc.id,pc.caption,b.title,b.stamp,c.name club,b.c FROM personal_certs pc JOIN releases b ON b.id=pc.batch JOIN clubs c ON c.id=b.c WHERE pc.person=? ORDER BY b.stamp DESC',u),
  documents=rows(db,"SELECT r.id,r.title,r.c,c.name club FROM records r JOIN clubs c ON r.c=c.id WHERE r.target=? AND r.state='issued' AND r.deleted=0",u))

# ───── مسارات القيادة: (1) فرصة شاغرة (2) إثبات منصب قائم (access.py) (3) دعوة مباشرة ─────
def can_manage(db,u,admin,c):
 x=Context(db,c,u);require(admin or x.owner==u,'إدارة القيادات لقائد النادي',403);return x
def seats_taken(db,o):
 return one(db,"SELECT count(*) n FROM leadership WHERE c=? AND kind=? AND scope=? AND state='approve' AND reference LIKE ?",o['c'],o['kind'],o['scope'],'فرصة '+o['id']+'%')['n']
def paths(db,u,admin):
 today=today_();out=dict(openings=[],invitations=[],manage=[])
 for o in rows(db,'SELECT o.*,c.name club FROM openings o JOIN clubs c ON c.id=o.c WHERE o.closed=0 AND o.deadline>=? ORDER BY o.deadline',today):
  if seats_taken(db,o)>=o['seats']:continue
  x=Context(db,o['c'],u)
  out['openings'].append(dict(id=o['id'],c=o['c'],club=o['club'],title=o['title'],details=o['details'],deadline=o['deadline'],seats=o['seats'],term_end=o['term_end'],
   unit=access.directory(x).get(o['scope'],'على مستوى النادي'),mine=x.owner==u,
   applied=bool(one(db,"SELECT id FROM leadership WHERE c=? AND user=? AND kind=? AND scope=? AND state='pending'",o['c'],u,o['kind'],o['scope']))))
 for r in rows(db,"SELECT l.id,l.c,l.kind,l.label,l.reference,l.created,c.name club,a.name inviter FROM leadership l JOIN clubs c ON c.id=l.c JOIN users a ON a.id=l.decider WHERE l.user=? AND l.state='invited'",u):
  info=json.loads(r.pop('reference'));out['invitations'].append(dict(r,title=info['title'],until=info['until']))
 for c in rows(db,'SELECT id,name,owner FROM clubs ORDER BY name'):
  if not (admin or c['owner']==u):continue
  x=Context(db,c['id'],u)
  out['manage'].append(dict(c=c['id'],club=c['name'],units=[dict(id=c['id'],name='على مستوى النادي'),*[dict(id=k,name=v) for k,v in access.directory(x).items() if x.nodes[k]['kind']!='task']],
   openings=rows(db,'SELECT id,title,deadline,seats FROM openings WHERE c=? AND closed=0',c['id']),
   invited=rows(db,"SELECT l.id,a.name,l.label FROM leadership l JOIN users a ON a.id=l.user WHERE l.c=? AND l.state='invited'",c['id'])))
 return out

def scope_of(x,d):
 kind=txt(d.get('kind'));s=txt(d.get('scope'));units=access.directory(x)
 require(kind in ('deputy','leader') and (s in units or (kind=='deputy' and s==x.c)),'اختر نطاقًا يناسب المنصب',422)
 return kind,s,units.get(s,'')

def act(db,u,admin,d):
 a=d.get('action')
 if a=='open':
  c=txt(d.get('club'));x=can_manage(db,u,admin,c);kind,s,_=scope_of(x,d)
  deadline=txt(d.get('deadline'));end_of(deadline);term=txt(d.get('until',''),10,False);end_of(term)
  seats=str(d.get('seats','1'));require(seats.isdigit() and 1<=int(seats)<=50,'عدد المقاعد من ١ إلى ٥٠',422)
  i=uid();db.execute('INSERT INTO openings VALUES(?,?,?,?,?,?,?,?,?,?,0,?)',(i,c,kind,s,txt(d.get('title'),80),txt(d.get('details'),2000),deadline,int(seats),term,u,now()))
  log(db,c,u,'leadership.open',i);return dict(id=i)
 if a=='close':
  o=one(db,'SELECT * FROM openings WHERE id=?',txt(d.get('id')));require(o,'الفرصة غير متاحة',404);can_manage(db,u,admin,o['c'])
  db.execute('UPDATE openings SET closed=1 WHERE id=?',(o['id'],));log(db,o['c'],u,'leadership.close',o['id']);return dict(id=o['id'])
 if a=='apply':
  o=one(db,'SELECT * FROM openings WHERE id=? AND closed=0 AND deadline>=?',txt(d.get('id')),today_())
  require(o and seats_taken(db,o)<o['seats'],'انتهى التقديم على هذه الفرصة',409)
  return access.decide(db,u,admin,dict(action='apply',club=o['c'],kind=o['kind'],scope=o['scope'],reference='فرصة '+o['id']+' · '+o['title']+' · '+txt(d.get('note',''),300,False)))
 if a=='invite':
  c=txt(d.get('club'));x=can_manage(db,u,admin,c);kind,s,label=scope_of(x,d)
  ps=d.get('rights') or ['view'];require(isinstance(ps,list) and all(isinstance(p,str) for p in ps),'صلاحيات غير صالحة',422)
  until=txt(d.get('until',''),10,False);x.authorize_grant(s,ps,end_of(until))
  email=txt(d.get('email')).lower();v=one(db,'SELECT id FROM users WHERE email=? AND password IS NOT NULL',email)
  require(not v or v['id'] not in (u,x.owner),'لا يمكنك دعوة نفسك أو قائد النادي',403)
  # لا نكشف إن كان البريد مسجلًا: الرد واحد في الحالتين.
  if v and not one(db,"SELECT id FROM leadership WHERE c=? AND user=? AND kind=? AND scope=? AND state IN ('pending','invited')",c,v['id'],kind,s):
   i=uid();info=js(dict(title=txt(d.get('title'),80),rights=ps,until=until))
   db.execute("INSERT INTO leadership(id,c,user,kind,scope,label,reference,previous,state,created,decider) VALUES(?,?,?,?,?,?,?,?,'invited',?,?)",(i,c,v['id'],kind,s,label,info,x.owner,now(),u))
   log(db,c,u,'leadership.invite',i)
  return dict(sent=True)
 r=one(db,"SELECT * FROM leadership WHERE id=? AND state='invited'",txt(d.get('id')));require(r,'الدعوة غير متاحة',409)
 c=r['c']
 if a=='withdraw':
  can_manage(db,u,admin,c);state='cancel';g=None
 else:
  require(a in ('accept','decline') and r['user']==u,'الدعوة ليست لك',403);g=None;state='declined'
  if a=='accept':
   inviter=r['decider'];x=Context(db,c,inviter);info=json.loads(r['reference']);s=r['scope']
   require(x.owner==r['previous'] and (inviter==x.owner or is_creator(inviter,db)),'تغيّر قائد النادي. اطلب دعوة جديدة',409)
   require(s==c or access.directory(x).get(s)==r['label'],'تغيّر النطاق. اطلب دعوة جديدة',409)
   exp=end_of(info['until'])
   db.execute("INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,'عضو',?) ON CONFLICT(c,user,unit) DO UPDATE SET state='active',until=''",(c,u,s,today()))
   role=uid();g=uid()
   db.execute('INSERT INTO roles VALUES(?,?,?,?)',(role,c,info['title']+' · '+role[:6],js(info['rights'])))
   db.execute('INSERT INTO grants VALUES(?,?,?,?,?,?,?,0)',(g,c,u,s,role,inviter,exp))
   db.execute('INSERT INTO teams VALUES(?,?)',(g,r['kind']));state='approve'
 db.execute('UPDATE leadership SET state=?,decided=?,delegation=? WHERE id=?',(state,now(),g,r['id']))
 log(db,c,u,'leadership.'+state,r['id']);return dict(id=r['id'])

def register(app,conn,who,founder,prefix):
 @app.get(prefix+'/me/summary')
 def my_summary(request:Request,db=Depends(conn)):
  me=who(request,db);return summary(db,me['id'],me['name'],founder(request,me['id'],db))
 @app.get(prefix+'/me/export')
 def my_export(request:Request,db=Depends(conn)):
  me=who(request,db);u=me['id'];data=summary(db,u,me['name'],False)
  for k in ('waiting','inbox','admin'):data.pop(k)  # بيانات غيرك ليست جزءًا من نسختك
  data['account']=one(db,'SELECT name,email,student FROM users WHERE id=?',u)
  return JSONResponse(data,headers={'Content-Disposition':'attachment; filename="nasj-my-data.json"'})
 @app.get(prefix+'/paths')
 def get_paths(request:Request,db=Depends(conn)):
  u=who(request,db)['id'];return paths(db,u,founder(request,u,db))
 @app.post(prefix+'/paths')
 def post_paths(request:Request,d:dict,db=Depends(conn)):
  db.execute('BEGIN IMMEDIATE');u=who(request,db)['id'];return act(db,u,founder(request,u,db),d)
