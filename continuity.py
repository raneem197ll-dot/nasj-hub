from store import *

def launch(x,d,modify):
 plan=one(x.db,'SELECT * FROM studio WHERE c=? AND id=?',x.c,txt(d['id']))
 require(plan and (x.superuser or x.u in [plan['creator'],x.owner]))
 require(plan['revision']==d['revision'],'تغيّرت المسودة، افتحيها مجددًا',409)
 require(not one(x.db,'SELECT program FROM studio_program WHERE studio=?',plan['id']),'للبرنامج سجل تنفيذ موجود',409)
 p=modify(x,{**d,'a':'program','title':plan['title'],'day':plan['due']})
 x.db.execute('INSERT INTO studio_program VALUES(?,?,?,?,?)',(plan['id'],p,plan['revision'],x.u,now()))
 return p

def sync_task(x,p,o,b,state):
 db=x.db
 if state=='submitted':
  db.execute("UPDATE records SET deleted=1 WHERE c=? AND json_extract(body,'$.output')=? AND target!=?",(x.c,o['id'],b['by']))
  db.execute("UPDATE records SET state='submitted',rev=rev+1 WHERE c=? AND json_extract(body,'$.output')=? AND target=? AND deleted=0",(x.c,o['id'],b['by']))
 if state=='returned' and b.get('by'):
  db.execute("UPDATE records SET state='returned',rev=rev+1 WHERE c=? AND json_extract(body,'$.output')=? AND target=? AND deleted=0",(x.c,o['id'],b['by']))

def followup(x,p,o,kind,assignees):
 s=o['spec'];db=x.db
 require(x.can('programs',p['org']) and o['state']!='approved')
 review=o['state']=='submitted'
 users=({s['reviewer']}&x.active if review else assignees(x,s)-{s['reviewer']})
 require(users,'راجعي التوزيع، لا يوجد مستلم نشط مستقل عن المراجع',422)
 sent=0
 for u in users:
  last=one(db,'SELECT stamp FROM followups WHERE o=? AND person=? AND kind=? AND version=?',o['id'],u,kind,o['version'])
  if last and now()-last['stamp']<86400:continue
  if kind=='task' and one(db,"SELECT id FROM records WHERE c=? AND target=? AND deleted=0 AND json_extract(body,'$.output')=?",x.c,u,o['id']):continue
  msg=('مراجعة ' if review else 'استكمال ')+s['title']+' · '+p['title']
  db.execute('INSERT OR REPLACE INTO followups VALUES(?,?,?,?,?)',(o['id'],o['version'],u,kind,now()))
  db.execute('INSERT INTO inbox VALUES(?,?,?,?,?,?)',(uid(),x.c,u,o['id'],msg,now()))
  if kind=='task':record(db,x.c,p['org'],'task',msg,u,x.u,dict(output=o['id'],program=p['id'],due=s['due'],skill=s['title'],points=0))
  sent+=1
 return sent

def batch(x,d,geto,assignees):
 items=d['items'];kind=d['kind'];require(kind in ('task','remind') and 0<len(items)<=500,'اختاري من ١ إلى ٥٠٠ مخرج',422)
 count=0
 for k,v in items.items():
  p,o=geto(x,k)
  require(o['version']==v,'تغيّر أحد المخرجات، حدّثي القائمة',409)
  count+=followup(x,p,o,kind,assignees)
 log(x.db,x.c,x.u,kind+' batch',str(count),js(items))
 return dict(count=count)
