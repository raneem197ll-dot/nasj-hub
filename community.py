"""ملف النادي، الدعم الفني، الرعايات والشراكات، الإحصائية الشهرية، ومشاركة الإنجاز."""
import re,html
from zoneinfo import ZoneInfo
from fastapi import Request,Depends,Response
from fastapi.responses import HTMLResponse
import brand
from store import *
import access,activities as act_

KINDS=dict(complaint='شكوى',idea='اقتراح',bug='مشكلة تقنية')
STATES=dict(new='جديد',working='قيد المعالجة',done='تم الحل')
OFFERS=dict(sponsor='رعاية',venue='استضافة مكان',course='دورة مدعومة',volunteer='فرص تطوع',jobs='شواغر وظيفية',other='تعاون آخر')
PARTNER_STATES=dict(new='جديد',contacted='تم التواصل',accepted='مقبول',declined='غير مناسب')
EMAIL=r'[^ @]+@[^ @]+\.[^ @]+'

def founders(db):
 ids={v.strip() for v in (os.getenv('NASJ_FOUNDER_IDS','')+','+os.getenv('NASJ_FOUNDER_ID','')).split(',') if v.strip()}
 ids|={r['person'] for r in rows(db,'SELECT person FROM founder_invites WHERE person IS NOT NULL')}
 if TEST:ids.add('founder')
 return {i for i in ids if one(db,'SELECT id FROM users WHERE id=?',i)}
def owned(db,u):return [r['id'] for r in rows(db,'SELECT id FROM clubs WHERE owner=?',u)]

# ───── ملف النادي ─────
def profile(db,u,admin,c):
 club=one(db,'SELECT * FROM clubs WHERE id=?',c);require(club,'النادي غير موجود',404)
 x=Context(db,c,u);p=one(db,'SELECT goals,vision,structure,joining,email,phone FROM club_profiles WHERE c=?',c) or dict.fromkeys(['goals','vision','structure','joining','email','phone'],'')
 units=[v for k,v in access.directory(x).items() if x.nodes[k]['kind'] in ('branch','department','committee')]
 pref=act_.prefs(db,u);upcoming=[]
 for a in rows(db,"SELECT a.*,c.name club FROM activities a JOIN clubs c ON c.id=a.c WHERE a.c=? AND a.state='open' AND a.day>=? ORDER BY a.day LIMIT 6",c,today()):
  if act_.visible(db,a,u):upcoming.append(dict(id=a['id'],title=a['title'],day=a['day'],typeName=act_.TYPES[a['type']]))
 member=u in act_.members_of(db,c)
 asked=one(db,"SELECT id FROM records WHERE c=? AND target=? AND kind='application' AND state IN ('requested','waiting') AND deleted=0",c,u)
 info=json.loads(club['info'])
 official=next((v for k,v in brand.clubs().items() if k==c or v['name']==club['name']),None)
 return dict(official=official,c=c,name=club['name'],about=info.get('description',''),university=info.get('university',''),open=bool(club['open']),profile=p,units=units,
  leader=one(db,'SELECT name FROM users WHERE id=?',club['owner'])['name'],upcoming=upcoming,member=member,asked=bool(asked),canEdit=admin or club['owner']==u)

def save_profile(db,u,admin,c,d):
 club=one(db,'SELECT owner FROM clubs WHERE id=?',c);require(club and (admin or club['owner']==u),'تعديل ملف النادي لقائده',403)
 v={k:txt(d.get(k) or '',n,False) for k,n in [('goals',2000),('vision',600),('structure',1500),('joining',1000),('email',120),('phone',20)]}
 require(not v['email'] or re.fullmatch(EMAIL,v['email']),'بريد التواصل غير صحيح',422)
 require(not v['phone'] or re.fullmatch(r'\+?[0-9 ]{8,18}',v['phone']),'رقم التواصل غير صحيح',422)
 db.execute('INSERT OR REPLACE INTO club_profiles VALUES(?,?,?,?,?,?,?,?)',(c,v['goals'],v['vision'],v['structure'],v['joining'],v['email'],v['phone'],now()))
 log(db,c,u,'club.profile',c);return dict(ok=True)

# ───── الإحصائيات ─────
def month_(m):
 require(re.fullmatch(r'20\d\d-(0[1-9]|1[0-2])',m),'الشهر غير صحيح',422);return m
def stamp_month(ts):return dt.datetime.fromtimestamp(ts,ZoneInfo('Asia/Riyadh')).strftime('%Y-%m')
def compute(db,month,clubs=None):
 """clubs=None للمنصة كلها؛ وإلا لأندية المستخدم فقط."""
 keep=lambda c:clubs is None or c in clubs
 per=[]
 for c in rows(db,'SELECT id,name FROM clubs ORDER BY name'):
  if not keep(c['id']):continue
  a=rows(db,"SELECT id FROM activities WHERE c=? AND state='open' AND substr(day,1,7)=?",c['id'],month)
  r=rows(db,"SELECT r.state,r.attended FROM registrations r JOIN activities a ON a.id=r.activity WHERE a.c=? AND a.state='open' AND substr(a.day,1,7)=? AND r.state!='cancelled'",c['id'],month)
  acc=sum(x['state']=='accepted' for x in r);came=sum(bool(x['attended']) for x in r)
  if a or r:per.append(dict(c=c['id'],club=c['name'],activities=len(a),registrations=len(r),accepted=acc,attended=came,rate=round(came*100/acc) if acc else None))
 tickets=[t for t in rows(db,'SELECT * FROM support') if stamp_month(t['created'])==month and keep(t['c'])]
 closed=[t['closed']-t['created'] for t in tickets if t['closed']];rated=[t['rating'] for t in tickets if t['rating']]
 offers=[p for p in rows(db,'SELECT c,state,created FROM partners') if stamp_month(p['created'])==month and keep(p['c'])]
 return dict(month=month,clubs=per,
  support=dict(total=len(tickets),done=sum(t['state']=='done' for t in tickets),byKind={v:sum(t['kind']==k for t in tickets) for k,v in KINDS.items()},
   rating=round(sum(rated)/len(rated),1) if rated else None,hours=round(sum(closed)/len(closed)/3600,1) if closed else None),
  partners=dict(total=len(offers),accepted=sum(p['state']=='accepted' for p in offers)))
def previous():
 return (dt.date.fromisoformat(today()).replace(day=1)-dt.timedelta(days=1)).strftime('%Y-%m')
def monthly(db):
 """تثبّت إحصائية الشهر المنتهي مرة واحدة وتُشعر إدارة المنصة."""
 m=previous()
 if one(db,'SELECT month FROM monthly_stats WHERE month=?',m):return
 data=compute(db,m)
 if not (data['clubs'] or data['support']['total'] or data['partners']['total']):return
 db.execute('INSERT INTO monthly_stats VALUES(?,?,?)',(m,js(data),now()))
 for f in founders(db):act_.notify(db,f,'stats:'+m,'إحصائية '+m+' جاهزة','الأنشطة والدعم والشراكات.','?view=overview&tab=inbox&month='+m)

def inbox(db,u,admin,month):
 monthly(db);mine=owned(db,u)
 may=lambda r:admin or r['c'] in mine
 tickets=[dict(t,sender=t.pop('name')) for t in rows(db,'SELECT s.*,a.name,c.name club FROM support s JOIN users a ON a.id=s.user LEFT JOIN clubs c ON c.id=s.c ORDER BY s.created DESC LIMIT 300') if may(t)]
 offers=[p for p in rows(db,'SELECT p.*,c.name club FROM partners p LEFT JOIN clubs c ON c.id=p.c ORDER BY p.created DESC LIMIT 300') if may(p)]
 m=month_(month or today()[:7])
 saved=one(db,'SELECT data FROM monthly_stats WHERE month=?',m)
 stats=json.loads(saved['data']) if saved and admin else compute(db,m,None if admin else mine)
 return dict(manages=admin or bool(mine),admin=admin,tickets=tickets if admin or mine else [],partners=offers if admin or mine else [],stats=dict(stats,frozen=bool(saved and admin)) if admin or mine else None,
  states=STATES,kinds=KINDS,offers=OFFERS,partnerStates=PARTNER_STATES,today=today())

# ───── الدعم ─────
def support_view(db,u):
 return dict(mine=rows(db,'SELECT s.id,s.kind,s.message,s.rating,s.state,s.reply,s.created,c.name club FROM support s LEFT JOIN clubs c ON c.id=s.c WHERE s.user=? ORDER BY s.created DESC',u),
  clubs=rows(db,'SELECT id,name FROM clubs ORDER BY name'),kinds=KINDS,states=STATES)
def support_act(db,u,admin,d):
 if d.get('action')=='send':
  kind=d.get('kind');require(kind in KINDS,'اختر نوع الرسالة',422)
  c=txt(d.get('club') or '',60,False);require(not c or one(db,'SELECT id FROM clubs WHERE id=?',c),'النادي غير موجود',404)
  rating=act_.num_(d.get('rating'),0,5,'التقييم من ١ إلى ٥')
  require(one(db,'SELECT count(*) n FROM support WHERE user=? AND created>?',u,now()-600)['n']<5,'أرسلت عدة رسائل. انتظر قليلًا',429)
  i=uid();db.execute('INSERT INTO support(id,user,c,kind,message,rating,state,created) VALUES(?,?,?,?,?,?,?,?)',(i,u,c,kind,txt(d.get('message'),2000),rating,'new',now()))
  to=founders(db)|({one(db,'SELECT owner FROM clubs WHERE id=?',c)['owner']} if c else set())
  for p in to-{u}:act_.notify(db,p,'ticket:'+i,'رسالة دعم جديدة: '+KINDS[kind],'','?view=overview&tab=inbox')
  return dict(id=i)
 t=one(db,'SELECT * FROM support WHERE id=?',txt(d.get('id')));require(t,'الرسالة غير موجودة',404)
 require((admin or (t['c'] and t['c'] in owned(db,u))) and t['user']!=u,'معالجة الرسالة للمسؤول عنها',403)
 state=d.get('state');require(state in STATES,'حالة غير معروفة',422)
 reply=txt(d.get('reply') or t['reply'],2000,False)
 db.execute('UPDATE support SET state=?,reply=?,closed=? WHERE id=?',(state,reply,now() if state=='done' else 0,t['id']))
 act_.notify(db,t['user'],'reply:'+t['id']+':'+digest(state+reply)[:8],'تحديث على رسالتك: '+STATES[state],reply[:140],'?view=overview&tab=support')
 return dict(ok=True)

# ───── الرعايات والشراكات ─────
def partner_new(db,d):
 if d.get('website'):return dict(ok=True)  # فخ للبرامج الآلية
 kind=d.get('kind');require(kind in OFFERS,'اختر نوع التعاون',422)
 email=txt(d.get('email'),120).lower();require(re.fullmatch(EMAIL,email),'البريد غير صحيح',422)
 phone=txt(d.get('phone') or '',20,False);require(not phone or re.fullmatch(r'\+?[0-9 ]{8,18}',phone),'رقم الجوال غير صحيح',422)
 c=txt(d.get('club') or '',60,False);require(not c or one(db,'SELECT id FROM clubs WHERE id=?',c),'النادي غير موجود',404)
 i=uid()
 db.execute('INSERT INTO partners VALUES(?,?,?,?,?,?,?,?,?,?,?)',(i,c,txt(d.get('org'),120),txt(d.get('person'),100),email,phone,kind,txt(d.get('amount') or '',60,False),txt(d.get('message'),2000),'new',now()))
 to=founders(db)|({one(db,'SELECT owner FROM clubs WHERE id=?',c)['owner']} if c else set())
 for p in to:act_.notify(db,p,'partner:'+i,'طلب تعاون جديد','','?view=overview&tab=inbox')
 return dict(ok=True)
def partner_state(db,u,admin,d):
 p=one(db,'SELECT * FROM partners WHERE id=?',txt(d.get('id')));require(p,'الطلب غير موجود',404)
 require(admin or (p['c'] and p['c'] in owned(db,u)),'هذا الطلب ليس لناديك',403)
 state=d.get('state');require(state in PARTNER_STATES,'حالة غير معروفة',422)
 db.execute('UPDATE partners SET state=? WHERE id=?',(state,p['id']));return dict(ok=True)

# ───── مشاركة الإنجاز (الموثّق فقط) ─────
def verified(db,u,kind,ref):
 """يعيد وصف الإنجاز إن كان لصاحبه وما زال موثّقًا، وإلا None."""
 if kind=='task':
  r=one(db,"SELECT r.title,r.body,c.name club FROM records r JOIN clubs c ON c.id=r.c WHERE r.id=? AND r.target=? AND r.kind='task' AND r.state='approved' AND r.deleted=0",ref,u)
  if r:b=json.loads(r['body']);return dict(label='عمل معتمد',title=r['title'],club=r['club'],day=b.get('approvedAt',''),skill=b.get('skill',''))
 elif kind=='activity':
  r=one(db,'SELECT a.title,a.day,a.type,c.name club FROM registrations r JOIN activities a ON a.id=r.activity JOIN clubs c ON c.id=a.c WHERE r.id=? AND r.user=? AND r.attended>0',ref,u)
  if r:return dict(label='حضور موثّق · '+act_.TYPES[r['type']],title=r['title'],club=r['club'],day=r['day'],skill='')
 elif kind=='certificate':
  r=one(db,'SELECT b.title,b.stamp,pc.caption,c.name club FROM personal_certs pc JOIN releases b ON b.id=pc.batch JOIN clubs c ON c.id=b.c WHERE pc.id=? AND pc.person=?',ref,u)
  if r:return dict(label='شهادة',title=r['title'],club=r['club'],day=dt.date.fromtimestamp(r['stamp']).isoformat(),skill=r['caption'] or '')
 elif kind=='role':
  club=one(db,'SELECT id,name,owner FROM clubs WHERE id=?',ref)
  if club:
   x=Context(db,ref,u)
   if x.owner==u:return dict(label='تكليف قيادي',title='قيادة '+club['name'],club=club['name'],day=today(),skill='')
   g=next((g for g in x.valid.values() if g['user']==u),None)
   if g:return dict(label='تكليف قيادي',title=g['name'].split(' · ')[0],club=club['name'],day=today(),skill='')
 return None
def share_act(db,u,base,d):
 kind=d.get('kind');ref=txt(d.get('ref'),60)
 if d.get('action')=='revoke':
  db.execute('UPDATE shares SET revoked=1 WHERE user=? AND kind=? AND ref=?',(u,kind,ref));return dict(ok=True)
 require(d.get('action')=='create' and verified(db,u,kind,ref),'يمكن مشاركة الإنجازات الموثقة فقط',403)
 db.execute('INSERT OR IGNORE INTO shares(token,user,kind,ref,created) VALUES(?,?,?,?,?)',(secrets.token_urlsafe(16),u,kind,ref,now()))
 db.execute('UPDATE shares SET revoked=0 WHERE user=? AND kind=? AND ref=?',(u,kind,ref))
 return dict(url=base+'/s/'+one(db,'SELECT token FROM shares WHERE user=? AND kind=? AND ref=?',u,kind,ref)['token'])

def public_page(db,token):
 s=one(db,'SELECT * FROM shares WHERE token=? AND revoked=0',token)
 v=s and verified(db,s['user'],s['kind'],s['ref'])
 if not v:return HTMLResponse('<!doctype html><meta charset="utf-8"><title>غير متاح</title><p dir="rtl">هذا الرابط غير متاح.</p>',404)
 e=html.escape;name=e(one(db,'SELECT name FROM users WHERE id=?',s['user'])['name'])
 return HTMLResponse(f'''<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>{name} · {e(v['title'])} · نَسْج</title><meta property="og:title" content="{name} · {e(v['title'])}"><meta property="og:description" content="{e(v['label'])} في {e(v['club'])}، موثّق في نَسْج">
<link rel="stylesheet" href="/public-pages.css"></head><body><main class="card"><p class="eyebrow">نَسْج · {e(v['label'])}</p><h1>{e(v['title'])}</h1><p class="name">{name}</p>
<dl><dt>النادي</dt><dd>{e(v['club'])}</dd><dt>التاريخ</dt><dd>{e(v['day'])}</dd>{'<dt>المهارة</dt><dd>'+e(v['skill'])+'</dd>' if v['skill'] else ''}</dl>
<p class="ok">✓ تحقق حي: هذا السجل موثّق في نَسْج الآن.</p></main></body></html>''')

def register(app,conn,who,founder,base,prefix,limit):
 def me(request,db):
  u=who(request,db)['id'];return u,founder(request,u,db)
 @app.get(prefix+'/club/{c}')
 def club_get(c:str,request:Request,db=Depends(conn)):
  u,admin=me(request,db);return profile(db,u,admin,c)
 @app.post(prefix+'/club/{c}')
 def club_post(c:str,request:Request,d:dict,db=Depends(conn)):
  u,admin=me(request,db);return save_profile(db,u,admin,c,d)
 @app.get(prefix+'/support')
 def support_get(request:Request,db=Depends(conn)):
  return support_view(db,me(request,db)[0])
 @app.post(prefix+'/support')
 def support_post(request:Request,d:dict,db=Depends(conn)):
  db.execute('BEGIN IMMEDIATE');u,admin=me(request,db);return support_act(db,u,admin,d)
 @app.get(prefix+'/inbox')
 def inbox_get(request:Request,month:str='',db=Depends(conn)):
  u,admin=me(request,db);db.execute('BEGIN IMMEDIATE');return inbox(db,u,admin,month)
 @app.post(prefix+'/inbox')
 def inbox_post(request:Request,d:dict,db=Depends(conn)):
  db.execute('BEGIN IMMEDIATE');u,admin=me(request,db);return partner_state(db,u,admin,d)
 @app.get('/api/partners')
 def partners_options(db=Depends(conn)):
  return dict(clubs=rows(db,'SELECT id,name FROM clubs ORDER BY name'),offers=OFFERS)
 @app.post('/api/partners')
 def partners_post(request:Request,d:dict,db=Depends(conn)):
  limit(db,'partner'+request.client.host,5);db.execute('BEGIN IMMEDIATE');return partner_new(db,d)
 @app.post(prefix+'/share')
 def share_post(request:Request,d:dict,db=Depends(conn)):
  db.execute('BEGIN IMMEDIATE');u=me(request,db)[0];return share_act(db,u,base,d)
 @app.get('/s/{token}')
 def shared(token:str,db=Depends(conn)):
  return public_page(db,token)
