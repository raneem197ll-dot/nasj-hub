import company as firms_api
from operations import *
from fastapi.responses import RedirectResponse, FileResponse
from documents import *
from fastapi import FastAPI,Request,Response,Depends,UploadFile,Form
from fastapi.responses import HTMLResponse,JSONResponse
from fastapi.staticfiles import StaticFiles
import re,csv
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
base=os.getenv('NASJ_URL','http://127.0.0.1:8765').rstrip('/')
P='/api/nasj'
def conn():
 db=connect()
 try:
  yield db
  db.commit()
 except:
  db.rollback();raise
 finally:db.close()
@app.middleware('http')
async def protect(req:Request,call_next):
 if TEST and (not Path(DB).name.startswith('demo') or (os.getenv('NASJ_LOOPBACK_CONTAINER')!='1' and req.client.host not in ['127.0.0.1','::1','testclient']) or req.url.hostname not in ['localhost','127.0.0.1','testserver']):
  return Response(status_code=403)
 if req.method!='GET' and (req.headers.get('x-nasj')!='1' or req.headers.get('origin',base)!=base):return Response(status_code=403)
 if req.method=='POST' and not (req.headers.get('content-length','').isdigit() and int(req.headers['content-length'])<9000000):return Response(status_code=413)
 res=await call_next(req)
 res.headers.update({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'SAMEORIGIN','Referrer-Policy':'no-referrer'})
 return res
@app.exception_handler(sqlite3.IntegrityError)
async def conflict(req,e):return JSONResponse({'detail':'سجل مكرر أو مرجع غير صالح'},409)
def who(req,db):
 u=one(db,'SELECT u.id,u.name FROM users u JOIN sessions s ON s.user=u.id WHERE s.id=? AND s.expires>?',digest(req.cookies.get('hub','')),now())
 require(u,'سجّلي الدخول إلى مساحة النادي',401)
 require(req.headers.get('x-account',u['id'])==u['id'],'تغيّر الحساب. أعيدي فتح اللوحة',409)
 db.creator=u['id'] if founder(req,u['id'],db) else None
 return u
REVIEW=os.getenv('NASJ_REVIEW_KEY') or secrets.token_urlsafe(32)
def preview(req):return TEST and secrets.compare_digest(req.cookies.get('review',''),digest(REVIEW))
@app.get('/review')
def unlock(key:str):
 require(TEST and secrets.compare_digest(key,REVIEW),'غير متاح',404)
 r=RedirectResponse('/?ops=industry');r.set_cookie('review',digest(REVIEW),httponly=True,samesite='strict');r.delete_cookie('hub');return r
@app.get('/original')
def original(request:Request):
 require(preview(request),'غير متاح',404)
 return FileResponse(ROOT/'legacy.html')
def has_work(db,u):return bool(one(db,'SELECT user FROM firms WHERE user=? UNION SELECT user FROM work_access WHERE user=?',u,u))
@app.get(P+'/session')
def session(request:Request,db=Depends(conn)):
 try:u=who(request,db)
 except HTTPException:u=None
 from enterprise import flag
 return dict(user=u,companies=flag(db),work=bool(u and has_work(db,u['id'])),demo=rows(db,"SELECT id,name FROM users WHERE password IS NULL AND id NOT LIKE 'sbx-%'") if preview(request) else [])
@app.get(P+'/devices')
@app.post(P+'/devices')
def devices(request:Request,db=Depends(conn)):
 u=who(request,db)['id']
 token=digest(request.cookies.get('hub',''))
 if request.method=='POST':
  db.execute('DELETE FROM sessions WHERE user=? AND id<>?',(u,token))
 return dict(others=one(db,'SELECT COUNT(*) n FROM sessions WHERE user=? AND id<>? AND expires>?',u,token,now())['n'],expires=one(db,'SELECT expires FROM sessions WHERE id=?',token)['expires'])
def start_session(request,response,db,person,demo=False):
 require(not one(db,'SELECT person FROM account_hold WHERE person=?',person),'الحساب موقوف. راجع إدارة نسج',403)
 token=secrets.token_urlsafe(32)
 db.execute('DELETE FROM sessions WHERE id=? OR expires<=?',(digest(request.cookies.get('hub','')),now()))
 db.execute('INSERT INTO sessions VALUES(?,?,?)',(digest(token),person,now()+28800))
 if not demo:response.delete_cookie('review')
 response.set_cookie('hub',token,httponly=True,samesite='strict',secure=base.startswith('https:'))
 return {'ok':True}

@app.post(P+'/login')
def login(request:Request,response:Response,d:dict,db=Depends(conn)):
 if d.get('logout'):
  db.execute('DELETE FROM sessions WHERE id=?',(digest(request.cookies.get('hub','')),))
  return response.delete_cookie('hub')
 if d.get('demo'):
  require(preview(request));u=one(db,'SELECT id FROM users WHERE id=? AND password IS NULL',txt(d['demo']))
  require(u);return start_session(request,response,db,u['id'],True)
 email=txt(d.get('email')).lower()
 ip=digest(js([request.client.host,email]))
 db.execute('DELETE FROM attempts WHERE ts<?',(now()-600,))
 require(one(db,'SELECT count(*) n FROM attempts WHERE ip=?',ip)['n']<8,'محاولات كثيرة. انتظري عشر دقائق',429)
 db.execute('INSERT INTO attempts VALUES(?,?)',(ip,now()));db.commit()
 u=one(db,'SELECT id,password FROM users WHERE email=?',email)
 try:ph.verify(u['password'],txt(d.get('password'),250))
 except Exception:u=None
 require(u,'راجعي البريد وكلمة المرور',401)
 db.execute('DELETE FROM attempts WHERE ip=?',(ip,))
 require(one(db,'SELECT id FROM users WHERE id=? AND password=?',u['id'],u['password']),'تغيّرت بيانات الحساب، أعيدي تسجيل الدخول',401)
 return start_session(request,response,db,u['id'])
def strong(pw):
 require(len(pw)>=10 and re.search('[a-z]',pw) and re.search('[A-Z]',pw) and re.search('[0-9]',pw) and re.search(r'[^A-Za-z0-9\s\u0600-\u06FF]',pw),'كلمة المرور: ١٠ خانات على الأقل، فيها حرف كبير وصغير ورقم ورمز',422)
def signup_rules(d,email,pw,company=False):
 words=re.sub(r'[\u064B-\u065F\u0670\u0640]','',txt(d.get('name'))).split()
 require(len(words)>=3 and all(re.fullmatch(r'[^\W\d_]{2,}',w) for w in words),'يلزم الاسم الثلاثي بحروف فقط',422)
 if company:
  from enterprise import FREE_MAIL
  require(re.fullmatch(r'[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+',email) and email.split('@')[1] not in FREE_MAIL,'سجلوا ببريد الشركة، لا ببريد شخصي',422)
 else:require(re.fullmatch(r'[a-z0-9._%+-]+@gmail\.com',email),'البريد لازم ينتهي بـ @gmail.com',422)
 strong(pw)
 require(d.get('confirm')==d.get('password'),'تأكيد كلمة المرور غير مطابق',422)
def limit(db,key,most):
 # يُحفظ العدّاد قبل التحقق حتى لا يمحوه فشل الطلب.
 k=digest(key);db.execute('DELETE FROM attempts WHERE ts<?',(now()-600,))
 require(one(db,'SELECT count(*) n FROM attempts WHERE ip=?',k)['n']<most,'محاولات كثيرة. انتظر عشر دقائق',429)
 db.execute('INSERT INTO attempts VALUES(?,?)',(k,now()));db.commit()
def rec(x,i):
 r=one(x.db,'SELECT * FROM records WHERE c=? AND id=?',x.c,i)
 require(r and x.read(r));return r
def visible(x):
 return [r for r in rows(x.db,'SELECT * FROM records WHERE c=? ORDER BY updated DESC,rowid DESC',x.c) if x.read(r)]
@app.get(P+'/state')
def state(request:Request,club:str,db=Depends(conn)):
 u=who(request,db)['id'];x=Context(db,club,u)
 rr=visible(x)
 access={s:[p for p in rights if x.can(p,s)] for s in [club,*x.nodes]}
 members=[m for m in x.ms if m['user']==u or x.can('members',m['unit']) or x.can('roles',m['unit']) or x.can('add',m['unit']) or x.can('score',m['unit'])]
 for m in members:
  if m['user']!=u and not x.can('members',m['unit']):m.pop('student');m.pop('email')
 for r in rr:
  r['body']=json.loads(r['body'])
  r['person']=one(db,'SELECT name FROM users WHERE id=?',r['target'])['name'] if r['target'] else ''
  if r['kind']=='meeting' and not x.can('members',r['scope']):
   r['body']['attendance']=[v for v in r['body'].get('attendance',[]) if v==u];r['body'].pop('code',None)
  if r['kind']=='document':
   t=one(db,'SELECT token FROM issued WHERE record=? AND active=1',r['id'])
   if t:r['token']=t['token']
 timeline=rows(db,"SELECT r.id,r.c,c.name,r.title,r.state,r.body FROM records r JOIN clubs c ON c.id=r.c WHERE target=? AND kind='task' AND deleted=0",u)
 allowed={s for s in x.nodes if x.nodes[s]['kind']!='task' or access[s] or any(s in x.path(r['scope']) for r in rr)}
 allowed={i for s in allowed for i in x.path(s)}
 units=[{**t,'info':t['info'] if access[t['id']] or x.ownunit(t['id']) else '{}'} for t in x.nodes.values() if t['id'] in allowed]
 return dict(**workspace(x),mine=rows(db,'SELECT pc.id,pc.caption,b.title,b.version,b.stamp,b.c,c.name FROM personal_certs pc JOIN releases b ON b.id=pc.batch JOIN clubs c ON c.id=b.c WHERE pc.person=? ORDER BY b.stamp DESC,pc.page',u),myDocs=rows(db,"SELECT r.id,r.title,c.name,r.c FROM records r JOIN clubs c ON r.c=c.id WHERE r.target=? AND r.state='issued' AND r.deleted=0",u),clubs=rows(db,'SELECT id,name FROM clubs'),club=x.club,units=units,scope=access,rights=rights,members=members,records=rr,timeline=timeline,grants=[g for g in x.valid.values() if g['user']==u or x.can('roles',g['scope'])],audit=rows(db,'SELECT a.*,u.name FROM audit a JOIN users u ON u.id=a.actor WHERE c=? ORDER BY seq DESC LIMIT 200',club) if x.can('audit',club) else [])
def date(v):
 if not v:return ''
 try:return dt.date.fromisoformat(v).isoformat()
 except:raise HTTPException(422,'التاريخ غير صحيح')
def num(v,low,high):
 try:n=int(v)
 except:raise HTTPException(422,'قيمة رقمية مطلوبة')
 require(low<=n<=high,'الرقم خارج النطاق',422);return n
def filecheck(db,c,u,f):
 if f:require(one(db,'SELECT id FROM files WHERE c=? AND author=? AND id=?',c,u,txt(f)))
 return f or ''
special={'finance':'finance','file':'files','report':'reports','application':'members','document':'issue'}
@app.post(P+'/do')
def action(request:Request,d:dict,db=Depends(conn)):
 db.execute('BEGIN IMMEDIATE')
 me=who(request,db);u=me['id'];a=txt(d.get('action'));get=d.get
 def val(k,n=180):return txt(get(k),n)
 def opt(k,n=2000):return txt(get(k,''),n,False)
 if a=='club':
  require(preview(request) or db.creator==u)
  c=uid();db.execute('INSERT INTO clubs VALUES(?,?,?,?,1)',(c,val('title'),u,js(dict(university=val('university'),term=val('term')))))
  db.execute('INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,?,?)',(c,u,c,'قيادة النادي',today()))
  archive(db,c);log(db,c,u,a,c);return dict(id=c)
 c=val('club');x=Context(db,c,u);s=get('scope',c);x.path(s);target=opt('target');i=opt('id')
 if a in ['folder','rename','arrange','draft','publish','withdraw','seen','points','undo']:return operate(x,d)
 if a=='unit':
  require(s==c or x.nodes[s]['kind']!='task')
  x.need('programs',s);k=val('kind');require(k in ['branch','department','committee','plan','program','event','task'])
  i=unit(db,c,s,k,val('title'),dict(goal=opt('details'),due=date(get('due')),location=opt('location')))
  if k=='program':core.bridge(db,c)
  if k=='event' and one(db,'SELECT id FROM programs WHERE id=? AND c=?',s,c):
   db.execute('INSERT INTO program_events VALUES(?,?,?,?)',(i,s,val('title'),date(get('due'))))
   db.execute("UPDATE programs SET approval='pending' WHERE id=?",(s,))
 elif a=='settings':
  require(x.owner==u or x.superuser)
  before=one(db,'SELECT name,info,open FROM clubs WHERE id=?',c)
  db.execute('UPDATE clubs SET name=?,info=?,open=? WHERE id=?',(val('title'),js({**json.loads(before['info']),'university':val('university'),'term':val('term'),'description':opt('details')}),int(bool(get('open'))),c))
  db.execute('INSERT OR REPLACE INTO club_restore VALUES(?,?,?)',(c,js(before),js(one(db,'SELECT name,info,open FROM clubs WHERE id=?',c))))
 elif a=='member':
  x.need('members',s)
  person=one(db,'SELECT id FROM users WHERE email=?',val('email').lower());require(person,'البريد غير مسجل محليًا',404)
  i=person['id'];require((i!=x.owner and i!=u) or u==x.owner or x.superuser)
  db.execute('INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,?,?) ON CONFLICT(c,user,unit) DO UPDATE SET position=excluded.position',(c,i,s,val('position'),date(get('since')) or today()))
 elif a=='transfer':
  require((u==x.owner or x.superuser) and target in x.active and target not in (u,x.owner) and val('confirm')==x.club['name'])
  db.execute('UPDATE clubs SET owner=? WHERE id=?',(target,c))
  db.execute('UPDATE grants SET revoked=1 WHERE c=?',(c,))
  db.execute("UPDATE members SET position='قيادة سابقة' WHERE user=? AND c=? AND unit=?",(x.owner,c,c))
  db.execute("INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,?,?) ON CONFLICT(c,user,unit) DO UPDATE SET position=excluded.position,state='active'",(c,target,c,'قيادة النادي',today()));i=target
 elif a=='grant':
  ps=get('rights');require(isinstance(ps,list) and all(isinstance(p,str) for p in ps))
  exp=num(get('expires') or 0,0,9999999999);require(not exp or exp>now(),'مدة منتهية',422)
  x.authorize_grant(s,ps,exp);require(target in x.active and target not in (u,x.owner))
  role=uid();i=uid()
  db.execute('INSERT INTO roles VALUES(?,?,?,?)',(role,c,val('title')+' · '+role[:5],js(ps)))
  db.execute('INSERT INTO grants VALUES(?,?,?,?,?,?,?,0)',(i,c,target,s,role,u,exp))
  if get('category') in ['deputy','leader']:db.execute('INSERT INTO teams VALUES(?,?)',(i,get('category')))
 elif a=='revoke':
  g=one(db,'SELECT * FROM grants WHERE c=? AND id=?',c,i);require(g and (x.superuser or u==x.owner or u==g['issuer']))
  db.execute('UPDATE grants SET revoked=1 WHERE id=?',(i,))
 elif a=='new':
  k=val('kind');require(k in ['task','meeting','finance','file','report','partner','announcement','application','document'])
  b={'details':opt('details',5000),'file':filecheck(db,c,u,get('file'))};st='open'
  if k=='application':
   require(x.club['open'] and u not in x.active);target=u;st='requested'
  elif k=='document':
   require(x.ownunit(s) and any(m['user']==u and m['unit']==s for m in x.ms));target=u;st='requested'
  else:
   x.need('add',s)
   if k in special:x.need(special[k],s)
   if k=='task':
    require(target in x.active);b.update(due=date(val('due')),skill=val('skill'),points=num(get('points',5),0,100),priority=opt('priority'))
    s=unit(db,c,s,'task',val('title')+' · '+uid()[:4])
   else:target=None
   if k=='file':
    folder=get('folder',c);require(folder==c or one(db,'SELECT id FROM folders WHERE id=? AND c=?',folder,c));b['folder']=folder;require(b['file'],'أرفقي ملفًا',422)
   if k=='finance':b.update(amount=num(get('amount'),1,100000000),category=val('category'))
   if k=='meeting':b.update(due=date(val('due')),start=opt('start'),code=secrets.token_urlsafe(20),attendance=[])
  return dict(id=record(db,c,s,k,val('title'),target,u,b,st))
 else:
  r=rec(x,i);s=r['scope'];k=r['kind'];b=json.loads(r['body']);st=r['state'];target=r['target']
  require(not b.get('output'),'تُدار هذه المهمة من مخرجات البرنامج',409)
  require(r['rev']==get('rev'),'تغيّر السجل، حدّثي الصفحة',409)
  if k in special and not (a=='resubmit' and target==u):x.need(special[k],s)
  require(not r['deleted'] or a=='restore')
  if a in ['delete','restore']:
   x.need('delete',s);require(st!='issued')
   db.execute('UPDATE records SET deleted=? WHERE id=?',(int(a=='delete'),i))
  elif a=='move':
   x.need('edit',s);require(k=='file');folder=val('folder');require(folder==c or one(db,'SELECT id FROM folders WHERE id=? AND c=?',folder,c));b['folder']=folder
  elif a=='edit':
   x.need('edit',s);require(st in ['open','active','returned'] and k not in ['application','document'])
   b.update(details=opt('details',5000))
   if k=='task':
    target=val('target');require(target in x.active);b.update(due=date(val('due')),skill=val('skill'))
   db.execute('UPDATE records SET title=?,target=? WHERE id=?',(val('title'),target,i))
  elif a=='attend':
   require(k=='meeting' and st=='open')
   if not x.can('members',s):require(x.ownunit(s) and val('code')==b['code'] and b['due']==today());target=u
   else:target=val('target')
   require(target in x.active);b['attendance']=list(set([*b['attendance'],target]))
  elif a=='submit':
   require(k=='task' and target==u and u in x.active and st in ['open','returned','active'])
   b.update(evidence=val('evidence',5000),file=filecheck(db,c,u,get('file')),submitted=today());st='submitted'
  elif a=='reject':
   x.need('reject',s);require(st in ['requested','submitted','waiting']);b['feedback']=val('reason',1000);st='returned' if k=='task' else 'rejected'
  elif a=='issue':
   x.need('approve',s);require(k=='document' and target!=u and st in ['requested','revoked'])
   snapshot=snap(x,r);token=secrets.token_hex(16);data=render(snapshot,token,base,me['name'])
   db.execute('INSERT INTO issued VALUES(?,?,?,1,?,?)',(token,i,now(),js(snapshot),data));st='issued'
  elif a=='cancel':
   require(k=='document' and st=='issued');b['reason']=val('reason')
   db.execute('UPDATE issued SET active=0 WHERE record=?',(i,));st='revoked'
  elif a=='approve':
   x.need('approve',s);require(target!=u)
   if k=='task':
    require(st=='submitted')
    q=num(get('quality',0),0,5)
    if q:x.need('score',s)
    delta=3 if b['submitted']<b['due'] else -3 if b['submitted']>b['due'] else 0
    b.update(approvedAt=today(),approvedBy=me['name'],earned=b['points']+q+delta,reason=f"التنفيذ {b['points']}، الجودة {q}، الموعد {delta:+d}");st='approved'
   elif k=='application':
    require(st in ['requested','waiting'])
    db.execute('INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,?,?)',(c,target,s,'عضو',today()));st='approved'
   else:raise HTTPException(422)
  elif a=='wait':
   require(k=='application' and st=='requested');st='waiting'
  else:raise HTTPException(422,'إجراء غير معروف')
  db.execute('INSERT INTO history(record,actor,action,body,ts) VALUES(?,?,?,?,?)',(i,u,a,js(r),now()))
  db.execute('UPDATE records SET state=?,body=?,updated=?,rev=rev+1 WHERE id=?',(st,js(b),now(),i))
 log(db,c,u,a,i,js([s,target,opt('title'),get('rights',[]),opt('reason',1000)]))
 return dict(id=i)
def binary(data,name,mime='application/octet-stream',inline=False):
 return Response(data,media_type=mime,headers={'Content-Disposition':('inline' if inline else 'attachment')+'; filename="'+name+'"'})
@app.get(P+'/doc/{i}')
def doc(i:str,club:str,request:Request,db=Depends(conn)):
 x=Context(db,club,who(request,db)['id']);r=rec(x,i);require(r['kind']=='document' and not r['deleted'])
 issued=one(db,'SELECT pdf FROM issued WHERE record=? AND active=1',i)
 require(issued or r['state']=='requested','الوثيقة غير متاحة',410)
 return binary(issued['pdf'] if issued else render(snap(x,r)),'nasj.pdf','application/pdf',True)
@app.get('/verify/{token}')
def verify(token:str,db=Depends(conn)):
 t=one(db,'SELECT active,issued FROM issued WHERE token=?',token)
 return HTMLResponse('<html lang="ar" dir="rtl"><meta charset=utf-8><body style="padding:10%;font:24px sans-serif;background:#f8f3ed">نَسْج · '+('تجربة محلية' if TEST else 'التحقق من الإصدار')+'<h1>'+('مرجع ساري' if t and t['active'] else 'مرجع ملغى' if t else 'مرجع غير معروف')+'</h1>تحققي من تطابق المرجع مع سجل النادي. الرمز لا يصادق على محتوى نسخة معدّلة.</body></html>')
@app.get(P+'/export')
def report(request:Request,club:str,scope:str,fmt:str,kind:str='task',db=Depends(conn)):
 x=Context(db,club,who(request,db)['id']);x.need('reports',scope);x.need('export',scope);require(fmt in ['pdf','docx','xlsx'])
 data=[[r['title'],r['state'],next((m['name'] for m in x.ms if m['user']==r['target']),''),b.get('due',''),b.get('skill',''),b.get('earned',b.get('amount','')),b.get('details','')] for r in visible(x) if not r['deleted'] and scope in x.path(r['scope']) and r['kind']==kind for b in [json.loads(r['body'])]]
 return binary(export(x.club['name']+' · '+today(),['البند','الحالة','المسؤول','الموعد','المهارة','النقاط أو المبلغ','التفاصيل'],data,fmt),'report.'+fmt)
@app.post(P+'/upload')
def upload(request:Request,club:str=Form(),file:UploadFile=...,db=Depends(conn)):
 u=who(request,db)['id'];x=Context(db,club,u);require(x.superuser or u in x.active or x.club['open'])
 raw=file.file.read(8000001);require(0<len(raw)<=8000000,'الحد ٨ ميجابايت',413)
 ext=Path(file.filename).suffix.lower();require(ext in ['.pdf','.jpg','.png','.jpeg','.xlsx','.docx','.csv'],'نوع الملف غير مدعوم',422)
 i=uid();db.execute('INSERT INTO files VALUES(?,?,?,?,?,?,?)',(i,club,u,ext,'application/octet-stream',raw,now()))
 return dict(id=i)
@app.get(P+'/file/{i}')
def download(request:Request,club:str,i:str,db=Depends(conn)):
 x=Context(db,club,who(request,db)['id']);r=rec(x,i);f=one(db,'SELECT * FROM files WHERE c=? AND id=?',club,json.loads(r['body']).get('file'));require(f)
 return binary(f['bytes'],'attachment'+f['name'])
@app.post(P+'/names')
def names(request:Request,file:UploadFile,db=Depends(conn)):
 who(request,db);raw=file.file.read()
 try:
  rr=names_from_excel(raw) if raw.startswith(b'PK') else list(csv.reader(io.StringIO(raw.decode('utf-8-sig'))))[:502]
  keys=[re.sub(r'\s','',h).lower() for h in rr[0]]
  col=next((n for n,v in enumerate(keys) if v in ['الاسم','الاسمالكامل','الاسمبالكامل','اسم','اسمالطالب','اسمالطالبة','الاسمالثلاثي','الاسمالرباعي','name','fullname','studentname']),None)
  require(col is not None and len(rr)<=501,'تحققي من عمود الاسم وحد ٥٠٠ صف',422)
  return {'column':rr[0][col],'names':[r[col].strip() for r in rr[1:] if len(r)>col and r[col].strip()]}
 except HTTPException:raise
 except Exception:raise HTTPException(422,'تعذر قراءة الجدول')
@app.post(P+'/cert')
def cert(request:Request,file:UploadFile,club:str=Form(),scope:str=Form(),people:str=Form(),x:float=Form(),y:float=Form(),size:float=Form(),color:str=Form(),mode:str=Form(),db=Depends(conn)):
 ctx=Context(db,club,who(request,db)['id']);ctx.need('issue',scope);ctx.need('export',scope)
 names=[txt(n,100) for n in people.splitlines() if n.strip()]
 require(0<len(names)<=100 and re.fullmatch('#[0-9a-fA-F]{6}',color),'راجعي الأسماء، الحد ١٠٠ لكل دفعة',422)
 try:data=certificates(file.file.read(),names[:1] if mode=='preview' else names,x,y,size,color,mode!='zip')
 except HTTPException:raise
 except Exception:raise HTTPException(422,'تعذر فتح القالب، اختاري صورة أو PDF من صفحة واحدة')
 log(db,club,ctx.u,'شهادات '+mode,scope,str(len(names)))
 return binary(data,'certificates.'+('zip' if mode=='zip' else 'pdf'),'application/zip' if mode=='zip' else 'application/pdf',mode=='preview')
def profile(db,u):
 r=one(db,'SELECT id,email,name,student AS studentId FROM users WHERE id=?',u)
 r['kind']='company' if one(db,'SELECT user FROM firms WHERE user=?',u) else 'student'
 return {'profile':r}
@app.get('/api/health')
def health():return {'service':'nasj'}
@app.get('/api/me')
def myprofile(request:Request,db=Depends(conn)):
 return profile(db,who(request,db)['id'])
@app.get('/api/announcements')
def announcements():return {'items':[]}
import access,platform_hub
@app.post(P+'/platform')
def correct(request:Request,d:dict,db=Depends(conn)):
 db.execute('BEGIN IMMEDIATE')
 u=who(request,db)['id'];require(founder(request,u,db))
 return platform_hub.correct(db,u,d)
def founder(request,u,db):
 return preview(request) if TEST and u=='founder' else is_creator(u,db)
import me as me_api
me_api.register(app,conn,who,founder,P)
import activities as activities_api,community
activities_api.register(app,conn,who,base,P)
community.register(app,conn,who,founder,base,P,lambda db,k,n:limit(db,k,n))
import plus_api
plus_api.register(app,conn,who,founder,P,lambda db,k,n:limit(db,k,n),has_work)
import company_api
company_api.register(app,conn,who,founder,base,P,lambda db,u:remaining(db,u),lambda:week())
@app.get(P+'/access')
def leadership(request:Request,db=Depends(conn)):
 u=who(request,db)['id']
 return access.overview(db,u,founder(request,u,db))
@app.post(P+'/access')
def update_leadership(request:Request,d:dict,db=Depends(conn)):
 db.execute('BEGIN IMMEDIATE');u=who(request,db)['id']
 return access.decide(db,u,founder(request,u,db),d)
@app.post(P+'/recover')
def recover(request:Request,d:dict,db=Depends(conn)):
 limit(db,'recover'+request.client.host+str(d.get('email','')).lower()[:200],6)
 db.execute('BEGIN IMMEDIATE')
 u=one(db,'SELECT r.user FROM recovery r JOIN users a ON a.id=r.user WHERE a.email=? AND r.code=?',txt(d.get('email')).lower(),digest(txt(d.get('code'))))
 require(u,'راجعي البريد ورمز الاسترداد',403)
 pw=txt(d.get('password'),250);require(len(pw)>=10,'كلمة المرور قصيرة',422)
 if os.getenv('NASJ_STRICT_SIGNUP','1')!='0':strong(pw)
 code=secrets.token_urlsafe(24)
 db.execute('UPDATE users SET password=? WHERE id=?',(ph.hash(pw),u['user']))
 db.execute('DELETE FROM sessions WHERE user=?',(u['user'],))
 db.execute('UPDATE recovery SET code=? WHERE user=?',(digest(code),u['user']))
 return dict(code=code)

@app.post('/api/login')
@app.post('/api/signup')
@app.post('/api/logout')
def legacy(request:Request,response:Response,d:dict,db=Depends(conn)):
 if request.url.path=='/api/logout':return login(request,response,{'logout':True},db) or {}
 if request.url.path=='/api/signup':
  limit(db,'signup'+request.client.host,20)
  email=txt(d.get('email')).lower();pw=txt(d.get('password'),250)
  from enterprise import flag
  company=d.get('kind')=='company' and flag(db)   # لا تسجيل شركات قبل فتحها من المنشئ
  if os.getenv('NASJ_STRICT_SIGNUP','1')!='0':signup_rules(d,email,pw,company)
  require(len(pw)>=10 and re.fullmatch(r'[^ @]+@[^ @]+\.[^ @]+',email),'يلزم بريد صالح و١٠ أحرف لكلمة المرور',422)
  require(d.get('kind') in ('student','founder') or company,'تفعيل جهة يحتاج موافقة الإدارة المحلية',403)
  require(d.get('kind')!='founder' or d.get('invite'),'حساب المنشئ يحتاج رمز دعوة',403)
  require(not one(db,'SELECT id FROM users WHERE email=?',email),'تعذر التسجيل بهذا البريد. جرّبي الدخول أو استرداد الحساب.',409)
  person=uid();code=secrets.token_urlsafe(24)
  db.execute('INSERT INTO users VALUES(?,?,?,?,?)',(person,email,txt(d.get('name')),txt(d.get('studentId',''),45,False),ph.hash(pw)))
  if d.get('invite'):
   require(db.execute('UPDATE founder_invites SET person=? WHERE code=? AND person IS NULL AND email=? AND expires>?',(person,digest(txt(d.get('invite'))),email,now())).rowcount,'دعوة غير صالحة لهذا البريد أو منتهية',403)
   db.execute("INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)",(person,'تفعيل منشئ',person,'دعوة خاصة',now()))
   plus_api.seed_clubs(db,person)
  db.execute('INSERT INTO recovery VALUES(?,?)',(person,digest(code)))
  start_session(request,response,db,person)
 else:login(request,response,dict(email=d.get('email'),password=d.get('password')),db)
 result=profile(db,one(db,'SELECT id FROM users WHERE email=?',txt(d.get('email')).lower())['id'])
 if request.url.path=='/api/signup':result['code']=code
 return result
def week():
 day=dt.date.fromisoformat(today());return (day-dt.timedelta(days=(day.weekday()+1)%7)).isoformat()
def remaining(db,u):return 3-one(db,'SELECT count(*) n FROM entries WHERE student=? AND week=?',u,week())['n']
@app.get(P+'/work')
def work(request:Request,db=Depends(conn)):
 u=who(request,db)['id'];require(has_work(db,u),'غير متاح',404);firm=one(db,'SELECT * FROM firms WHERE user=?',u)
 return firms_api.overview(db,u,firm,remaining(db,u),today())
@app.post(P+'/work')
def company(request:Request,d:dict,db=Depends(conn)):
 db.execute('BEGIN IMMEDIATE');u=who(request,db)['id'];require(has_work(db,u),'غير متاح',404);firm=one(db,'SELECT * FROM firms WHERE user=?',u)
 a=d.get('action');i=uid()
 if a in ['grade','inspect','enter','pause','resume']:
  ref=txt(d.get('id'));require(not one(db,'SELECT m.challenge FROM challenge_meta m WHERE m.challenge=? OR m.challenge=(SELECT challenge FROM entries WHERE id=?)',ref,ref),'هذا التحدي يُدار من المساحة الجديدة',409)
 if a in ['save','discard']:
  require(firm);return firms_api.note_action(db,u,d)
 if a in ['pause','resume']:
  key=txt(d.get('id'));require(one(db,'SELECT id FROM challenges WHERE id=? AND issuer=?',key,u))
  db.execute('INSERT OR IGNORE INTO paused VALUES(?)' if a=='pause' else 'DELETE FROM paused WHERE challenge=?',(key,))
 elif a=='star':
  key=txt(d.get('id'));require(one(db,'SELECT e.id FROM entries e JOIN challenges t ON t.id=e.challenge WHERE e.id=? AND t.issuer=?',key,u))
  db.execute('INSERT OR REPLACE INTO shortlist VALUES(?,?)',(key,int(bool(d.get('selected')))))
 elif a=='create':
  require(firm);prior=firms_api.before_publish(db,u,d)
  if prior:return {'id':prior}
  rubric=d.get('rubric')
  require(isinstance(rubric,list) and 1<=len(rubric)<=12 and all(isinstance(v,list) and len(v)==2 for v in rubric),'راجعي المعايير',422)
  require(all(str(v).isdigit() for k,v in rubric),'استخدمي أوزانًا صحيحة',422)
  rules=[[txt(k,90),num(v,1,100)] for k,v in rubric]
  require(sum(v for k,v in rules)==100 and len(set(k for k,v in rules))==len(rules),'يلزم مجموع ١٠٠ ومعايير غير مكررة',422)
  due=date(txt(d.get('due')));require(due>=today(),'الموعد مضى',422)
  db.execute('INSERT INTO challenges VALUES(?,?,?,?,?,?,?)',(i,u,txt(d.get('title')),txt(d.get('details'),5000),js(rules),due,txt(d.get('answer',''),500,False)))
  firms_api.brief(db,u,d,i)
 elif a=='enter':
  require(not firm);t=one(db,'SELECT * FROM challenges WHERE id=?',txt(d.get('id')))
  require(t and not one(db,'SELECT challenge FROM paused WHERE challenge=?',t['id']) and t['due']>=today() and remaining(db,u)>0,'انتهت المهلة أو الفرص الأسبوعية',409)
  w=txt(d.get('work'),15000);result=None
  if t['answer']:
   result=js({'total':100 if w.casefold()==t['answer'].casefold() else 0,'note':'مطابقة نصية للإجابة المعتمدة من الشركة'})
  db.execute('INSERT INTO entries VALUES(?,?,?,?,?,?,?)',(i,t['id'],u,w,week(),now(),result))
 elif a in ('grade','inspect'):
  entry=one(db,'SELECT e.*,c.rubric FROM entries e JOIN challenges c ON c.id=e.challenge WHERE e.id=? AND c.issuer=? AND e.result IS NULL',txt(d.get('id')),u)
  require(entry);rules=json.loads(entry['rubric'])
  rev=one(db,'SELECT rev FROM company_notes WHERE issuer=? AND key=?',u,'review-'+entry['id'])
  version=one(db,'SELECT COALESCE(max(version),0) n FROM evaluation_versions WHERE entry=?',entry['id'])['n']
  require(d.get('version',0)==version and (rev['rev'] if rev else 0)==d.get('rev',0),'تغيّر التقييم. حدّثي الصفحة',409)
  summary=firms_api.breakdown(rules,d)
  if a=='inspect':return summary
  require(not summary['missing'],'راجعي الدرجات وحدود كل معيار',422)
  result=js(dict(scores=summary['scores'],comments=summary['comments'],total=summary['total'],note=txt(d.get('note'),2000),version=version+1))
  db.execute('INSERT INTO evaluation_versions(entry,version,actor,stamp,result,rubric) VALUES(?,?,?,?,?,?)',(entry['id'],version+1,u,now(),result,entry['rubric']))
  db.execute('UPDATE entries SET result=? WHERE id=?',(result,entry['id']))
  db.execute('DELETE FROM company_notes WHERE issuer=? AND key=?',(u,'review-'+entry['id']))
 else:raise HTTPException(422)
 return {'id':i}

@app.post(P+'/import')
def ingest(request:Request,club:str=Form(),scope:str=Form(),file:UploadFile=...,db=Depends(conn)):
 ctx=Context(db,club,who(request,db)['id']);ctx.need('members',scope);ctx.need('add',scope)
 raw=file.file.read()
 try:
  rr=names_from_excel(raw) if raw.startswith(b'PK') else list(csv.reader(io.StringIO(raw.decode('utf-8-sig'))))[:102]
 except Exception:raise HTTPException(422,'تعذر فتح الجدول')
 require(1<len(rr)<=101,'اختاري ١ إلى ١٠٠ صف',422)
 def clean(x):return re.sub(r'[أإآ]','ا',re.sub(r'\s+','',x.lower()))
 fields={'target':['المسؤول','الاسم','اسم العضو','البريد','البريد الإلكتروني','email','name'],'title':['المهمة','اسم المهمة','العنوان','task','title'],'due':['التاريخ','موعد التسليم','تاريخ التسليم','due','date'],'skill':['مهارة','المهارة','skill'],'scope':['النطاق','الفرع','اللجنة','البرنامج','branch','program']}
 result=[]
 for row in rr[1:]:
  pairs=list(zip(rr[0],row))
  def vals(k):return [v.strip() for h,v in pairs if clean(h) in map(clean,fields[k]) and v.strip()]
  def value(k):return next(iter(vals(k)),'')
  paths=vals('scope')
  matches=[t for t in ctx.nodes if ctx.nodes[t]['kind']!='task' and scope in ctx.path(t) and paths and clean(ctx.nodes[t]['name']) in map(clean,paths) and all(clean(v) in [clean(ctx.nodes[n]['name']) for n in ctx.path(t)[1:]] for v in paths)]
  loc=matches[0] if len(matches)==1 else '' if paths else scope
  people={m['user'] for m in ctx.ms if scope in ctx.path(m['unit']) and all(clean(a) in [clean(m['name']),clean(m['email'])] for a in vals('target')) and vals('target')}
  result.append(dict(title=value('title'),skill=value('skill'),due=value('due')[:10],target=next(iter(people)) if len(people)==1 else '',scope=loc,hint=' · '.join([*paths,value('target'),value('due')])))
 return dict(items=result)
@app.post(P+'/batch')
def batch(request:Request,d:dict,db=Depends(conn)):
 db.execute('BEGIN IMMEDIATE')
 c=txt(d.get('club'));ctx=Context(db,c,who(request,db)['id'])
 items=d.get('items');require(isinstance(items,list) and 1<=len(items)<=100,'تحققي من الصفوف',422)
 for r in items:
  s=txt(r.get('scope'));ctx.need('members',s);ctx.need('add',s);target=txt(r.get('target'));require(target in ctx.active)
  title=txt(r.get('title'));skill=txt(r.get('skill'));due=date(txt(r.get('due')))
  require(not one(db,"SELECT r.id FROM records r JOIN units n ON n.id=r.scope WHERE r.c=? AND r.kind='task' AND r.title=? AND r.target=? AND n.parent=? AND json_extract(r.body,'$.due')=? AND deleted=0",c,title,target,s,due),'مهمة مكررة، لم تحفظ الدفعة',409)
  t=unit(db,c,s,'task',title+' · '+uid()[:4]);record(db,c,t,'task',title,target,ctx.u,dict(due=due,skill=skill,points=5))
 return dict(count=len(items))

@app.get(P+'/meeting/{i}')
def attendance_code(i:str,club:str,request:Request,db=Depends(conn)):
 x=Context(db,club,who(request,db)['id']);r=rec(x,i);x.need('members',r['scope'])
 require(r['kind']=='meeting' and not r['deleted'])
 token=json.loads(r['body'])['code']
 return Response(base64.b64decode(qr(base+'/?ops='+club+'&meeting='+i+'#'+token).split(',')[1]),media_type='image/png')
@app.get(P+'/results')
def results(request:Request,challenge:str='',selected:bool=False,db=Depends(conn)):
 u=who(request,db)['id'];require(one(db,'SELECT user FROM firms WHERE user=?',u))
 table=firms_api.export_rows(db,u,challenge,int(selected))
 return binary(export('نتائج',['التحدي','المشارك','الدرجة','التفصيل','الملاحظات','مختار'],table,'xlsx'),'results.xlsx')
import core
core.routes(app,conn,who,binary)
app.mount('/',StaticFiles(directory=ROOT/'public',html=True))
