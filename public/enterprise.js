// مساحة الشركات والتحديات: نفس مكوّنات الموقع (Ua, Zi, lt, Wt, ta) وبيانات الخادم فقط.
const NX='/api/nasj/company'
const nxCss=`
.nx{display:grid;gap:12px}.nx>*{min-width:0}
.nx-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.nx-grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))}
.nx-two{display:grid;gap:12px;align-items:start}.nx-two>*{min-width:0}
.nx-studio{display:grid;gap:12px;align-items:start}.nx-studio>*{min-width:0}
@media(min-width:980px){.nx-two{grid-template-columns:1fr 1fr}.nx-studio{grid-template-columns:minmax(240px,300px) 1fr}
 .nx-studio .nx-list{position:sticky;top:12px;max-height:calc(100vh - 24px);overflow:auto}
 .nx-studio.nx-focus{grid-template-columns:1fr}.nx-studio.nx-focus .nx-list{display:none}}
@media(max-width:979px){.nx-studio.nx-open .nx-list{display:none}}
.nx-nav{display:flex;flex-wrap:wrap;gap:6px}
.nx-item{display:flex;gap:8px;align-items:flex-start;width:100%;text-align:start;padding:10px;border-radius:12px;border:1px solid color-mix(in srgb,currentColor 12%,transparent);transition:border-color .2s,transform .2s;overflow-wrap:anywhere}
.nx-item:hover{border-color:color-mix(in srgb,currentColor 35%,transparent)}
.nx-item.on{border-color:currentColor;box-shadow:inset 3px 0 0 currentColor}
.nx-sk{height:64px;border-radius:14px;background:color-mix(in srgb,currentColor 9%,transparent);animation:nxp 1.2s ease-in-out infinite}
@keyframes nxp{50%{opacity:.45}}
.nx-pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:340px;overflow:auto}
.nx-bar{height:8px;border-radius:9px;background:color-mix(in srgb,currentColor 12%,transparent);overflow:hidden}.nx-bar>i{display:block;height:100%;background:currentColor;opacity:.65;transition:width .5s}
.nx table{width:100%;border-collapse:collapse;font-size:13px}.nx th,.nx td{padding:8px;text-align:start;border-bottom:1px solid color-mix(in srgb,currentColor 12%,transparent)}
.nx-scroll{overflow-x:auto}
.nx-veil{position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.55);display:grid;place-items:start center;padding:12vh 16px}
.nx input,.nx select,.nx textarea{max-width:100%}
@media(prefers-reduced-motion:reduce){.nx *{animation:none!important;transition:none!important}}`
const h_=(...a)=>NasjH(...a)
const nxShell=(...kids)=>h_(Ua,null,h_('style',null,nxCss),h_('div',{className:'nx'},...kids))
const nxSkeleton=()=>h_('div',{className:'nx',role:'status','aria-label':'جارٍ التحميل'},[1,2,3].map(i=>h_('div',{key:i,className:'nx-sk'})))
const nxWait=q=>q.error?h_(ta,null,h_('span',null,q.error+' ',nasjBtn('إعادة المحاولة',q.load))):nxSkeleton()
const nxParams=()=>new URLSearchParams(location.search)
const nxWhen=s=>s?new Date(s*1000).toLocaleString('ar-SA-u-ca-gregory-nu-latn',{dateStyle:'medium',timeStyle:'short'}):''
const nxStore={get:k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set:(k,v)=>{try{v===null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch{}}}
const nxList=v=>String(v||'').split(/[،,\n]/).map(x=>x.trim()).filter(Boolean)
const nxArea=(label,value,set,extra={})=>h_('label',{className:'grid gap-1 text-sm'},h_('span',{className:'text-ink2'},label),h_(extra.rows?'textarea':'input',{className:'well p-2 w-full',value:value??'',onChange:e=>set(e.target.value),...extra}))
const nxPick=(label,value,set,options,extra={})=>h_('label',{className:'grid gap-1 text-sm'},h_('span',{className:'text-ink2'},label),h_('select',{className:'well p-2 w-full',value,onChange:e=>set(e.target.value),...extra},options.map(([v,n])=>h_('option',{key:v,value:v},n))))
const nxTick=(label,checked,set,extra={})=>h_('label',{className:'flex items-center gap-2 text-sm'},h_('input',{type:'checkbox',checked:!!checked,onChange:e=>set(e.target.checked),...extra}),h_('span',null,label))
const nxTable=(head,body,empty)=>body.length?h_('div',{className:'nx-scroll'},h_('table',null,h_('thead',null,h_('tr',null,head.map(x=>h_('th',{key:x},x)))),h_('tbody',null,body.map((r,i)=>h_('tr',{key:i},r.map((c,k)=>h_('td',{key:k},c))))))):h_(ta,null,empty||'لا بيانات بعد.')
function nxTwice(){const [sure,set]=(0,Hn.useState)('');return (key,label,run,extra={})=>nasjBtn(sure===key?'اضغط للتأكيد':label,()=>{if(sure===key){set('');run()}else set(key)},extra)}

// ───────── مساحة الشركة ─────────
const NX_SECTIONS=[['dashboard','اللوحة',null],['challenges','التحديات',['create','assign','approve','review','analytics']],['review','التقييم',['review']],['team','الفريق',['team','assign','review']],['insights','التحليلات',['analytics']],['reports','تقارير الأثر',['reports']],['partners','الشراكات',['partners']],['settings','الإعدادات',['team']]]
function NasjCompany(){
 const q=useNasj('/api/nasj/companies'),{busy,send,msg}=useSend()
 const invite=nxParams().get('invite')
 if(!q.data)return nxShell(nxWait(q))
 const d=q.data
 if(invite)return nxShell(nasjHead('دعوة فريق الشركة','تُقبل بالحساب الذي يحمل بريد الدعوة.'),msg,h_('div',null,nasjBtn(busy?'جارٍ القبول…':'قبول الدعوة',()=>send('/api/nasj/companies',{action:'accept',code:invite},'').then(r=>r&&nasjGo('tab=company')),{primary:true,disabled:busy})))
 if(d.firms.length)return h_(NasjSpace,{status:d})
 if(nxParams().get('from')==='work'){location.replace('?view=overview&tab=challenges');return nxShell(nxSkeleton())}
 if(!d.visible)return nxShell(h_(ta,null,'هذه الصفحة غير متاحة.'))
 return h_(NasjApply,{status:d,reload:q.load})
}
function NasjApply({status,reload}){
 const {busy,send,msg}=useSend(reload)
 const a=status.application
 const sandbox=()=>send('/api/nasj/companies',{action:'sandbox'},'').then(r=>r&&location.reload())
 if(a&&a.state==='pending')return nxShell(nasjHead('طلب الشركة قيد المراجعة','نتحقق من بريد الممثل قبل التفعيل، ويصلك إشعار.'),msg,h_(lt,{title:a.data?.company||'طلب الشركة'},window.nasjCloud?h_('p',{className:'text-sm text-ink2'},'تفتح مساحتك بعد الموافقة.'):h_('div',null,h_('p',{className:'text-sm text-ink2 mb-3'},'يمكنك الآن تجربة المساحة ببيانات مصطنعة معزولة.'),nasjBtn('بدء التجربة',sandbox,{primary:true,disabled:busy}))))
 if(status.founder)return nxShell(nasjHead('مساحة الشركات','مخفية عن المستخدمين إلى أن تفعّليها.'),msg,h_('div',{className:'nx-row'},nasjBtn(window.nasjCloud?'افتحي مساحة التجربة':'تجربة المساحة (بيانات مصطنعة)',sandbox,{primary:true,disabled:busy}),nasjBtn('إدارة الإطلاق والطلبات',()=>nasjGo('tab=companies'))))
 const submit=e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));send('/api/nasj/companies',{action:'apply',...f,skills:nxList(f.skills)},'وصل طلبك.')}
 return nxShell(nasjHead('تسجيل شركة','استخدم حسابًا ببريد الشركة. تراجع إدارة نسج الطلب قبل التفعيل.'),
  a&&a.state==='rejected'?h_('p',{className:'well p-3 text-sm text-warn'},'لم يُقبل طلبك السابق: '+a.note):null,msg,
  h_(lt,{title:'بيانات الشركة والممثل'},h_('form',{className:'nx',onSubmit:submit},
   h_('div',{className:'nx-two'},nasjField('اسم الشركة','company',{required:true,maxLength:120}),nasjField('القطاع','sector',{required:true,maxLength:60}),nasjField('اسمك','rep',{required:true,maxLength:100}),nasjField('مسماك الوظيفي','title',{required:true,maxLength:100})),
   nasjField('الموقع الإلكتروني (اختياري)','website',{dir:'ltr',maxLength:200}),nasjField('المهارات المستهدفة (افصل بفاصلة)','skills',{}),
   h_('div',{className:'nx-row'},h_('button',{className:'btn btn-primary',disabled:busy},busy?'جارٍ الإرسال…':'إرسال الطلب')))))
}

function NasjSpace({status}){
 const start=nxParams()
 const [at,setAt]=(0,Hn.useState)({s:start.get('s')||'dashboard',id:start.get('id')||'',entry:start.get('entry')||'',state:'',firm:start.get('firm')||status.firms.slice().sort((a,b)=>a.sandbox-b.sandbox)[0].firm})
 const [palette,setPalette]=(0,Hn.useState)(false)
 const q=useNasj(NX+'?firm='+encodeURIComponent(at.firm)+'&s=head')
 const go=(s,more={})=>{const next={...at,id:'',entry:'',state:'',...more,s};setAt(next);setPalette(false);history.replaceState(null,'','?view=overview&tab=company&s='+s+(next.id?'&id='+next.id:'')+(next.entry?'&entry='+next.entry:'')+'&firm='+encodeURIComponent(next.firm));window.scrollTo(0,0)}
 ;(0,Hn.useEffect)(()=>{const key=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setPalette(v=>!v)}else if(e.key==='Escape')setPalette(false)};addEventListener('keydown',key);return()=>removeEventListener('keydown',key)},[])
 if(!q.data)return nxShell(nxWait(q))
 const head=q.data,can=need=>!need||need.some(p=>head.perms.includes(p))
 const sections=NX_SECTIONS.filter(x=>can(x[2]))
 const drill=d=>{const [kind,a,b]=d.split(':');if(kind==='queue')go('review',{state:a==='all'?'all':a,sort:b||''});else if(kind==='builder')go('challenges');else if(kind==='challenge')go('challenges',{id:a});else go(kind)}
 const current=sections.some(x=>x[0]===at.s)||['builder','appeals','compare'].includes(at.s)?at.s:'dashboard'
 const Section={dashboard:NxDash,challenges:NxChallenges,builder:NxBuilder,review:NxReview,compare:NxCompare,team:NxTeam,insights:NxInsights,reports:NxReports,partners:NxPartners,settings:NxSettings,appeals:NxAppeals}[current]
 const commands=[...sections.map(([s,n])=>[n,()=>go(s)]),...(head.perms.includes('create')?[['تحدٍ جديد',()=>go('builder')]]:[]),...(head.perms.includes('approve')?[['الاعتراضات',()=>go('appeals')],['بانتظار اعتمادي',()=>go('review',{state:'submitted'})]]:[]),...(head.perms.includes('review')?[['المشاركات المتأخرة',()=>go('review',{state:'late'})],['القائمة القصيرة',()=>go('review',{state:'shortlist'})]]:[])]
 return nxShell(
  h_(current==='review'?NxSlim:Zi,{eyebrow:'مساحة الشركة · '+head.roleName,title:head.name,actions:h_('div',{className:'nx-row'},
   status.firms.length>1?nxPick('الشركة',at.firm,v=>{const next={...at,firm:v,s:'dashboard',id:'',entry:''};setAt(next)},status.firms.map(f=>[f.firm,f.name])):null,
   nasjBtn('بحث وأوامر (Ctrl+K)',()=>setPalette(true)),nasjBtn('العودة للوحتي',()=>nasjGo('')))}),
  head.sandbox&&current!=='review'?h_('div',{className:'well p-3 nx-row text-sm',role:'note'},h_('strong',{style:{flex:1}},window.nasjCloud?'مساحة تجربة خاصة بك. لا يراها غيرك.':'تجربة معزولة ببيانات مصطنعة. لا يراها أي طالب.'),
   window.nasjCloud?null:nxPick('جرّبي بدور',head.role,v=>nasjPost(NX,{firm:at.firm,action:'prefs',as_role:v}).then(()=>location.reload()),Object.entries(head.roles)),
   nasjBtn('صفحة الطالب',()=>nasjGo('tab=challenges'))):null,
  h_('nav',{className:'nx-nav','aria-label':'أقسام الشركة'},sections.map(([s,n])=>nasjBtn(n,()=>go(s),{key:s,primary:current===s||current==='builder'&&s==='challenges','aria-current':current===s?'page':undefined}))),
  h_(Section,{key:current+at.firm+at.id,at,go,head,drill}),
  palette?h_(NxPalette,{commands,close:()=>setPalette(false)}):null)
}
const NxSlim=({title,actions,eyebrow})=>h_('div',{className:'nx-row'},h_('strong',{style:{flex:1}},title+' · '+eyebrow.split('· ')[1]),actions)
function NxPalette({commands,close}){
 const [t,setT]=(0,Hn.useState)(''),[i,setI]=(0,Hn.useState)(0),list=commands.filter(c=>c[0].includes(t))
 return h_('div',{className:'nx-veil',onClick:e=>e.target===e.currentTarget&&close()},h_('div',{className:'card card-pad',role:'dialog','aria-label':'الأوامر',style:{width:'min(520px,100%)'}},
  h_('input',{className:'well p-3 w-full',autoFocus:true,placeholder:'اكتب اسم قسم أو أمر…',value:t,onChange:e=>{setT(e.target.value);setI(0)},onKeyDown:e=>{if(e.key==='ArrowDown'){e.preventDefault();setI(Math.min(i+1,list.length-1))}else if(e.key==='ArrowUp'){e.preventDefault();setI(Math.max(i-1,0))}else if(e.key==='Enter'&&list[i])list[i][1]()}}),
  h_('div',{className:'grid gap-1 mt-3'},list.map((c,k)=>h_('button',{key:c[0],type:'button',className:'nx-item'+(k===i?' on':''),onClick:c[1]},c[0])),list.length?null:h_(ta,null,'لا نتائج.'))))
}
const nxUrl=(at,s,more='')=>NX+'?firm='+encodeURIComponent(at.firm)+'&s='+s+more

// ── اللوحة التنفيذية ──
function NxDash({at,go,drill}){
 const [days,setDays]=(0,Hn.useState)('30'),[edit,setEdit]=(0,Hn.useState)(false),[info,setInfo]=(0,Hn.useState)('')
 const q=useNasj(nxUrl(at,'dashboard','&days='+days)),{send,msg}=useSend(()=>q.load())
 if(!q.data)return nxWait(q)
 const d=q.data.data,shown=d.kpis.filter(k=>!k.hidden)
 const save=(order,hidden)=>send(NX,{firm:at.firm,action:'prefs',order,hidden})
 const ids=d.kpis.map(k=>k.id),hidden=d.kpis.filter(k=>k.hidden).map(k=>k.id)
 const move=(i,n)=>{const o=ids.slice(),j=i+n;if(j<0||j>=o.length)return;[o[i],o[j]]=[o[j],o[i]];save(o,hidden)}
 return h_('div',{className:'nx'},msg,
  h_('div',{className:'nx-row'},nxPick('الفترة',days,setDays,[['30','آخر ٣٠ يومًا'],['90','آخر ٩٠ يومًا'],['365','آخر سنة'],['0','منذ البداية']]),nasjBtn(edit?'تم':'تخصيص اللوحة',()=>setEdit(!edit),{'aria-pressed':edit})),
  d.todo.length?h_(lt,{title:'أولوياتك'},h_('div',{className:'grid gap-2'},d.todo.map((t,i)=>h_('button',{key:i,type:'button',className:'nx-item',onClick:()=>drill(t.go)},h_('span',{style:{flex:1}},t.text),h_('span',{'aria-hidden':true},'←'))))):null,
  edit?h_(lt,{title:'ترتيب البطاقات وإظهارها'},h_('div',{className:'grid gap-2'},d.kpis.map((k,i)=>h_('div',{key:k.id,className:'well p-2 nx-row'},h_('span',{style:{flex:1}},nxTick(k.label,!k.hidden,v=>save(ids,v?hidden.filter(x=>x!==k.id):[...hidden,k.id]))),nasjBtn('↑',()=>move(i,-1),{'aria-label':'رفع '+k.label}),nasjBtn('↓',()=>move(i,1),{'aria-label':'خفض '+k.label}))))):null,
  h_('div',{className:'nx-grid'},shown.map(k=>h_('div',{key:k.id,className:'card card-pad'},
   h_('button',{type:'button',className:'w-full',style:{textAlign:'start'},onClick:()=>drill(k.drill),'aria-label':'تفاصيل '+k.label},h_('span',{className:'block text-sm text-ink2'},k.label),h_('span',{className:'block num',style:{fontSize:28,fontWeight:700}},k.value===null?'—':k.value+k.unit)),
   h_('button',{type:'button',className:'text-xs text-muted',style:{textDecoration:'underline'},'aria-expanded':info===k.id,onClick:()=>setInfo(info===k.id?'':k.id)},'كيف حُسب؟'),
   info===k.id?h_('p',{className:'text-xs text-muted mt-2'},k.formula+' · المصدر: '+k.source+' · '+k.period):null))),
  h_('div',{className:'nx-two'},
   h_(lt,{title:'المشاركات شهريًا'},d.trend.length?h_('div',{className:'grid gap-2'},d.trend.map(t=>h_('div',{key:t.month,className:'nx-row text-sm'},h_('span',{className:'num',style:{width:70}},t.month),h_('span',{className:'nx-bar',style:{flex:1}},h_('i',{style:{width:100*t.n/Math.max(...d.trend.map(x=>x.n))+'%'}})),h_('span',{className:'num'},t.n)))):h_(ta,null,'لا مشاركات بعد.')),
   h_(lt,{title:'أعمال مميزة'},d.outstanding.length?h_('div',{className:'grid gap-2'},d.outstanding.map(o=>h_('button',{key:o.id,type:'button',className:'nx-item',onClick:()=>go('review',{entry:o.id,state:'done'})},h_('span',{style:{flex:1}},o.title),h_('span',{className:'num'},o.total)))):h_(ta,null,'تظهر هنا النتائج ٨٥ فأعلى.'))))
}

// ── التحديات ──
function NxChallenges({at,go,head}){
 const q=useNasj(nxUrl(at,'challenges')),{busy,send,msg}=useSend(()=>q.load()),twice=nxTwice()
 const [t,setT]=(0,Hn.useState)(''),[phase,setPhase]=(0,Hn.useState)('')
 if(!q.data)return nxWait(q)
 const d=q.data.data,can=head.perms.includes('create')
 const items=d.items.filter(c=>(!at.id||c.id===at.id)&&(!phase||c.phase===phase)&&c.title.includes(t))
 const work=(action,id)=>send(NX,{firm:at.firm,action,id},'تم.')
 return h_('div',{className:'nx'},msg,
  h_('div',{className:'nx-row'},can?nasjBtn('تحدٍ جديد',()=>go('builder'),{primary:true}):null,h_('input',{className:'well p-2',placeholder:'بحث بالعنوان','aria-label':'بحث',value:t,onChange:e=>setT(e.target.value)}),
   nxPick('الحالة',phase,setPhase,[['','الكل'],['active','نشط'],['scheduled','مجدول'],['paused','متوقف'],['ended','منتهٍ'],['archived','مؤرشف']]),at.id?nasjBtn('كل التحديات',()=>go('challenges')):null),
  d.drafts.length?h_(lt,{title:'مسودات'},h_('div',{className:'grid gap-2'},d.drafts.map(x=>h_('div',{key:x.key,className:'well p-3 nx-row'},h_('span',{style:{flex:1}},x.title),nasjBtn('متابعة',()=>go('builder',{id:x.key})))))):null,
  items.length?h_('div',{className:'nx-grid'},items.map(c=>h_(lt,{key:c.id,title:c.title,right:c.phaseName},
   h_('p',{className:'text-sm text-ink2'},[c.skills.join('، '),'يغلق '+c.due,c.phase==='scheduled'?'ينشر '+c.publish_at:''].filter(Boolean).join(' · ')),
   h_('p',{className:'text-xs text-muted mt-2 mb-3'},c.entries+' مشاركة · '+c.done+' مقيّمة'+(c.entries?' · '+Math.round(100*c.done/c.entries)+'%':'')),
   h_('div',{className:'nx-row'},head.perms.includes('review')?nasjBtn('المشاركات',()=>go('review',{challenge:c.id,state:'all'})):null,
    can&&c.managed?nasjBtn('تعديل',()=>go('builder',{id:c.id})):null,
    can?nasjBtn('نسخ',()=>go('builder',{id:'copy:'+c.id})):null,
    can&&c.phase==='active'?nasjBtn('إيقاف الاستقبال',()=>work('pause',c.id),{disabled:busy}):null,
    can&&c.phase==='paused'?nasjBtn('استئناف',()=>work('resume',c.id),{disabled:busy}):null,
    can&&c.managed&&c.phase!=='archived'?twice(c.id,'أرشفة',()=>work('archive',c.id),{disabled:busy}):null)))):h_(ta,null,'لا تحديات في هذا العرض.'))
}

// ── منشئ التحديات ──
const nxBlank=()=>({title:'',details:'',deliver:'',types:['text'],skills:'',level:'متوسط',effort:'',mode:'manual',answer:'',rubric:[{name:'',weight:100,levels:[]}],pass_mark:60,blind:true,approval:false,autoassign:true,due:'',publish_at:''})
const nxFromRubric=r=>r.map(x=>Array.isArray(x)?{name:x[0],weight:x[1],levels:[]}:x)
const nxFromView=c=>({...nxBlank(),title:c.title,details:c.details,deliver:c.deliver||'',types:c.types,skills:c.skills.join('، '),level:c.level||'',effort:c.effort||'',mode:c.mode,answer:c.answer||'',rubric:c.rubric.map((x,i)=>({name:x[0],weight:x[1],levels:(c.levels||[])[i]||[]})),pass_mark:c.pass_mark,blind:c.blind,approval:!!c.approval,autoassign:!!c.autoassign,due:c.due,publish_at:c.publish_at||''})
// مسودات وقوالب النسخة السابقة (مهارة واحدة ومعايير كأزواج) تُفتح كما هي.
const nxDraft=d=>({...nxBlank(),...d,skills:d.skills??d.skill??'',mode:d.mode||(d.auto?'auto':'manual'),types:Array.isArray(d.types)?d.types:['text'],rubric:Array.isArray(d.rubric)&&d.rubric.length?nxFromRubric(d.rubric):nxBlank().rubric})
// النسخة السحابية: التقرير يُبنى ملفًا داخل المتصفح
async function nxExport(d,wanted,fmt){
 try{
  const [m,{save}]=await Promise.all([import('/sheet.js'),import('/pdf.js')])
  const all={metrics:{name:'المؤشرات',header:['المؤشر','القيمة','طريقة الحساب'],rows:d.metrics.map(x=>[x.label,x.value,x.formula])},
   challenges:{name:'التحديات',header:['التحدي','المشاركات','المقيّمة'],rows:d.challenges.map(c=>[c.title,c.entries,c.evaluated])},
   skills:{name:'المهارات',header:['المهارة','العينة','المتوسط'],rows:d.skills.map(k=>[k.skill,k.n,k.enough?k.mean:'العينة غير كافية'])},
   outcomes:{name:'مخرجات التعاون',header:['المخرج'],rows:d.outcomes.map(o=>[o])}}
  const sheets=wanted.map(k=>all[k]).filter(Boolean)
  if(!sheets.length)return alert('اختاروا قسمًا واحدًا على الأقل.')
  const title='تقرير الأثر · '+d.company.name+' · '+d.period,name='nasj-impact-'+d.period
  if(fmt==='xlsx')return save(m.xlsx(sheets),name+'.xlsx')
  const rows=sheets.flatMap(x=>x.rows.map(r=>[x.name,r[0],r[1]??'',r[2]??'']))
  save(await m.pdfTable(title,['القسم','البند','القيمة','التفصيل'],rows),name+'.pdf')
 }catch(e){alert(e.message||'تعذر تجهيز الملف')}
}
function NxBuilder({at,go,head}){
 const copy=at.id.startsWith('copy:')?at.id.slice(5):'',draftKey=at.id.startsWith('draft-')?at.id:'',editing=at.id&&!copy&&!draftKey?at.id:''
 const q=useNasj(nxUrl(at,'builder',editing?'&id='+editing:''))
 if(!q.data)return nxWait(q)
 return h_(NxWizard,{at,go,head,data:q.data.data,copy,draftKey,editing})
}
function NxWizard({at,go,head,data,copy,draftKey,editing}){
 const [key]=(0,Hn.useState)(()=>draftKey||'draft-'+Date.now().toString(36)+Math.random().toString(36).slice(2,7))
 const [f,setF]=(0,Hn.useState)(()=>editing?nxFromView(data.editing):draftKey&&data.notes[draftKey]?nxDraft(data.notes[draftKey].data):nxBlank())
 const [step,setStep]=(0,Hn.useState)(0),[saved,setSaved]=(0,Hn.useState)(''),[dirty,setDirty]=(0,Hn.useState)(false),[check,setCheck]=(0,Hn.useState)(null),[brief,setBrief]=(0,Hn.useState)(''),[tpl,setTpl]=(0,Hn.useState)('business')
 const rev=(0,Hn.useRef)(data.notes[key]?.rev||0),chain=(0,Hn.useRef)(Promise.resolve()),done=(0,Hn.useRef)(false)
 const {busy,send,msg}=useSend()
 const set=(k,v)=>{setF(o=>({...o,[k]:v}));setDirty(true);setCheck(null)}
 const merge=p=>{setF(o=>({...o,...p}));setDirty(true)}
 ;(0,Hn.useEffect)(()=>{if(copy)nasjGet(nxUrl(at,'copy','&id='+copy)).then(r=>merge({...nxFromView(r.data),title:r.data.title+' (نسخة)',due:'',publish_at:''}))},[])
 // حفظ تلقائي متسلسل؛ التعديل على تحدٍ منشور لا يُحفظ كمسودة.
 ;(0,Hn.useEffect)(()=>{if(editing||!dirty)return;const t=setTimeout(()=>{chain.current=chain.current.then(()=>done.current?null:nasjPost(NX,{firm:at.firm,action:'save-draft',key,rev:rev.current,data:f}).then(r=>{rev.current=r.rev;setSaved('حُفظت المسودة')}).catch(e=>setSaved('لم تُحفظ: '+e.message)))},900);return()=>clearTimeout(t)},[f])
 const body=()=>({...f,skills:nxList(f.skills),types:f.types,rubric:f.rubric.map(r=>({name:r.name,weight:Number(r.weight),levels:(r.levels||[]).filter(l=>l.label).map(l=>({label:l.label,points:Number(l.points)}))}))})
 const publish=()=>{done.current=true;chain.current.then(()=>send(NX,{firm:at.firm,action:'publish',...body(),key,...(editing?{id:editing,version:data.editing.version}:{})},'نُشر التحدي.').then(r=>{if(r)setTimeout(()=>go('challenges',{id:r.id}),700);else done.current=false}))}
 const template=()=>{const t=data.templates[tpl];merge({title:f.title||t.title,deliver:t.deliver,types:t.types,skills:t.skills.join('، '),level:t.level,effort:t.effort,rubric:nxFromRubric(t.rubric)})}
 const assist=()=>send(NX,{firm:at.firm,action:'assist-draft',brief,template:tpl}).then(r=>r&&merge({title:r.title,details:r.details,deliver:r.deliver,types:r.types,skills:r.skills.join('، '),level:r.level,effort:r.effort,rubric:nxFromRubric(r.rubric)}))
 const importFile=e=>{const file=e.target.files[0];if(!file)return;const fd=new FormData();fd.append('firm',at.firm);fd.append('file',file);fetch(NX+'/import',{method:'POST',headers:{'X-Nasj':'1'},body:fd}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.detail);d.rubric?merge({rubric:nxFromRubric(d.rubric.map(x=>({...x,levels:[]})))}):merge({title:d.title,details:d.details});setSaved(d.rubric?'استُوردت المعايير':'استُورد النص، راجعيه')}).catch(x=>setSaved(x.message));e.target.value=''}
 const total=f.rubric.reduce((n,r)=>n+Number(r.weight||0),0)
 const row=(i,p)=>set('rubric',f.rubric.map((r,k)=>k===i?{...r,...p}:r))
 const standard=r=>[['يحتاج عملًا',.4],['جيد',.7],['ممتاز',1]].map(([label,p])=>({label,points:Math.round(Number(r.weight)*p)}))
 const rubrics=Object.entries(data.notes).filter(([k,n])=>k.startsWith('rubric-')&&Array.isArray(n.data.rubric))
 const saveRubric=()=>{const k='rubric-'+Date.now().toString(36);nasjPost(NX,{firm:at.firm,action:'save-draft',key:k,rev:0,data:{title:f.title||'قالب معايير',rubric:f.rubric}}).then(()=>{data.notes[k]={rev:1,data:{title:f.title||'قالب معايير',rubric:f.rubric}};setSaved('حُفظ قالب المعايير')}).catch(e=>setSaved(e.message))}
 const steps=['الفكرة','المطلوب','التقييم','النشر']
 const panes=[
  ()=>h_('div',{className:'nx'},
   editing?null:h_(lt,{title:'ابدأ من'},h_('div',{className:'nx-two'},
    h_('div',{className:'grid gap-2'},nxPick('قالب القطاع',tpl,setTpl,Object.entries(data.templates).map(([k,t])=>[k,t.name])),h_('div',{className:'nx-row'},nasjBtn('تطبيق القالب',template),
      h_('label',{className:'btn'},'استيراد ملف',h_('input',{type:'file',accept:window.nasjCloud?'.txt,.md,.csv':'.txt,.md,.docx,.pdf,.csv,.xlsx,.pptx',onChange:importFile,style:{position:'absolute',width:1,height:1,opacity:0}}))),
     data.previous.length?nxPick('أو انسخ تحديًا سابقًا','',v=>v&&nasjGet(nxUrl(at,'copy','&id='+v)).then(r=>merge({...nxFromView(r.data),due:'',publish_at:''})),[['','—'],...data.previous.map(p=>[p.id,p.title])]):null),
    h_('div',{className:'grid gap-2'},nxArea('صف المشكلة بجملتين لصياغة مسودة',brief,setBrief,{rows:3}),h_('div',{className:'nx-row'},nasjBtn('صياغة مسودة',assist,{disabled:busy||brief.trim().length<5})),h_('p',{className:'text-xs text-muted'},'صياغة بقواعد محلية من القالب، لا نموذج ذكاء اصطناعي. راجعها.')))),
   nxArea('عنوان التحدي',f.title,v=>set('title',v),{maxLength:120}),nxArea('الوصف: السياق والمشكلة والقيود',f.details,v=>set('details',v),{rows:7,maxLength:5000}),nxArea('المخرجات المطلوبة (سطر لكل مخرج)',f.deliver,v=>set('deliver',v),{rows:4,maxLength:1500})),
  ()=>h_('div',{className:'nx'},h_('fieldset',null,h_('legend',{className:'text-sm text-ink2 mb-1'},'أنواع التسليم المقبولة'),h_('div',{className:'nx-row'},Object.entries(head.types).map(([k,n])=>h_('span',{key:k},nxTick(n,f.types.includes(k),v=>set('types',v?[...f.types,k]:f.types.filter(x=>x!==k))))))),
   nxArea('المهارات المستهدفة (افصل بفاصلة)',f.skills,v=>set('skills',v)),h_('div',{className:'nx-two'},nxPick('المستوى',f.level,v=>set('level',v),[['مبتدئ','مبتدئ'],['متوسط','متوسط'],['متقدم','متقدم']]),nxArea('الوقت المتوقع',f.effort,v=>set('effort',v),{maxLength:60}))),
  ()=>h_('div',{className:'nx'},nxPick('نمط التقييم',f.mode,v=>set('mode',v),Object.entries(head.modes)),
   f.mode==='auto'||f.mode==='hybrid'?nxArea('الإجابة المرجعية',f.answer,v=>set('answer',v),{maxLength:500}):null,
   h_(lt,{title:'معايير التقييم',right:'المجموع '+total+' من ١٠٠'},h_('div',{className:'grid gap-3'},f.rubric.map((r,i)=>h_('div',{key:i,className:'well p-3 grid gap-2'},
     h_('div',{className:'nx-row'},h_('input',{className:'well p-2',style:{flex:'1 1 180px'},placeholder:'اسم المعيار','aria-label':'اسم المعيار '+(i+1),value:r.name,onChange:e=>row(i,{name:e.target.value})}),h_('input',{className:'well p-2',type:'number',min:1,max:100,style:{width:90},'aria-label':'وزن المعيار '+(i+1),value:r.weight,onChange:e=>row(i,{weight:e.target.value})}),
      nasjBtn(r.levels?.length?'حذف المستويات':'مستويات أداء',()=>row(i,{levels:r.levels?.length?[]:standard(r)})),f.rubric.length>1?nasjBtn('حذف',()=>set('rubric',f.rubric.filter((_,k)=>k!==i)),{'aria-label':'حذف المعيار '+(i+1)}):null),
     (r.levels||[]).map((l,k)=>h_('div',{key:k,className:'nx-row'},h_('input',{className:'well p-2',style:{flex:'1 1 160px'},'aria-label':'وصف المستوى',value:l.label,onChange:e=>row(i,{levels:r.levels.map((x,n)=>n===k?{...x,label:e.target.value}:x)})}),h_('input',{className:'well p-2',type:'number',style:{width:80},'aria-label':'درجة المستوى',value:l.points,onChange:e=>row(i,{levels:r.levels.map((x,n)=>n===k?{...x,points:e.target.value}:x)})}))))),
    h_('div',{className:'nx-row'},f.rubric.length<12?nasjBtn('إضافة معيار',()=>set('rubric',[...f.rubric,{name:'',weight:Math.max(1,100-total),levels:[]}])):null,nasjBtn('حفظ كقالب',saveRubric),
     rubrics.length?nxPick('قوالبي','',v=>v&&set('rubric',nxFromRubric(data.notes[v].data.rubric)),[['','—'],...rubrics.map(([k,n])=>[k,n.data.title||n.data.name||'قالب'])]):null))),
   h_('div',{className:'nx-two'},nxArea('حد الاجتياز من ١٠٠',f.pass_mark,v=>set('pass_mark',Number(v)),{type:'number',min:0,max:100}),h_('div',{className:'grid gap-2'},nxTick('إخفاء هوية الطالب حتى الاعتماد',f.blind,v=>set('blind',v)),nxTick('اعتماد نهائي من شخص ثانٍ',f.approval||f.mode==='staged',v=>set('approval',v),{disabled:f.mode==='staged'}),nxTick('توزيع المشاركات تلقائيًا حسب التخصص والعبء',f.autoassign,v=>set('autoassign',v))))),
  ()=>h_('div',{className:'nx'},h_('div',{className:'nx-two'},nxArea('آخر موعد للتسليم',f.due,v=>set('due',v),{type:'date',min:head.today}),nxArea('جدولة النشر (اختياري)',f.publish_at,v=>set('publish_at',v),{type:'date',min:head.today})),
   h_(lt,{title:'كما يراه الطالب',right:'معاينة'},h_('h3',{className:'font-semibold'},f.title||'بلا عنوان'),h_('p',{className:'text-sm nx-pre mt-2'},f.details),h_('p',{className:'text-sm mt-3 nx-pre'},'المخرجات:\n'+f.deliver),h_('p',{className:'text-xs text-muted mt-3'},[f.level,f.effort,f.types.map(t=>head.types[t]).join('، '),'اجتياز '+f.pass_mark].filter(Boolean).join(' · ')),
    h_('ul',{className:'text-sm mt-2 grid gap-1'},f.rubric.map((r,i)=>h_('li',{key:i},(r.name||'—')+' · '+r.weight)))),
   check?h_('div',{className:'well p-3 text-sm grid gap-1',role:'status'},check.errors.map(x=>h_('p',{key:x,className:'text-warn'},'يمنع النشر: '+x)),check.warnings.map(x=>h_('p',{key:x},'تنبيه: '+x)),!check.errors.length&&!check.warnings.length?h_('p',{className:'text-good'},'التعليمات جاهزة.'):null):null,
   editing&&data.editing.history.length?h_('p',{className:'text-xs text-muted'},'الإصدارات: '+data.editing.history.map(v=>v.version+' ('+v.actor+')').join('، ')):null,
   h_('div',{className:'nx-row'},nasjBtn('فحص الجودة',()=>send(NX,{firm:at.firm,action:'check',...body()}).then(r=>r&&setCheck(r)),{disabled:busy}),nasjBtn(busy?'جارٍ النشر…':editing?'نشر التعديل':f.publish_at&&f.publish_at>head.today?'جدولة':'نشر',publish,{primary:true,disabled:busy})))]
 return h_('div',{className:'nx'},
  h_('ol',{className:'nx-nav','aria-label':'خطوات المنشئ'},steps.map((n,i)=>h_('li',{key:n},nasjBtn((i+1)+'. '+n,()=>setStep(i),{primary:i===step,'aria-current':i===step?'step':undefined})))),
  h_('p',{className:'text-xs text-muted',role:'status'},saved),
  panes[step](),msg,
  h_('div',{className:'nx-row'},step?nasjBtn('السابق',()=>setStep(step-1)):null,step<3?nasjBtn('التالي',()=>setStep(step+1),{primary:true}):null,nasjBtn('خروج',()=>go('challenges'))))
}

// ── استوديو التقييم ──
function NxReview({at,go,head}){
 const [f,setF]=(0,Hn.useState)({state:at.state||'open',challenge:at.challenge||'',q:'',sort:at.sort||'',assignee:'',page:1})
 const [open,setOpen]=(0,Hn.useState)(at.entry||''),[sel,setSel]=(0,Hn.useState)([]),[focus,setFocus]=(0,Hn.useState)(false),[to,setTo]=(0,Hn.useState)('')
 const url=nxUrl(at,'queue','&'+new URLSearchParams(f)),q=useNasj(url),{busy,send,msg}=useSend(()=>q.load())
 const d=q.data?.data,items=d?.items||[],last='nasj-last-'+at.firm
 const pick=id=>{setOpen(id);if(id)nxStore.set(last,id)}
 const step=n=>{const i=items.findIndex(x=>x.id===open),next=items[i<0?0:i+n];if(next)pick(next.id)}
 ;(0,Hn.useEffect)(()=>{const key=e=>{const t=e.composedPath()[0];if(/INPUT|TEXTAREA|SELECT/.test(t.tagName)||e.ctrlKey||e.metaKey||e.altKey)return;if(e.key==='j'||e.key==='ت')step(1);else if(e.key==='k'||e.key==='ن')step(-1);else if(e.key==='f'||e.key==='ب')setFocus(v=>!v)};addEventListener('keydown',key);return()=>removeEventListener('keydown',key)},[items,open])
 if(!d)return nxWait(q)
 const can=head.perms.includes('assign'),set=p=>{setF({...f,page:1,...p});setSel([])}
 const resume=nxStore.get(last),s=d.session
 const work=body=>send(NX,{firm:at.firm,...body},r=>'تم: '+(r.done??'')+(r.left?' · بقي '+r.left+' دون توزيع (السعة مكتملة)':'')).then(r=>{if(r)setSel([])})
 return h_('div',{className:'nx'},
  h_('div',{className:'nx-row text-sm'},h_('span',{style:{flex:1}},'أنجزت اليوم '+s.done+' · الموزع عليك '+s.mine+(s.left?' · الوقت المتبقي تقريبًا '+Math.max(1,Math.round(s.left/60))+' دقيقة':'')),
   !open&&resume?nasjBtn('استئناف آخر مشاركة',()=>pick(resume)):null,head.perms.includes('approve')?nasjBtn('الاعتراضات',()=>go('appeals')):null,nasjBtn(focus?'إظهار القائمة':'وضع التركيز (F)',()=>setFocus(!focus),{'aria-pressed':focus})),
  msg,
  h_('div',{className:'nx-studio'+(focus&&open?' nx-focus':'')+(open?' nx-open':'')},
   h_('div',{className:'nx-list grid gap-2'},
    h_('input',{className:'well p-2 w-full',placeholder:'بحث بالعنوان أو الاسم','aria-label':'بحث',value:f.q,onChange:e=>set({q:e.target.value})}),
    nxPick('الحالة',f.state,v=>set({state:v}),[['open','بانتظار التقييم'],['late','متأخرة'],['new','غير موزعة'],['draft','مسودات'],['submitted','بانتظار الاعتماد'],['returned','معادة'],['done','معتمدة'],['shortlist','القائمة القصيرة'],['all','الكل']]),
    nxPick('التحدي',f.challenge,v=>set({challenge:v}),[['','كل التحديات'],...d.challenges.map(c=>[c.id,c.title])]),
    d.reviewers.length?nxPick('المقيّم',f.assignee,v=>set({assignee:v}),[['','الجميع'],['me','أنا'],['none','بلا مقيّم'],...d.reviewers.map(r=>[r.user,r.name])]):null,
    nxPick('الترتيب',f.sort,v=>set({sort:v}),[['','الأقدم أولًا'],['new','الأحدث أولًا'],['high','الأعلى درجة']]),
    can&&sel.length?h_('div',{className:'well p-3 grid gap-2'},h_('strong',{className:'text-sm'},'المحدد: '+sel.length),nxPick('وزّع إلى',to,setTo,[['','إلغاء التوزيع'],...d.reviewers.map(r=>[r.user,r.name])]),h_('div',{className:'nx-row'},nasjBtn('تطبيق',()=>work({action:'assign',ids:sel,to}),{primary:true,disabled:busy}),nasjBtn('تلقائي',()=>work({action:'auto',ids:sel}),{disabled:busy}),sel.length>=2&&sel.length<=3?nasjBtn('مقارنة',()=>go('compare',{id:sel.join(',')})):null)):null,
    !can&&sel.length>=2&&sel.length<=3?nasjBtn('مقارنة المحدد',()=>go('compare',{id:sel.join(',')})):null,
    h_('div',{className:'nx-row text-xs text-muted'},h_('span',{style:{flex:1}},d.total+' مشاركة'),items.length?nasjBtn(sel.length?'إلغاء التحديد':'تحديد الصفحة',()=>setSel(sel.length?[]:items.map(x=>x.id))):null,can?nasjBtn('توزيع غير الموزع',()=>work({action:'auto'}),{disabled:busy}):null),
    items.map(x=>h_('div',{key:x.id,className:'nx-row',style:{flexWrap:'nowrap'}},h_('input',{type:'checkbox','aria-label':'تحديد '+x.name,checked:sel.includes(x.id),onChange:e=>setSel(e.target.checked?[...sel,x.id]:sel.filter(y=>y!==x.id))}),
     h_('button',{type:'button',className:'nx-item'+(open===x.id?' on':''),'aria-current':open===x.id,onClick:()=>pick(x.id)},h_('span',{style:{flex:1,minWidth:0}},h_('span',{className:'block text-sm font-semibold'},(x.selected?'★ ':'')+x.name),h_('span',{className:'block text-xs text-muted'},x.title),h_('span',{className:'block text-xs '+(x.late?'text-warn':'text-muted')},[x.stateName,x.total!=null?x.total+'/100':x.hours<24?x.hours+' س':Math.floor(x.hours/24)+' ي',x.assigneeName].filter(Boolean).join(' · ')))))),
    items.length?null:h_(ta,null,f.state==='open'?'لا شيء بانتظارك.':'لا نتائج لهذا التصفية.'),
    d.pages>1?h_('div',{className:'nx-row'},nasjBtn('السابق',()=>setF({...f,page:f.page-1}),{disabled:f.page<=1}),h_('span',{className:'num text-sm'},f.page+' / '+d.pages),nasjBtn('التالي',()=>setF({...f,page:f.page+1}),{disabled:f.page>=d.pages})):null),
   open?h_(NxEntry,{key:open,at,head,entry:open,close:()=>pick(''),after:()=>{const i=items.findIndex(x=>x.id===open),next=items[i+1]||items[i-1];q.load();if(next)pick(next.id);else setOpen('')},changed:q.load,prev:()=>step(-1),next:()=>step(1)}):h_(ta,null,'اختر مشاركة من القائمة. اختصارات: J التالية، K السابقة، F التركيز، Ctrl+Enter اعتماد.')))
}
function NxFile({f}){
 const src='/api/nasj/submission-file/'+f.id,kind=['png','jpg','jpeg','webp'].includes(f.ext)?'img':['mp4','webm'].includes(f.ext)?'video':''
 return h_('div',{className:'well p-3 grid gap-2'},h_('div',{className:'nx-row text-sm'},h_('strong',{style:{flex:1,overflowWrap:'anywhere'}},f.name),h_('span',{className:'text-muted'},Math.ceil(f.size/1024)+' KB'),h_('a',{className:'btn',href:src,target:'_blank',rel:'noopener'},'فتح')),
  kind?h_(kind,{src,controls:kind==='video'?true:undefined,alt:f.name,style:{maxWidth:'100%',maxHeight:360,borderRadius:10}}):f.text?h_('pre',{className:'nx-pre text-xs',dir:'auto'},f.text.slice(0,6000)):null)
}
function NxEntry({at,head,entry,close,after,changed,prev,next}){
 const q=useNasj(nxUrl(at,'review','&entry='+entry))
 if(!q.data)return nxWait(q)
 return h_(NxSheet,{key:entry+q.data.data.state+q.data.data.history.length,at,head,e:q.data.data,reload:q.load,close,after,changed,prev,next})
}
function NxSheet({at,head,e,reload,close,after,changed,prev,next}){
 const local='nasj-review-'+e.id,held=nxStore.get(local)
 const init=()=>{const d=held&&held.rev===e.rev?held.data:e.draft;return {scores:e.rubric.map((_,i)=>d.scores?.[i]??e.result?.scores?.[i]??''),comments:e.rubric.map((_,i)=>d.comments?.[i]??''),note:d.note??e.result?.note??''}}
 const [f,setF]=(0,Hn.useState)(init),[status,setStatus]=(0,Hn.useState)(held&&held.rev!==e.rev?'توجد نسخة محلية أقدم تعارضت مع تعديل آخر ولم تُطبّق.':''),[dirty,setDirty]=(0,Hn.useState)(!!(held&&held.rev===e.rev)),[reason,setReason]=(0,Hn.useState)(''),[anchor,setAnchor]=(0,Hn.useState)(''),[ann,setAnn]=(0,Hn.useState)('')
 const rev=(0,Hn.useRef)(e.rev),chain=(0,Hn.useRef)(Promise.resolve()),since=(0,Hn.useRef)(Date.now()),latest=(0,Hn.useRef)(f)
 latest.current=f
 const {busy,send,msg}=useSend()
 const locked=e.state==='done'||e.state==='submitted'
 const spent=()=>{const s=Math.round((Date.now()-since.current)/1000);since.current=Date.now();return s}
 const change=p=>{setF(o=>({...o,...p}));setDirty(true)}
 const save=()=>chain.current=chain.current.then(()=>nasjPost(NX,{firm:at.firm,action:'save',id:e.id,rev:rev.current,...latest.current,seconds:spent()}).then(r=>{rev.current=r.rev;nxStore.set(local,null);setDirty(false);setStatus('حُفظ')}).catch(x=>{nxStore.set(local,{rev:rev.current,data:latest.current});setStatus(navigator.onLine?x.message:'لا اتصال. المسودة على جهازك وسنعيد الإرسال.')}))
 ;(0,Hn.useEffect)(()=>{if(locked||!dirty)return;nxStore.set(local,{rev:rev.current,data:f});const t=setTimeout(save,1200);return()=>clearTimeout(t)},[f])
 ;(0,Hn.useEffect)(()=>{const on=()=>dirty&&save();addEventListener('online',on);return()=>removeEventListener('online',on)},[dirty])
 const finish=(action,extra={})=>chain.current.then(()=>send(NX,{firm:at.firm,action,id:e.id,rev:rev.current,...latest.current,seconds:spent(),...extra})).then(r=>{if(r){nxStore.set(local,null);after()}})
 const complete=f.scores.every(v=>v!=='')&&f.note.trim()
 ;(0,Hn.useEffect)(()=>{const key=ev=>{if((ev.ctrlKey||ev.metaKey)&&ev.key==='Enter'){ev.preventDefault();if(!locked&&complete&&!busy)finish('submit');else if(e.state==='submitted'&&e.can.approve)finish('approve')}};addEventListener('keydown',key);return()=>removeEventListener('keydown',key)},[complete,busy,f])
 const small=(body,after_)=>nasjPost(NX,{firm:at.firm,...body}).then(()=>{after_?after_():reload()}).catch(x=>setStatus(x.message))
 const total=f.scores.reduce((n,v)=>n+Number(v||0),0),a=e.assistant
 const note=text=>change({note:(f.note?f.note+'\n':'')+text})
 return h_('div',{className:'nx'},
  h_('div',{className:'nx-row'},nasjBtn('القائمة',close),nasjBtn('السابقة (K)',prev),nasjBtn('التالية (J)',next),h_('span',{style:{flex:1}}),nasjBtn(e.selected?'★ في القائمة القصيرة':'☆ للقائمة القصيرة',()=>small({action:'star',id:e.id,selected:!e.selected},()=>{reload();changed()}),{'aria-pressed':e.selected})),
  h_('div',null,h_('h2',{className:'font-semibold'},e.name+' · '+e.title),h_('p',{className:'text-xs text-muted'},[e.stateName,e.assigneeName&&'المقيّم: '+e.assigneeName,e.blind&&'الهوية مخفية حتى الاعتماد',nxWhen(e.created)].filter(Boolean).join(' · '))),
  e.reason?h_('p',{className:'well p-3 text-sm text-warn'},'سبب الإعادة: '+e.reason):null,
  h_('div',{className:'nx-two'},
   h_('div',{className:'nx'},
    h_(lt,{title:'العمل المسلَّم'},h_('div',{className:'grid gap-2'},e.work?h_('p',{className:'text-sm nx-pre',dir:'auto'},e.work):h_('p',{className:'text-sm text-muted'},'بلا نص.'),
     e.links.map(l=>h_('a',{key:l,className:'text-sm',href:l,target:'_blank',rel:'noopener noreferrer',dir:'ltr',style:{textDecoration:'underline',overflowWrap:'anywhere'}},l)),e.files.length?e.files.map(x=>h_(NxFile,{key:x.id,f:x})):h_('p',{className:'text-sm text-muted'},'لا توجد مرفقات.'),
     e.auto_match!==null?h_('p',{className:'text-sm'},e.auto_match?'يطابق النص الإجابة المرجعية.':'لا يطابق النص الإجابة المرجعية حرفيًا.'):null)),
    h_('details',{className:'card card-pad',open:e.annotations.length>0||undefined},h_('summary',{className:'font-semibold text-sm'},'ملاحظات على أجزاء العمل ('+e.annotations.length+')'),h_('div',{className:'grid gap-2 mt-3'},e.annotations.map(x=>h_('div',{key:x.id,className:'well p-2 text-sm'},h_('blockquote',{className:'text-muted nx-pre'},'«'+x.anchor+'»'),h_('p',null,x.note+' · '+x.author),!locked?nasjBtn('حذف',()=>small({action:'unannotate',id:x.id})):null)),
     locked?null:h_('div',{className:'grid gap-2'},nxArea('المقطع أو الصفحة المقصودة',anchor,setAnchor,{maxLength:200,onMouseUp:undefined}),nxArea('الملاحظة',ann,setAnn,{maxLength:600}),h_('div',{className:'nx-row'},nasjBtn('إضافة الملاحظة',()=>small({action:'annotate',id:e.id,anchor,note:ann},()=>{setAnchor('');setAnn('');reload()}),{disabled:!anchor.trim()||!ann.trim()}))))),
    h_('details',{className:'card card-pad'},h_('summary',{className:'font-semibold text-sm'},'مساعد المراجعة (إشارات آلية، القرار لك)'),h_('div',{className:'grid gap-2 mt-3 text-sm'},h_('p',{className:'text-xs text-muted'},a.provider+' · '+a.words+' كلمة'),
     a.match.map(m=>h_('p',{key:m.item},(m.found?'✓ ورد ما يشير إلى: ':'؟ لم أجد: ')+m.item)),a.missing.map(m=>h_('p',{key:m,className:'text-warn'},m)),
     a.summary.length?h_('div',null,h_('strong',null,'جمل بارزة'),a.summary.map((s,i)=>h_('p',{key:i,className:'text-ink2'},s))):null,
     a.suggestions.map((s,i)=>h_('div',{key:i,className:'nx-row'},h_('span',{style:{flex:1}},s.criterion+': '+s.text),locked?null:nasjBtn('أضف',()=>note(s.text))))))),
   h_('div',{className:'nx'},
    h_(lt,{title:'بطاقة التقييم',right:total+' / 100'},h_('div',{className:'grid gap-3'},
     e.rubric.map(([name,w],i)=>h_('fieldset',{key:name,className:'well p-3 grid gap-2',disabled:e.state==='done'},h_('legend',{className:'text-sm font-semibold'},name+' ('+w+')'),
      h_('div',{className:'nx-row'},(e.levels[i]?.length?e.levels[i]:[0,.5,.75,1].map(p=>({points:Math.round(w*p),label:String(Math.round(w*p))}))).map(l=>nasjBtn(e.levels[i]?.length?l.label+' · '+l.points:l.label,()=>change({scores:f.scores.map((v,k)=>k===i?l.points:v)}),{key:l.label,primary:f.scores[i]===l.points,'aria-pressed':f.scores[i]===l.points,disabled:locked})),
       h_('input',{type:'number',min:0,max:w,className:'well p-2',style:{width:80},'aria-label':'درجة '+name,value:f.scores[i],disabled:locked,onChange:ev=>change({scores:f.scores.map((v,k)=>k===i?(ev.target.value===''?'':Number(ev.target.value)):v)})})),
      h_('input',{className:'well p-2 w-full',list:'nx-canned',placeholder:'ملاحظة على المعيار','aria-label':'ملاحظة '+name,value:f.comments[i],disabled:locked,onChange:ev=>change({comments:f.comments.map((v,k)=>k===i?ev.target.value:v)})}))),
     h_('datalist',{id:'nx-canned'},e.canned.map(c=>h_('option',{key:c.id,value:c.text}))),
     nxArea('ملاحظة ختامية للطالب',f.note,v=>change({note:v}),{rows:3,maxLength:2000,disabled:locked}),
     locked?null:h_('div',{className:'nx-row'},e.canned.map(c=>nasjBtn(c.text.slice(0,30),()=>note(c.text),{key:c.id})),f.note.trim()&&!e.canned.some(c=>c.text===f.note.trim())&&f.note.length<=300?nasjBtn('حفظ كتعليق جاهز',()=>small({action:'canned',text:f.note})):null),
     h_('p',{className:'text-xs text-muted',role:'status'},status),msg,
     !locked?h_('div',{className:'nx-row'},nasjBtn('حفظ المسودة',save),nasjBtn(busy?'جارٍ الإرسال…':'إرسال التقييم (Ctrl+Enter)',()=>finish('submit'),{primary:true,disabled:busy||!complete}),nasjBtn('معايرة: سجّل درجتي',()=>small({action:'calibrate',id:e.id,...latest.current}),{disabled:!f.scores.every(v=>v!=='')})):null,
     !locked&&!complete?h_('p',{className:'text-xs text-muted'},'للإرسال: درجة لكل معيار وملاحظة ختامية.'):null,
     e.state==='submitted'?h_('div',{className:'grid gap-2'},h_('p',{className:'text-sm'},'قيّمها '+e.submitted_by+'، بانتظار الاعتماد.'),e.can.approve?h_('div',{className:'grid gap-2'},h_('div',{className:'nx-row'},nasjBtn('اعتماد نهائي',()=>finish('approve'),{primary:true,disabled:busy})),nxArea('سبب الإعادة',reason,setReason,{maxLength:300}),h_('div',{className:'nx-row'},nasjBtn('إعادة للمقيّم',()=>finish('return',{reason}),{disabled:busy||!reason.trim()}))):null):null,
     e.state==='done'?h_('p',{className:'text-sm text-good'},'معتمدة: '+e.result.total+' / 100'+(e.result.passed?' · اجتاز':'')):null)),
    e.calibration.length?h_(lt,{title:'المعايرة'},nxTable(['المقيّم','المجموع','الدرجات'],e.calibration.map(c=>[c.name,c.total,c.scores.join(' · ')]))):null,
    e.history.length?h_(lt,{title:'سجل الإصدارات'},e.history.map(v=>h_('p',{key:v.version,className:'text-xs text-muted'},'إصدار '+v.version+' · '+v.actor+' · '+nxWhen(v.stamp)+(v.reason?' · '+v.reason:'')))):null)))
}
function NxCompare({at,go}){
 const q=useNasj(nxUrl(at,'compare','&ids='+encodeURIComponent(at.id)))
 if(!q.data)return nxWait(q)
 const items=q.data.data.items
 return h_('div',{className:'nx'},h_('div',{className:'nx-row'},nasjBtn('العودة للتقييم',()=>go('review'))),
  h_('div',{className:'nx-grid',style:{alignItems:'start'}},items.map(e=>h_(lt,{key:e.id,title:e.name,right:e.result?e.result.total+'/100':e.stateName},h_('p',{className:'text-xs text-muted mb-2'},e.title),h_('p',{className:'text-sm nx-pre',dir:'auto'},e.work),e.files.length?e.files.map(f=>h_(NxFile,{key:f.id,f})):h_('p',{className:'text-sm text-muted'},'لا توجد مرفقات.'),
   h_('ul',{className:'text-sm mt-3 grid gap-1'},e.rubric.map(([n,w],i)=>h_('li',{key:n},n+': '+(e.result?.scores?.[i]??e.draft.scores?.[i]??'—')+' / '+w))),h_('div',{className:'mt-3'},nasjBtn('فتح',()=>go('review',{entry:e.id,state:'all'}),{primary:true}))))))
}
function NxAppeals({at,go}){
 const q=useNasj(nxUrl(at,'appeals')),{busy,send,msg}=useSend(()=>q.load()),[reply,setReply]=(0,Hn.useState)({})
 if(!q.data)return nxWait(q)
 const items=q.data.data.items
 const decide=(x,decision)=>send(NX,{firm:at.firm,action:'appeal',id:x.id,decision,reply:reply[x.id]||''},'سُجّل القرار.')
 return h_('div',{className:'nx'},msg,items.length?items.map(x=>h_(lt,{key:x.id,title:x.title,right:x.state==='open'?'مفتوح':x.state==='upheld'?'ثُبّتت النتيجة':'أعيد فتحه'},h_('p',{className:'text-sm nx-pre'},x.reason),
  h_('div',{className:'nx-row mt-2'},nasjBtn('عرض العمل',()=>go('review',{entry:x.id,state:'all'}))),
  x.state==='open'?h_('div',{className:'grid gap-2 mt-3'},nxArea('ردّك على الطالب',reply[x.id],v=>setReply({...reply,[x.id]:v}),{rows:2,maxLength:600}),h_('div',{className:'nx-row'},nasjBtn('تثبيت النتيجة',()=>decide(x,'uphold'),{disabled:busy||!reply[x.id]?.trim()}),nasjBtn('إعادة التقييم',()=>decide(x,'reopen'),{disabled:busy||!reply[x.id]?.trim()}))):h_('p',{className:'text-sm text-muted mt-2'},x.reply))):h_(ta,null,'لا اعتراضات.'))
}

// ── الفريق ──
function NxTeam({at,head}){
 const q=useNasj(nxUrl(at,'team')),{busy,send,msg}=useSend(()=>q.load()),[link,setLink]=(0,Hn.useState)(''),[edit,setEdit]=(0,Hn.useState)('')
 if(!q.data)return nxWait(q)
 const d=q.data.data,manage=head.perms.includes('team'),roles=Object.entries(d.roles)
 const invite=ev=>{ev.preventDefault();const f=Object.fromEntries(new FormData(ev.target));send(NX,{firm:at.firm,action:'invite',email:f.email,role:f.role,specialties:nxList(f.specialties),capacity:Number(f.capacity)},'أُنشئ رابط الدعوة.').then(r=>r&&setLink(r.url))}
 const member=ev=>{ev.preventDefault();const f=Object.fromEntries(new FormData(ev.target));send(NX,{firm:at.firm,action:'member',user:edit,role:f.role,specialties:nxList(f.specialties),capacity:Number(f.capacity),active:'active' in f,redistribute:'redistribute' in f},r=>'حُفظ.'+(r.released?' سُحبت '+r.released+' مشاركة، وأعيد توزيع '+r.moved+'.':'')).then(r=>r&&setEdit(''))}
 return h_('div',{className:'nx'},msg,
  h_(lt,{title:'أعضاء الفريق',right:String(d.members.length)},h_('div',{className:'grid gap-2'},d.members.map(m=>h_('div',{key:m.user,className:'well p-3 grid gap-2'},
   h_('div',{className:'nx-row'},h_('span',{style:{flex:'1 1 200px',minWidth:0,overflowWrap:'anywhere'}},h_('strong',{className:'block text-sm'},m.name+(m.active?'':' (موقوف)')),h_('span',{className:'block text-xs text-muted'},[m.roleName,m.specialties.join('، '),m.email].filter(Boolean).join(' · ')),
     h_('span',{className:'block text-xs text-muted'},'العبء '+m.load+' من '+m.capacity+' · أنجز '+m.reviewed+(m.reviewed?' · '+m.minutes+' دقيقة للعمل · متوسط درجاته '+m.average:''))),
    h_('span',{className:'nx-bar',style:{width:110}},h_('i',{style:{width:Math.min(100,m.capacity?100*m.load/m.capacity:0)+'%'}})),
    manage&&m.user!==at.firm?nasjBtn(edit===m.user?'إلغاء':'تعديل',()=>setEdit(edit===m.user?'':m.user),{'aria-label':'تعديل '+m.name}):null),
   edit===m.user?h_('form',{className:'nx',onSubmit:member},h_('div',{className:'nx-two'},nasjSelect('الدور','role',roles,{defaultValue:m.role}),nasjField('السعة (أعمال معلّقة)','capacity',{type:'number',min:0,max:500,defaultValue:m.capacity})),nasjField('التخصصات','specialties',{defaultValue:m.specialties.join('، ')}),nasjCheck('نشط','active',{defaultChecked:!!m.active}),nasjCheck('أعد توزيع أعماله إن أُوقف أو فقد صلاحية التقييم','redistribute',{defaultChecked:true}),h_('div',null,h_('button',{className:'btn btn-primary',disabled:busy},'حفظ'))):null)))),
  manage?h_(lt,{title:'دعوة موظف'},h_('form',{className:'nx',onSubmit:invite},h_('div',{className:'nx-two'},nasjField('بريده على نطاق الشركة','email',{type:'email',required:true,dir:'ltr'}),nasjSelect('الدور','role',roles,{defaultValue:'reviewer'}),nasjField('التخصصات','specialties',{}),nasjField('السعة','capacity',{type:'number',min:0,max:500,defaultValue:40})),h_('div',null,h_('button',{className:'btn btn-primary',disabled:busy},'إنشاء رابط الدعوة'))),
   link?h_('div',{className:'well p-3 mt-3 grid gap-2'},h_('p',{className:'text-sm'},'لا نرسل بريدًا بعد. انسخ الرابط وأرسله للموظف (صالح ٧ أيام).'),h_('input',{className:'well p-2 w-full',readOnly:true,dir:'ltr',value:link,'aria-label':'رابط الدعوة',onFocus:e=>e.target.select()}),h_('div',null,nasjBtn('نسخ',()=>navigator.clipboard?.writeText(link)))):null,
   d.invites.length?h_('p',{className:'text-xs text-muted mt-3'},'دعوات معلقة: '+d.invites.map(i=>i.email).join('، ')):null):null,
  d.calibration.length?h_(lt,{title:'معايرة المقيّمين'},nxTable(['المشاركة','عدد المقيّمين','المتوسط','أكبر فرق'],d.calibration.map(c=>[c.entry.slice(-6),c.n,c.mean,c.spread>15?c.spread+' (راجعوا المعيار)':c.spread]))):null)
}

// ── التحليلات ──
function NxInsights({at,go}){
 const q=useNasj(nxUrl(at,'insights')),[pick,setPick]=(0,Hn.useState)('')
 if(!q.data)return nxWait(q)
 const d=q.data.data
 return h_('div',{className:'nx'},h_('p',{className:'well p-3 text-sm'},d.note+' لا يظهر تحليل لأقل من '+d.min_sample+' نتائج.'),
  h_('div',{className:'nx-two'},
   h_(lt,{title:'المهارات',right:d.sample+' نتيجة'},d.skills.length?h_('div',{className:'grid gap-2'},d.skills.map(s=>h_('div',{key:s.skill},h_('button',{type:'button',className:'nx-item','aria-expanded':pick===s.skill,onClick:()=>setPick(pick===s.skill?'':s.skill)},h_('span',{style:{flex:1}},s.skill,h_('span',{className:'block text-xs text-muted'},s.enough?'متوسط '+s.mean+' · المستهدف '+s.target+' · اجتاز '+s.passed+'%':'العينة غير كافية ('+s.n+')')),s.enough&&s.gap>0?h_('span',{className:'text-warn text-sm'},'فجوة '+s.gap):null),
     pick===s.skill&&s.enough?h_('div',{className:'well p-3 grid gap-1'},['أقل من ٥٠','٥٠–٦٩','٧٠–٨٤','٨٥ فأعلى'].map((n,i)=>h_('div',{key:n,className:'nx-row text-xs'},h_('span',{style:{width:80}},n),h_('span',{className:'nx-bar',style:{flex:1}},h_('i',{style:{width:100*s.buckets[i]/s.n+'%'}})),h_('span',{className:'num'},s.buckets[i])))):null))):h_(ta,null,'تظهر بعد تقييم المشاركات.')),
   h_(lt,{title:'اقتراحات لسد الفجوة'},d.advice.length?h_('div',{className:'grid gap-2'},d.advice.map((a,i)=>h_('div',{key:i,className:'well p-3'},h_('strong',{className:'block text-sm'},a.title),h_('span',{className:'block text-xs text-muted mb-2'},a.why),nasjBtn('طلب تعاون',()=>go('partners',{kind:a.kind,message:a.title+' — '+a.why}))))):h_(ta,null,'لا فجوات واضحة في العينة الحالية.'))),
  h_(lt,{title:'المعايير الأضعف والأخطاء المتكررة'},nxTable(['المعيار','العينة','المتوسط من ١٠٠','ملاحظات تكررت'],d.criteria.map(c=>[c.name,c.n,c.mean,c.common.join(' / ')||'—']),'تظهر بعد خمس نتائج لكل معيار.')),
  h_(lt,{title:'مؤشرات التحديات'},nxTable(['التحدي','المشاركات','المقيّمة','الصعوبة','ملاحظة الجودة'],d.challenges.map(c=>[c.title,c.entries,c.evaluated,c.difficulty===null?'—':c.difficulty+'/100',c.flags.join(' · ')||'—']))))
}
function NxReports({at,head}){
 const today=head.today,year=Number(today.slice(0,4))
 const periods=[...Array.from({length:12},(_,i)=>{const v=new Date(Date.UTC(year,Number(today.slice(5,7))-1-i,1)).toISOString().slice(0,7);return [v,'شهر '+v]}),...[4,3,2,1].map(n=>[year+'-Q'+n,'الربع '+n+' من '+year]),...[4,3,2,1].map(n=>[(year-1)+'-Q'+n,'الربع '+n+' من '+(year-1)]),[String(year),'سنة '+year],[String(year-1),'سنة '+(year-1)]]
 const [period,setPeriod]=(0,Hn.useState)(nxParams().get('period')||today.slice(0,7)),[off,setOff]=(0,Hn.useState)([])
 const q=useNasj(nxUrl(at,'reports','&period='+period)),{send,msg}=useSend(()=>q.load())
 if(!q.data)return nxWait(q)
 const d=q.data.data,wanted=Object.keys(d.sections).filter(k=>!off.includes(k))
 const file=fmt=>window.nasjCloud?h_('button',{type:'button',className:'btn'+(fmt==='pdf'?' btn-primary':''),onClick:()=>nxExport(d,wanted,fmt)},fmt==='pdf'?'تنزيل PDF':'تنزيل Excel'):h_('a',{className:'btn'+(fmt==='pdf'?' btn-primary':''),href:NX+'/report.'+fmt+'?'+new URLSearchParams({firm:at.firm,period,sections:wanted.join(',')}),download:true},fmt==='pdf'?'تنزيل PDF':'تنزيل Excel')
 return h_('div',{className:'nx'},msg,
  h_('div',{className:'nx-row'},nxPick('الفترة',period,setPeriod,periods),h_('fieldset',{className:'nx-row'},h_('legend',{className:'text-xs text-muted'},'أقسام التقرير'),Object.entries(d.sections).map(([k,n])=>h_('span',{key:k},nxTick(n,!off.includes(k),v=>setOff(v?off.filter(x=>x!==k):[...off,k]))))),file('pdf'),file('xlsx')),
  h_('p',{className:'text-xs text-muted'},'تصدير PowerPoint غير متاح في هذه النسخة.'),
  h_('div',{className:'nx-grid'},d.metrics.map(m=>h_('div',{key:m.label,className:'card card-pad'},h_('span',{className:'block text-sm text-ink2'},m.label),h_('span',{className:'block num',style:{fontSize:typeof m.value==='number'?26:14,fontWeight:700}},m.value),h_('span',{className:'block text-xs text-muted'},m.formula)))),
  h_(lt,{title:'البرامج والتحديات'},nxTable(['التحدي','المشاركات','المقيّمة'],d.challenges.map(c=>[c.title,c.entries,c.evaluated]),'لا برامج في الفترة.')),
  h_(lt,{title:'تذكير دوري'},h_('div',{className:'nx-row'},[['monthly','شهري'],['quarterly','ربع سنوي'],['annual','سنوي']].map(([k,n])=>h_('span',{key:k},nxTick(n,d.schedules.includes(k),v=>send(NX,{firm:at.firm,action:'schedule',period:k,on:v},v?'سيصلك إشعار داخل نسج.':'أُلغي التذكير.'))))),h_('p',{className:'text-xs text-muted mt-2'},'إشعار داخل الموقع يُنشأ عند فتح المساحة بعد انتهاء الفترة، لا بريد.')))
}
function NxPartners({at}){
 const q=useNasj(nxUrl(at,'partners')),{busy,send,msg}=useSend(()=>q.load()),[find,setFind]=(0,Hn.useState)(''),[state,setState]=(0,Hn.useState)('')
 if(!q.data)return nxWait(q)
 const d=q.data.data,pre=at.kind||''
 const offer=ev=>{ev.preventDefault();const form=ev.target;send(NX,{firm:at.firm,action:'offer',...Object.fromEntries(new FormData(form))},d.sandbox?'سُجّل في التجربة، ولم يُرسل لأحد.':'أُرسل الطلب.').then(r=>r&&form.reset())}
 const outcome=(ev,i)=>{ev.preventDefault();send(NX,{firm:at.firm,action:'outcomes',id:i,...Object.fromEntries(new FormData(ev.target))},'حُفظ.')}
 const items=d.items.filter(x=>(!state||x.state===state)&&((x.club||'')+x.message+d.kinds[x.kind]).includes(find))
 return h_('div',{className:'nx'},msg,
  h_(lt,{title:'طلب تعاون جديد'},h_('form',{className:'nx',onSubmit:offer},h_('div',{className:'nx-two'},nasjSelect('النوع','kind',Object.entries(d.kinds),{defaultValue:pre||'workshop'}),nasjSelect('النادي','club',[['','إدارة نسج تقترح'],...d.clubs.map(c=>[c.id,c.name])])),
   nasjField('ما الذي تقترحونه؟','message',{rows:3,required:true,maxLength:2000,defaultValue:at.message||''}),nasjField('التزامات الشركة (اختياري)','commitments',{rows:2,maxLength:1000}),nasjField('القيمة أو الدعم (اختياري)','amount',{maxLength:60}),h_('div',null,h_('button',{className:'btn btn-primary',disabled:busy},busy?'جارٍ الإرسال…':'إرسال')))),
  h_('div',{className:'nx-row'},h_('input',{className:'well p-2',placeholder:'بحث','aria-label':'بحث في الطلبات',value:find,onChange:e=>setFind(e.target.value)}),nxPick('الحالة',state,setState,[['','الكل'],...Object.entries(d.states)])),
  items.length?items.map(x=>h_(lt,{key:x.id,title:d.kinds[x.kind]+(x.club?' · '+x.club:''),right:d.states[x.state]||x.state},h_('p',{className:'text-sm nx-pre'},x.message),
   h_('form',{className:'nx mt-3',onSubmit:e=>outcome(e,x.id)},h_('div',{className:'nx-two'},nasjField('الالتزامات','commitments',{rows:2,defaultValue:x.commitments}),nasjField('مخرجات التعاون','outcomes',{rows:2,defaultValue:x.outcomes})),h_('div',null,h_('button',{className:'btn',disabled:busy},'حفظ'))))):h_(ta,null,'لا طلبات بعد.'))
}
function NxSettings({at}){
 const q=useNasj(nxUrl(at,'settings')),{busy,send,msg}=useSend(()=>q.load()),[logo,setLogo]=(0,Hn.useState)('')
 if(!q.data)return nxWait(q)
 const c=q.data.data.company
 const save=ev=>{ev.preventDefault();const f=Object.fromEntries(new FormData(ev.target));send(NX,{firm:at.firm,action:'profile',...f,skills:nxList(f.skills),retention:Number(f.retention),logo},'حُفظ الملف.')}
 const read=ev=>{const file=ev.target.files[0];if(!file)return;const r=new FileReader();r.onload=()=>setLogo(r.result);r.readAsDataURL(file)}
 return h_('div',{className:'nx'},msg,h_(lt,{title:'ملف الشركة'},h_('form',{className:'nx',onSubmit:save},h_('div',{className:'nx-two'},nasjField('القطاع','sector',{defaultValue:c.sector||''}),nasjField('الموقع','website',{defaultValue:c.website||'',dir:'ltr'})),
   nasjField('نبذة','about',{rows:3,maxLength:1000,defaultValue:c.about||''}),nasjField('المهارات المستهدفة','skills',{defaultValue:c.skills.join('، ')}),
   h_('div',{className:'nx-two'},nasjField('لون التقارير','color',{type:'color',defaultValue:c.color||'#B04A24'}),h_('label',{className:'grid gap-1 text-sm'},h_('span',{className:'text-ink2'},'الشعار (PNG أو JPG)'+(c.logo?' · محفوظ':'')),h_('input',{type:'file',accept:'image/png,image/jpeg',onChange:read}))),
   nasjField('مدة الاحتفاظ بملفات المشاركين بالأيام','retention',{type:'number',min:30,max:1825,defaultValue:c.retention}),h_('p',{className:'text-xs text-muted'},'تُحذف الملفات المرفقة بعد انتهاء المدة من إغلاق التحدي. تبقى النتيجة والنص. ملكية العمل لصاحبه.'),h_('div',null,h_('button',{className:'btn btn-primary',disabled:busy},'حفظ')))),
  h_(lt,{title:'سجل التدقيق'},nxTable(['الإجراء','من','التفاصيل','الوقت'],q.data.data.audit.map(a=>[a.action,a.actor,a.detail,nxWhen(a.stamp)]))))
}

// ───────── الطالب ─────────
function NasjChallenges(){
 const q=useNasj('/api/nasj/challenges'),[t,setT]=(0,Hn.useState)(''),[skill,setSkill]=(0,Hn.useState)('')
 if(!q.data)return nxShell(nxWait(q))
 const d=q.data,skills=[...new Set(d.items.flatMap(x=>x.skills))]
 const items=d.items.filter(x=>(x.title+x.firm).includes(t)&&(!skill||x.skills.includes(skill)))
 return nxShell(nasjHead('تحديات الشركات','محاولة واحدة لكل تحدٍ، وثلاث فرص أسبوعيًا. بقي لك '+d.left+'.'),
  h_('div',{className:'nx-row'},h_('input',{className:'well p-2',placeholder:'بحث','aria-label':'بحث',value:t,onChange:e=>setT(e.target.value)}),nxPick('المهارة',skill,setSkill,[['','كل المهارات'],...skills.map(s=>[s,s])])),
  items.length?h_('div',{className:'nx-grid'},items.map(x=>h_(lt,{key:x.id,title:x.title,right:x.entered?(x.total!=null?x.total+'/100':'أرسلت'):x.level},h_('p',{className:'text-sm text-ink2'},[x.firm,x.skills.join('، '),x.effort,'يغلق '+x.due].filter(Boolean).join(' · ')),h_('div',{className:'mt-3'},nasjBtn(x.entered?'مشاركتي':'التفاصيل والمشاركة',()=>nasjGo('tab=challenge&id='+x.id),{primary:!x.entered}))))):h_(ta,null,'لا تحديات مفتوحة الآن.'))
}
function NasjChallenge(){
 const id=nxParams().get('id'),q=useNasj('/api/nasj/challenges/'+encodeURIComponent(id))
 if(!q.data)return nxShell(nxWait(q))
 return h_(NxTake,{c:q.data,reload:q.load})
}
function NxTake({c,reload}){
 const draft='nasj-answer-'+c.id
 const [f,setF]=(0,Hn.useState)(()=>nxStore.get(draft)||{work:'',links:'',terms:false}),[note,setNote]=(0,Hn.useState)(''),[up,setUp]=(0,Hn.useState)(false),[why,setWhy]=(0,Hn.useState)('')
 const {busy,send,msg}=useSend(reload),twice=nxTwice()
 const set=(k,v)=>setF(o=>{const n={...o,[k]:v};nxStore.set(draft,{...n,terms:false});return n})
 const e=c.entry,open=!e&&c.phase==='active'
 const upload=ev=>{const file=ev.target.files[0];ev.target.value='';if(!file)return;if(file.size>(window.nasjCloud?5*1048576:6e6))return setNote(window.nasjCloud?'الحجم الأقصى ٥ ميجابايت.':'الحجم الأقصى ٦ ميجابايت.');const fd=new FormData();fd.append('file',file);setUp(true);setNote('');fetch('/api/nasj/challenges/'+c.id+'/file',{method:'POST',headers:{'X-Nasj':'1'},body:fd}).then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.detail||'تعذّر الرفع.');reload()}).catch(x=>setNote(x.message)).finally(()=>setUp(false))}
 const submit=()=>send('/api/nasj/challenges',{action:'submit',id:c.id,work:f.work,links:nxList(f.links),files:c.drafts.map(x=>x.id),terms:f.terms},'وصلت مشاركتك.').then(r=>r&&nxStore.set(draft,null))
 const post=(body,done)=>send('/api/nasj/challenges',{id:e.id,...body},done)
 return nxShell(h_(Zi,{eyebrow:'تحديات الشركات ← '+c.firm,title:c.title,sub:c.sandbox?(window.nasjCloud?'تحدي تجربة. لا يُحتسب من فرصك.':'تجربة ببيانات مصطنعة. لا تُحتسب من فرصك.'):c.phaseName+' · يغلق '+c.due,actions:h_('div',{className:'nx-row'},nasjBtn('كل التحديات',()=>nasjGo('tab=challenges')))}),
  h_('div',{className:'nx-two'},
   h_('div',{className:'nx'},h_(lt,{title:'المشكلة'},h_('p',{className:'text-sm nx-pre'},c.details),c.deliver?h_('p',{className:'text-sm nx-pre mt-3'},'المطلوب:\n'+c.deliver):null,h_('p',{className:'text-xs text-muted mt-3'},[c.skills.join('، '),c.level,c.effort,c.types.map(t=>c.typeNames[t]).join('، ')].filter(Boolean).join(' · '))),
    h_(lt,{title:'كيف ستُقيَّم',right:'اجتياز '+c.pass_mark},c.rubric.map(([n,w],i)=>h_('div',{key:n,className:'mb-2'},h_('p',{className:'text-sm font-semibold'},n+' · '+w),c.levels[i]?.length?h_('p',{className:'text-xs text-muted'},c.levels[i].map(l=>l.label+' '+l.points).join(' · ')):null)),h_('p',{className:'text-xs text-muted'},[c.blind?'هويتك مخفية عن المقيّم حتى الاعتماد.':'',c.mode==='auto'?'يُصحَّح آليًا بمطابقة نصية.':'يقيّمه موظفو الشركة.'].join(' ')))),
   h_('div',{className:'nx'},msg,note?h_('p',{className:'well p-3 text-sm text-warn',role:'alert'},note):null,
    open?h_(lt,{title:'مشاركتك',right:c.sandbox?'':'بقي '+c.left+' من ٣'},h_('div',{className:'nx'},
     nxArea('الإجابة',f.work,v=>set('work',v),{rows:8,maxLength:15000}),
     c.types.some(t=>t!=='text'&&t!=='link')?h_('div',{className:'grid gap-2'},c.drafts.map(x=>h_('div',{key:x.id,className:'well p-2 nx-row text-sm'},h_('span',{style:{flex:1,overflowWrap:'anywhere'}},x.name),nasjBtn('إزالة',()=>send('/api/nasj/challenges',{action:'discard-file',id:x.id})))),
      h_('label',{className:'grid gap-1 text-sm'},h_('span',{className:'text-ink2'},up?'جارٍ الرفع…':window.nasjCloud?'إرفاق ملف (حتى ٥ ملفات، ٥ ميجابايت للملف)':'إرفاق ملف (حتى ٥ ملفات، ٦ ميجابايت)'),h_('input',{type:'file',disabled:up||c.drafts.length>=5,onChange:upload}))):null,
     c.types.some(t=>t!=='text')?nxArea('روابط https (سطر لكل رابط)',f.links,v=>set('links',v),{rows:2,dir:'ltr'}):null,
     nxTick(c.terms,f.terms,v=>set('terms',v)),
     h_('p',{className:'text-xs text-muted'},'محاولة واحدة فقط. لا يمكن التعديل بعد الإرسال. النص محفوظ على جهازك أثناء الكتابة.'),
     h_('div',null,twice('send',busy?'جارٍ الإرسال…':'إرسال المشاركة',submit,{primary:true,disabled:busy||up||!f.terms||(!c.sandbox&&c.left<=0)})),
     !c.sandbox&&c.left<=0?h_('p',{className:'text-sm text-warn'},'استخدمت فرصك الثلاث هذا الأسبوع.'):null)):
    e?h_('div',{className:'nx'},h_(lt,{title:e.result?'نتيجتك':'مشاركتك قيد المراجعة',right:e.result?e.result.total+' / 100':''},
      e.result?h_('div',{className:'grid gap-2'},h_('p',{className:e.result.passed?'text-good text-sm':'text-sm'},e.result.passed?'اجتزت الحد المطلوب.':'لم تبلغ حد الاجتياز بعد.'),(e.result.scores||[]).map((s,i)=>h_('div',{key:i,className:'well p-2 text-sm'},c.rubric[i]?.[0]+': '+s+' / '+c.rubric[i]?.[1],e.result.comments?.[i]?h_('p',{className:'text-muted'},e.result.comments[i]):null)),h_('p',{className:'text-sm nx-pre'},e.result.note),
       (e.result.annotations||[]).map((a,i)=>h_('div',{key:i,className:'well p-2 text-sm'},h_('blockquote',{className:'text-muted'},'«'+a.anchor+'»'),a.note))):h_('p',{className:'text-sm'},'أرسلت في '+nxWhen(e.created)+'. يصلك إشعار عند اعتماد النتيجة.'),
      h_('details',{className:'mt-3'},h_('summary',{className:'text-sm'},'ما أرسلته'),h_('p',{className:'text-sm nx-pre mt-2'},e.work),e.links.map(l=>h_('p',{key:l,className:'text-sm',dir:'ltr'},l)),e.files.length?e.files.map(x=>h_('a',{key:x.id,className:'btn',href:'/api/nasj/submission-file/'+x.id,target:'_blank',rel:'noopener'},x.name)):h_('p',{className:'text-sm text-muted'},'لا توجد مرفقات.'))),
     e.result?h_(lt,{title:'رأيك واعتراضك'},h_('div',{className:'grid gap-3'},h_('div',{className:'nx-row'},h_('span',{className:'text-sm'},'قيّم تجربتك:'),[1,2,3,4,5].map(n=>nasjBtn(String(n),()=>post({action:'rate',rating:n},'شكرًا.'),{key:n,primary:e.rating===n,'aria-pressed':e.rating===n,'aria-label':n+' من ٥'}))),
       e.appeal?h_('p',{className:'text-sm'},'اعتراضك: '+({open:'قيد المراجعة',upheld:'ثُبّتت النتيجة',reopened:'أعيد التقييم'}[e.appeal.state])+(e.appeal.reply?' — '+e.appeal.reply:'')):
       e.canAppeal?h_('div',{className:'grid gap-2'},nxArea('اعتراض خلال ١٤ يومًا: ما الذي ترى أنه لم يُقدَّر؟',why,setWhy,{rows:3,maxLength:1000}),h_('div',null,nasjBtn('إرسال الاعتراض',()=>post({action:'appeal',reason:why},'وصل اعتراضك.'),{disabled:busy||why.trim().length<10}))):null)):null):
    h_(ta,null,'التحدي لا يستقبل مشاركات الآن.'))))
}

// ───────── المنشئة: الإطلاق والطلبات ─────────
function NasjCompaniesAdmin(){
 const q=useNasj('/api/nasj/companies/admin'),{busy,send,msg}=useSend(()=>q.load()),twice=nxTwice(),[form,setForm]=(0,Hn.useState)({})
 if(!q.data)return nxShell(nxWait(q))
 const d=q.data
 const act=(body,done)=>send('/api/nasj/companies',body,done)
 const sandbox=reset=>act({action:'sandbox',reset},'جاهزة.').then(r=>r&&nasjGo('tab=company&firm='+encodeURIComponent(r.firm)))
 return nxShell(nasjHead('الشركات والتحديات',d.open?'ظاهرة للمستخدمين.':'مخفية عن المستخدمين. تراها وتجرّبينها أنت فقط.'),msg,
  h_('div',{className:'nx-two'},
   window.nasjCloud?h_(lt,{title:'تجربتك قبل الإطلاق'},h_('p',{className:'text-sm text-ink2 mb-3'},'مساحة شركة خاصة بك: انشري تحديًا، وشاركي فيه بحسابك، ثم قيّميه. لا يراها غيرك ولا تُنشأ بيانات مصطنعة.'),h_('div',{className:'nx-row'},nasjBtn(d.sandbox?'فتح المساحة':'إنشاء المساحة',()=>sandbox(false),{primary:true,disabled:busy}),d.sandbox?twice('reset','حذف محتوى التجربة',()=>sandbox(true),{disabled:busy}):null,nasjBtn('صفحة الطالب',()=>nasjGo('tab=challenges')))):h_(lt,{title:'تجربتك قبل الإطلاق'},h_('p',{className:'text-sm text-ink2 mb-3'},'شركة وطلاب ومشاركات مصطنعة، تشمل التقييم والتوزيع والتقارير. بدّلي الدور من أعلى المساحة.'),h_('div',{className:'nx-row'},d.sandbox?nasjBtn('فتح التجربة',()=>sandbox(false),{primary:true}):nasjBtn('إنشاء التجربة',()=>sandbox(false),{primary:true,disabled:busy}),d.sandbox?twice('reset','إعادة ضبط البيانات',()=>sandbox(true),{disabled:busy}):null,nasjBtn('صفحة الطالب',()=>nasjGo('tab=challenges')))),
   h_(lt,{title:'الإطلاق',right:d.open?'مفعّلة':'مغلقة'},h_('p',{className:'text-sm text-ink2 mb-3'},'يؤثر على هذه النسخة من الموقع فقط. التفعيل يُظهر التحديات للطلاب ويفتح تسجيل الشركات.'),twice('toggle',d.open?'إخفاء الشركات':'تفعيل للمستخدمين',()=>act({action:'toggle',open:!d.open},d.open?'أُخفيت.':'فُعّلت.'),{disabled:busy}))),
  h_(lt,{title:'طلبات التسجيل',right:String(d.applications.filter(a=>a.state==='pending').length)},d.applications.length?h_('div',{className:'grid gap-2'},d.applications.map(a=>h_('div',{key:a.id,className:'well p-3 grid gap-2'},
    h_('strong',{className:'text-sm'},a.data.company+' · '+a.data.sector),h_('p',{className:'text-xs text-muted',style:{overflowWrap:'anywhere'}},[a.data.rep,a.data.title,a.email,a.data.website].filter(Boolean).join(' · ')),
    a.state==='pending'?h_('div',{className:'grid gap-2'},h_('p',{className:'text-xs text-warn'},'النظام لا يرسل بريد تحقق. تأكدي من ملكية البريد بمراسلته، ثم اكتبيه للتأكيد.'),
     nxArea('بريد الممثل بعد التحقق',form[a.id]?.confirm,v=>setForm({...form,[a.id]:{...form[a.id],confirm:v}}),{dir:'ltr'}),nxArea('سبب الرفض (عند الرفض)',form[a.id]?.note,v=>setForm({...form,[a.id]:{...form[a.id],note:v}})),
     h_('div',{className:'nx-row'},nasjBtn('قبول وتفعيل',()=>act({action:'decide',id:a.id,approve:true,confirm:form[a.id]?.confirm||''},'فُعّلت.'),{primary:true,disabled:busy||!form[a.id]?.confirm}),nasjBtn('رفض',()=>act({action:'decide',id:a.id,approve:false,note:form[a.id]?.note||''},'رُفض.'),{disabled:busy||!form[a.id]?.note}))):h_('p',{className:'text-sm'},a.state==='approved'?'مفعّلة':'مرفوضة: '+a.note)))):h_(ta,null,'لا طلبات بعد.')),
  h_(lt,{title:'الشركات المفعّلة'},nxTable(['الشركة','النطاق','التحديات'],d.firms.map(f=>[f.name,f.domain||'—',f.challenges]),'لا شركات بعد.')))
}
