from store import *
def archive(db,c,setup=None):
 if one(db,'SELECT id FROM folders WHERE c=?',c):return
 def folder(p,n,j=0):
  i=uid();db.execute('INSERT INTO folders VALUES(?,?,?,?,?)',(i,c,p,n,j));return i
 if setup:setup(c,folder)
 for j,n in enumerate(['الهوية البصرية والشعارات','القوالب والتصاميم','الصور والفيديوهات','الخطابات والعقود','التقارير والشهادات','الخطط التشغيلية','محاضر الاجتماعات','ملفات البرامج','المستندات الإدارية'],1):folder(c,n,j)
def groups(x):
 teams={'leader':{x.owner},'deputy':set(),'members':x.active}
 for row in rows(x.db,'SELECT t.* FROM teams t JOIN grants g ON t.grant_id=g.id WHERE g.c=?',x.c):
  g=x.valid.get(row['grant_id'])
  if not g:continue
  cat=row['category'];teams[cat].add(g['user'])
  for n in x.path(g['scope'])[1:]:
   if x.nodes[n]['kind']=='branch':teams.setdefault(cat+'-'+n,set()).add(g['user'])
 return teams
def manage(x):return x.u==x.owner or any(x.can('programs',s) for s in [x.c,*x.nodes])
def workspace(x):
 db,c,u=x.db,x.c,x.u
 gs=groups(x);editor=manage(x)
 choices={k:len(v) for k,v in gs.items()} if editor else {}
 plans=[]
 for r in rows(db,'SELECT st.*,cl.name club FROM studio st JOIN clubs cl ON cl.id=st.c WHERE (st.c=? AND ?) OR (EXISTS(SELECT 1 FROM editors e WHERE e.project=st.id AND e.person=?) AND (st.c=? OR st.creator!=?)) ORDER BY changed DESC',c,x.superuser,u,c,u):
  host=x if r['c']==c else Context(db,r['c'],u)
  if not (manage(host) or (r['c']!=c and u==x.owner)):continue
  r['editors']=[v['person'] for v in rows(db,'SELECT person FROM editors WHERE project=?',r['id'])]
  r['versions']=rows(db,'SELECT rev,ts,name FROM versions JOIN users ON actor=users.id WHERE project=? ORDER BY rev DESC',r['id'])
  r['seen']=one(db,'SELECT count(*) n FROM readers WHERE project=? AND seen>0',r['id'])['n']
  r['sent']=one(db,'SELECT count(*) n FROM readers WHERE project=?',r['id'])['n']
  r['linked']=one(db,'SELECT program,revision FROM studio_program WHERE studio=?',r['id']) if r['c']==c else None
  plans.append(r)
 feed=[dict(**json.loads(z['snapshot']),seen=z['seen']) for z in rows(db,'SELECT p.snapshot,r.seen FROM posts p JOIN readers r ON p.project=r.project JOIN studio st ON st.id=p.project WHERE r.person=? AND st.c=? ORDER BY st.changed DESC',u,c) if u in x.active and any(u in gs.get(k,set()) for k in json.loads(z['snapshot'])['audience'])]
 roster={m['user']:m['name'] for m in x.ms if any(x.can('programs',scope,m['user']) for scope in [c,*x.nodes])} if editor else {}
 if editor:roster.update({z['owner']:z['name']+' · '+z['club'] for z in rows(db,'SELECT c.owner,u.name,c.name club FROM clubs c JOIN users u ON u.id=c.owner WHERE c.id!=?',c)})
 ledger=[r for r in rows(db,'SELECT p.*,u.name FROM points p JOIN users u ON u.id=p.person WHERE p.c=? ORDER BY created DESC,p.rowid DESC',c) if r['person']==u or x.can('score',r['scope'])]
 return dict(plans=plans,feed=feed,groups=choices,editors=roster,points=ledger,folders=rows(db,'SELECT * FROM folders WHERE c=? ORDER BY rank,rowid',c) if any(x.can('files',s) for s in [c,*x.nodes]) else [])
def operate(x,d):
 db,c,u=x.db,x.c,x.u;a=d['action'];i=d.get('id') or uid();s=d.get('scope',c)
 def val(k,n=180):return txt(d.get(k),n)
 if a=='rename':
  x.need('files',c);require(db.execute('UPDATE folders SET name=? WHERE c=? AND id=?',(val('title'),c,i)).rowcount)
 elif a=='arrange':
  x.need('files',c);r=one(db,'SELECT parent FROM folders WHERE id=? AND c=?',i,c);require(r)
  items=[t['id'] for t in rows(db,'SELECT id FROM folders WHERE c=? AND parent=? ORDER BY rank,rowid',c,r['parent'])]
  require(val('rank').isascii() and val('rank').isdigit(),'ترتيب غير صالح',422)
  items.remove(i);items.insert(max(0,min(len(items),int(val('rank'))-1)),i)
  for n,key in enumerate(items):db.execute('UPDATE folders SET rank=? WHERE id=?',(n,key))
 elif a=='folder':
  x.need('files',c);p=val('parent')
  require(p==c or one(db,'SELECT id FROM folders WHERE c=? AND id=?',c,p))
  db.execute('INSERT INTO folders VALUES(?,?,?,?,?)',(i,c,p,val('title'),one(db,'SELECT coalesce(max(rank),0)+1 n FROM folders WHERE c=? AND parent=?',c,p)['n']))
 elif a in ('points','undo'):
  if a=='undo':
   r=one(db,'SELECT * FROM points WHERE id=? AND c=? AND cancels IS NULL',i,c);require(r);s=r['scope'];target=r['person'];delta=-r['delta'];cancel=i;i=uid()
  else:
   target=val('target');require(target!=u and any(m['user']==target and m['state']=='active' and s in x.path(m['unit']) for m in x.ms))
   raw=val('delta');require(raw.lstrip('-').isdigit() and raw.count('-')<=1 and not raw.endswith('-') and len(raw)<5,'عدد غير صالح',422)
   delta=int(raw);require(-50<=delta<=100 and delta!=0,'النقاط من −٥٠ إلى +١٠٠ عدا الصفر',422);cancel=None
  x.need('score',s)
  db.execute('INSERT INTO points VALUES(?,?,?,?,?,?,?,?,?)',(i,c,s,target,u,delta,val('reason',400),now(),cancel))
 elif a=='seen':
  require(any(p['id']==i for p in workspace(x)['feed']))
  db.execute('UPDATE readers SET seen=? WHERE project=? AND person=?',(now(),i,u))
 else:
  old=one(db,'SELECT * FROM studio WHERE id=?',i)
  if old:
   hostClub=c
   c=old['c'];x=Context(db,c,u)
   require(x.superuser or one(db,'SELECT person FROM editors WHERE project=? AND person=?',i,u) and (manage(x) or (hostClub!=c and one(db,'SELECT id FROM clubs WHERE owner=? AND id=?',u,hostClub))))
   if a!='draft':require(x.superuser or u in [old['creator'],x.owner] and manage(x))
   require(old['revision']==d.get('revision'),'عُدلت النسخة، أعيدي تحميل الصفحة قبل الحفظ',409)
   db.execute('INSERT INTO versions VALUES(?,?,?,?,?)',(i,old['revision'],u,js(old),now()))
  else:require(manage(x) and a=='draft' and not d.get('id'))
  if a=='draft':
   try:due=dt.date.fromisoformat(val('due')).isoformat()
   except:raise HTTPException(422,'حددي تاريخ البرنامج')
   if old:
    db.execute("UPDATE studio SET title=?,content=?,due=?,revision=revision+1,changed=?,stage='draft' WHERE id=?",(val('title'),val('content',8000),due,now(),i))
   else:db.execute("INSERT INTO studio VALUES(?,?,?,?,?,?,'draft',1,?,'[]')",(i,c,u,val('title'),val('content',8000),due,now()))
   if not old or x.superuser or u in (old['creator'],x.owner):
    editors=set(d.get('editors',[]));require(editors<=workspace(x)['editors'].keys())
    db.execute('DELETE FROM editors WHERE project=?',(i,))
    for person in editors|{old['creator'] if old else u,x.owner}:db.execute('INSERT INTO editors VALUES(?,?)',(i,person))
  elif a in ['publish','withdraw']:
   db.execute('DELETE FROM readers WHERE project=?',(i,));db.execute('DELETE FROM posts WHERE project=?',(i,))
   audience=[]
   if a=='publish':
    audience=d.get('audience',[]);gs=groups(x)
    require(audience and set(audience)<=gs.keys(),'اختاري جمهورًا صالحًا',422)
    people=set.union(*(gs[k] for k in audience));require(people,'لا مستلمين في هذا النطاق',422)
    post={k:old[k] for k in ['id','title','content','due']};post['audience']=audience
    db.execute('INSERT INTO posts VALUES(?,?)',(i,js(post)))
    for person in people:db.execute('INSERT INTO readers VALUES(?,?,0)',(i,person))
   db.execute('UPDATE studio SET stage=?,audience=?,revision=revision+1,changed=? WHERE id=?',('published' if audience else 'draft',js(audience),now(),i))
  else:raise HTTPException(422)
 log(db,c,u,a,i);return dict(id=i)
