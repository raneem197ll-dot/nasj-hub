"""تجربة استكشافية معزولة: شركة وطلاب وموظفون مصطنعون لصاحبة التجربة وحدها.

لا تظهر لأي طالب آخر، ولا تستهلك الفرص الأسبوعية، ولا ترسل طلبات للأندية.
"""
import random
from store import *
from enterprise import is_sandbox,put_state,meta,js
import ai

def fid(u):return 'sbx-'+digest(u)[:12]
def exists(db,u):return bool(one(db,'SELECT user FROM firms WHERE user=?',fid(u)))
def person(db,i,name):
 db.execute('INSERT OR IGNORE INTO users(id,email,name,student,password) VALUES(?,?,?,?,NULL)',(i,i+'@sandbox.invalid',name,i))
def wipe(db,firm):
 ids="SELECT id FROM challenges WHERE issuer=?"
 entries="SELECT id FROM entries WHERE challenge IN (%s)"%ids
 for t in ['appeals','annotations','calibration','review_state','entry_meta','shortlist','evaluation_versions']:
  db.execute('DELETE FROM %s WHERE entry IN (%s)'%(t,entries),(firm,))
 db.execute('DELETE FROM entry_files WHERE challenge IN (%s)'%ids,(firm,))
 db.execute('DELETE FROM entries WHERE challenge IN (%s)'%ids,(firm,))
 for t,col in [('challenge_meta','challenge'),('challenge_versions','challenge'),('paused','challenge'),('briefs','id')]:
  db.execute('DELETE FROM %s WHERE %s IN (%s)'%(t,col,ids),(firm,))
 db.execute('DELETE FROM published_once WHERE issuer=?',(firm,))
 db.execute('DELETE FROM challenges WHERE issuer=?',(firm,))
 db.execute('DELETE FROM partners WHERE id IN (SELECT partner FROM partner_links WHERE firm=?)',(firm,))
 for t,col in [('partner_links','firm'),('company_notes','issuer'),('canned','firm'),('company_members','firm'),('company_invites','firm'),('company_prefs','firm'),('company_audit','firm'),('report_schedules','firm')]:
  db.execute('DELETE FROM %s WHERE %s=?'%(t,col),(firm,))
def create(db,u,reset=False):
 firm=fid(u)
 if exists(db,u) and not reset:return dict(firm=firm)
 wipe(db,firm)
 person(db,firm,'شركة تجريبية')
 db.execute('INSERT OR IGNORE INTO firms VALUES(?,?)',(firm,'شركة تجريبية · بيانات مصطنعة'))
 db.execute('INSERT OR REPLACE INTO companies(firm,sector,about,website,domain,skills,sandbox,owner,created) VALUES(?,?,?,?,?,?,1,?,?)',(firm,'تقنية','بيانات مصطنعة للتجربة.','','sandbox.invalid',js(['التسويق','التحليل المالي','تجربة المستخدم']),u,now()))
 db.execute("INSERT INTO company_members VALUES(?,?,'admin','[]',40,1,?)",(firm,u,now()))
 team=[('a','مقيّمة تسويق (تجريبي)','reviewer',['التسويق']),('b','مقيّم مالي (تجريبي)','reviewer',['التحليل المالي']),('c','معتمدة (تجريبي)','approver',['تجربة المستخدم'])]
 for k,name,role,spec in team:
  person(db,firm+'-'+k,name);db.execute('INSERT INTO company_members VALUES(?,?,?,?,25,1,?)',(firm,firm+'-'+k,role,js(spec),now()))
 students=[firm+'-s%d'%i for i in range(1,13)]
 for i,s in enumerate(students,1):person(db,s,'طالب تجريبي %d'%i)
 rnd=random.Random(7)
 day=dt.date.fromisoformat(today())
 for n,(key,title,offset,done) in enumerate([('business','خطة إطلاق تطبيق طلابي',9,10),('finance','تحليل أداء متجر خلال ربعين',2,7),('design','تحسين شاشة التسجيل في فعالية',14,3),('code','أداة لتنظيم مواعيد المقاعد',-3,8)]):
  t=ai.TEMPLATES[key];i=firm+'-ch%d'%n;rules=[list(r) for r in t['rubric']]
  levels=[[dict(label=l,points=round(w*p)) for l,p in [('يحتاج عملًا',.4),('جيد',.7),('ممتاز',1)]] for _,w in rules]
  db.execute('INSERT INTO challenges VALUES(?,?,?,?,?,?,?)',(i,firm,title,'تحدٍ تجريبي: صف المشكلة، ثم قدّم حلًا قابلًا للتنفيذ مع مبرراته وكيف تقيس نجاحه.',js(rules),(day+dt.timedelta(days=offset)).isoformat(),''))
  data=dict(skills=t['skills'],types=['text','link'],level=t['level'],effort=t['effort'],deliver=t['deliver'],blind=n!=3,mode='staged' if n==1 else 'manual',approval=n==1,autoassign=False,pass_mark=60,levels=levels)
  db.execute("INSERT INTO challenge_meta VALUES(?,?,'published','',1,?)",(i,js(data),now()))
  db.execute('INSERT INTO challenge_versions VALUES(?,1,?,?,?)',(i,u,now()-20*86400,'{}'))
  for k,s in enumerate(students[:10 if n!=2 else 6]):
   e=i+'-e%d'%k;created=now()-rnd.randint(2,14*24)*3600
   work='تحليل الفئة المستهدفة: طلاب السنة الأولى.\n'+t['deliver'].split('\n')[0]+' مع مثال واضح.\nالحل المقترح على ثلاث مراحل، ويقاس النجاح بعدد المستخدمين أسبوعيًا.'
   db.execute("INSERT INTO entries VALUES(?,?,?,?,'sandbox',?,NULL)",(e,i,s,work,created))
   db.execute('INSERT INTO entry_meta VALUES(?,1,?,?,NULL)',(e,js(rules),'[]'))
   if k<done:
    scores=[round(w*rnd.uniform(.35,.98)) for _,w in rules]
    total=sum(scores)
    res=js(dict(scores=scores,comments=['أضف دليلًا على الأرقام.' if sc<w*.6 else 'واضح ومرتب.' for sc,(_,w) in zip(scores,rules)],total=total,note='تقييم تجريبي.',version=1,passed=total>=60))
    db.execute('UPDATE entries SET result=? WHERE id=?',(res,e))
    db.execute("INSERT INTO evaluation_versions VALUES(?,1,?,?,?,?,'')",(e,firm+'-a',min(now(),created+rnd.randint(3,40)*3600),res,js(rules)))
 return dict(firm=firm)
