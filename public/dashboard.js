// اللوحة الموحدة: حساب واحد وكل الأدوار. مكوّنات الموقع الأصلي نفسها (Ua, Zi, Wt, lt, cs, Ji, Dd, Yx)
// مغذّاة من /api/nasj/me/summary و/api/nasj/paths. يُحقن داخل الحزمة الأصلية وقت البناء.
function NasjH(type,props,...kids){return (0,K.jsx)(type,kids.length?{...props,children:kids.length===1?kids[0]:kids}:props||{})}
const NasjStates={pending:'قيد المراجعة',approve:'اعتُمد',reject:'أُعيد مع توضيح',cancel:'ملغي',invited:'دعوة بانتظارك',declined:'رفضتَ الدعوة'}
function nasjPost(path,body){return fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Nasj':'1'},body:JSON.stringify(body)}).then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.detail||'تعذّر تنفيذ العملية.');return d})}
function NasjDashboard(){
 const h=NasjH
 const params=()=>new URLSearchParams(location.search)
 const home=()=>!params().has('ops')&&!params().has('hub')
 const tab=params().get('tab')||'overview'
 const [state,set]=(0,Hn.useState)({data:null,paths:null,acts:null,error:'',out:false})
 const [scope,setScope]=(0,Hn.useState)('all')
 const [note,setNote]=(0,Hn.useState)(null)
 const [busy,setBusy]=(0,Hn.useState)('')
 const [sure,setSure]=(0,Hn.useState)('')
 const [all,setAll]=(0,Hn.useState)(false)
 const [co,setCo]=(0,Hn.useState)(null)
 const [pins,setPins]=(0,Hn.useState)(()=>{try{return JSON.parse(localStorage.getItem('nasj:pins'))||[]}catch{return []}})
 const get=u=>fetch(u,{cache:'no-store'}).then(r=>{if(r.status===401)throw 401;if(!r.ok)throw Error();return r.json()})
 const load=()=>{
  if(!home())return
  get('/api/nasj/companies').then(setCo).catch(()=>{})
  Promise.all([get('/api/nasj/me/summary'),get('/api/nasj/paths'),get('/api/nasj/activities')]).then(([data,paths,acts])=>set({data,paths,acts,error:'',out:false}))
   .catch(x=>set(v=>x===401?{data:null,paths:null,acts:null,error:'',out:true}:{...v,error:'تعذّر تحميل لوحتك. تأكد من الاتصال.'}))
 }
 ;(0,Hn.useEffect)(()=>{load()
  const back=()=>{if(!document.hidden)load()}
  addEventListener('nasj:session',load);document.addEventListener('visibilitychange',back)
  return ()=>{removeEventListener('nasj:session',load);document.removeEventListener('visibilitychange',back)}},[])
 const d=state.data,p=state.paths,acts=state.acts
 ;(0,Hn.useEffect)(()=>{
  const root=document.documentElement
  root.classList.toggle('has-cal',!!d&&(d.meetings.length>0||d.tasks.some(t=>t.due)||!!acts?.items.some(a=>a.mine)))
  root.classList.toggle('has-ach',!!d&&(d.certificates.length+d.documents.length+d.ended.length+(acts?.attended.length||0)>0||d.tasks.some(t=>t.state==='approved')))
  root.classList.toggle('has-req',!!d&&!!p&&(d.requests.length+p.invitations.length+p.manage.length>0))
  if(!home()&&params().get('hub')!=='clubs')return
  const on=params().get('hub')==='clubs'?'clubs':{calendar:'week',activities:'discover',activity:'discover',checkin:'discover',interests:'discover',notifications:'adm-ann',achievements:'achievements',requests:'requests',more:'help',support:'help',inbox:'help',openings:'clubs',club:'clubs'}[tab]||'overview'
  document.querySelectorAll('[data-nav]').forEach(b=>{const x=b.dataset.nav===on;b.classList.toggle('nav-active',x);x?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')})
 })
 if(!home()||state.out||(d?.admin&&!params().has('tab')))return null  // المنشئة ترى مركز التحكم
 if(!d)return h(Ua,null,h(ta,null,state.error?h('span',null,state.error+' ',h('button',{type:'button',className:'btn',onClick:load},'إعادة المحاولة')):'جارٍ تحميل لوحتك…'))

 if(NasjPageTabs.includes(tab))return h(NasjPage,{key:tab,tab})
 const go=path=>window.goNasj(path)
 const to=name=>location.assign('?view=overview'+(name==='overview'?'':'&tab='+name))
 const hub=name=>location.assign('?view=overview&hub='+name)
 const openClub=(c,unit)=>go('?ops='+encodeURIComponent(c)+(unit&&unit!==c?'&unit='+encodeURIComponent(unit):''))
 const openTask=t=>go('?ops='+encodeURIComponent(t.c)+'&view=task')
 const date=x=>x?Ti(x):''
 const run=(key,body,done)=>{setBusy(key);setNote(null);return nasjPost('/api/nasj/paths',body).then(()=>{setNote({ok:true,text:done});setSure('');load();return true}).catch(x=>{setNote({ok:false,text:x.message});return false}).finally(()=>setBusy(''))}
 const confirmBtn=(key,label,body,done)=>h('button',{key,type:'button',className:'btn',disabled:busy===key,onClick:()=>sure===key?run(key,body,done):setSure(key)},busy===key?'جارٍ التنفيذ…':sure===key?'اضغط للتأكيد':label)

 // ── نطاق العرض: كل الأندية، ما أقوده، ما أنا عضو فيه، أو ناد واحد ──
 const inScopeAct=a=>scope==='all'||inScope(a.c)
 const inScope=c=>scope==='all'?true:scope==='leading'?d.clubs.some(x=>x.c===c&&x.leading):scope==='member'?d.clubs.some(x=>x.c===c&&!x.leading):scope===c
 const clubs=d.clubs.filter(c=>inScope(c.c)).sort((a,b)=>(pins.includes(b.c)-pins.includes(a.c))||(b.leading-a.leading)||a.club.localeCompare(b.club,'ar',{numeric:true}))
 const tasks=d.tasks.filter(t=>inScope(t.c)),meetings=d.meetings.filter(m=>inScope(m.c))
 const waiting=d.waiting.filter(t=>inScope(t.c)),inbox=d.inbox.filter(t=>inScope(t.c))
 const open=tasks.filter(t=>t.state!=='approved'),done=tasks.filter(t=>t.state==='approved')
 const mine=open.filter(t=>t.state!=='submitted')
 const late=mine.filter(t=>t.due&&t.due<d.today)
 const week=new Date(Date.parse(d.today)+7*864e5).toISOString().slice(0,10)
 const byDue=(a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||(a.start||'').localeCompare(b.start||'')
 const clashes=meetings.filter((m,i)=>m.start&&meetings.findIndex(o=>o.due===m.due&&o.start===m.start)<i)
 const stateName=t=>t.state==='approved'?'معتمدة':t.state==='submitted'?'بانتظار المراجعة':t.state==='returned'?'تحتاج تعديل':t.due&&t.due<d.today?'متأخرة':'قيد العمل'
 const first=d.name.split(' ')[0]

 const row=(key,title,small,action,onClick,color,href)=>h('div',{key,className:'well p-3 flex items-center gap-3',style:{minWidth:0,overflowWrap:'anywhere'}},
  color?h('span',{'aria-hidden':true,style:{width:9,height:9,borderRadius:9,background:color,flex:'none'}}):null,
  h('span',{className:'flex-1 min-w-0',style:{textAlign:'start'}},h('span',{className:'block text-sm font-semibold leading-snug'},title),h('span',{className:'block text-xs text-muted mt-0.5'},small)),
  href?h('a',{className:'btn',href,target:'_blank',rel:'noopener'},action):action?h('button',{type:'button',className:'btn',onClick},action):null)
 const list=(items,empty)=>items.length?h('div',{className:'grid gap-2'},items):h(ta,null,empty)
 const panel=(title,right,child,cls)=>h(lt,{className:cls||'',title,right},child)
 const feedback=note?h('div',{role:note.ok?'status':'alert',className:'well p-3 mb-3 text-sm '+(note.ok?'text-good':'text-warn')},note.text):null
 const filterBar=d.clubs.length>1?h('label',{className:'flex flex-wrap items-center gap-2 mb-3 text-sm'},h('span',{className:'text-ink2'},'عرض بيانات'),
  h('select',{className:'well p-2 text-sm',value:scope,onChange:e=>setScope(e.target.value)},
   h('option',{key:'all',value:'all'},'جميع أنديتي'),h('option',{key:'lead',value:'leading'},'الأندية التي أقودها'),h('option',{key:'mem',value:'member'},'الأندية التي أنا عضو فيها فقط'),
   d.clubs.map(c=>h('option',{key:c.c,value:c.c},c.club)))):null
 const shell=(...kids)=>h(Ua,null,feedback,...kids)
 const back=(title,sub)=>h(Zi,{eyebrow:'نظرة عامة ← '+title,title,sub,actions:h('button',{type:'button',className:'btn',onClick:()=>to('overview')},'العودة للوحة')})

 const signed=a=>a.mine&&['accepted','pending','waitlist'].includes(a.mine.state)
 const coming=acts.items.filter(a=>a.state==='open'&&inScopeAct(a))
 const events=[...tasks.filter(t=>t.due&&t.state!=='approved').map(t=>({id:t.id,kind:'task',due:t.due,start:'',title:t.title,small:t.club+' · مهمة · '+stateName(t),go:()=>openTask(t)})),
  ...coming.map(a=>({id:a.id,kind:signed(a)?'mine':'activity',due:a.day,start:a.start,title:a.title,small:[a.club,a.typeName,a.start,signed(a)?NasjMine[a.mine.state]:''].filter(Boolean).join(' · '),go:()=>nasjGo('tab=activity&id='+a.id)})),
  ...meetings.map(m=>({id:m.id,kind:'meeting',due:m.due,start:m.start,title:m.title,small:m.club+' · اجتماع'+(m.start?' · '+m.start:''),go:()=>openClub(m.c)}))].sort(byDue)
 const eventRows=(items,empty)=>list(items.map(e=>row(e.id,e.title,date(e.due)+' · '+e.small,'فتح',e.go,clashes.some(c=>c.due===e.due&&c.start===e.start)?'#9b6fc4':e.due<d.today?'#d2555a':'')),empty)

 if(tab==='calendar')return shell(back('التقويم الموحّد','مهامك واجتماعاتك وأنشطة الأندية في مكان واحد.'),filterBar,
  h(NasjCalendar,{events,today:d.today}),
  events.some(e=>e.kind==='task'&&e.due<d.today)?h('div',{className:'mt-3'},panel('متأخر','',eventRows(events.filter(e=>e.kind==='task'&&e.due<d.today),''))):null)

 const points=d.points.manual+d.points.tasks
 const skills=Object.entries(done.reduce((m,t)=>(t.skill&&(m[t.skill]=(m[t.skill]||0)+1),m),{})).sort((a,b)=>b[1]-a[1])
 const skillsPanel=panel('مهارات من أعمال معتمدة','',skills.length?h(Ji,{rows:skills.slice(0,6)}):h(ta,null,'تظهر المهارة عند اعتماد مهمة مرتبطة بها.'))
 const attended=acts.attended.filter(a=>inScope(a.c))
 const certRows=[...d.certificates.filter(c=>inScope(c.c)).map(c=>nasjRow(c.id,c.title,c.club+' · '+(c.caption||'شهادة'),h('a',{className:'btn',href:'/api/nasj/core/mine/'+c.id,target:'_blank',rel:'noopener'},'فتح'),h(NasjShare,{kind:'certificate',itemRef:c.id,title:c.title,club:c.club}))),
  ...d.documents.filter(r=>inScope(r.c)).map(r=>row(r.id,r.title,r.club,'فتح',null,'','/api/nasj/doc/'+r.id+'?club='+r.c))]

 if(tab==='achievements')return shell(back('إنجازاتي','تبقى لك حتى بعد انتهاء التكليف.'),filterBar,
  h('div',{className:'grid lg:grid-cols-2 gap-3'},
   panel('الشهادات والوثائق','',h('div',null,list(certRows,'تظهر هنا شهاداتك ووثائقك المعتمدة.'),window.nasjCloud&&h('a',{className:'btn',href:'/api/nasj/core/mine',target:'_blank',rel:'noopener'},'كل شهاداتي والملف المهني'))),
   panel('أعمال معتمدة',done.length+' عمل',list(done.sort((a,b)=>b.approved.localeCompare(a.approved)).map(t=>nasjRow(t.id,t.title,t.club+' · اعتُمدت '+date(t.approved),h(NasjShare,{kind:'task',itemRef:t.id,title:t.title,club:t.club,skill:t.skill}))),'لا توجد أعمال معتمدة بعد.')),
   panel('حضور موثّق',attended.length+'',list(attended.map(a=>nasjRow(a.id,a.title,a.club+' · '+date(a.day),h(NasjShare,{kind:'activity',itemRef:a.id,title:a.title,club:a.club,day:a.day}))),'يظهر هنا حضورك المسجّل في الأنشطة.')),
   panel('تكليفاتي الحالية','',list(d.clubs.filter(c=>c.roles.length&&inScope(c.c)).map(c=>nasjRow(c.c,c.roles[0].title,c.club,h(NasjShare,{kind:'role',itemRef:c.c,title:c.roles[0].title,club:c.club}))),'لا تكليفات حالية.')),
   skillsPanel,
   panel('تكليفات سابقة','',list(d.ended.map((g,i)=>row('e'+i,g.title,g.club+' · '+(g.revoked?'سُحب':'انتهى '+date(g.until)),'',null)),'لا توجد تكليفات منتهية.'))),
  h('div',{className:'mt-3'},h('a',{className:'btn',href:'/api/nasj/me/export',download:true},'تنزيل نسخة من بياناتي')))

 const field=(label,name,extra)=>h('label',{className:'grid gap-1 text-sm'},h('span',{className:'text-ink2'},label),h(extra?.rows?'textarea':'input',{name,className:'well p-2 w-full',required:true,...extra}))
 const select=(label,name,options,extra)=>h('label',{className:'grid gap-1 text-sm'},h('span',{className:'text-ink2'},label),h('select',{name,className:'well p-2 w-full',...extra},options.map(([v,n])=>h('option',{key:v,value:v},n))))
 const submit=(action,done,extra)=>e=>{e.preventDefault();const form=e.target,body={action,...extra,...Object.fromEntries(new FormData(form))};if(body.rights)body.rights=body.rights.split(',');run(action+(extra?.club||extra?.id||''),body,done).then(ok=>ok&&form.reset())}

 if(tab==='openings')return shell(back('الفرص القيادية','مناصب شاغرة فتحها قادة الأندية. تقدّم بحسابك نفسه.'),
  list(p.openings.map(o=>h(lt,{key:o.id,title:o.title,right:o.club},
   h('p',{className:'text-sm text-ink2'},o.details),h('p',{className:'text-xs text-muted mt-2'},[o.unit,'آخر موعد '+date(o.deadline),o.seats+' مقعد',o.term_end?'التكليف حتى '+date(o.term_end):''].filter(Boolean).join(' · ')),
   o.mine?h('p',{className:'text-xs text-muted mt-2'},'هذه فرصة نشرتَها أنت.'):o.applied?h('p',{className:'text-sm text-good mt-2',role:'status'},'طلبك قيد المراجعة.'):
   h('form',{className:'grid gap-2 mt-3',onSubmit:submit('apply','أُرسل طلبك للمراجعة.',{id:o.id})},field('لماذا أنت مناسب؟','note',{rows:2,maxLength:300}),h('button',{className:'btn btn-primary',disabled:busy==='apply'+o.id},busy==='apply'+o.id?'جارٍ الإرسال…':'تقديم')))),'لا توجد فرص مفتوحة الآن.'))

 if(tab==='requests')return shell(back('طلباتي','طلباتك ودعواتك في مكان واحد.'),
  h('div',{className:'flex flex-wrap gap-2 mb-3'},h('button',{type:'button',className:'btn btn-primary',onClick:()=>hub('my')},'إثبات منصب قائم'),h('button',{type:'button',className:'btn',onClick:()=>to('openings')},'الفرص القيادية')),
  h('div',{className:'grid lg:grid-cols-2 gap-3'},
   panel('دعوات وصلتك','',list(p.invitations.map(i=>h('div',{key:i.id,className:'well p-3'},h('p',{className:'text-sm font-semibold'},i.title+' · '+i.club),
     h('p',{className:'text-xs text-muted mt-1'},[i.label||'على مستوى النادي','دعاك '+i.inviter,i.until?'حتى '+date(i.until):'بلا تاريخ نهاية'].join(' · ')),
     h('div',{className:'flex gap-2 mt-2'},h('button',{type:'button',className:'btn btn-primary',disabled:!!busy,onClick:()=>run('ac'+i.id,{action:'accept',id:i.id},'قبلتَ التكليف. ظهرت صلاحياتك في لوحتك.')},'قبول'),confirmBtn('dc'+i.id,'رفض',{action:'decline',id:i.id},'رُفضت الدعوة.')))),'لا توجد دعوات.')),
   panel('طلباتي السابقة','',list(d.requests.map(r=>row(r.id,r.club+' · '+(r.label||'قيادة النادي'),(NasjStates[r.state]||r.state)+(r.note?' · '+r.note:''),'',null)),'لم ترسل طلبًا بعد.'))),
  p.manage.map(m=>h('div',{key:m.c,className:'mt-3'},h(lt,{title:'قيادات '+m.club,right:'لقائد النادي'},
   h('div',{className:'grid lg:grid-cols-2 gap-4'},
    h('form',{className:'grid gap-2',onSubmit:submit('open','نُشرت الفرصة.',{club:m.c})},h('h3',{className:'text-sm font-semibold'},'نشر منصب شاغر'),
     field('اسم المنصب','title',{maxLength:80}),select('النوع','kind',[['leader','قيادة وحدة'],['deputy','نيابة']]),select('القسم أو الفرع','scope',m.units.map(u=>[u.id,u.name]),{defaultValue:m.units[1]?.id}),
     field('المسؤوليات والشروط','details',{rows:3,maxLength:2000}),field('آخر موعد للتقديم','deadline',{type:'date',min:d.today}),field('عدد المقاعد','seats',{type:'number',min:1,max:50,defaultValue:1}),field('نهاية التكليف (اختياري)','until',{type:'date',min:d.today,required:false}),
     h('button',{className:'btn btn-primary',disabled:busy==='open'+m.c},busy==='open'+m.c?'جارٍ النشر…':'نشر الفرصة')),
    h('form',{className:'grid gap-2 content-start',onSubmit:submit('invite','إذا كان للبريد حساب فستصله الدعوة.',{club:m.c})},h('h3',{className:'text-sm font-semibold'},'دعوة طالب مباشرة'),
     field('بريده في نسج','email',{type:'email',dir:'ltr'}),field('المسمى','title',{maxLength:80}),select('النوع','kind',[['deputy','نيابة'],['leader','قيادة وحدة']]),select('القسم أو الفرع','scope',m.units.map(u=>[u.id,u.name])),
     select('الصلاحيات','rights',[['view','اطلاع فقط'],['view,add','اطلاع وإضافة'],['view,add,approve','اطلاع وإضافة واعتماد']]),field('نهاية التكليف (اختياري)','until',{type:'date',min:d.today,required:false}),
     h('button',{className:'btn btn-primary',disabled:busy==='invite'+m.c},busy==='invite'+m.c?'جارٍ الإرسال…':'إرسال الدعوة'))),
   m.openings.length||m.invited.length?h('div',{className:'grid gap-2 mt-4'},
    m.openings.map(o=>h('div',{key:o.id,className:'well p-3 flex items-center gap-3'},h('span',{className:'flex-1 text-sm'},o.title+' · مفتوحة حتى '+date(o.deadline)),confirmBtn('cl'+o.id,'إغلاق',{action:'close',id:o.id},'أُغلقت الفرصة.'))),
    m.invited.map(i=>h('div',{key:i.id,className:'well p-3 flex items-center gap-3'},h('span',{className:'flex-1 text-sm'},'دعوة '+i.name+' بانتظار الرد'),confirmBtn('wd'+i.id,'سحب الدعوة',{action:'withdraw',id:i.id},'سُحبت الدعوة.')))):null))))

 if(tab==='more')return shell(back('المزيد','بقية أقسام حسابك.'),h('div',{className:'grid gap-2'},
  [['calendar','التقويم'],['notifications','الإشعارات'+(acts.unread?' ('+acts.unread+')':'')],['achievements','إنجازاتي'],['requests','طلباتي'],['openings','الفرص القيادية'],['interests','اهتماماتي'],['support','الدعم والاقتراحات'],...(!window.nasjCloud&&(d.admin||d.clubs.some(c=>c.roles.some(r=>r.title==='قيادة النادي')))?[['inbox','المتابعة والإحصائية']]:[])].map(([k,n])=>row(k,n,'','فتح',()=>to(k))),
  co?.visible?row('challenges','تحديات الشركات','محاولة واحدة لكل تحدٍ','فتح',()=>to('challenges')):null,
  co?.firms.length||co?.application||co?.open?row('company',co.firms.length?'مساحة الشركة':'تسجيل شركة',co.firms.length?co.firms[0].name:'لمن يمثل جهة توظيف','فتح',()=>to('company')):null,
  window.nasjCloud?null:row('partners','الرعايات والشراكات','نموذج للجهات الخارجية','فتح',null,'','partners.html'),
  row('logout','تسجيل الخروج','من هذا الجهاز','خروج',()=>nasjPost('/api/logout',{}).then(()=>location.assign('?view=overview')).catch(x=>setNote({ok:false,text:x.message})))))

 // ── نظرة عامة ──
 const todayTasks=mine.filter(t=>t.due===d.today),todayMeet=meetings.filter(m=>m.due===d.today)
 const toReview=coming.filter(a=>a.pending)
 const approvals=waiting.length+inbox.length+toReview.reduce((n,a)=>n+a.pending,0)
 const next=coming.filter(a=>!a.mine&&!a.closed&&!a.canEdit&&a.day>=d.today).sort((a,b)=>(b.match-a.match)||a.day.localeCompare(b.day)).slice(0,3)
 const todo=[
  ...late.map(t=>row(t.id,t.title,t.club+' · متأخرة منذ '+date(t.due),'فتح',()=>openTask(t),'#d2555a')),
  ...mine.filter(t=>t.state==='returned'&&!late.includes(t)).map(t=>row(t.id,t.title,t.club+' · أُعيدت للتعديل','تعديل',()=>openTask(t),'#d99a3d')),
  ...clashes.map(m=>row('x'+m.id,'تعارض موعدين',date(m.due)+' · '+m.start,'التقويم',()=>to('calendar'),'#9b6fc4')),
  ...todayMeet.map(m=>row(m.id,m.title,m.club+' · اليوم'+(m.start?' '+m.start:''),'فتح',()=>openClub(m.c),'#9b6fc4')),
  ...mine.filter(t=>t.state!=='returned'&&t.due>=d.today&&t.due<=week).sort(byDue).map(t=>row(t.id,t.title,t.club+' · '+(t.due===d.today?'اليوم':date(t.due)),'فتح',()=>openTask(t),'#c9b23a'))]
 const approve=[
  ...toReview.map(a=>row('r'+a.id,a.pending+' تسجيلات بانتظار قبولك',a.club+' · '+a.title,'مراجعة',()=>nasjGo('tab=activity&id='+a.id),'#d99a3d')),
  ...inbox.map(r=>row(r.id,'طلب قيادة من '+r.name,r.club+' · '+(r.unit||'قيادة النادي'),'مراجعة',()=>hub('my'),'#d99a3d')),
  ...waiting.map(t=>row(t.id,t.title,t.club+' · '+t.unit,'مراجعة',()=>go('?ops='+encodeURIComponent(t.c)+'&unit='+encodeURIComponent(t.scope)+'&view='+encodeURIComponent(t.kind)),'#d99a3d'))]
 const pct=tasks.length?Math.round(done.length/tasks.length*100):0
 const weeks=dates=>Array.from({length:12},(_,i)=>{const end=Date.parse(d.today)-(11-i)*7*864e5;return dates.filter(x=>x&&Date.parse(x)<=end&&Date.parse(x)>end-7*864e5).length})
 const labels=Array.from({length:12},(_,i)=>new Date(Date.parse(d.today)-(11-i)*7*864e5).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn',{day:'numeric',month:'short'}))
 const approvedW=weeks(done.map(t=>t.approved)),attendW=weeks(d.attendance.filter(a=>inScope(a.c)).map(a=>a.day))
 const togglePin=c=>{const next=pins.includes(c)?pins.filter(x=>x!==c):[...pins,c];setPins(next);try{localStorage.setItem('nasj:pins',JSON.stringify(next))}catch{}}
 const card=c=>{
  const own=d.tasks.filter(t=>t.c===c.c),left=own.filter(t=>t.state!=='approved'),rate=own.length?Math.round((own.length-left.length)/own.length*100):null
  const near=[...left.filter(t=>t.due&&t.due>=d.today),...d.meetings.filter(m=>m.c===c.c)].sort(byDue)[0]
  const pend=d.waiting.filter(t=>t.c===c.c).length+d.inbox.filter(t=>t.c===c.c).length
  const roles=c.roles.length?c.roles.map(r=>r.title+(r.unit&&r.unit!=='على مستوى النادي'?' · '+r.unit:'')+(r.until?' · حتى '+date(r.until):'')):c.positions.map(m=>m.title+(m.unit&&m.unit!=='على مستوى النادي'?' · '+m.unit:''))
  return h('div',{key:c.c,className:'card card-pad'},
   h('div',{style:{display:'grid',justifyItems:'center',textAlign:'center',gap:8}},window.nasjClubLogo(c.club)?h('img',{src:window.nasjClubLogo(c.club),alt:'',style:{width:120,height:120,objectFit:'contain',background:'#fff',borderRadius:18,padding:8}}):h(Ii,{name:c.club.replace(/^نادي\s*/,'')}),h('h3',{className:'text-[15px] font-semibold'},c.club),
    h('button',{type:'button',className:'btn','aria-pressed':pins.includes(c.c),'aria-label':(pins.includes(c.c)?'إلغاء تثبيت ':'تثبيت ')+c.club,onClick:()=>togglePin(c.c)},pins.includes(c.c)?'★':'☆')),
   h('ul',{className:'text-sm text-ink2 mt-3 grid gap-1'},(roles.length?roles:['عضو']).map((r,i)=>h('li',{key:i},r))),
   h('p',{className:'text-xs text-muted mt-3'},[rate===null?'لا مهام لك هنا':'إنجازك '+rate+'%',left.length+' مفتوحة',pend+' بانتظار اعتمادك',near?'أقرب موعد '+date(near.due):''].filter(Boolean).join(' · ')),
   h('div',{className:'flex flex-wrap gap-2 mt-3'},h('button',{type:'button',className:'btn btn-primary',onClick:()=>openClub(c.c,c.roles[0]?.scope)},'دخول النادي'),h('button',{type:'button',className:'btn',onClick:()=>nasjGo('tab=club&id='+c.c)},'ملف النادي')))
 }
 return shell(
  h(Zi,{eyebrow:wu(d.today,{weekday:'long',day:'numeric',month:'long'})+' · نظرة عامة',
   title:d.clubs.length||d.tasks.length?h('span',null,'أهلًا '+first+'، مهام اليوم ',h('span',{className:'num pen'},todayTasks.length),' وبانتظار اعتمادك ',h('span',{className:'num pen'},approvals)):'أهلًا '+first+'، لوحتك جاهزة',
   sub:todayMeet[0]?'لديك اجتماع اليوم'+(todayMeet[0].start?' الساعة '+todayMeet[0].start:'')+': '+todayMeet[0].title:late.length?'لديك '+late.length+' مهام متأخرة.':d.clubs.length?'لا اجتماعات اليوم.':'ابدأ بالانضمام إلى نادٍ، ثم تظهر مهامك هنا.',
   actions:h('div',{className:'flex flex-wrap gap-2'},h('button',{type:'button',className:'btn',onClick:()=>to('openings')},'الفرص القيادية'),h('button',{type:'button',className:'btn btn-primary',onClick:()=>hub('my')},'أعمالي'))}),
  p.invitations.length?h('div',{className:'well p-3 mb-3 flex items-center gap-3'},h('span',{className:'flex-1 text-sm font-semibold'},'وصلتك '+p.invitations.length+' دعوة قيادية'),h('button',{type:'button',className:'btn btn-primary',onClick:()=>to('requests')},'مراجعة')):null,
  co?.visible?h('div',{className:'well p-3 mb-3 flex flex-wrap items-center gap-3'},h('span',{className:'flex-1 text-sm font-semibold'},co.firms.length?'مساحة '+co.firms[0].name:'تحديات الشركات'),h('button',{type:'button',className:'btn',onClick:()=>to(co.firms.length?'company':'challenges')},'فتح')):null,
  acts.unread?h('div',{className:'well p-3 mb-3 flex items-center gap-3'},h('span',{className:'flex-1 text-sm font-semibold'},'إشعارات جديدة: '+acts.unread),h('button',{type:'button',className:'btn',onClick:()=>to('notifications')},'عرض')):null,
  acts.interests.chosen?null:h('div',{className:'well p-3 mb-3 flex flex-wrap items-center gap-3'},h('span',{className:'flex-1 text-sm'},'اختر اهتماماتك لتصلك تذكيرات الأنشطة المناسبة.'),h('button',{type:'button',className:'btn',onClick:()=>to('interests')},'اختيار')),
  filterBar,
  h('div',{className:'grid grid-cols-2 lg:grid-cols-4 gap-3'},
   h(Wt,{label:'أنديتي',value:clubs.length,icon:yl,onClick:()=>hub('clubs')}),
   h(Wt,{label:'أدواري القيادية',value:clubs.reduce((n,c)=>n+c.roles.length,0),icon:xn}),
   h(Wt,{label:'مهامي المفتوحة',value:open.length,icon:ci}),
   h(Wt,{label:'بانتظار اعتمادي',value:approvals,icon:oa})),
  h('div',{className:'grid lg:grid-cols-2 gap-3 mt-3'},
   panel('مطلوب مني تنفيذه',todo.length?String(todo.length):'',list(todo.slice(0,8),'لا يوجد ما يحتاج تنفيذك هذا الأسبوع.')),
   panel('مطلوب مني اعتماده',approve.length?String(approve.length):'',list(approve.slice(0,8),'لا يوجد ما ينتظر اعتمادك.'))),
  next.length?h('div',{className:'mt-3'},panel('فرص قادمة لك',h('button',{type:'button',className:'btn',onClick:()=>to('activities')},'كل الأنشطة'),list(next.map(a=>row(a.id,a.title,[a.club,a.typeName,date(a.day),a.match?'ضمن اهتمامك':''].filter(Boolean).join(' · '),'تسجيل',()=>nasjGo('tab=activity&id='+a.id))),''))):null,
  h('h2',{className:'text-[15px] font-semibold mt-6 mb-3'},'أنديتي وأدواري'),
  clubs.length?h('div',{className:'grid md:grid-cols-2 lg:grid-cols-3 gap-3'},(all?clubs:clubs.slice(0,6)).map(card)):h(ta,null,h('span',null,'لا أندية في هذا العرض. ',h('button',{type:'button',className:'btn',onClick:()=>hub('clubs')},'استكشف الأندية'))),
  clubs.length>6?h('button',{type:'button',className:'btn mt-3','aria-expanded':all,onClick:()=>setAll(!all)},all?'عرض أقل':'عرض كل الأندية ('+clubs.length+')'):null,
  h('div',{className:'mt-3'},panel('هذا الأسبوع','كل الأندية',eventRows(events.filter(e=>e.kind!=='activity'&&e.due>=d.today&&e.due<=week),'لا مواعيد خلال سبعة أيام.'))),
  h('h2',{className:'text-[15px] font-semibold mt-6 mb-3'},'رحلتي'),
  h('div',{className:'grid lg:grid-cols-2 gap-3'},
   skillsPanel,
   approvedW.some(v=>v)||attendW.some(v=>v)?panel('نشاطك الأسبوعي','آخر 12 أسبوعًا',h(Dd,{label:'النشاط الأسبوعي',labels,vals:approvedW.map((v,i)=>v+attendW[i]),unit:'نشاط'})):null,
   approvedW.some(v=>v)||attendW.some(v=>v)?
   panel('تراكم إنجازك','مهام معتمدة وحضور',h(Yx,{label:'تراكم الإنجاز والحضور',labels,series:[{name:'أعمال منجزة',vals:Cu(approvedW),color:'var(--gold)'},{name:'حضور',vals:Cu(attendW),color:'var(--s-assessed)',dash:true}]})):null))
}
