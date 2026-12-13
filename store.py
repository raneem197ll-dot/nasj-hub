import sqlite3,secrets,time,json,os,hashlib,datetime as dt
from pathlib import Path
from fastapi import HTTPException
from argon2 import PasswordHasher
from zoneinfo import ZoneInfo
ROOT=Path(__file__).resolve().parent
DB=os.getenv('NASJ_DB',str(ROOT/'private'/'nasj.sqlite'))
TEST=os.getenv('NASJ_DEMO')=='1'
ph=PasswordHasher()
rights=dict(view="عرض بيانات النطاق",add="الإضافة",edit="التعديل وإعادة التوزيع",delete="الحذف والاستعادة",export="التصدير",approve="الاعتماد",reject="الرفض والإرجاع",score="التقييم",issue="إصدار الوثائق وإلغاؤها",members="إدارة الأعضاء",finance="إدارة المالية",files="الملفات",reports="التقارير",programs="الخطط والبرامج",roles="إدارة الأدوار والتفويض",audit="سجل العمليات")
def now():return int(time.time())
def today():return dt.datetime.now(ZoneInfo('Asia/Riyadh')).date().isoformat()
def uid():return secrets.token_hex(12)
def digest(s):return hashlib.sha256(s.encode()).hexdigest()
def js(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def require(ok,msg='خارج نطاق صلاحياتك',code=403):
 if not ok: raise HTTPException(code,msg)
def txt(x,n=180,required=True):
 require(isinstance(x,str) and len(x.strip())<=n and (not required or x.strip()),'راجعي الحقول المطلوبة وأطوالها',422)
 return x.strip()
def is_creator(u,db):
 if one(db,'SELECT person FROM founder_invites WHERE person=?',u):return True
 if TEST:return u=='founder'
 ids=os.getenv('NASJ_FOUNDER_IDS','')+','+os.getenv('NASJ_FOUNDER_ID','')
 return bool(u and u in {v.strip() for v in ids.split(',') if v.strip()})
class RequestDB(sqlite3.Connection):
 creator=None
def connect():
 db=sqlite3.connect(DB,factory=RequestDB,timeout=12,check_same_thread=False)
 db.row_factory=sqlite3.Row
 db.execute('PRAGMA foreign_keys=ON')
 return db
def rows(db,q,*params):return [dict(x) for x in db.execute(q,params)]
def one(db,q,*params):return next(iter(rows(db,q,*params)),None)
def init():
 Path(DB).parent.mkdir(parents=True,exist_ok=True)
 db=connect()
 db.executescript((ROOT/'schema.sql').read_text())
 db.execute('PRAGMA journal_mode=WAL')
 from core import bridge
 for r in rows(db,'SELECT id FROM clubs'):bridge(db,r['id'])
 db.commit()
 db.close()
def log(db,c,u,a,t,detail=''):
 db.execute('INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)',(c,u,a,t,detail,now()))
def record(db,c,scope,k,title,target,u,b,state='open'):
 i=uid()
 db.execute('INSERT INTO records VALUES(?,?,?,?,?,?,?,?,?,?,?,1,0)',(i,c,scope,k,title,target,u,state,js(b),now(),now()))
 log(db,c,u,'إضافة '+k,i,title)
 return i
def unit(db,c,parent,k,title,b=None):
 i=uid()
 db.execute('INSERT INTO units VALUES(?,?,?,?,?,?)',(i,c,parent,k,title,js(b or {})))
 return i
class Context:
 def __init__(self,db,c,u):
  self.db,self.c,self.u=db,c,u
  self.club=one(db,'SELECT * FROM clubs WHERE id=?',c)
  require(self.club,'النادي غير موجود',404)
  self.superuser=getattr(db,"creator",None)==u and is_creator(u,db)
  self.owner=self.club['owner']
  self.nodes={x['id']:x for x in rows(db,'SELECT * FROM units WHERE c=?',c)}
  self.ms=rows(db,'SELECT m.*,u.name,u.email,u.student FROM members m JOIN users u ON u.id=m.user WHERE c=?',c)
  self.active={m['user'] for m in self.ms if m['state']=='active'}|{self.owner}
  self.grants=rows(db,'SELECT g.*,r.name,r.rights FROM grants g JOIN roles r ON r.id=g.role AND g.c=r.c WHERE g.c=? AND revoked=0',c)
  self.valid={}
  # Start at ownership and resolve only delegations supported by a live chain.
  for _ in range(len(self.grants)+1):
   count=len(self.valid)
   for g in self.grants:
    if g['id'] in self.valid or g['user'] not in self.active or (g['expires'] and g['expires']<=now()):continue
    if all(self.can(r,g['scope'],g['issuer'],g['expires']) for r in ['roles',*json.loads(g['rights'])]): self.valid[g['id']]=g
   if len(self.valid)==count:break
 def path(self,s):
  chain=[]
  while s!=self.c:
   require(s in self.nodes and s not in chain,'النطاق غير موجود في هذا النادي',403)
   chain.append(s);s=self.nodes[s]['parent']
  return [self.c,*reversed(chain)]
 def can(self,r,s,user=None,until=None):
  user=user or self.u
  chain=self.path(s)
  if user==self.owner or (user==self.u and self.superuser) or (until is not None and is_creator(user,self.db)):return True
  return any(g['user']==user and g['scope'] in chain and r in json.loads(g['rights']) and (until is None or not g['expires'] or (until>0 and until<=g['expires'])) for g in self.valid.values())
 def need(self,r,s):require(self.can(r,s))
 def ownunit(self,s):return any(m['user']==self.u and m['state']=='active' and s in self.path(m['unit']) for m in self.ms) or self.u==self.owner
 def read(self,r):
  if r['c']!=self.c:return False
  s=r['scope']
  if r['deleted'] and not self.can('delete',s):return False
  if r['kind']=='finance':return self.can('finance',s)
  if r['kind']=='file':return self.can('files',s)
  if r['kind']=='report':return self.can('reports',s)
  if r['kind']=='document':return r['target']==self.u or self.can('issue',s)
  if r['kind']=='application':return r['target']==self.u or self.can('members',s)
  if r['kind'] in ('announcement','meeting') and self.ownunit(s):return True
  return r['target']==self.u or self.can('view',s) or any(self.can(k,s) for k in ['approve','reject','score'])
 def authorize_grant(self,scope,perms,exp):
  self.need('roles',scope)
  require(perms and set(perms)<=rights.keys(),'صلاحيات غير صالحة',422)
  require(all(self.can(p,scope,until=exp) for p in ['roles',*perms]),'لا يمكن تفويض صلاحية أو مدة تتجاوز تفويضك')
