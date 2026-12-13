"""مسارات /api/nasj/company و /api/nasj/challenges. التوجيه فقط؛ المنطق في enterprise و insights."""
import base64,json
from fastapi import Request,Depends,UploadFile,File,Form,Response,HTTPException
from store import *
from enterprise import *
import insights,sandbox

def register(app,conn,who,founder,base,P,remaining,week):
 def me(request,db):
  u=who(request,db)['id'];return u,founder(request,u,db)
 def gate(request,db,write=False):
  if write:db.execute('BEGIN IMMEDIATE')
  u,f=me(request,db);require(visible(db,u,f),'غير متاح',404);return u,f

 @app.get(P+'/companies')
 def status(request:Request,db=Depends(conn)):
  u,f=me(request,db);firms=firms_of(db,u)
  app_=one(db,'SELECT id,data,state,note FROM company_applications WHERE user=? ORDER BY created DESC LIMIT 1',u)
  return dict(visible=visible(db,u,f),open=flag(db),founder=f,firms=[dict(x,roleName=ROLES[x['role']][0]) for x in firms],
   application=app_ and dict(app_,data=j(app_['data'],{})),
   pendingApplications=one(db,"SELECT count(*) n FROM company_applications WHERE state='pending'")['n'] if f else 0)

 @app.get(P+'/companies/admin')
 def admin(request:Request,db=Depends(conn)):
  u,f=me(request,db);require(f,'غير متاح',404)
  apps=[dict(a,data=j(a['data'],{})) for a in rows(db,"SELECT a.id,a.data,a.state,a.note,a.created,u.name,u.email FROM company_applications a JOIN users u ON u.id=a.user ORDER BY (a.state='pending') DESC,a.created DESC LIMIT 100")]
  firms=rows(db,'SELECT f.user id,f.name,c.domain,(SELECT count(*) FROM challenges t WHERE t.issuer=f.user) challenges FROM firms f LEFT JOIN companies c ON c.firm=f.user WHERE COALESCE(c.sandbox,0)=0 ORDER BY f.name')
  return dict(open=flag(db),applications=apps,firms=firms,sandbox=sandbox.exists(db,u))

 @app.post(P+'/companies')
 def top(request:Request,d:dict,db=Depends(conn)):
  db.execute('BEGIN IMMEDIATE');u,f=me(request,db);a=d.get('action')
  if a=='toggle':
   require(f,'غير متاح',404);on=d.get('open') is True
   db.execute("INSERT OR REPLACE INTO platform_settings VALUES('companies_open',?)",('1' if on else '0',))
   db.execute('INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)',(u,'companies-open' if on else 'companies-closed','platform','',now()))
   return dict(open=on)
  if a=='decide':require(f,'غير متاح',404);return decide(db,u,d)
  if a=='accept':return accept_invite(db,u,d.get('code'))
  require(visible(db,u,f),'غير متاح',404)
  if a=='sandbox':
   require(f or firms_of(db,u) or one(db,"SELECT id FROM company_applications WHERE user=? AND state='pending'",u),'غير متاح',403)
   return sandbox.create(db,u,reset=d.get('reset') is True)
  if a=='apply':return apply(db,u,d)
  require(False,'إجراء غير معروف',422)

 @app.get(P+'/company')
 def read(request:Request,db=Depends(conn)):
  db.execute('BEGIN IMMEDIATE')
  u,f=me(request,db);q=dict(request.query_params);x=Ctx(db,u,q.get('firm'),f)
  s=q.get('s') or 'dashboard'
  head=dict(firm=x.firm,name=x.name,role=x.role,roleName=ROLES[x.role][0],perms=sorted(x.perms),sandbox=x.sandbox,
   firms=[dict(firm=m['firm'],name=m['name']) for m in firms_of(db,u)],types=TYPES,modes=MODES,today=today(),roles={k:v[0] for k,v in ROLES.items()})
  if s=='head':return dict(head,data=None)
  purge(db,x.firm);insights.schedules(db,x.firm,with_perm(db,x.firm,'reports'))
  if s=='dashboard':body=insights.dashboard(x,q.get('days',30))
  elif s=='challenges':
   require(x.perms&{'create','analytics','assign','approve','review'},'غير متاح',403)
   body=dict(items=[challenge_view(db,t) for t in rows(db,'SELECT * FROM challenges WHERE issuer=? ORDER BY rowid DESC',x.firm)],
    drafts=[dict(key=r['key'],title=j(r['data'],{}).get('title') or 'بدون عنوان') for r in rows(db,"SELECT key,data FROM company_notes WHERE issuer=? AND key LIKE 'draft-%' ORDER BY updated DESC",x.firm)] if 'create' in x.perms else [])
  elif s=='challenge':body=challenge_view(db,owned_challenge(x,q.get('id','')),'create' in x.perms)
  elif s=='builder':
   x.need('create')
   notes_={r['key']:dict(rev=r['rev'],data=j(r['data'],{})) for r in rows(db,"SELECT key,rev,data FROM company_notes WHERE issuer=? AND (key LIKE 'draft-%' OR key LIKE 'rubric-%')",x.firm)}
   body=dict(templates=insights_templates(),notes=notes_,company=company_row(db,x.firm),
    previous=[dict(id=t['id'],title=t['title']) for t in rows(db,'SELECT id,title FROM challenges WHERE issuer=? ORDER BY rowid DESC LIMIT 30',x.firm)])
   if q.get('id'):body['editing']=challenge_view(db,owned_challenge(x,q['id']),True)
  elif s=='copy':
   x.need('create');body=challenge_view(db,owned_challenge(x,q.get('id','')),True)
  elif s=='queue':
   body=queue(x,q)
   body['reviewers']=[dict(user=m['user'],name=m['name']) for m in with_perm(db,x.firm,'review')] if {'assign','approve'}&x.perms else []
   body['challenges']=rows(db,'SELECT id,title FROM challenges WHERE issuer=? ORDER BY rowid DESC',x.firm)
  elif s=='review':body=review_view(x,q.get('entry',''))
  elif s=='compare':
   ids=[i for i in q.get('ids','').split(',') if i][:3];require(len(ids)>=2,'اختاري مشاركتين أو ثلاثًا',422)
   body=dict(items=[review_view(x,i) for i in ids])
  elif s=='team':
   require(x.perms&{'team','assign','review'},'غير متاح',403);body=team_view(x)
  elif s=='insights':x.need('analytics');body=insights.skills_report(db,x.firm)
  elif s=='partners':body=insights.opportunities(x)
  elif s=='reports':
   body=insights.report(x,q.get('period') or today()[:7])
   body['schedules']=[r['period'] for r in rows(db,'SELECT period FROM report_schedules WHERE firm=?',x.firm)];body['sections']=insights.SECTIONS
  elif s=='settings':
   x.need('team');body=dict(company=company_row(db,x.firm),audit=rows(db,'SELECT a.action,a.detail,a.stamp,u.name actor FROM company_audit a JOIN users u ON u.id=a.actor WHERE a.firm=? ORDER BY a.seq DESC LIMIT 100',x.firm))
  elif s=='appeals':
   x.need('approve')
   body=dict(items=rows(db,"SELECT p.entry id,p.reason,p.state,p.reply,c.title,json_extract(e.result,'$.total') total FROM appeals p JOIN entries e ON e.id=p.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? ORDER BY (p.state='open') DESC,p.created DESC LIMIT 100",x.firm))
  else:require(False,'صفحة غير موجودة',404)
  return dict(head,data=body)

 def insights_templates():
  import ai
  return ai.TEMPLATES

 @app.post(P+'/company')
 def act(request:Request,d:dict,db=Depends(conn)):
  u,f=gate(request,db,True);x=Ctx(db,u,d.get('firm'),f);a=d.get('action')
  if a=='publish':return publish(x,d)
  if a=='check':
   x.need('create');return quality(parse_challenge(d))
  if a=='assist-draft':
   x.need('create')
   import ai
   t=ai.TEMPLATES.get(d.get('template'));require(t,'اختاري قالبًا',422)
   return ai.draft(txt(d.get('brief'),1500),company_row(db,x.firm).get('sector') or '',t)
  if a in ('save-draft','discard-draft'):
   x.need('create')
   key=txt(d.get('key'),80);require(key.startswith(('draft-','rubric-')),'مفتاح غير صالح',422)
   from company import note_action
   return note_action(db,x.firm,dict(action='save' if a=='save-draft' else 'discard',key=key,rev=d.get('rev'),data=d.get('data')))
  if a in ('save','submit','approve','return'):return evaluate(x,d)
  if a in ('invite','member','assign','auto'):return team_act(x,d,base)
  if a in ('offer','outcomes'):return insights.opportunity_act(x,d)
  if a=='prefs':
   p=prefs(db,x.u,x.firm)
   for k in ('order','hidden'):
    if k in d:p[k]=clean_list(d[k],20,20)
   if d.get('as_role'):
    require(x.sandbox and d['as_role'] in ROLES,'تبديل الدور للتجربة فقط',403);p['as_role']=d['as_role']
   db.execute('INSERT OR REPLACE INTO company_prefs VALUES(?,?,?)',(x.u,x.firm,js(p)));return dict(ok=True)
  if a=='profile':
   x.need('team')
   color=txt(d.get('color') or '#B04A24',7);require(re.fullmatch('#[0-9a-fA-F]{6}',color),'لون غير صالح',422)
   logo=None
   if d.get('logo'):
    try:logo=base64.b64decode(str(d['logo']).split(',')[-1],validate=True)
    except Exception:require(False,'شعار غير صالح',422)
    require(len(logo)<=300_000 and logo.startswith((b'\x89PNG',b'\xff\xd8')),'الشعار PNG أو JPG حتى ٣٠٠ كيلوبايت',422)
   db.execute('INSERT OR IGNORE INTO companies(firm,sandbox,created) VALUES(?,0,?)',(x.firm,now()))
   db.execute('UPDATE companies SET sector=?,about=?,website=?,skills=?,color=?,retention=?,logo=COALESCE(?,logo) WHERE firm=?',
    (txt(d.get('sector') or '',60,False),txt(d.get('about') or '',1000,False),txt(d.get('website') or '',200,False),js(clean_list(d.get('skills') or [],12)),color,act_.num_(d.get('retention',365),30,1825,'مدة الاحتفاظ من ٣٠ إلى ١٨٢٥ يومًا'),logo,x.firm))
   audit(x,'تحديث ملف الشركة');return dict(ok=True)
  if a=='schedule':
   x.need('reports');period=d.get('period');require(period in ('monthly','quarterly','annual'),'فترة غير معروفة',422)
   if d.get('on') is True:db.execute("INSERT OR IGNORE INTO report_schedules VALUES(?,?,'')",(x.firm,period))
   else:db.execute('DELETE FROM report_schedules WHERE firm=? AND period=?',(x.firm,period))
   return dict(ok=True)
  return work_act(x,d)

 @app.post(P+'/company/import')
 def import_file(request:Request,firm:str=Form(''),file:UploadFile=File(...),db=Depends(conn)):
  u,f=gate(request,db);x=Ctx(db,u,firm,f);x.need('create')
  import ai
  name=file.filename or '';ext=name.rsplit('.',1)[-1].lower();raw=file.file.read(MAX_FILE+1)
  require(ext in ('txt','md','docx','pdf','csv','xlsx','pptx') and len(raw)<=MAX_FILE,'ملف نصي أو Word أو PDF حتى ٦ ميجابايت',422)
  text=ai.extract(raw,ext).strip();require(text,'لم أستخرج نصًا من الملف',422)
  lines=[l.strip() for l in text.splitlines() if l.strip()]
  if ext=='csv':
   import csv,io
   rubric=[]
   for row in csv.reader(io.StringIO(text)):
    if len(row)>=2 and row[1].strip().isdigit():rubric.append(dict(name=row[0].strip()[:90],weight=int(row[1])))
   if rubric:return dict(rubric=rubric[:12])
  return dict(title=lines[0][:120],details=text[:5000])

 @app.get(P+'/company/report.{fmt}')
 def download(fmt:str,request:Request,period:str,firm:str='',sections:str='',db=Depends(conn)):
  u,f=gate(request,db);x=Ctx(db,u,firm,f)
  data=insights.export_report(x,period,fmt,sections)
  mime={'pdf':'application/pdf','xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}[fmt]
  return Response(data,media_type=mime,headers={'Content-Disposition':'attachment; filename="nasj-impact-%s.%s"'%(re.sub(r'[^0-9Q-]','',period),fmt)})

 # ───── الطالب ─────
 @app.get(P+'/challenges')
 def challenges(request:Request,db=Depends(conn)):
  u,f=gate(request,db);return student_list(db,u,remaining(db,u))
 @app.get(P+'/challenges/{i}')
 def one_challenge(i:str,request:Request,db=Depends(conn)):
  u,f=gate(request,db);return student_view(db,u,i,remaining(db,u))
 @app.post(P+'/challenges')
 def student_act(request:Request,d:dict,db=Depends(conn)):
  u,f=gate(request,db,True);a=d.get('action')
  if a=='submit':return submit(db,u,d,remaining(db,u),week())
  if a=='discard-file':
   require(db.execute('DELETE FROM entry_files WHERE id=? AND student=? AND entry IS NULL',(txt(d.get('id')),u)).rowcount,'الملف غير موجود',404);return dict(ok=True)
  e=one(db,'SELECT e.*,c.issuer,c.title FROM entries e JOIN challenges c ON c.id=e.challenge WHERE e.id=? AND e.student=?',txt(d.get('id')),u)
  require(e and e['result'],'لا توجد نتيجة على هذه المشاركة',409)
  if a=='rate':
   n=act_.num_(d.get('rating'),1,5,'من ١ إلى ٥')
   db.execute("INSERT OR IGNORE INTO entry_meta VALUES(?,1,'','[]',NULL)",(e['id'],))
   db.execute('UPDATE entry_meta SET rating=? WHERE entry=?',(n,e['id']));return dict(ok=True)
  if a=='appeal':
   require(not one(db,'SELECT entry FROM appeals WHERE entry=?',e['id']),'سبق تقديم اعتراض على هذه المشاركة',409)
   stamp=one(db,'SELECT max(stamp) s FROM evaluation_versions WHERE entry=?',e['id'])['s']
   require(stamp and now()-stamp<14*86400,'الاعتراض خلال ١٤ يومًا من اعتماد النتيجة',409)
   reason=txt(d.get('reason'),1000)
   db.execute("INSERT INTO appeals VALUES(?,?,'open','',?,0)",(e['id'],reason,now()))
   for p in with_perm(db,e['issuer'],'approve'):note(db,p['user'],'appeal-new:'+e['id'],'اعتراض على تقييم',e['title'],'?view=overview&tab=company&s=appeals')
   return dict(ok=True)
  require(False,'إجراء غير معروف',422)
 @app.post(P+'/challenges/{i}/file')
 def upload(i:str,request:Request,file:UploadFile=File(...),db=Depends(conn)):
  u,f=gate(request,db,True);return add_file(db,u,i,file.filename or '',file.file.read(MAX_FILE+1))
 @app.get(P+'/submission-file/{i}')
 def download_file(i:str,request:Request,db=Depends(conn)):
  u,f=gate(request,db);return get_file(db,u,i)
