;(function(){
const query=new URLSearchParams(location.search),sample=window.nasjSample
const role=query.get('sample')||'multi'
let persona=role,active=true,panel,account,access
const theme=document.createElement('style')
// الإخفاء محصور: لوحة الخادم تحل محل أرقام العرض داخل «لوحتي» فقط، والرئيسية تبقى كما هي.
theme.textContent=`
 .insideNasj .role-picker,.limitedNasj .role-picker,.nasjPublic .role-picker,html.nasjPublic.nasjPublic.nasjPublic .app-v2 header :is(.notification,.role-picker),.nasjPublic .ann-bar,.nasjPublic .sf-bottom button,.nasjSigned .join-btn{display:none!important}
 html.nasjPublic.nasjPublic .app-v2 .hero-tiles{display:none!important}
 html.nasjPublic.nasjPublic .app-v2 .landing .hero-actions{display:flex!important;flex-wrap:wrap;justify-content:center;gap:10px}
 html.onDash:not(.nasjSigned) .app-v2 .main-content>:not(.page-arrival){display:none!important}
 html.onDash{overflow-x:clip}
 /* ظهور تدريجي: القسم يظهر حين يصبح له محتوى. «المزيد» للجوال فقط. */
 html:not(.has-cal) [data-nav=week],html:not(.has-ach) [data-nav=achievements],html:not(.has-req) [data-nav=requests]{display:none!important}
 @media(max-width:760px){html.onDash.onDash [data-nav=achievements],html.onDash.onDash [data-nav=requests],html.onDash.onDash [data-nav=week],html.onDash.onDash [data-nav=adm-ann]{display:none!important}
  .sidebar [data-nav]{flex:1 1 0!important;min-width:0!important;width:auto!important}}
 html.onDash .app-v2 .site-header{overflow-x:clip}
 html.onDash body #root .app-v2 .site-header .top-actions.top-actions > button.theme-toggle{display:inline-grid!important}
 .onDash .originalOverview,.onDash .ann-bar,.onDash .site-footer,html.onDash:not(.nasjSigned) :is(.sidebar,.mobile-nav,.bottom-nav){display:none!important}
 html.onDash:not(.nasjSigned) .app-v2 .app-shell{grid-template-columns:minmax(0,1fr)!important}
 .onDash .main-content{min-width:0!important;box-sizing:border-box}
`
document.head.append(theme)
// روابط النادي (?ops=) مكانها لوحة الحساب: نضيف view=overview دون تغيير / أو الروابط العامة.
if(query.has('ops')&&query.get('view')!=='overview'&&location.protocol!=='file:'){if(query.has('view'))query.set('section',query.get('view'));query.set('view','overview');history.replaceState(null,'','/?'+query+location.hash)}
window.nasjParams=new URLSearchParams(query)
if(query.has('ops'))window.nasjParams.set('view',query.get('section')||query.get('view')||'home')
// / صفحة تعريفية و ?view=overview لوحة الحساب: لا تحويل قسري بينهما.
if(sample&&!query.has('view'))window.addEventListener('load',()=>{
 let count=0;const timer=setInterval(()=>{let b=[...document.querySelectorAll('button')].find(v=>v.textContent.trim()==='لوحتي')
 if(b||++count>20)clearInterval(timer)
 if(b)b.click()
 },100)
})
const root=window.nasjRoot=document.createElement('section')
root.id='ops';root.dir='rtl'
function goto(path){
 let target=new URL(location.href);target.search='';target.hash=''
 let q=new URLSearchParams(path.split('?')[1]||'')
 if(q.has('view'))q.set('section',q.get('view'))
 q.set('view','overview');q.set('tools','1')
 if(sample)q.set('sample',persona)
 target.search=q.toString();location.href=target.href
}
window.goNasj=goto
window.nasjNav=id=>location.assign('?view=overview'+({discover:'&tab=activities','adm-ann':'&tab=notifications',clubs:'&hub=clubs',work:'&hub=my',week:'&tab=calendar',achievements:'&tab=achievements',requests:'&tab=requests',help:'&tab=more'}[id]||''))
// «جرّب نسج» من الرئيسية يفتح الجولة التعريفية مباشرة (تعمل دون حساب ودون حفظ).
if(query.has('try')){let n=0;const t=setInterval(()=>{const b=root.querySelector('[data-a=gate-tour]');if(b)b.click();if(b||++n>40)clearInterval(t)},150)}
window.sampleRead=async (route,body)=>{
 if(body&&route==='work'&&persona==='firm'){
  const m=sample.firm.work
  const t=m.tasks.find(t=>t.entries.some(r=>r.id===body.id)),r=t?.entries.find(r=>r.id===body.id)
  if(body.action==='save'){
   m.notes[body.key]={data:structuredClone(body.data),rev:body.rev+1,updated:Date.now()/1000}
   const q=m.queue.find(q=>'review-'+q.id===body.key)
   if(q){q.done=Object.keys(body.data).filter(k=>/^g\d+$/.test(k)&&body.data[k]!=='').length;if(q.bucket==='fresh')q.bucket='draft'}
   return {rev:body.rev+1}
  }
  if(body.action==='star'&&r){r.selected=body.selected;return {}}
  if(['grade','inspect'].includes(body.action)&&r&&!r.result){
   const scores=t.rubric.map((_,i)=>Number(body['g'+i]))
   if(body.action==='inspect')return {scores,missing:[]}
   r.result=JSON.stringify({scores,total:scores.reduce((a,b)=>a+b,0),note:body.note,comments:t.rubric.map((_,i)=>body['feedback'+i]||'')})
   m.queue=m.queue.filter(v=>v.id!==r.id);delete m.notes['review-'+r.id];return {}
  }
 }
 if(body||!sample[persona]?.[route])throw Error('هذا الإجراء متاح في نسخة الخادم المحلي.')
 return structuredClone(sample[persona][route])
}
function paint(){
 if(!panel)return
 document.documentElement.classList.toggle('insideNasj',active)
 
 panel.classList.toggle('opened',active)
 const tabs=panel.querySelector('.nativeTabs');tabs.hidden=(!account?.user&&!sample)||(!!window.nasjPublic&&!/[?&](ops|hub)=/.test(location.search))
 tabs.replaceChildren()
 function button(text,run,on=false){
 let b=document.createElement('button');b.type='button';b.className='btn '+(on?'btn-primary':'btn-ghost');b.textContent=text;b.onclick=run;tabs.append(b)
 }
 
 button(account?.user?(access?.admin?'إدارة نسج':'أعمالي وأدواري'):'الدخول والأدوار',()=>{if(!sample&&account?.user)return goto("/");active=true;paint()},active)
 if(account?.user&&!sample&&!account.demo.length)button("جلساتي",sessions11)
 if(account?.work&&(!sample||persona!=='firm'))button('التحديات',()=>goto('?ops=work'))
 if(sample){
 let sel=document.createElement('select');sel.setAttribute('aria-label','حساب المعاينة')
 for(const [id,name] of Object.entries({multi:'قائدة في ناديين',owner:'قائدة النادي',founder:'إدارة نسج',firm:'الشركة'}))sel.add(new Option(name,id,false,role===id))
 sel.onchange=()=>{persona=sel.value;goto(persona==='firm'?'?ops=work':persona==='owner'?'?ops=industry':'/')}
 tabs.append(sel)
 }
 if(window.nasjPublic){[...tabs.querySelectorAll('button')].forEach(b=>{if(b.textContent==='أعمالي وأدواري')b.remove()});return}
 let note=document.createElement('small');note.textContent=active?(sample?'معاينة تجريبية · الحفظ الدائم في نسخة الخادم':'بيانات الخادم المحلي'):'إحصائيات العرض الأصلي · بيانات تجريبية';tabs.append(note)
}
async function sessions11(){
 const dlg=document.createElement('dialog')
 dlg.dir='rtl'
 dlg.style.cssText='color:inherit;background:var(--surface,Canvas);border:1px solid #8885;border-radius:20px;padding:24px;max-width:min(90vw,420px);margin:auto'
 const title=document.createElement('h2'),info=document.createElement('p'),end=document.createElement('button'),close=document.createElement('button')
 title.textContent='جلسات حسابي';info.textContent='جاري التحقق…';end.textContent='تسجيل الخروج من الجلسات الأخرى';close.textContent='إغلاق'
 close.onclick=()=>dlg.close();end.disabled=true
 dlg.append(title,info,end,close);root.append(dlg);dlg.onclose=()=>dlg.remove();dlg.showModal()
 async function refresh(revoke){
  end.disabled=true
  try{
   const r=await fetch('/api/nasj/devices',{method:revoke?'POST':'GET',headers:{'X-Nasj':'1','X-Account':account.user.id},body:revoke?'{}':undefined})
   if(r.status===401||r.status===409)return goto('/')
   if(!r.ok)throw Error()
   const d=await r.json()
   info.textContent=(d.others?'عدد الجلسات الأخرى النشطة · '+d.others:'هذه جلستك الوحيدة')+' — تنتهي الجلسة الحالية '+new Date(d.expires*1000).toLocaleString('ar-SA')
   end.disabled=!d.others
  }catch{info.textContent='تعذر الاتصال. أغلقي النافذة وأعيدي المحاولة.'}
 }
 end.onclick=()=>refresh(true);refresh(false)
}
window.syncNasj=(s,a)=>{const changed=(account?.user?.id||'')!==(s.user?.id||'');account=s;access=a
 window.nasjName=s.user?.name||''
 document.documentElement.classList.toggle('nasjHome',!/[?&](ops|hub)=/.test(location.search))
 document.querySelectorAll('.sidebar-foot strong').forEach(n=>n.textContent=window.nasjName||'حسابي')
 document.querySelectorAll('.sidebar-foot .foot-avatar').forEach(n=>n.textContent=(window.nasjName||'ن')[0])
 if(changed)dispatchEvent(new Event('nasj:session'))
 document.documentElement.classList.toggle('nasjSigned',!!s.user)
 document.documentElement.classList.toggle('limitedNasj',!!s.user&&!s.demo.length&&!sample&&!s.work)
 paint()}
if(!sample){
 let checking=false
 async function verify(){
  if(checking||!account||document.hidden)return
  checking=true
  try{
   const res=await fetch('/api/nasj/session',{cache:'no-store'})
   if(!res.ok)return
   const next=await res.json()
   if(next.user?.id!==account.user?.id||next.work!==account.work||!!next.demo.length!==!!account.demo.length)document.documentElement.classList.contains('onDash')?goto('/'):location.reload()
  }catch{}finally{checking=false}
 }
 document.addEventListener('visibilitychange',verify)
 addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 setInterval(verify,30000)
}
window.mountNasj=el=>{
 if(!el){document.documentElement.classList.remove('insideNasj','onDash');return}
 document.documentElement.classList.add('onDash')
 panel=el
 const style=document.createElement('style');style.textContent=window.nasjStyle
 const tabs=document.createElement('div');tabs.className='nativeTabs'
 panel.replaceChildren(style,tabs,root);paint()
}
document.addEventListener('click',ev=>{
 const path=ev.composedPath()
 if(path.includes(root)){
 const a=path.find(x=>x.tagName==='A')
 if(a){let h=a.getAttribute('href');if(h==='/'||h?.startsWith('?ops=')){ev.preventDefault();goto(h)}else if(sample)ev.preventDefault()}
 if(sample&&path.some(x=>x.dataset?.a==='logout')){ev.preventDefault();ev.stopPropagation();panel.querySelector('select').focus()}
 return
 }
 const b=path.find(n=>n.tagName==='BUTTON')
 if(path.some(n=>n.classList?.contains('sidebar')||n.classList?.contains('mobile-nav')||n.classList?.contains('bottom-nav')))return
 if(account?.user&&!sample&&!account.demo.length&&b&&['التحديات','تحديات الشركات','دخول الشركات','الأندية','مركز الأعمال'].includes(b.textContent.trim())&&!account.work){
  ev.stopPropagation();ev.preventDefault()
  if(window.nasjPublic){window.nasjNav(b.textContent.trim()==='الأندية'?'clubs':'overview');return}
  if(panel?.isConnected&&root.querySelector('[data-a=main]'))root.querySelector('[data-a=main][data-id=clubs]')?.click()
  else goto('/')
  return
 }
 // أزرار «دخول» داخل الصفحة (حسابات الشركة في المحاكي) تعمل بنفسها ولا تُحوَّل
 if(b?.textContent.trim()==='دخول'&&!window.nasjSim){
 ev.stopPropagation();ev.preventDefault();goto('/')
 }
},true)
})()
;(()=>{
 function update(){document.querySelectorAll('.gx-host').forEach(n=>n.toggleAttribute('data-night',document.documentElement.dataset.theme==='dark'))}
 new MutationObserver(update).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['data-theme']})
})()
