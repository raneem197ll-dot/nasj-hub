from store import *

def report(db):
 firms=rows(db,"SELECT user,name FROM firms WHERE user NOT LIKE 'sbx-%' ORDER BY name")
 for f in firms:
  f['challenges']=rows(db,'SELECT t.id,t.title,p.challenge IS NOT NULL paused FROM challenges t LEFT JOIN paused p ON p.challenge=t.id WHERE t.issuer=?',f['user'])
 users=rows(db,'SELECT u.id,u.name,u.email,EXISTS(SELECT 1 FROM work_access w WHERE w.user=u.id) access,EXISTS(SELECT 1 FROM firms f WHERE f.user=u.id) firm FROM users u WHERE u.id NOT LIKE \'sbx-%\' ORDER BY u.name')
 history=rows(db,"SELECT * FROM (SELECT u.name actor,a.action,a.target,a.detail,a.stamp FROM platform_log a JOIN users u ON u.id=a.actor UNION ALL SELECT u.name,a.action,c.name,a.details,a.ts FROM audit a JOIN clubs c ON c.id=a.c JOIN users u ON u.id=a.actor) ORDER BY stamp DESC LIMIT 60")
 for account in users:
  account['held']=bool(one(db,'SELECT person FROM account_hold WHERE person=?',account['id']))
  account['protected']=is_creator(account['id'],db)
 decisions=rows(db,"SELECT e.id,c.title,f.name,e.created,e.result,e.work,c.rubric FROM entries e JOIN challenges c ON e.challenge=c.id JOIN firms f ON f.user=c.issuer WHERE f.user NOT LIKE 'sbx-%' ORDER BY e.created DESC")
 for r in decisions:
  r['history']=rows(db,'SELECT version,reason,stamp,result FROM evaluation_versions WHERE entry=? ORDER BY version DESC',r['id'])
  r['version']=digest(r['result'] or '')
 return dict(decisions=decisions,firms=firms,accounts=users,history=history,restore=[z['c'] for z in rows(db,'SELECT c FROM club_restore')])

def correct(db,u,d):
 a=txt(d.get('action'));i=txt(d.get('id'));reason=txt(d.get('reason'),300)
 if a=='company':
  account=one(db,'SELECT email FROM users WHERE id=? AND password IS NOT NULL',i)
  require(account and i!=u and not is_creator(i,db) and not one(db,'SELECT person FROM account_hold WHERE person=?',i))
  require(account['email']==txt(d.get('confirm')).lower(),'تأكدي من بريد ممثل الشركة',422)
  require(not one(db,'SELECT user FROM firms WHERE user=?',i),'الشركة مفعّلة بالفعل',409)
  require(not one(db,'SELECT id FROM entries WHERE student=?',i),'للحساب تسليمات سابقة. استخدمي حسابًا مستقلًا للشركة',409)
  name=txt(d.get('name'))
  db.execute('INSERT INTO firms VALUES(?,?)',(i,name))
  db.execute('DELETE FROM work_access WHERE user=?',(i,))
  db.execute('DELETE FROM sessions WHERE user=?',(i,))
  reason=name+' · '+reason
 elif a in ('hold','release'):
  require(not is_creator(i,db) and i!=u and one(db,'SELECT id FROM users WHERE id=?',i))
  if a=='hold':
   db.execute('INSERT OR REPLACE INTO account_hold VALUES(?,?,?,?)',(i,u,reason,now()))
   db.execute('DELETE FROM sessions WHERE user=?',(i,))
  else:db.execute('DELETE FROM account_hold WHERE person=?',(i,))
 elif a=='reopen':
  r=one(db,'SELECT e.result,c.issuer,c.rubric FROM entries e JOIN challenges c ON c.id=e.challenge WHERE e.id=?',i)
  require(r and r['result'] and digest(r['result'])==d.get('version'),'تغيّرت النتيجة أو أعيد فتحها',409)
  version=one(db,'SELECT COALESCE(max(version),0) n FROM evaluation_versions WHERE entry=?',i)['n']
  if not version:db.execute('INSERT INTO evaluation_versions VALUES(?,?,?,?,?,?,?)',(i,1,r['issuer'],now(),r['result'],r['rubric'],reason))
  else:db.execute('UPDATE evaluation_versions SET reason=? WHERE entry=? AND version=?',(reason,i,version))
  db.execute('UPDATE entries SET result=NULL WHERE id=?',(i,))
  db.execute('DELETE FROM shortlist WHERE entry=?',(i,))
 elif a=='restore':
  old=one(db,'SELECT * FROM club_restore WHERE c=?',i)
  require(old and js(one(db,'SELECT name,info,open FROM clubs WHERE id=?',i))==old['after'],'تغيّرت البيانات. حدّثي الصفحة',409)
  b=json.loads(old['before'])
  db.execute('UPDATE clubs SET name=?,info=?,open=? WHERE id=?',(b['name'],b['info'],b['open'],i))
  db.execute('DELETE FROM club_restore WHERE c=?',(i,))
 elif a=='rename':
  require(db.execute('UPDATE firms SET name=? WHERE user=? AND name=?',(txt(d.get('name')),i,txt(d.get('old')))).rowcount,'تغير اسم الشركة',409)
 elif a in ('pause','resume'):
  require(one(db,'SELECT id FROM challenges WHERE id=?',i))
  db.execute('INSERT OR IGNORE INTO paused VALUES(?)' if a=='pause' else 'DELETE FROM paused WHERE challenge=?',(i,))
 elif a in ('enable','disable','signout'):
  require(one(db,'SELECT id FROM users WHERE id=?',i))
  if a=='signout':
   require(i!=u and not is_creator(i,db))
   db.execute('DELETE FROM sessions WHERE user=?',(i,))
  else:
   require(not one(db,'SELECT user FROM firms WHERE user=?',i))
   db.execute('INSERT OR IGNORE INTO work_access VALUES(?)' if a=='enable' else 'DELETE FROM work_access WHERE user=?',(i,))
 else:require(False,'إجراء غير متاح',422)
 db.execute('INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)',(u,a,i,reason,now()))
 return dict(ok=True)
