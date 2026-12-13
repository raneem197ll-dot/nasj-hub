from store import *
from core import org
import platform_hub

def directory(x):
 def label(k):return ' / '.join(x.nodes[v]['name'] for v in x.path(k)[1:])
 return {v['id']:label(v['id']) for v in org(x)}

def overview(db,u,admin):
 pending=[];clubs=[];live=[];inbox=[];owners=[]
 for r in rows(db,'SELECT id,name FROM clubs ORDER BY name'):
  c=r['id'];x=Context(db,c,u);units=directory(x)
  club=dict(**r,units=units)
  if admin:
   club.update(owner=one(db,'SELECT name FROM users WHERE id=?',x.owner)['name'],members=len(x.active),open=x.club['open'])
  clubs.append(club)
  if admin or u in x.active:
   for item in rows(db,"SELECT id,title,scope,kind,state FROM records WHERE c=? AND deleted=0 AND state IN ('requested','submitted','waiting') ORDER BY updated DESC",c):
    scope=item['scope']
    if x.can('approve',scope) and x.read(dict(**item,c=c,deleted=0,target=None)):
     pending.append(dict(**item,c=c,club=r['name']))
  if x.owner==u:
   owners.append(c);live.append(dict(**r,title='قيادة النادي',scope=c))
  for g in x.valid.values():
   if g['user']==u and (g['scope']==c or g['scope'] in units):
    live.append(dict(**r,title=g['name'].split(' · ')[0],scope=g['scope'],unit=units.get(g['scope'],'')))
  if admin or x.owner==u:
   for t in rows(db,"SELECT l.*,a.name,a.email,a.student,b.name AS holder FROM leadership l JOIN users a ON a.id=l.user JOIN users b ON b.id=l.previous WHERE l.c=? AND l.state='pending' ORDER BY l.created",c):
    if (admin or (t['kind']!='owner' and x.owner==u)) and t['user']!=u:
     inbox.append(dict(**t,club=r['name'],stale=x.owner!=t['previous'] or t['label']!=units.get(t['scope'],'')))
 mine=rows(db,"SELECT l.id,l.kind,l.label,l.state,l.created,l.note,c.name AS club FROM leadership l JOIN clubs c ON l.c=c.id WHERE l.user=? ORDER BY l.created DESC,l.rowid DESC",u)
 return dict(platform=platform_hub.report(db) if admin else None,pending=pending,admin=admin,clubs=clubs,live=live,inbox=inbox,owners=owners,mine=mine,rights=rights)

def decide(db,u,admin,d):
 a=d.get('action')
 if a=='apply':
  c=txt(d.get('club'));x=Context(db,c,u);k=txt(d.get('kind'));s=c if k=='owner' else txt(d.get('scope'))
  units=directory(x)
  require(k in ('owner','deputy','leader') and (s in units or (k=='deputy' and s==c) or k=='owner'),'اختاري نطاقًا متاحًا',422)
  require(u!=x.owner,'لديك قيادة النادي بالفعل')
  require(not one(db,"SELECT id FROM leadership WHERE c=? AND user=? AND kind=? AND scope=? AND state='pending'",c,u,k,s),'لديك طلب قيد المراجعة لهذا الدور',409)
  i=uid()
  db.execute("INSERT INTO leadership(id,c,user,kind,scope,label,reference,previous,state,created) VALUES(?,?,?,?,?,?,?,?,'pending',?)",(i,c,u,k,s,units.get(s,''),txt(d.get('reference'),500),x.owner,now()))
 else:
  i=txt(d.get('id'));r=one(db,"SELECT * FROM leadership WHERE id=? AND state='pending'",i)
  require(r,'الطلب غير متاح أو تمت مراجعته',409)
  c=r['c'];x=Context(db,c,u);v=r['user'];s=r['scope'];principal=r['kind']=='owner'
  note='';g=None
  if a=='cancel':require(v==u)
  else:
   require(v!=u and (admin or (not principal and x.owner==u)))
   if a=='reject':note=txt(d.get('note'),500)
   else:
    require(a=='approve' and d.get('checked') is True,'تحققي من التكليف أولًا',422)
    require(x.owner==r['previous'] and v!=x.owner and (s==c or directory(x).get(s)==r['label']),'تغيّر المسؤول أو النطاق. يلزم طلب جديد',409)
    if principal:
     require(d.get('confirm')==x.club['name'],'اكتبي اسم النادي كما يظهر للتأكيد',422)
     db.execute("UPDATE clubs SET owner=? WHERE id=?",(v,c))
     db.execute('UPDATE grants SET revoked=1 WHERE c=?',(c,))
     db.execute("UPDATE members SET position='قيادة سابقة' WHERE c=? AND user=? AND unit=?",(c,x.owner,c))
     db.execute("INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,'قيادة النادي',?) ON CONFLICT(c,user,unit) DO UPDATE SET state='active',position=excluded.position,since=excluded.since,until=''",(c,v,c,today()))
    else:
     ps=d.get('rights');require(isinstance(ps,list) and all(isinstance(p,str) for p in ps))
     import me
     until=txt(d.get('until',''),10,False);expires=me.end_of(until)
     x.authorize_grant(s,ps,expires)
     db.execute("INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,'عضو',?) ON CONFLICT(c,user,unit) DO UPDATE SET state='active',until=''",(c,v,s,today()))
     role=uid();g=uid()
     db.execute("INSERT INTO roles VALUES(?,?,?,?)",(role,c,txt(d.get('title'),80)+' · '+role[:6],js(ps)))
     db.execute("INSERT INTO grants VALUES(?,?,?,?,?,?,?,0)",(g,c,v,s,role,u,expires))
     db.execute('INSERT INTO teams VALUES(?,?)',(g,r['kind']))
  db.execute('UPDATE leadership SET state=?,decider=?,decided=?,note=?,delegation=? WHERE id=?',(a,u,now(),note,g,i))
 log(db,c,u,'leadership.'+a,i)
 return dict(id=i)
