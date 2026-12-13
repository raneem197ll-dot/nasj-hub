"""لوحة المؤشرات ورؤى المهارات والشراكات وتقارير الأثر. كل رقم له مصدر ومعادلة."""
import io,json,base64
from collections import Counter,defaultdict
from store import *
import community
from enterprise import *

MIN_SAMPLE=5  # أقل عينة قبل عرض أي تحليل أداء (دقة وخصوصية)
OFFER_EXTRA=dict(workshop='ورشة',bootcamp='معسكر',visit='زيارة ميدانية',mentoring='إرشاد',case='دراسة حالة',training='فرصة تدريبية')
community.OFFERS.update(OFFER_EXTRA)

def base_rows(db,firm):
 return rows(db,'SELECT e.id,e.challenge,e.student,e.created,e.result,c.title,c.rubric,c.due FROM entries e JOIN challenges c ON c.id=e.challenge WHERE c.issuer=?',firm)
def decided(db,firm):
 """وقت اعتماد كل مشاركة (آخر إصدار)."""
 return {r['entry']:r['s'] for r in rows(db,'SELECT v.entry,max(v.stamp) s FROM evaluation_versions v JOIN entries e ON e.id=v.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? GROUP BY v.entry',firm)}
def mean(a):return round(sum(a)/len(a),1) if a else None

WIDGETS=[('active','التحديات النشطة'),('submissions','المشاركات'),('pending','بانتظار التقييم'),('late','متأخرة'),('evaluated','قُيّمت'),('outstanding','أعمال مميزة'),('drafts','المسودات'),('quality','اكتمال الملاحظات'),('turnaround','زمن الرد')]
def dashboard(x,days):
 db=x.db;days=int(days) if str(days) in ('30','90','365','0') else 30
 since=now()-days*86400 if days else 0;span='منذ البداية' if not days else 'آخر %d يومًا'%days
 es=base_rows(db,x.firm);done=decided(db,x.firm)
 period=[e for e in es if e['created']>=since]
 graded=[dict(e,r=j(e['result'],{})) for e in es if e['result'] and done.get(e['id'],e['created'])>=since]
 pending=[e for e in es if not e['result']]
 late=[e for e in pending if now()-e['created']>LATE]
 challenges=[challenge_view(db,t) for t in rows(db,'SELECT * FROM challenges WHERE issuer=?',x.firm)]
 active=[c for c in challenges if c['phase']=='active']
 drafts=[dict(key=r['key'],title=j(r['data'],{}).get('title') or 'بدون عنوان',updated=r['updated']) for r in rows(db,"SELECT key,data,updated FROM company_notes WHERE issuer=? AND key LIKE 'draft-%' ORDER BY updated DESC",x.firm)]
 top=[e for e in graded if e['r'].get('total',0)>=85]
 commented=[e for e in graded if e['r'].get('scores') and all(e['r'].get('comments') or [''])]
 detailed=[e for e in graded if e['r'].get('scores')]
 hours=sorted((done[e['id']]-e['created'])/3600 for e in graded if e['id'] in done)
 values=dict(
  active=(len(active),'تحديات منشورة لم يمضِ موعدها وغير متوقفة','سجل التحديات','الآن','challenges'),
  submissions=(len(period),'عدد المشاركات المستلمة','سجل المشاركات',span,'queue:all'),
  pending=(len(pending),'مشاركات بلا نتيجة معتمدة','سجل المشاركات','الآن','queue:open'),
  late=(len(late),'بلا نتيجة بعد ٤٨ ساعة من الاستلام','وقت الاستلام','الآن','queue:late'),
  evaluated=(len(graded),'نتائج اعتُمدت','سجل إصدارات التقييم',span,'queue:done'),
  outstanding=(len(top),'نتيجة معتمدة ٨٥ من ١٠٠ فأعلى','سجل النتائج',span,'queue:done:high'),
  drafts=(len(drafts),'تحديات لم تُنشر','مسودات منشئ التحديات','الآن','builder'),
  quality=(None if not detailed else round(100*len(commented)/len(detailed)),'النسبة المئوية للتقييمات التي لكل معيار فيها ملاحظة','بطاقات التقييم المعتمدة',span,'queue:done'),
  turnaround=(None if not hours else round(hours[len(hours)//2]),'وسيط الساعات من الاستلام إلى الاعتماد','وقت الاستلام والاعتماد',span,'queue:done'))
 pref=prefs(db,x.u,x.firm);order=pref.get('order') or [];hidden=set(pref.get('hidden') or [])
 kpis=[dict(id=k,label=n,value=values[k][0],unit={'quality':'%','turnaround':' ساعة'}.get(k,''),formula=values[k][1],source=values[k][2],period=values[k][3],drill=values[k][4],hidden=k in hidden) for k,n in WIDGETS]
 kpis.sort(key=lambda w:order.index(w['id']) if w['id'] in order else len(order)+[k for k,_ in WIDGETS].index(w['id']))
 todo=[]
 if 'approve' in x.perms:
  n=one(db,"SELECT count(*) n FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND s.state='submitted' AND e.result IS NULL",x.firm)['n']
  if n:todo.append(dict(text='%d تقييم بانتظار اعتمادك'%n,go='queue:submitted'))
  n=one(db,"SELECT count(*) n FROM appeals p JOIN entries e ON e.id=p.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND p.state='open'",x.firm)['n']
  if n:todo.append(dict(text='%d اعتراض بانتظار الرد'%n,go='appeals'))
 if 'assign' in x.perms:
  n=one(db,'SELECT count(*) n FROM entries e JOIN challenges c ON c.id=e.challenge LEFT JOIN review_state s ON s.entry=e.id WHERE c.issuer=? AND e.result IS NULL AND s.assignee IS NULL',x.firm)['n']
  if n:todo.append(dict(text='%d مشاركة غير موزعة'%n,go='queue:new'))
 mine=loads(db,x.firm).get(x.u,0)
 if mine:todo.append(dict(text='%d مشاركة موزعة عليك'%mine,go='queue:mine'))
 soon=[c for c in active if (dt.date.fromisoformat(c['due'])-dt.date.fromisoformat(today())).days<=3]
 for c in soon[:3]:todo.append(dict(text='«%s» يغلق %s'%(c['title'],c['due']),go='challenge:'+c['id']))
 trend=Counter(dt.datetime.fromtimestamp(e['created'],ZoneInfo('Asia/Riyadh')).strftime('%Y-%m') for e in es)
 return dict(kpis=kpis,todo=todo,days=days,drafts=drafts[:5],trend=[dict(month=m,n=trend[m]) for m in sorted(trend)[-6:]],
  outstanding=[dict(id=e['id'],title=e['title'],total=e['r']['total']) for e in sorted(top,key=lambda e:-e['r']['total'])[:5]] if 'review' in x.perms and {'assign','approve'}&x.perms else [],
  computed=now())

def skills_report(db,firm,since=0,until=None):
 until=until or now()+1
 es=[e for e in base_rows(db,firm) if since<=e['created']<until]
 metas={};by_skill=defaultdict(list);by_challenge=defaultdict(list);crit=defaultdict(list);notes=defaultdict(Counter);targets=defaultdict(list)
 for e in es:
  m=metas.setdefault(e['challenge'],meta(db,e['challenge']));r=j(e['result'],None)
  by_challenge[e['challenge']].append((e,r))
  if not r:continue
  for s in m['skills']:
   by_skill[s].append(r['total']);targets[s].append(m['pass_mark'])
  for k,(name,w) in enumerate(j(e['rubric'],[])):
   if r.get('scores') and k<len(r['scores']):
    pct=100*r['scores'][k]/w;crit[name].append(pct)
    c=(r.get('comments') or [''])[k] if k<len(r.get('comments') or []) else ''
    if pct<60 and c:notes[name][c]+=1
 skills=[]
 for s,v in sorted(by_skill.items(),key=lambda kv:-len(kv[1])):
  enough=len(v)>=MIN_SAMPLE;target=mean(targets[s]);avg=mean(v) if enough else None
  skills.append(dict(skill=s,n=len(v),enough=enough,mean=avg,target=target if enough else None,gap=enough and round(target-avg,1) or (0 if enough else None),
   passed=round(100*sum(a>=t for a,t in zip(v,targets[s]))/len(v)) if enough else None,
   buckets=[sum(lo<=a<hi for a in v) for lo,hi in ((0,50),(50,70),(70,85),(85,101))] if enough else []))
 criteria=sorted([dict(name=k,n=len(v),mean=mean(v),common=[t for t,c in notes[k].most_common(3) if c>=2]) for k,v in crit.items() if len(v)>=MIN_SAMPLE],key=lambda c:c['mean'])
 challenges=[]
 for i,v in by_challenge.items():
  scores=[r['total'] for _,r in v if r];t=v[0][0];m=metas[i];flags=[]
  if len(scores)>=MIN_SAMPLE:
   avg=mean(scores);spread=(sum((a-avg)**2 for a in scores)/len(scores))**.5
   rate=sum(a>=m['pass_mark'] for a in scores)/len(scores)
   if rate<.3:flags.append('أقل من ٣٠٪ اجتازوا: راجعي وضوح التعليمات أو المستوى')
   if rate>.95:flags.append('شبه الجميع اجتاز: قد لا يميّز التحدي المستويات')
   if spread<6:flags.append('الدرجات متقاربة جدًا: أضيفي مستويات أداء أوضح')
  challenges.append(dict(id=i,title=t['title'],entries=len(v),evaluated=len(scores),difficulty=round(100-mean(scores)) if len(scores)>=MIN_SAMPLE else None,flags=flags))
 advice=[]
 for c in criteria[:3]:
  if c['mean']<65:
   advice.append(dict(kind='workshop',title='ورشة: '+c['name'],why='متوسط المعيار %s من ١٠٠ في %d تقييمًا'%(c['mean'],c['n'])))
 for s in skills:
  if s['enough'] and s['gap']>0:
   advice.append(dict(kind='bootcamp',title='برنامج تأسيسي: '+s['skill'],why='المتوسط أقل من حد الاجتياز المستهدف بـ %s نقطة'%s['gap']))
   advice.append(dict(kind='case',title='تحدٍ تأسيسي أو دراسة حالة مع نادٍ: '+s['skill'],why='تدريب قبل التحدي القادم على المهارة نفسها'))
 return dict(skills=skills,criteria=criteria,challenges=sorted(challenges,key=lambda c:-c['entries']),advice=advice[:6],min_sample=MIN_SAMPLE,sample=sum(1 for e in es if e['result']),
  note='تعكس هذه الأرقام من شارك في تحدياتك فقط، ولا تمثل مخرجات الجامعة أو سوق العمل كله.')

# ───── الشراكات: نفس مركز الشراكات الذي تراجعه الأندية والإدارة ─────
def opportunities(x):
 x.need('partners')
 items=rows(x.db,'SELECT p.id,p.c,c.name club,p.kind,p.message,p.amount,p.state,p.created,l.commitments,l.outcomes FROM partner_links l JOIN partners p ON p.id=l.partner LEFT JOIN clubs c ON c.id=p.c WHERE l.firm=? ORDER BY p.created DESC',x.firm)
 return dict(items=items,kinds=community.OFFERS,states=community.PARTNER_STATES,clubs=rows(x.db,'SELECT id,name FROM clubs ORDER BY name'),sandbox=x.sandbox)
def opportunity_act(x,d):
 x.need('partners');db=x.db
 if d['action']=='offer':
  kind=d.get('kind');require(kind in community.OFFERS,'اختاري نوع التعاون',422)
  club=txt(d.get('club') or '',60,False);require(not club or one(db,'SELECT id FROM clubs WHERE id=?',club),'النادي غير موجود',404)
  message=txt(d.get('message'),2000);amount=txt(d.get('amount') or '',60,False)
  require(one(db,'SELECT count(*) n FROM partners p JOIN partner_links l ON l.partner=p.id WHERE l.firm=? AND p.created>?',x.firm,now()-86400)['n']<20,'بلغت حد الطلبات اليومي',429)
  u=one(db,'SELECT name,email FROM users WHERE id=?',x.u);i=uid()
  if x.sandbox:
   # تجريبي: لا يصل إلى أي نادٍ أو إدارة.
   club=''
  db.execute('INSERT INTO partners(id,c,org,person,email,phone,kind,amount,message,state,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',(i,club,x.name,u['name'],u['email'],'',kind,amount,message,'new',now()))
  db.execute('INSERT INTO partner_links VALUES(?,?,?,?)',(i,x.firm,txt(d.get('commitments') or '',1000,False),''))
  if not x.sandbox:
   to=community.founders(db)|({one(db,'SELECT owner FROM clubs WHERE id=?',club)['owner']} if club else set())
   for p in to-{x.u}:note(db,p,'partner:'+i,'طلب تعاون من '+x.name,community.OFFERS[kind],'?view=overview&tab=inbox')
  audit(x,'طلب تعاون',i,kind);return dict(id=i)
 require(db.execute('UPDATE partner_links SET commitments=?,outcomes=? WHERE partner=? AND firm=?',(txt(d.get('commitments') or '',1000,False),txt(d.get('outcomes') or '',2000,False),txt(d.get('id')),x.firm)).rowcount,'الطلب غير موجود',404)
 audit(x,'تحديث التزامات ومخرجات',d['id']);return dict(ok=True)

# ───── تقارير الأثر ─────
def bounds(period):
 """'2026-12' شهر، '2026-Q4' ربع، '2026' سنة."""
 tz=ZoneInfo('Asia/Riyadh')
 try:
  if len(period)==4:y=int(period);a,b=(y,1),(y+1,1)
  elif '-Q' in period:
   y,q=period.split('-Q');y=int(y);q=int(q);assert 1<=q<=4
   a=(y,3*q-2);b=(y,3*q+1) if q<4 else (y+1,1)
  else:
   y,m=map(int,period.split('-'));a=(y,m);b=(y,m+1) if m<12 else (y+1,1)
  return int(dt.datetime(*a,1,tzinfo=tz).timestamp()),int(dt.datetime(*b,1,tzinfo=tz).timestamp())
 except (ValueError,AssertionError):require(False,'فترة غير صالحة',422)
def report(x,period):
 x.need('reports');db=x.db;since,until=bounds(period)
 es=[e for e in base_rows(db,x.firm) if since<=e['created']<until]
 results=[j(e['result'],None) for e in es if e['result']]
 ch=[c for c in rows(db,'SELECT c.id,c.title,c.due,(SELECT min(stamp) FROM challenge_versions v WHERE v.challenge=c.id) published FROM challenges c WHERE issuer=?',x.firm) if any(e['challenge']==c['id'] for e in es) or (c['published'] and since<=c['published']<until)]
 students={e['student'] for e in es}
 unis=set()
 for s in students:
  for r in rows(db,"SELECT DISTINCT json_extract(c.info,'$.university') university FROM members m JOIN clubs c ON c.id=m.c WHERE m.user=? AND m.state='active'",s):
   if r['university']:unis.add(r['university'])
 ratings=[r['rating'] for r in rows(db,'SELECT m.rating,e.created FROM entry_meta m JOIN entries e ON e.id=m.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND m.rating IS NOT NULL AND e.created>=? AND e.created<?',x.firm,since,until)]
 offers=rows(db,'SELECT p.kind,p.state,l.outcomes FROM partner_links l JOIN partners p ON p.id=l.partner WHERE l.firm=? AND p.created>=? AND p.created<?',x.firm,since,until)
 skills=skills_report(db,x.firm,since,until)
 metrics=[
  ('المستفيدون',len(students),'طلاب مختلفون أرسلوا مشاركة في الفترة'),
  ('التحديات',len(ch),'تحديات نُشرت أو استقبلت مشاركات في الفترة'),
  ('المشاركات',len(es),'مشاركات مستلمة'),
  ('التقييمات المعتمدة',len(results),'مشاركات الفترة التي لها نتيجة'),
  ('متوسط الدرجة',mean([r['total'] for r in results]) if len(results)>=MIN_SAMPLE else 'العينة غير كافية','من ١٠٠، عند خمس نتائج على الأقل'),
  ('المهارات',len({s['skill'] for s in skills['skills']}),'مهارات مستهدفة لها نتائج'),
  ('الجامعات',len(unis),'جامعات أندية المشاركين المسجلة؛ من لا ينتمي لنادٍ لا يُحتسب'),
  ('طلبات التعاون',len(offers),'طلبات أُنشئت في الفترة'),
  ('التعاونات المقبولة',sum(o['state']=='accepted' for o in offers),'بحالة مقبول'),
  ('رضا المشاركين',mean(ratings) if len(ratings)>=MIN_SAMPLE else 'العينة غير كافية','من ٥، تقييم %d مشاركًا'%len(ratings))]
 return dict(period=period,company=company_row(db,x.firm),metrics=[dict(label=a,value=b,formula=c) for a,b,c in metrics],
  challenges=[dict(title=c['title'],entries=sum(e['challenge']==c['id'] for e in es),evaluated=sum(e['challenge']==c['id'] and bool(e['result']) for e in es)) for c in ch],
  skills=skills['skills'],outcomes=[o['outcomes'] for o in offers if o['outcomes']],sandbox=x.sandbox,generated=today())
SECTIONS={'metrics':'المؤشرات','challenges':'البرامج والتحديات','skills':'المهارات','outcomes':'مخرجات التعاون'}
def tables(r,wanted):
 out={}
 if 'metrics' in wanted:out['metrics']=(['المؤشر','القيمة','طريقة الاحتساب'],[[m['label'],m['value'],m['formula']] for m in r['metrics']])
 if 'challenges' in wanted:out['challenges']=(['التحدي','المشاركات','المقيّمة'],[[c['title'],c['entries'],c['evaluated']] for c in r['challenges']])
 if 'skills' in wanted:out['skills']=(['المهارة','العينة','المتوسط','المستهدف','نسبة الاجتياز'],[[s['skill'],s['n'],'—' if s['mean'] is None else s['mean'],'—' if s['target'] is None else s['target'],'—' if s['passed'] is None else str(s['passed'])+'%'] for s in r['skills']])
 if 'outcomes' in wanted:out['outcomes']=(['المخرج'],[[o] for o in r['outcomes']])
 return out
def cell(v):
 v=str(v)
 return "'"+v if v[:1] in ('=','+','-','@') else v
def export_report(x,period,fmt,wanted):
 import documents
 r=report(x,period);wanted=[w for w in (wanted or '').split(',') if w in SECTIONS] or list(SECTIONS)
 data=tables(r,wanted);name=r['company']['name'];label='تقرير أثر '+name+' · '+period+(' · بيانات تجريبية' if x.sandbox else '')
 if fmt=='xlsx':
  from openpyxl import Workbook
  from openpyxl.styles import Font,PatternFill,Alignment
  wb=Workbook();wb.remove(wb.active);color=(r['company'].get('color') or '#56633D').lstrip('#')
  for key,(head,body) in data.items():
   ws=wb.create_sheet(SECTIONS[key][:31]);ws.sheet_view.rightToLeft=True
   ws.append([label]);ws.append(head)
   for row in body:ws.append([v if isinstance(v,(int,float)) else cell(v) for v in row])
   ws['A1'].font=Font(bold=True,size=14)
   for c in ws[2]:c.font=Font(bold=True,color='FFFFFF');c.fill=PatternFill('solid',fgColor=color)
   for k,col in enumerate(ws.iter_cols(min_row=2),0):
    ws.column_dimensions[col[0].column_letter].width=min(60,max(14,max(len(str(c.value or '')) for c in col)+2))
    for c in col:c.alignment=Alignment(wrap_text=True,vertical='top')
  b=io.BytesIO();wb.save(b);return b.getvalue()
 require(fmt=='pdf','الصيغة غير متاحة',422)
 e=documents.esc;color=r['company'].get('color') or '#56633D'
 logo=one(x.db,'SELECT logo FROM companies WHERE firm=?',x.firm)
 img='<img style="height:48px" src="%s">'%documents.uri(logo['logo']) if logo and logo['logo'] else ''
 body=''.join('<h2>%s</h2><table><tr>%s</tr>%s</table>'%(SECTIONS[k],''.join('<th>'+e(h)+'</th>' for h in head),''.join('<tr>'+''.join('<td>'+e(v)+'</td>' for v in row)+'</tr>' for row in rows_) or '<tr><td colspan="%d">لا بيانات في الفترة</td></tr>'%len(head)) for k,(head,rows_) in data.items())
 return documents.pdf('<html dir="rtl" lang="ar"><meta charset="utf-8"><style>@page{size:A4;margin:18mm;@bottom-center{content:"أُنشئ عبر نَسْج · %s";font-size:9px;color:#666}}body{font-family:"Noto Naskh Arabic","Noto Sans Arabic",sans-serif;font-size:12px;color:#1e2016}h1{font-size:20px;border-bottom:3px solid %s;padding-bottom:6px}h2{font-size:14px;color:%s;margin-top:22px}table{width:100%%;border-collapse:collapse}th,td{border:1px solid #d8d6ca;padding:6px;text-align:right;vertical-align:top}th{background:%s;color:#fff}</style>%s<h1>%s</h1>%s</html>'%(r['generated'],color,color,color,img,e(label),body))
def previous_period(kind):
 d=dt.date.fromisoformat(today()).replace(day=1)-dt.timedelta(days=1)
 if kind=='monthly':return d.strftime('%Y-%m')
 first=dt.date.fromisoformat(today())
 if kind=='quarterly':
  q=(first.month-1)//3;return '%d-Q%d'%((first.year,q) if q else (first.year-1,4))
 return str(first.year-1)
def schedules(db,firm,people):
 """تذكير بتقرير الفترة المنتهية. يعمل عند فتح المساحة، لا بمهمة خلفية."""
 for r in rows(db,'SELECT * FROM report_schedules WHERE firm=?',firm):
  p=previous_period(r['period'])
  if r['last']==p:continue
  db.execute('UPDATE report_schedules SET last=? WHERE firm=? AND period=?',(p,firm,r['period']))
  for m in people:note(db,m['user'],'report:'+firm+':'+p,'تقرير الأثر جاهز: '+p,'افتحيه وصدّريه','?view=overview&tab=company&s=reports&period='+p)
