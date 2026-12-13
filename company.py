from store import *
import re
def notes(db,u):
 return {r['key']:dict(rev=r['rev'],updated=r['updated'],data=json.loads(r['data'])) for r in rows(db,'SELECT * FROM company_notes WHERE issuer=?',u)}
def note_action(db,u,d):
 key=txt(d.get('key'))
 require(re.fullmatch(r'(draft|review|rubric)-[a-zA-Z0-9-]{1,70}',key),'مفتاح غير صالح',422)
 if key.startswith('review-'):
  require(one(db,'SELECT e.id FROM entries e JOIN challenges c ON c.id=e.challenge WHERE e.id=? AND c.issuer=? AND e.result IS NULL',key[7:],u),'التقييم مغلق أو غير متاح',409)
 old=one(db,'SELECT rev FROM company_notes WHERE issuer=? AND key=?',u,key)
 rev=old['rev'] if old else 0
 require(d.get('rev')==rev,'تغيّرت المسودة في نافذة ثانية. انسخي تعديلاتك ثم حدّثي الصفحة.',409)
 if d['action']=='discard':
  db.execute('DELETE FROM company_notes WHERE issuer=? AND key=?',(u,key));return dict(rev=0)
 obj=d.get('data')
 require(isinstance(obj,dict) and len(js(obj))<40000,'المسودة كبيرة',422)
 db.execute('INSERT OR REPLACE INTO company_notes VALUES(?,?,?,?,?)',(u,key,rev+1,now(),js(obj)))
 return dict(rev=rev+1)
def before_publish(db,u,d):
 key=d.get('key')
 if not key:return
 require(re.fullmatch(r'draft-[a-zA-Z0-9-]{1,70}',key))
 prior=one(db,'SELECT challenge FROM published_once WHERE issuer=? AND nonce=?',u,key)
 if prior:return prior['challenge']
 row=one(db,'SELECT rev FROM company_notes WHERE issuer=? AND key=?',u,key)
 require(row and row['rev']==d.get('rev'),'احفظي أحدث نسخة قبل النشر',409)
def brief(db,u,d,i):
 meta={k:txt(d.get(k,''),n,False) for k,n in [('skill',120),('deliver',650),('effort',70),('level',70)]}
 meta.update(blind=d.get('blind') is True,auto=bool(d.get('answer','').strip()))
 db.execute('INSERT INTO briefs VALUES(?,?)',(i,js(meta)))
 if d.get('key'):
  db.execute('INSERT INTO published_once VALUES(?,?,?)',(u,d['key'],i))
  db.execute('DELETE FROM company_notes WHERE issuer=? AND key=?',(u,d['key']))
def alias(k):return 'مشاركة '+digest(k)[:7].upper()
def overview(db,u,firm,week,today):
 tasks=rows(db,"SELECT c.id,c.title,c.details,c.due,c.rubric,f.name,c.issuer,b.info,p.challenge IS NOT NULL AS paused FROM challenges c JOIN firms f ON f.user=c.issuer LEFT JOIN briefs b ON b.id=c.id LEFT JOIN paused p ON c.id=p.challenge WHERE (?=0 AND c.id NOT IN (SELECT challenge FROM challenge_meta) AND c.issuer NOT IN (SELECT firm FROM companies WHERE sandbox=1)) OR c.issuer=? ORDER BY c.rowid DESC",int(bool(firm)),u)
 by={}
 for t in tasks:
  t['info']=json.loads(t.get('info') or '{}');t['rubric']=json.loads(t['rubric']);t['entries']=[];by[t['id']]=t
 for r in rows(db,"SELECT e.id,e.challenge,e.work,e.result,e.created,u.name,s.selected FROM entries e JOIN challenges c ON e.challenge=c.id JOIN users u ON e.student=u.id LEFT JOIN shortlist s ON e.id=s.entry WHERE (?=1 AND c.issuer=?) OR (?=0 AND e.student=?) ORDER BY e.created,e.rowid",int(bool(firm)),u,int(bool(firm)),u):
  t=by.get(r['challenge'])
  if not t:continue
  if not firm:r.pop('selected')
  elif t['info'].get('blind') and not r['result']:r['name']=alias(r['id'])
  if firm:r['version']=one(db,'SELECT COALESCE(max(version),0) n FROM evaluation_versions WHERE entry=?',r['id'])['n']
  if firm and not r['result'] and r['version']:
   r['returned']=one(db,'SELECT reason FROM evaluation_versions WHERE entry=? AND version=?',r['id'],r['version'])['reason']
  t['entries'].append(r)
 return dict(queue=desk(db,u) if firm else [],tasks=tasks,firm=firm,today=today,left=week,notes=notes(db,u) if firm else {})
def export_rows(db,u,key,only):
 table=[]
 for r in rows(db,"SELECT e.id,t.title,u.name,e.result,s.selected,b.info,t.rubric FROM challenges t JOIN entries e ON e.challenge=t.id JOIN users u ON u.id=e.student LEFT JOIN shortlist s ON s.entry=e.id LEFT JOIN briefs b ON t.id=b.id WHERE t.issuer=? AND (?='' OR t.id=?) AND (?=0 OR s.selected=1)",u,key,key,only):
  v=json.loads(r['result'] or '{}')
  person=alias(r['id']) if json.loads(r['info'] or '{}').get('blind') and not v else r['name']
  details=' | '.join(f'{k} {score}/{w}' for (k,w),score in zip(json.loads(r['rubric']),v.get('scores',[])))
  table.append([r['title'],person,str(v.get('total','بانتظار التقييم')),details,v.get('note',''),'نعم' if r['selected'] else 'لا'])
 return table

def breakdown(rules,d):
 scores=[];missing=[];comments=[]
 for j,(name,limit) in enumerate(rules):
  raw=str(d.get('g'+str(j),'')).strip()
  valid=raw.isdecimal() and len(raw)<=3 and int(raw)<=limit
  if not valid:missing.append(name)
  scores.append(int(raw) if valid else 0)
  comments.append(txt(d.get('feedback'+str(j),''),400,False))
 ranked=sorted(range(len(scores)),key=lambda i:scores[i]/max(1,rules[i][1]))
 return dict(scores=scores,total=sum(scores),missing=missing,comments=comments,
  highest=rules[ranked[-1]][0],lowest=rules[ranked[0]][0])

def desk(db,u):
 out=[]
 for row in rows(db,"SELECT e.id,e.created,c.rubric,n.data,EXISTS(SELECT 1 FROM evaluation_versions v WHERE v.entry=e.id) returned FROM entries e JOIN challenges c ON e.challenge=c.id LEFT JOIN company_notes n ON n.issuer=c.issuer AND n.key='review-'||e.id WHERE c.issuer=? AND e.result IS NULL ORDER BY e.created,e.id",u):
  rules=json.loads(row['rubric']);summary=breakdown(rules,json.loads(row['data'] or '{}'))
  age=max(0,(now()-row['created'])//3600)
  bucket='returned' if row['returned'] else 'late' if age>=48 else 'draft' if row['data'] else 'fresh'
  out.append(dict(id=row['id'],bucket=bucket,hours=age,late=age>=48,done=len(rules)-len(summary['missing']),count=len(rules)))
 return sorted(out,key=lambda v:('returned','late','draft','fresh').index(v['bucket']))
