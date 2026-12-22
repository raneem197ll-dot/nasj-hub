/* نَسْج v21
   طبقة واحدة للمحاكي وللخادم: المحاكي يحفظ في المتصفح، والموقع الحقيقي يحفظ عبر /api/nasj/plus (plus_api.py).
   تعمل داخل إطار معزول أيضًا: بلا إرسال نماذج، بلا confirm، بلا تنقل صفحة كامل، وتخزين آمن. */
(()=>{
const still=matchMedia('(prefers-reduced-motion:reduce)').matches
const SIM=!!window.nasjSim,LIVE=!SIM&&!window.nasjSample&&location.protocol.startsWith('http')
if(LIVE)document.documentElement.classList.add('nj-live')
const h=(tag,attrs={},...kids)=>{const e=document.createElement(tag)
 for(const[k,v]of Object.entries(attrs)){if(v===false||v==null)continue;if(k==='class')e.className=v;else if(k==='style')e.style.cssText=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else e.setAttribute(k,v===true?'':v)}
 e.append(...kids.flat().filter(x=>x!=null&&x!==false&&x!==''));return e}
const btn=(text,onclick,cls='',extra={})=>h('button',{type:'button',class:'nj-btn '+cls,onclick,...extra},text)
const card=(cls,...k)=>h('div',{class:'nj-card '+cls},...k)
const empty=t=>h('p',{class:'nj-muted'},t)
const today=()=>new Date(Date.now()+108e5).toISOString().slice(0,10)
const day=(d,o={day:'numeric',month:'long'})=>d?new Date((typeof d==='number'?new Date(d*1000+108e5).toISOString():String(d)).slice(0,10)+'T12:00:00Z').toLocaleDateString('ar-SA-u-ca-gregory-nu-latn',o):''
const toast=(t,bad)=>{document.querySelector('.nj-toast')?.remove();const e=h('div',{class:'nj-toast'+(bad?' bad':''),role:'status'},t);(document.querySelector('dialog[open]')||document.body).append(e);setTimeout(()=>e.remove(),3000)}
const mem={},keep={get(k,d){try{const v=localStorage.getItem(k);if(v!=null)return JSON.parse(v)}catch{}return k in mem?mem[k]:d},set(k,v){mem[k]=v;try{localStorage.setItem(k,JSON.stringify(v))}catch{}}}

/* ── حالة التطبيق ── */
const role=()=>window.nasjRole||'student'
const view=()=>window.nasjView||'home'
const data=()=>SIM?window.nasjData||[]:live.records||[]
const names=()=>SIM?window.nasjNames||{}:live.names||{}
const selfId=()=>SIM?'student':live.me?.id
const nameOf=id=>{const n=names()[id];return typeof n==='string'?n:n?.name||''}
const CLUBS={innovation:'نادي الابتكار وريادة الأعمال',industry:'نادي رواد الصناعة',leadership:'نادي القيادة والمسؤولية المجتمعية',finance:'نادي المال والاستثمار',culture:'نادي لانا الكودري للثقافة والفنون'}
const COLORS={innovation:'#f7e8b2',industry:'#ff9a62',leadership:'#63dca0',finance:'#b59cff',culture:'#ff8fc4'}
const myClub=()=>data().find(r=>r.kind==='member'&&r.owner===selfId())?.club||(SIM?'innovation':live.me?.member[0]||'')
const mine=k=>data().filter(r=>r.owner===selfId()&&r.kind===k)
function go(v,r){
 if(r&&r!==role()&&window.nasjAs)window.nasjAs(r,v)
 else window.nasjGo?.(v)
 setTimeout(sync,80);setTimeout(sync,400)
}

/* ── طبقة البيانات ── */
let live={me:null,items:[],clubs:[],members:{},records:[],names:{},ready:false}
const SIMKEY='nasj2:plus5'
const seedSim=()=>{const at=n=>Math.floor(Date.now()/1000)-n*86400,I=(id,kind,club,owner,by,d,n,x={})=>({id,kind,club,owner,by,data:d,at:at(n),...x})
 return[
  I('n1','news','','admin','إدارة نَسْج',{go:'clubs',title:'كل نادٍ صار له ضوؤه',body:'في «تجمّع الأندية» كل نادي ينوّر لحاله.'},0),
  I('n2','news','','admin','إدارة نَسْج',{go:'skills',title:'ابدؤوا ببناء البورتفوليو',body:'مهارة بدليلها، تعرضونها على الأندية… وعلى شي جاي قريب 😉'},1),
  I('n3','news','','admin','إدارة نَسْج',{go:'cal',title:'كل مواعيدكم في تقويم واحد',body:'مهام النادي وفعالياته ومهامكم الخاصة، وتنضاف لجوالكم.'},2),
  I('n4','news','','admin','إدارة نَسْج',{go:'community',title:'مجتمع نَسْج',body:'إعلانات الأندية، وإنجازات الأعضاء، وإعجاب وتعليق.'},3),
  I('p1','post','innovation','leader','سارة الغامدي',{type:'إعلان',title:'مختبر التفكير التصميمي غدًا ٤ العصر',body:'القاعة ١٢ — جيبي فكرة واحدة تبين تجربينها.'},0,{likes:14,demo:true}),
  I('p2','post','innovation','m-lina','لينا الأحمدي',{type:'إنجاز',title:'خلصت أول تغطية لفعالية كاملة',body:'٤٠ صورة ومقطع قصير، وتعلمت كيف أرتّب اللقطات قبل الفعالية.'},1,{likes:23,demo:true}),
  I('p3','post','industry','m-omar','عمر العوفي',{type:'مهارة',title:'عمر وثّق: إدارة المشاريع',body:'خطة «بوابتك للصناعة» من أول اجتماع إلى تقرير الختام.'},2,{likes:9,demo:true}),
  I('p4','post','','company','ماجد الدوسري · شركة أثر',{type:'رسالة',title:'وش أكثر مهارة تبغون تتعلمونها هالفصل؟',body:'ردكم يساعدنا نصمم ورشة تناسبكم.'},3,{likes:6,demo:true}),
  I('c1','comment','','m-reem','ريم الحربي',{parent:'p1',body:'حاضرة إن شاء الله'},0),
  I('c2','comment','','m-sara','سارة الغامدي',{parent:'p2',body:'شغل مرتب يا لينا، نعتمده في معرض النادي.'},1),
  I('c3','comment','','student','نورة الحربي',{parent:'p4',body:'تحليل البيانات وعرضها.'},2)]}
const simAll=()=>{let v=keep.get(SIMKEY,null);if(!v){v=seedSim();keep.set(SIMKEY,v)}return v}
const simSave=v=>keep.set(SIMKEY,v)
const simMembers=c=>{const m=data().filter(r=>r.kind==='member'&&r.club===c&&r.state==='active').map(r=>({id:r.owner,name:nameOf(r.owner)})).filter(x=>x.name)
 return m.length?[...new Map(m.map(x=>[x.id,x])).values()]:[{id:'student',name:'نورة الحربي'},{id:'m-omar',name:'عمر العوفي'},{id:'m-lina',name:'لينا الأحمدي'}]}
function me(){
 if(!SIM)return live.me
 const r=role(),all=Object.keys(CLUBS)
 return{id:r,name:r==='student'||r==='leader'?nameOf('student')||'نورة الحربي':({admin:'المنشئ',company:'ماجد الدوسري'})[r]||'عضو',founder:r==='admin',leads:r==='admin'||r==='company'?all:r==='leader'?[visit||myClub()]:[],member:[myClub()],company:r==='company'||r==='admin'}
}
let visit=''   // المنشئ يزور قيادة نادٍ اختاره
function leadBlock(){
 const m=me(),lead=m.leads[0]
 return h('div',{class:'nj-block'},h('div',{class:'nj-row nj-card'},h('div',{},h('b',{},'إدارة نادٍ'),h('p',{class:'nj-muted'},lead?'من حساب الطالب نفسه.':'في قيادة نادٍ؟ يوصل الطلب للمراجعة، وتظهر الإدارة بعد الاعتماد.')),
  btn(lead?'دخول إدارة النادي':'طلب صلاحية قيادية',()=>location.assign('?view=overview&'+(lead?'ops='+encodeURIComponent(lead):'hub=clubs')))))
}
const clubs=()=>SIM?Object.entries(CLUBS).map(([id,name])=>({id,name})):live.clubs
const clubName=id=>clubs().find(c=>c.id===id)?.name||''
const membersOf=c=>SIM?simMembers(c):(live.members[c]||[])
function items(kind){
 const m=me()
 let all=SIM?simAll().filter(i=>{const d=i.data,own=i.owner===m.id,lead=m.leads.includes(i.club)
   if(i.kind==='project'||i.kind==='prefs'||i.kind==='mytask')return own
   if(i.kind==='skill')return own||m.leads.length>0
   if(i.kind==='clubtask')return own||d.to===m.id||lead
   if(i.kind==='submission')return own||lead
   if(i.kind==='companytask')return m.company
   return true}).map(i=>({...i,mine:i.owner===m.id})):live.items
 return all.filter(i=>i.kind===kind&&(!SIM||companies()||!['company','student'].includes(i.owner)||!['p4','c3'].includes(i.id))).sort((a,b)=>b.at-a.at)
}
async function load(){
 if(!LIVE)return
 try{const r=await fetch('/api/nasj/plus',{credentials:'same-origin'});if(!r.ok)throw 0;live={...await r.json(),ready:true};redraw()}
 catch{live.ready=true}
}
async function send(body){
 const r=await fetch('/api/nasj/plus',{method:'POST',credentials:'same-origin',headers:{'x-nasj':'1','content-type':'application/json'},body:JSON.stringify(body)})
 if(!r.ok)throw new Error((await r.json().catch(()=>({}))).detail||'تعذّر الحفظ')
 await load()
}
const companies=()=>keep.get('nasj2:companies',true)||['company','admin'].includes(role())
/* كل كتابة تمر من هنا: نجاح برسالة، وفشل برسالة */
/* صور الأعمال: تُصغَّر في الجهاز، ثم تُرفع (أو تُحفظ مع المحاكي) */
const PHOTOS=SIM||!!window.nasjCloud
const photoSrc=v=>v.startsWith('data:')?v:'/api/nasj/plus/photo/'+v
async function shrink(file,side,q){const img=await createImageBitmap(file),k=Math.min(1,side/Math.max(img.width,img.height)),c=h('canvas',{width:Math.round(img.width*k),height:Math.round(img.height*k)}),g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);return new Promise(done=>c.toBlob(done,'image/jpeg',q))}
const uploaded=new WeakMap()
async function keepPhotos(list){
 const out=[]
 for(const file of list){
  if(typeof file==='string'){out.push(file);continue}
  if(uploaded.has(file)){out.push(uploaded.get(file));continue}
  let id
  try{
   if(!LIVE){const b=await shrink(file,640,.7);id=await new Promise(done=>{const r=new FileReader();r.onload=()=>done(r.result);r.readAsDataURL(b)})}
   else{let b=await shrink(file,1280,.8);if(b.size>440000)b=await shrink(file,960,.7)
    const form=new FormData();form.append('file',b,'photo.jpg')
    const r=await fetch('/api/nasj/plus/photo',{method:'POST',credentials:'same-origin',headers:{'x-nasj':'1'},body:form}),d=await r.json().catch(()=>({}))
    if(!r.ok)throw new Error(d.detail||'تعذّر رفع الصورة');id=d.id}
  }catch(e){throw new Error(e.name==='InvalidStateError'?'تعذّرت قراءة الصورة. اختاروا صورة JPG أو PNG.':e.message)}
  uploaded.set(file,id);out.push(id)
 }
 return out
}
const gallery=list=>list?.length?h('div',{class:'nj-shots'},list.map((v,i)=>h('button',{type:'button','aria-label':'تكبير الصورة '+(i+1),onclick:()=>{const box=modal('الصورة');box.append(h('img',{src:photoSrc(v),alt:'',class:'nj-big'}),btn('إغلاق',()=>box.close(),'ghost'))}},h('img',{src:photoSrc(v),alt:'صورة العمل '+(i+1),loading:'lazy'})))):''
/* ما ينزل في المجتمع شيء قبل موافقة المنشئ */
const waits=()=>!me()?.founder&&(SIM||!!live.moderated)
const sent=text=>waits()?'وصلت للمنشئ، وتظهر في المجتمع بعد موافقته':text
const modChip=i=>i.data.mod==='pending'?h('span',{class:'nj-chip y'},'بانتظار موافقة المنشئ'):i.data.mod==='rejected'?h('span',{class:'nj-chip y'},'لم تتم الموافقة'):''
const judge=(i,ok)=>write('moderate',{id:i.id,approve:ok},ok?'نزلت في المجتمع':'رُفضت ولن تظهر')
function queue(){
 if(!me()?.founder)return ''
 const list=[...items('post'),...items('comment')].filter(i=>i.data.mod==='pending')
 return list.length?h('div',{class:'nj-queue'},h('h4',{},'بانتظار موافقتكم ('+list.length+')'),list.map(i=>h('div',{class:'nj-card'},h('b',{},(i.kind==='comment'?'تعليق · ':'')+i.by),h('p',{},i.data.title||i.data.body),i.data.title&&i.data.body?h('p',{class:'nj-muted'},i.data.body):'',i.data.link?h('a',{class:'nj-chip',href:i.data.link,target:'_blank',rel:'noopener'},'الرابط'):'',gallery(i.data.photos),h('div',{class:'nj-row start'},btn('موافقة',()=>judge(i,true)),btn('رفض',()=>ask('رفض هذه المشاركة؟',()=>judge(i,false)),'ghost'))))):''
}
async function write(op,p,done){
 try{
  if(p.data?.photos)p={...p,data:{...p.data,photos:await keepPhotos(p.data.photos)}}
  if(LIVE)await send({op,...p})
  else{
   const all=simAll(),m=me(),it=all.find(i=>i.id===p.id)
   if(op==='add'){const x={...p.data};if(['post','comment'].includes(p.kind))x.mod=m.founder?'approved':'pending';if(p.kind==='skill')x.state='بانتظار الاعتماد';if(p.kind==='submission')x.state='بانتظار الجودة';if(['clubtask','companytask','mytask'].includes(p.kind))x.done=false
    all.push({id:'u'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),kind:p.kind,club:p.club||'',owner:m.id,by:m.name,data:x,at:Math.floor(Date.now()/1000),likes:0})}
   else if(op==='moderate'){it.data.mod=p.approve?'approved':'rejected'}
   else if(op==='like'){it.liked=!it.liked;it.likes=(it.likes||0)+(it.liked?1:-1)}
   else if(op==='remove'){simSave(all.filter(i=>i.id!==p.id&&i.data.parent!==p.id));done&&toast(done);redraw();return true}
   else if(op==='update')Object.assign(it.data,p.data)
   simSave(all)
  }
  done&&toast(done);redraw();return true
 }catch(e){toast(e.message||'تعذّر الحفظ',true);return false}
}

/* ── نوافذ بلا form ── */
function modal(label,cls=''){const box=h('dialog',{class:'nj-dialog '+cls,'aria-label':label});box.addEventListener('close',()=>box.remove());document.body.append(box);setTimeout(()=>box.showModal());return box}
function ask(question,yes,ok='نعم، احذف'){const box=modal(question);box.append(h('h2',{},question),h('div',{class:'nj-row'},btn(ok,()=>{box.close();yes()}),btn('إلغاء',()=>box.close(),'ghost')))}
function sheet(title,fields,done,label='حفظ',intro){
 const box=modal(title),err=h('p',{class:'nj-err',role:'alert'}),el={}
 const submit=()=>{const f={};for(const x of fields){f[x.n]=x.type==='photos'?[...el[x.n].files].slice(0,4):x.type==='check'?el[x.n].checked:el[x.n].value.trim()
    if(x.req&&!f[x.n]){err.textContent='اكتبي: '+x.l;el[x.n].focus();return}}
  if(f.link&&!/^https?:\/\/\S+$/.test(f.link)){err.textContent='الرابط يبدأ بـ https://';el.link.focus();return}
  box.close();done(f)}
 const field=x=>{
  if(x.type==='check'){el[x.n]=h('input',{type:'checkbox',style:'width:auto;min-height:0'});el[x.n].checked=x.v;return h('label',{style:'display:flex;gap:8px;align-items:center'},el[x.n],x.l)}
  if(x.type==='photos'){el[x.n]=h('input',{type:'file',accept:'image/*',multiple:''});return h('label',{},x.l,el[x.n])}
  el[x.n]=x.options?h('select',{},x.options.map(o=>h('option',{value:o.v??o},o.l??o))):x.type==='area'?h('textarea',{rows:3,maxlength:600,placeholder:x.ph}):h('input',{type:x.type||'text',maxlength:x.n==='link'?300:120,placeholder:x.ph,onkeydown:e=>{if(e.key==='Enter'){e.preventDefault();submit()}}})
  if(x.v)el[x.n].value=x.v
  return h('label',{},x.l+(x.req?' *':''),el[x.n])}
 box.append(h('h2',{},title),intro?empty(intro):'',h('div',{class:'nj-form'},fields.map(field),err,h('div',{class:'nj-row'},btn(label,submit),btn('إلغاء',()=>box.close(),'ghost'))))
}
const redraw=()=>{document.querySelectorAll('[data-nj-key]').forEach(n=>n.remove());sync()}

/* ═════════ المشهد ثلاثي الأبعاد ═════════ */
function scene(cls){
 const c=h('canvas',{class:'nj-scene '+cls,'aria-hidden':'true'}),x=c.getContext('2d');let mx=0,my=0,last=0,started=false
 const move=e=>{mx=e.clientX/innerWidth-.5;my=e.clientY/innerHeight-.5}
 addEventListener('pointermove',move,{passive:true})
 const knot=Array.from({length:240},(_,i)=>{const t=i/240*Math.PI*2,r=2+Math.cos(3*t);return[r*Math.cos(2*t),r*Math.sin(2*t),Math.sin(3*t)*1.4]})
 const V=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]],E=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]]
 const cubes=[[-6,-2.6,1,.7,'#4fd8cb'],[6.2,-1.8,0,.9,'#f7e8b2'],[-5,3,-1,.55,'#c2344f'],[5,3.2,2,.6,'#9b7bd4']]
 function draw(now){
  if(c.isConnected)started=true;else if(started){removeEventListener('pointermove',move);return}
  if(!still||!started)requestAnimationFrame(draw)
  if(now-last<33)return;last=now
  const W=c.clientWidth,H=c.clientHeight;if(!W)return
  if(c.width!==W){c.width=W;c.height=H}
  x.clearRect(0,0,W,H)
  const t=still?.6:now/5000,unit=Math.min(W,H*1.5)/15
  const P=([px,py,pz])=>{const a=mx*.9,b=my*.6,X=px*Math.cos(a)+pz*Math.sin(a),Z=-px*Math.sin(a)+pz*Math.cos(a),Y=py*Math.cos(b)-Z*Math.sin(b),Z2=py*Math.sin(b)+Z*Math.cos(b),f=14/(14+Z2);return[W/2+X*unit*f,H/2+Y*unit*f,f]}
  const line=(a,b,col,al,w)=>{x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(b[0],b[1]);x.strokeStyle=col;x.globalAlpha=al;x.lineWidth=w;x.stroke()}
  for(let i=-9;i<=9;i++)line(P([i,4.6,-5]),P([i,4.6,7]),'#4fd8cb',.12,1)
  for(let z=-5;z<=7;z++){const zz=z+(t*2%1);line(P([-9,4.6,zz]),P([9,4.6,zz]),'#4fd8cb',.12,1)}
  const rot=([px,py,pz],a,b,s=1)=>{const X=px*Math.cos(a)-pz*Math.sin(a),Z=px*Math.sin(a)+pz*Math.cos(a),Y=py*Math.cos(b)-Z*Math.sin(b),Z2=py*Math.sin(b)+Z*Math.cos(b);return[X*s,Y*s,Z2*s]}
  const pts=knot.map(p=>P(rot(p,t,t*.6,1.35)))
  pts.forEach((p,i)=>{const q=pts[(i+1)%pts.length];line(p,q,i<80?'#4fd8cb':i<160?'#f7e8b2':'#c2344f',Math.min(.75,(p[2]-.6)*.9),1+(p[2]-.7)*2.6)
   if(i%12===0){x.beginPath();x.arc(p[0],p[1],2.6*p[2],0,7);x.fillStyle='#fff6e4';x.globalAlpha=.8;x.fill()}})
  cubes.forEach(([cx,cy,cz,s,col],k)=>{const q=V.map(v=>{const r=rot(v,t*1.6+k,t+k,s);return P([r[0]+cx,r[1]+cy+Math.sin(t*3+k)*.4,r[2]+cz])});E.forEach(([a,b])=>line(q[a],q[b],col,.55,1.4))})
  x.globalAlpha=1
 }
 requestAnimationFrame(draw)
 return c
}

/* ═════════ الدخول ═════════ */
function loginScreen(){
 if(document.querySelector('.nj-login'))return
 const box=modal('تسجيل الدخول','nj-login');let join=false,kind='student'
 const firm={name:h('input',{autocomplete:'organization',maxlength:120}),title:h('input',{autocomplete:'organization-title',maxlength:100})}
 const HOME={student:'work',admin:'adm',company:'home'}
 const paint=()=>{
  const err=h('p',{class:'nj-err',role:'alert'}),field=(o)=>h('input',o)
  const name=field({autocomplete:'name'}),email=field({type:'email',dir:'ltr',autocomplete:'username',placeholder:kind==='company'?'name@company.com':'name@gmail.com'}),invite=field({type:'password',dir:'ltr',autocomplete:'off'})
  const pass=field({type:'password',dir:'ltr',autocomplete:join?'new-password':'current-password'}),again=field({type:'password',dir:'ltr',autocomplete:'new-password'})
  const rules=h('ul',{class:'gRules','aria-live':'polite'}),check=()=>rules.replaceChildren(...window.nasjRules.pass(pass.value).map(([l,ok])=>h('li',{class:ok?'ok':''},(ok?'✓ ':'○ ')+l)))
  if(join){pass.addEventListener('input',check);check()}
  const inside=r=>{box.close();go(HOME[r],r);toast('أهلًا بكم في نَسْج')}
  const enter=()=>{
   if(join){const bad=window.nasjRules.check({kind,name:name.value,email:email.value,password:pass.value,confirm:again.value})
    for(const i of [name,email,pass,again])i.removeAttribute('aria-invalid')
    if(bad){const i=bad.includes('الاسم')?name:bad.includes('تأكيد')?again:bad.includes('المرور')?pass:email;i.setAttribute('aria-invalid','true');i.focus();return err.textContent=bad}
    if(kind==='admin'&&!invite.value.trim())return err.textContent='حساب المنشئ يحتاج رمز دعوة.'
    keep.set('nasj2:kind',kind);return inside(kind)}
   if(!/^[^ @]+@[^ @]+\.[^ @]+$/.test(email.value.trim()))return err.textContent='اكتبوا بريدًا صحيحًا.'
   if(!pass.value)return err.textContent='اكتبوا كلمة المرور.'
   const saved=keep.get('nasj2:kind','student');inside(saved==='company'&&!companies()?'student':saved)}
  const kinds=[['student','طالب'],['admin','منشئ'],companies()&&['company','مسؤول شركة']].filter(Boolean)
  box.replaceChildren(scene('login'),h('div',{class:'nj-logincard'},
   h('div',{class:'nj-row'},h('img',{src:window.nasjMark||'',alt:'نَسْج',width:44,height:44}),btn('✕',()=>box.close(),'ghost',{'aria-label':'إغلاق'})),
   h('h2',{},join?'حساب جديد':'أهلًا بعودتكم'),
   h('div',{class:'nj-seg'},btn('تسجيل الدخول',()=>{join=false;paint()},join?'ghost':''),btn('حساب جديد',()=>{join=true;paint()},join?'':'ghost')),
   h('form',{class:'nj-form',novalidate:'',onkeydown:e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();enter()}}},
    join?h('div',{class:'nj-seg','aria-label':'نوع الحساب'},kinds.map(([k,l])=>btn(l,()=>{kind=k;const keepv=[name.value,email.value,pass.value,again.value];paint();const f=box.querySelectorAll('.nj-form input');[...f].filter(i=>i.autocomplete!=='off').forEach((i,n)=>i.value=keepv[n]||'');box.querySelector('input[autocomplete=new-password]')?.dispatchEvent(new Event('input'))},k===kind?'':'ghost',{'aria-pressed':String(k===kind)}))):'',
    join&&kind==='admin'?h('label',{},'رمز دعوة المنشئ',invite):'',
    join&&kind==='company'?h('label',{},'الشركة التي تمثلونها (اختياري)',firm.name):'',
    join&&kind==='company'?h('label',{},'المسمى الوظيفي (اختياري)',firm.title):'',
    join?h('label',{},'الاسم الثلاثي',name):'',h('label',{},'البريد الإلكتروني',email),h('label',{},'كلمة المرور',pass),
    join?h('label',{},'تأكيد كلمة المرور',again):'',join?rules:'',err,btn(join?'إنشاء الحساب':'دخول',enter,'wide'))))
 }
 paint()
}
/* ═════════ جديد نَسْج ═════════ */
let showed=false
const GO={skills:()=>go('skills','student'),cal:()=>{calOn=true;go('work','student')},community:()=>{comOn=true;go('clubs','student')},clubs:()=>go('clubs','student'),work:()=>go('work','student')}
function showNews(list){
 if(!list.length||document.querySelector('.nj-show')||window.nasjNoNews)return
 const box=modal('جديد نَسْج','nj-show');let i=0,left=false
 const leave=()=>{left=true;keep.set('nasj2:seen',[...new Set([...keep.get('nasj2:seen',[]),...list.map(n=>n.id)])]);box.close();if(list.some(n=>SPOT[n.data.go]))scrollTo({top:0})}
 box.addEventListener('cancel',e=>e.preventDefault())
 /* المتصفح قد يغلقها بضغطتي Esc: نعيدها، فالخروج من «تخطي» فقط */
 box.addEventListener('close',()=>{if(!left)setTimeout(()=>showNews(list))})
 const paint=()=>{const n=list[i],last=i===list.length-1
  box.replaceChildren(scene('show'),h('div',{class:'nj-slide'},
   h('div',{class:'nj-row'},h('span',{class:'nj-chip y'},`جديد نَسْج ${i+1}/${list.length}`),btn('تخطي',leave,'ghost')),
   h('h2',{},n.data.title),h('p',{},n.data.body),
   h('div',{class:'nj-dots'},list.map((_,k)=>h('i',{class:k===i?'on':''}))),
   h('div',{class:'nj-row'},h('div',{class:'nj-row start'},i?btn('السابق',()=>{i--;paint()},'ghost'):'',btn(last?'دخول الموقع':'التالي',()=>{if(last)leave();else{i++;paint()}})),
    n.data.link?h('a',{class:'nj-btn alt',href:n.data.link,target:'_blank',rel:'noopener'},'التفاصيل'):'')))
  spot(box,n)
 }
 paint()
}
function greet(){
 if(showed||(LIVE&&!live.ready))return
 const unseen=items('news').filter(n=>!keep.get('nasj2:seen',[]).includes(n.id))
 showed=true;if(unseen.length)showNews(unseen.slice(0,5))
}
const SPOT={clubs:'.clubs-showcase',skills:'.audience',cal:'.schedule-showcase',community:'.nj-new',work:'.audience'}
function spot(box,n){
 box.querySelector('.nj-spotring')?.remove();box.classList.remove('spot')
 const el=view()==='home'&&document.querySelector('.home-landing '+(SPOT[n.data.go]||'.nj-none'));if(!el)return
 el.classList.add('nj-in');box.classList.add('spot')
 const ring=h('div',{class:'nj-spotring','aria-hidden':'true'});box.prepend(ring)
 const place=()=>{if(!box.isConnected||!ring.isConnected)return;const r=el.getBoundingClientRect(),limit=innerHeight-box.querySelector('.nj-slide').offsetHeight-28,top=Math.max(8,r.top-8)
  Object.assign(ring.style,{left:Math.max(6,r.left-8)+'px',width:Math.min(innerWidth-12,r.width+16)+'px',top:top+'px',height:Math.max(60,Math.min(r.bottom+8,limit)-top)+'px'})}
 scrollTo({top:el.getBoundingClientRect().top+scrollY-96,behavior:'instant'});place();setTimeout(place,350);setTimeout(place,900)
}
const newsForm=()=>sheet('خبر جديد في نَسْج',[{n:'title',l:'العنوان',req:1},{n:'body',l:'وش الجديد؟',type:'area',req:1},{n:'go',l:'وش يبيّن على الموقع؟',options:['بدون','تجمّع الأندية','الجدول الأسبوعي','جديد نَسْج','بطاقة الطلاب']},{n:'link',l:'رابط (اختياري)',ph:'https://'}],f=>write('add',{kind:'news',data:{...f,go:{'تجمّع الأندية':'clubs','الجدول الأسبوعي':'cal','جديد نَسْج':'community','بطاقة الطلاب':'skills'}[f.go]||''}},'انتشر الخبر: يظهر لكل من يفتح الموقع'),'انشر')
function newsStrip(){
 const list=items('news'),boss=me()?.founder
 return h('section',{class:'nj-block nj-new'},h('div',{class:'nj-row'},h('div',{},h('h2',{},'جديد نَسْج'),empty('آخر ما نَسَجنا لكم.')),h('div',{class:'nj-row start'},boss?btn('+ خبر',newsForm):'',list.length?btn('شاهدي العرض',()=>showNews(list.slice(0,5)),'alt'):'')),
  list.length?h('ol',{class:'nj-strip'},list.slice(0,8).map((n,i)=>h('li',{class:'nj-card'},h('div',{class:'nj-row'},h('time',{class:'nj-chip'},day(n.at)),i===0?h('span',{class:'nj-chip y'},'الأحدث'):''),h('h3',{},n.data.title),h('p',{class:'nj-muted'},n.data.body),boss?btn('حذف',()=>ask('حذف الخبر؟',()=>write('remove',{id:n.id},'انحذف')),'ghost'):''))):empty('ما فيه أخبار بعد.'))
}
/* ═════════ المجتمع ═════════ */
let comFilter='الكل',openPost=''
function announce(){const m=me();sheet('إعلان جديد',[{n:'title',l:'العنوان',req:1},{n:'body',l:'النص',type:'area',req:1},{n:'link',l:'رابط (اختياري)',ph:'https://'}],f=>write('add',{kind:'post',club:m.founder?'':m.leads[0]||'',data:{type:'إعلان',...f}},sent('انتشر الإعلان')),'نشر')}
const share=()=>sheet('شاركي المجتمع',[{n:'type',l:'النوع',options:['إنجاز','رسالة']},{n:'title',l:'العنوان',req:1},{n:'body',l:'التفاصيل',type:'area'},{n:'link',l:'رابط (اختياري)',ph:'https://'},...(PHOTOS?[{n:'photos',l:'صور (حتى ٤)',type:'photos'}]:[])],f=>write('add',{kind:'post',data:f},sent('نُشرت مشاركتك')),'نشر')
function postItem(p){
 const m=me(),com=items('comment').filter(c=>c.data.parent===p.id).reverse(),open=openPost===p.id
 const input=h('input',{placeholder:'اكتبي تعليقك','aria-label':'تعليق',maxlength:400,onkeydown:e=>{if(e.key==='Enter')add()}}),add=()=>{const v=input.value.trim();if(v){openPost=p.id;write('add',{kind:'comment',data:{parent:p.id,body:v}},sent('انضاف تعليقك'))}else input.focus()}
 return h('li',{class:'nj-post','data-type':p.data.type},h('div',{class:'nj-row'},h('div',{class:'nj-who'},h('i',{},(p.by||'؟')[0]),h('div',{},h('b',{},p.by),h('p',{class:'nj-muted'},[day(p.at),clubName(p.club)].filter(Boolean).join(' · ')))),h('div',{class:'nj-row start'},p.demo?h('span',{class:'nj-muted'},'تجريبي'):'',modChip(p),h('span',{class:'nj-chip y'},p.data.type))),
  h('h3',{},p.data.title),p.data.body?h('p',{},p.data.body):'',p.data.link?h('a',{class:'nj-chip',href:p.data.link,target:'_blank',rel:'noopener'},'الدليل'):'',gallery(p.data.photos),
  h('div',{class:'nj-row start'},p.data.mod&&p.data.mod!=='approved'?'':btn(`${p.liked?'♥':'♡'} ${p.likes||0}`,()=>write('like',{id:p.id}),'ghost',{'aria-pressed':String(!!p.liked),'aria-label':'إعجاب'}),btn(`تعليقات ${com.length}`,()=>{openPost=open?'':p.id;redraw()},'ghost',{'aria-expanded':String(open)}),p.mine||m.founder?btn('حذف',()=>ask('حذف المنشور؟',()=>write('remove',{id:p.id},'انحذف')),'ghost'):''),
  open?h('div',{class:'nj-thread'},com.map(c=>h('p',{},h('b',{},c.by+': '),c.data.body,' ',modChip(c))),h('div',{class:'nj-inline'},input,btn('إرسال',add,'alt'))):'')
}
function community(title='مجتمع نَسْج'){
 const m=me(),all=items('post').filter(p=>!m.founder||p.mine||!['pending','rejected'].includes(p.data.mod)),F={'الكل':()=>true,'إعلانات':p=>p.data.type==='إعلان','إنجازات':p=>p.data.type!=='إعلان'&&p.data.type!=='رسالة'},list=all.filter(F[comFilter])
 return card('w12',h('div',{class:'nj-row'},h('div',{},h('h3',{},title),empty(m.leads.length?'أعلنوا، وشوفوا إنجازات الأعضاء وردّوا عليهم.':'إعلانات الأندية، وإنجازات الأعضاء. علّقوا وشجّعوا.')),h('div',{class:'nj-row start'},m.leads.length?btn('+ إعلان',announce):'',btn('شاركي',share,'alt'))),
  h('div',{class:'nj-seg'},Object.keys(F).map(k=>btn(k,()=>{comFilter=k;redraw()},k===comFilter?'':'ghost',{'aria-pressed':String(k===comFilter)}))),
  queue(),list.length?h('ul',{class:'nj-feed'},list.slice(0,12).map(postItem)):empty('ما فيه منشورات هنا بعد. أول مشاركة تبدأ منكم.'))
}
/* ═════════ المهارات والمشاريع ═════════ */
function skillWizard(){
 sheet('مهارة جديدة للبورتفوليو',[{n:'title',l:'وش المهارة أو الشهادة؟',req:1,ph:'مثال: تحليل البيانات'},{n:'what',l:'وش أنجزتوا فيها؟',type:'area',req:1,ph:'المشروع أو العمل اللي استخدمتوها فيه'},{n:'where',l:'وين؟',options:['في النادي','في الجامعة','دورة خارجية','عمل شخصي']},{n:'link',l:'رابط الدليل (شهادة، ملف، عرض)',ph:'https://'},{n:'learned',l:'أكثر شيء تعلمتوه؟',type:'area'},...(PHOTOS?[{n:'photos',l:'صور من العمل (حتى ٤)',type:'photos'}]:[]),{n:'share',l:'انشريها في مجتمع نَسْج',type:'check',v:true}],async f=>{
  const{share:pub,...s}=f
  if(!await write('add',{kind:'skill',data:s}))return
  await write('add',{kind:'project',data:{title:s.what.slice(0,150),source:s.where,link:s.link}})
  if(pub)await write('add',{kind:'post',data:{type:'مهارة',title:`مهارة جديدة: ${s.title}`.slice(0,160),body:s.what.slice(0,300),link:s.link,photos:s.photos}})
  toast(pub?sent('تم التوثيق ونُشر في المجتمع'):'تم توثيق مهارتك')},'أضيفوا للبورتفوليو','تُحفظ «بانتظار الاعتماد» حتى تعتمدها قيادة ناديكم.')
}
const skillCard=(s,approve)=>card('nj-tilt',h('h3',{},s.data.title),approve?empty(s.by):'',empty(s.data.what),gallery(s.data.photos),h('div',{class:'nj-row'},h('span',{class:'nj-chip'+(s.data.state==='موثّقة'?'':' y')},s.data.state),s.data.link?h('a',{href:s.data.link,target:'_blank',rel:'noopener',class:'nj-chip'},'الدليل'):empty('بلا رابط')),
 approve&&!s.mine&&s.data.state==='بانتظار الاعتماد'?h('div',{class:'nj-row start'},btn('اعتماد',()=>write('update',{id:s.id,data:{state:'موثّقة'}},'تم الاعتماد')),btn('تحتاج تعديل',()=>write('update',{id:s.id,data:{state:'تحتاج تعديل'}},'أُعيدت للعضو'),'ghost')):'',
 !approve&&s.mine?btn('حذف',()=>ask('حذف المهارة؟',()=>write('remove',{id:s.id},'انحذفت')),'ghost'):'')
function skillsBlock(){
 const own=items('skill').filter(s=>s.mine)
 return h('div',{class:'nj-block'},h('div',{class:'nj-banner nj-row'},h('div',{},h('h2',{},'ابدؤوا ببناء البورتفوليو'),h('p',{},'اذكروا المهارة بدليلها، واعرضوها على الأندية… وعلى شي جاي قريب 😉')),btn(own.length?'+ مهارة جديدة':'أول مهارة تبدأ هنا',skillWizard)),
  own.length?h('div',{class:'nj-grid',style:'margin-top:12px'},own.map(s=>skillCard(s))):'')
}
function projectsBlock(){
 const fromData=SIM?[...mine('task').filter(t=>t.state==='approved').map(t=>({data:{title:t.data.title,source:clubName(t.club)},at:t.data.date,tag:'مهمة معتمدة'})),...mine('contribution').map(t=>({data:{title:t.data.title,source:clubName(t.club)},at:t.data.date,tag:'مساهمة'}))]:[]
 const all=[...items('project').filter(p=>p.mine),...fromData],groups={}
 all.forEach(p=>(groups[p.data.source||'أخرى']??=[]).push(p))
 return h('div',{class:'nj-block'},h('div',{class:'nj-row'},h('div',{},h('h2',{},'مشاريعي'),empty(`${all.length} مشاركة مجمّعة حسب المكان`)),btn('+ أضيفي مشروعًا',()=>sheet('مشروع جديد',[{n:'title',l:'اسم المشروع',req:1},{n:'source',l:'وين شاركتي فيه؟',req:1,ph:'نادي، جامعة، جهة خارجية'},{n:'link',l:'رابط (اختياري)',ph:'https://'}],f=>write('add',{kind:'project',data:f},'انضاف المشروع')),'alt')),
  all.length?h('div',{class:'nj-grid'},Object.entries(groups).map(([k,v])=>card('',h('h3',{},k),h('ul',{class:'nj-list'},v.slice(0,5).map(p=>h('li',{},h('div',{},h('b',{},p.data.title),empty(day(p.at))),h('div',{class:'nj-row start'},p.data.link?h('a',{href:p.data.link,target:'_blank',rel:'noopener',class:'nj-chip'},'فتح'):h('span',{class:'nj-chip'},p.tag||'أضفتِه'),p.id&&p.mine?btn('حذف',()=>ask('حذف المشروع؟',()=>write('remove',{id:p.id},'انحذف')),'ghost'):'')))))))
  :empty('ما فيه مشاريع بعد. أضيفي أول مشروع.'))
}
/* ═════════ رحلتك تكبر ═════════ */
function journey(){
 const done=mine('task').filter(t=>t.state==='approved'),att=mine('registration').filter(r=>r.state==='present'),con=mine('contribution'),skills=items('skill').filter(s=>s.mine),proj=items('project').filter(p=>p.mine),shared=[...items('post'),...items('comment')].filter(p=>p.mine)
 const path=[['انضممتِ لنادٍ',mine('member').length,'تصفّحي الأندية',GO.clubs],['أول مهمة معتمدة',done.length,'شوفي مهامك',()=>scrollTo({top:0,behavior:'smooth'})],['أول حضور موثّق',att.length,'افتحي تقويمك',GO.cal],['أول مهارة في البورتفوليو',skills.length,'ابدؤوا البورتفوليو',skillWizard],['أول مشروع',proj.length+done.length,'أضيفي مشروعًا',()=>document.querySelector('[data-nj-key=projects]')?.scrollIntoView({behavior:'smooth'})],['شاركتِ المجتمع',shared.length,'ادخلي المجتمع',GO.community]]
 const reached=path.filter(p=>p[1]).length,next=path.find(p=>!p[1])
 const total=done.length+att.length+con.length+skills.length+proj.length
 const badges=[['أول مهمة',done.length,1],['حضور دائم',att.length,3],['أثر واضح',con.length,3],['توثيق',skills.length,1],['عشرون خطوة',total,20]]
 return h('div',{class:'nj-block'},h('h2',{},'رحلتك تكبر'),empty(next?`وصلتِ ${reached} من ${path.length} محطات. التالية: ${next[0]}.`:'أكملتِ كل المحطات. استمري.'),
  h('ol',{class:'nj-path',style:`--p:${reached/path.length*100}%`},path.map(([l,n,c,fn])=>h('li',{class:n?'on':(next&&next[0]===l?'next':'')},h('i',{},n?'✓':''),h('b',{},l),n?empty('تمّت'):next&&next[0]===l?btn(c,fn):empty('لاحقًا')))),
  h('div',{class:'nj-grid'},
   card('w6 nj-tilt',h('h3',{},'تراكم إنجازاتك'),...[['مهام معتمدة',done.length],['حضور موثّق',att.length],['مساهمات',con.length],['مهارات',skills.length],['مشاريع أضفتِها',proj.length]].map(([l,n])=>h('div',{style:'margin-bottom:10px'},h('div',{class:'nj-row nj-muted'},h('span',{},l),h('b',{},String(n))),h('div',{class:'nj-meter'},h('i',{style:'--v:'+Math.min(100,n*10)}))))),
   card('w6 nj-tilt',h('h3',{},'شاراتك'),h('div',{class:'nj-badges'},badges.map(([l,n,t])=>h('div',{class:'nj-badge'+(n>=t?'':' off')},h('i',{},n>=t?'★':`${n}/${t}`),l))))))
}
/* ═════════ تقويمي ═════════ */
function events(){
 const reg=new Set(mine('registration').map(r=>r.data.program))
 return[...data().filter(r=>r.kind==='program'&&r.data?.date&&['published','completed'].includes(r.state)).map(r=>({date:r.data.date.slice(0,10),time:r.data.time||'',title:r.data.title,club:r.club,type:'فعاليات',tag:reg.has(r.id)?'مسجلة':'فعالية'})),
  ...mine('task').filter(t=>t.data.date&&!['cancelled','declined'].includes(t.state)).map(t=>({date:t.data.date.slice(0,10),time:'',title:t.data.title,club:t.club,type:'مهام',tag:'مهمة'})),
  ...items('clubtask').filter(t=>t.data.due&&t.data.to===me().id).map(t=>({date:t.data.due,time:'',title:t.data.title,club:t.club,type:'مهام',tag:'من قيادة النادي'})),
  ...items('mytask').map(t=>({date:t.data.due,time:t.data.time||'',title:t.data.title,club:'',type:'مهام',tag:'مهمتي',own:t}))].sort((a,b)=>a.date.localeCompare(b.date))
}
let month,picked,calType='الكل'
const until=d=>{const n=Math.round((Date.parse(d)-Date.parse(today()))/864e5);return n===0?'اليوم':n===1?'غدًا':n===2?'بعد يومين':n<11?`بعد ${n} أيام`:`بعد ${n} يومًا`}
const myTaskForm=date=>sheet('مهمة خاصة بي',[{n:'title',l:'المهمة',req:1},{n:'due',l:'اليوم',type:'date',req:1,v:date},{n:'time',l:'الوقت (اختياري)',type:'time'}],f=>write('add',{kind:'mytask',data:f},'انضافت لتقويمك'))
const ownTools=e=>{if(!e.own)return '';const c=h('input',{type:'checkbox','aria-label':'تمت',style:'width:20px;height:20px;min-height:0',onchange:ev=>write('update',{id:e.own.id,data:{done:ev.target.checked}},ev.target.checked?'أُنجزت':'أُعيدت')});c.checked=!!e.own.data.done;return h('div',{class:'nj-row start'},c,btn('حذف',()=>ask('حذف المهمة؟',()=>write('remove',{id:e.own.id},'انحذفت')),'ghost'))}
function calendar(){
 month??=today().slice(0,7);picked??=today()
 const wrap=h('div',{class:'nj-view nj-block'}),paint=()=>{
  const all=events().filter(e=>calType==='الكل'||e.type===calType)
  const[y,m]=month.split('-').map(Number),first=new Date(Date.UTC(y,m-1,1)),len=new Date(Date.UTC(y,m,0)).getUTCDate()
  const move=d=>{month=new Date(Date.UTC(y,m-1+d,1)).toISOString().slice(0,7);picked=month===today().slice(0,7)?today():month+'-01';paint()}
  const list=all.filter(e=>e.date===picked),soon=all.filter(e=>e.date>=today()).slice(0,6)
  const row=e=>h('li',{class:'nj-ev',style:'--c:'+(COLORS[e.club]||'#4fd8cb')},h('div',{},h('b',{style:e.own?.data.done?'text-decoration:line-through;opacity:.6':''},e.title),empty([clubName(e.club),e.time,e.tag].filter(Boolean).join(' · '))),ownTools(e),h('button',{type:'button',class:'nj-btn alt','data-date':e.date,'data-time':e.time,'data-title':e.title,'data-club':clubName(e.club),onclick:ev=>window.njCal?.(ev.currentTarget)},'+ جوالي'))
  wrap.replaceChildren(h('div',{class:'nj-row'},h('div',{},h('h2',{},'تقويمي'),empty(soon.length?`أقرب موعد: ${soon[0].title} — ${until(soon[0].date)}`:'ما فيه مواعيد قادمة.')),h('div',{class:'nj-row start'},SIM?btn('رجوع للوحتي',()=>{calOn=false;redraw()},'ghost'):'',btn('+ مهمة لي',()=>myTaskForm(picked)),btn('اليوم',()=>{month=today().slice(0,7);picked=today();paint()},'alt'))),
   h('div',{class:'nj-seg'},['الكل','مهام','فعاليات'].map(k=>btn(k,()=>{calType=k;paint()},k===calType?'':'ghost',{'aria-pressed':String(k===calType)}))),
   h('div',{class:'nj-grid'},card('w8 nj-month',h('div',{class:'nj-row'},btn('‹ السابق',()=>move(-1),'ghost'),h('h3',{},day(month+'-01',{month:'long',year:'numeric'})),btn('التالي ›',()=>move(1),'ghost')),
     h('div',{class:'nj-cal-grid'},['أحد','إثنين','ثلاثاء','أربعاء','خميس','جمعة','سبت'].map(d=>h('small',{},d)),Array.from({length:first.getUTCDay()},()=>h('span')),
      Array.from({length:len},(_,i)=>{const d=`${month}-${String(i+1).padStart(2,'0')}`,es=all.filter(e=>e.date===d)
       return h('button',{type:'button',class:(es.length?'has':'')+(d===today()?' now':''),'aria-pressed':String(d===picked),'aria-label':`${day(d)}، ${es.length} مواعيد`,onclick:()=>{picked=d;paint()}},h('span',{},String(i+1)),h('em',{},es.slice(0,3).map(e=>h('u',{style:'background:'+(COLORS[e.club]||'#4fd8cb')}))))})),
     h('div',{class:'nj-row start nj-legend'},[...new Set(all.map(e=>e.club))].filter(Boolean).map(c=>h('span',{},h('u',{style:'background:'+(COLORS[c]||'#4fd8cb')}),clubName(c))))),
    h('div',{class:'w4 nj-side'},card('',h('h3',{},day(picked,{weekday:'long',day:'numeric',month:'long'})),list.length?h('ul',{class:'nj-list'},list.map(row)):empty('يوم فاضي.'),btn('+ مهمة في هذا اليوم',()=>myTaskForm(picked),'alt')),
     card('',h('h3',{},'القادم'),soon.length?h('ul',{class:'nj-list'},soon.map(e=>h('li',{class:'nj-ev',style:'--c:'+(COLORS[e.club]||'#4fd8cb')},h('button',{type:'button',class:'nj-jump',onclick:()=>{picked=e.date;month=e.date.slice(0,7);paint()}},h('b',{},e.title),h('small',{},`${day(e.date)} · ${until(e.date)}`))))):empty('لا شيء بعد.')))))
 };paint();return wrap
}
/* ═════════ قيادة النادي ═════════ */
let club=''
const activeClub=()=>{const m=me();return m.leads.includes(club)?club:club=(SIM?visit||myClub():m.leads[0])}
function clubPicker(){const m=me();if(m.leads.length<2)return ''
 const s=h('select',{'aria-label':'النادي',onchange:e=>{club=e.target.value;redraw()}},m.leads.map(c=>h('option',{value:c},clubName(c))));s.value=activeClub()
 return h('label',{class:'nj-picker'},'النادي',s)}
const giveTask=()=>{const c=activeClub(),list=membersOf(c);if(!list.length)return toast('ما في هذا النادي أعضاء بعد',true)
 sheet('أعطي مهمة',[{n:'title',l:'المهمة',req:1},{n:'to',l:'لمين؟',options:list.map(m=>({v:m.id,l:m.name}))},{n:'due',l:'آخر موعد',type:'date',req:1},{n:'body',l:'تفاصيل',type:'area'}],f=>write('add',{kind:'clubtask',club:c,data:f},'انرسلت المهمة'),'إرسال المهمة')}
function programForm(){const c=activeClub();sheet(`برنامج جديد — ${clubName(c)}`,[{n:'title',l:'اسم البرنامج',req:1},{n:'date',l:'التاريخ',type:'date',req:1},{n:'time',l:'الوقت',type:'time'},{n:'location',l:'المكان'},{n:'description',l:'الوصف',type:'area'}],f=>{
 const rec={kind:'program',id:'fp'+Date.now(),club:c,owner:'admin',state:'published',revision:0,data:{committee:'البرامج',type:'فعالية',capacity:'30',audience:'public',hours:'2',...f,time:f.time||'16:00',location:f.location||'يحدد لاحقًا'}}
 keep.set('nasj2:programs',[...keep.get('nasj2:programs',[]),rec]);mergePrograms()
 toast('انضاف البرنامج لـ'+clubName(c));redraw()},'إنشاء','يظهر في صفحة النادي والتقويم ولوحة قيادته. في الموقع الحقيقي تُنشأ البرامج من «إدارة النادي».')}
const programs=()=>data().filter(r=>r.kind==='program')
/* تبديل الدور يعيد تحميل سجلات المحاكي، فنعيد برامج المنشئ إليها */
function mergePrograms(){if(!SIM||!window.nasjData)return;for(const r of keep.get('nasj2:programs',[]))if(!data().some(x=>x.id===r.id))data().push(r)}
function checklist(kind,title,add,filter=()=>true){
 const list=items(kind).filter(filter),m=me()||{leads:[]}
 return card(kind==='companytask'?'w6':'w12',h('div',{class:'nj-row'},h('h3',{},title),add?btn('+ مهمة',add):''),list.length?h('ul',{class:'nj-list'},list.map(t=>{const who=t.toName||membersOf(t.club).find(x=>x.id===t.data.to)?.name||(kind==='companytask'?t.data.to:''),box=h('input',{type:'checkbox',onchange:e=>write('update',{id:t.id,data:{done:e.target.checked}},e.target.checked?'تم إنجازها':'أُعيدت')});box.checked=t.data.done
   return h('li',{},h('label',{class:'nj-check'},box,h('span',{style:t.data.done?'text-decoration:line-through;opacity:.6':''},t.data.title,h('span',{class:'nj-muted'},` · ${who||''} ${day(t.data.due)}`))),kind!=='clubtask'||m.leads.includes(t.club)?btn('حذف',()=>ask('حذف المهمة؟',()=>write('remove',{id:t.id},'انحذفت')),'ghost'):'')})):empty('ما فيه مهام بعد.'))
}
function approvals(){const list=items('skill').filter(s=>!s.mine&&s.data.state==='بانتظار الاعتماد');return list.length?card('w12',h('h3',{},'مهارات تنتظر اعتمادك'),h('div',{class:'nj-grid'},list.map(s=>skillCard(s,true)))):''}
const boardBlock=(picker=true)=>h('div',{class:'nj-block'},picker?clubPicker():'',h('div',{class:'nj-grid'},checklist('clubtask',`مهام ${clubName(activeClub())}`,giveTask,t=>t.club===activeClub()),approvals(),community('مجتمع النادي')))
const prefs=()=>{const c=activeClub();return items('prefs').find(p=>p.mine&&p.club===c)?.data||{}}
const savePrefs=patch=>{const c=activeClub(),next={hidden:[],order:[],metrics:[],cards:[],...prefs(),...patch}
 if(SIM){const all=simAll().filter(i=>!(i.kind==='prefs'&&i.club===c&&i.owner===me().id));all.push({id:'pf'+c,kind:'prefs',club:c,owner:me().id,by:me().name,data:next,at:0});simSave(all);redraw()}else write('add',{kind:'prefs',club:c,data:next})}
function statsBlock(){
 const c=activeClub(),P={hidden:[],order:[],metrics:[],cards:[],...prefs()},prog=programs().filter(r=>r.club===c),done=prog.filter(p=>p.state==='completed'),missed=prog.filter(p=>p.state==='cancelled'||(p.state!=='completed'&&p.data.date<today())),next=prog.filter(p=>p.state==='published'&&p.data.date>=today())
 const reg=data().filter(r=>r.kind==='registration'&&r.club===c),present=reg.filter(r=>r.state==='present').length,rate=reg.length?Math.round(present/reg.length*100):0
 const tasks=data().filter(r=>r.kind==='task'&&r.club===c),given=items('clubtask').filter(t=>t.club===c),people=membersOf(c)
 const stat=p=>{const t=tasks.filter(x=>x.owner===p.id),g=given.filter(x=>x.data.to===p.id),r=reg.filter(x=>x.owner===p.id),td=t.filter(x=>x.state==='approved').length+g.filter(x=>x.data.done).length,tt=t.length+g.length;return{...p,td,tt,pr:r.filter(x=>x.state==='present').length,rt:r.length,c:data().filter(x=>x.kind==='contribution'&&x.club===c&&x.owner===p.id).length,p:tt?Math.round(td/tt*100):0}}
 const top=people.map(stat).sort((a,b)=>b.td-a.td)
 const plist=(l,none)=>l.length?h('ul',{class:'nj-list'},l.slice(0,5).map(p=>h('li',{},h('b',{},p.data.title),empty(day(p.data.date))))):empty(none)
 const W={kpi:['أرقام سريعة','w12',()=>h('div',{class:'nj-kpis'},[['فعاليات نُفّذت',done.length,'#4fd8cb'],['لم تُنفّذ',missed.length,'#ff8fa0'],['قادمة',next.length,'#f7e8b2'],['أعضاء',people.length,'#b59cff']].map(([l,n,k])=>h('div',{style:'--c:'+k},h('b',{},String(n)),h('span',{},l))))],
  att:['نسبة الحضور','',()=>h('div',{},h('div',{class:'nj-ring',style:'--p:'+rate},h('b',{},rate+'%')),h('p',{class:'nj-muted',style:'text-align:center'},`${present} حضور من ${reg.length} تسجيل`))],
  done:['فعاليات نُفّذت','',()=>plist(done,'ما فيه فعاليات منفّذة.')],missed:['فعاليات ما تنفّذت','',()=>plist(missed,'ولا فعالية متأخرة أو ملغاة.')],
  seats:['التسجيل في القادمة','w6',()=>next.length?h('div',{},next.map((p,i)=>{const n=reg.filter(r=>r.data.program===p.id).length;return h('div',{style:'margin-bottom:9px'},h('div',{class:'nj-row nj-muted'},h('span',{},p.data.title),h('b',{},String(n))),h('div',{class:'nj-meter'},h('i',{style:`--v:${Math.min(100,n*12)};--c:${Object.values(COLORS)[i%5]}`})))})):empty('ما فيه فعاليات قادمة.')],
  top:['أفضل الأعضاء','w6',()=>h('div',{},h('div',{class:'nj-bars'},top.slice(0,6).map((m,i)=>h('i',{style:`--v:${m.td/Math.max(1,top[0]?.td)*100};--c:${Object.values(COLORS)[i%5]};animation-delay:${i*80}ms`,title:`${m.name}: ${m.td}`}))),h('div',{class:'nj-x'},top.slice(0,6).map(m=>h('span',{},`${m.name.split(' ')[0]} ${m.td}`))))]}
 const keys=[...Object.keys(W),...P.metrics.map(m=>m.id)],order=[...P.order.filter(k=>keys.includes(k)),...keys.filter(k=>!P.order.includes(k))],edit=statsBlock.edit
 const move=(k,d)=>{const i=order.indexOf(k),j=i+d;if(j<0||j>=order.length)return;[order[i],order[j]]=[order[j],order[i]];savePrefs({order})}
 const tile=k=>{const m=P.metrics.find(x=>x.id===k),[title,cls,body]=m?[m.name,'w3',()=>h('div',{class:'nj-big t'},m.value)]:W[k],off=P.hidden.includes(k);if(off&&!edit)return null
  return card('nj-tilt '+cls,h('div',{class:'nj-row'},h('h3',{},title),edit?h('div',{class:'nj-row start'},btn('▲',()=>move(k,-1),'ghost',{'aria-label':'قدّم'}),btn('▼',()=>move(k,1),'ghost',{'aria-label':'أخّر'}),btn(off?'إظهار':'إخفاء',()=>savePrefs({hidden:off?P.hidden.filter(x=>x!==k):[...P.hidden,k]}),'ghost'),m?btn('حذف',()=>ask('حذف المؤشر؟',()=>savePrefs({metrics:P.metrics.filter(x=>x!==m)})),'ghost'):''):''),off?empty('مخفي'):body())}
 const input=h('input',{placeholder:'اسم العضو',list:'nj-members','aria-label':'اسم العضو',onkeydown:e=>{if(e.key==='Enter')addCard()}}),err=h('p',{class:'nj-err',role:'alert'})
 const addCard=()=>{const n=input.value.trim(),p=people.find(x=>x.name===n||x.name.startsWith(n));if(!n||!p){err.textContent=n?'ما لقيت عضوًا بهذا الاسم.':'اكتبي اسم العضو.';return}if(P.cards.includes(p.id)){err.textContent='البطاقة موجودة.';return}savePrefs({cards:[p.id,...P.cards]})}
 return h('div',{class:'nj-block'},clubPicker(),h('div',{class:'nj-row'},h('div',{},h('h2',{},'لوحة '+clubName(c)),empty('رتّبيها على كيفك: أخفي، قدّمي، أو أضيفي مؤشرك.')),h('div',{class:'nj-row start'},btn('+ مؤشر',()=>sheet('مؤشر جديد',[{n:'name',l:'اسم المؤشر',req:1},{n:'value',l:'القيمة',req:1}],f=>savePrefs({metrics:[...P.metrics,{id:'mt'+Date.now(),...f}]})),'alt'),btn(edit?'تم':'خصّصي اللوحة',()=>{statsBlock.edit=!edit;redraw()}))),
  h('div',{class:'nj-grid'},order.map(tile),card('w12',h('h3',{},'بطاقة أداء العضو'),empty('اكتبي الاسم فقط، واللوحة تنبني من سجله.'),h('div',{class:'nj-inline'},input,h('datalist',{id:'nj-members'},people.map(p=>h('option',{value:p.name}))),btn('أنشئ اللوحة',addCard)),err,
   h('div',{class:'nj-grid',style:'margin-top:10px'},P.cards.map(id=>people.find(p=>p.id===id)).filter(Boolean).map(stat).map(s=>card('nj-tilt',h('div',{class:'nj-row'},h('b',{},s.name),btn('إزالة',()=>savePrefs({cards:P.cards.filter(x=>x!==s.id)}),'ghost')),h('div',{class:'nj-ring',style:'--p:'+s.p},h('b',{},s.p+'%')),empty(`مهام ${s.td}/${s.tt} · حضور ${s.pr}/${s.rt} · مساهمات ${s.c}`)))))))
}
function subsBlock(picker=true){
 const c=activeClub(),m=me(),list=items('submission').filter(s=>s.club===c)
 return h('div',{class:'nj-block'},picker?clubPicker():'',card('w12',h('div',{class:'nj-row'},h('div',{},h('h3',{},'تسليم حر للجنة'),empty('سلّمي أي شيء: رابط ملف، تقرير، صور. بدون ما يلزم وجود مهمة.')),
  btn('+ تسليم جديد',()=>sheet('تسليم اللجنة',[{n:'committee',l:'اللجنة',options:['العلاقات العامة','التقنية والإعلام','التصميم','الإعلام والتوثيق','البرامج','التنظيم']},{n:'title',l:'عنوان التسليم',req:1},{n:'body',l:'وش أنجزتوا؟',type:'area',req:1},{n:'link',l:'رابط (اختياري)',ph:'https://'}],f=>write('add',{kind:'submission',club:c,data:f},'انرسل التسليم'),'إرسال'))),
  list.length?h('ul',{class:'nj-list'},list.map(s=>h('li',{},h('div',{},h('b',{},s.data.title),empty(`${s.data.committee} · ${day(s.at)} · ${s.data.body}`)),h('div',{class:'nj-row start'},h('span',{class:'nj-chip y'},s.data.state),s.data.link?h('a',{href:s.data.link,target:'_blank',rel:'noopener',class:'nj-chip'},'فتح'):'',m.leads.includes(c)&&s.data.state!=='استلمته الجودة'?btn('استلام',()=>write('update',{id:s.id,data:{}},'تم الاستلام'),'alt'):'')))):empty('ما فيه تسليمات بعد.')))
}
/* ═════════ الشركة والمنشئ ═════════ */
function companyBlock(){
 const ch=data().filter(r=>r.kind==='challenge'&&r.state==='published').sort((a,b)=>String(b.data.date||'').localeCompare(a.data.date||'')).slice(0,4)
 const feed=[...items('companytask').slice(0,4).map(t=>({who:t.by,what:t.data.done?'أنجز':'أضاف مهمة',title:t.data.title,at:t.at})),...ch.map(c=>({who:nameOf(c.owner)||'فريق الشركة',what:'نشر تحدي',title:c.data.title,at:c.data.date}))]
 return h('div',{class:'nj-block'},h('h2',{},'فريق الشركة'),h('div',{class:'nj-grid'},
  card('w6',h('h3',{},'آخر ما نزّله الفريق'),feed.length?h('ul',{class:'nj-list'},feed.map(f=>h('li',{},h('div',{class:'nj-who'},h('i',{},f.who[0]),h('div',{},h('b',{},f.title),empty(`${f.who} · ${f.what} · ${day(f.at)}`)))))):empty('ما فيه جديد.')),
  checklist('companytask','مهام الفريق',()=>sheet('مهمة للفريق',[{n:'title',l:'المهمة',req:1},{n:'to',l:'المسؤول',options:['ماجد الدوسري','ريان العتيبي','هند الشمري']},{n:'due',l:'الموعد',type:'date'}],f=>write('add',{kind:'companytask',data:f},'انضافت المهمة'))),
  community('مجتمع الشركة والأندية')))
}
function founderBlock(){
 const open=keep.get('nasj2:companies',true)
 const tiles=[['الرئيسية','كما يشوفها الناس',()=>go('home')],['لوحة الطلاب','المهام والبرامج',()=>go('work','student')],['المهارات','البورتفوليو',()=>go('skills','student')],['الأندية','كل الأندية',()=>go('clubs','student')],['قيادة النادي','إدارة ومتابعة',()=>go('board','leader')],['الشركات',open?'ظاهرة للجميع':'لك فقط',()=>go('home','company')]]
 return h('div',{class:'nj-block nj-founder'},h('header',{class:'nj-title'},h('h2',{},'مساحة المنشئ'),h('p',{class:'nj-muted'},'كل الأقسام بضغطة، للمراجعة والمساعدة.')),
  h('div',{class:'nj-tiles'},tiles.map(([t,sub,f])=>h('button',{type:'button',onclick:f},h('b',{},t),h('small',{},sub)))),
  h('div',{class:'nj-grid'},
   card('w12',h('h3',{},'ساعدوا ناديًا'),empty('اختاروا النادي، ثم برنامج جديد أو مهمة لعضو.'),clubPicker(),h('ul',{class:'nj-list'},programs().filter(p=>p.club===activeClub()&&p.state==='published').slice(-3).reverse().map(p=>h('li',{class:'nj-row'},h('b',{},p.data.title),h('small',{},day(p.data.date))))),h('div',{class:'nj-row start'},btn('+ برنامج لهذا النادي',programForm),btn('+ مهمة لعضو',giveTask,'alt'),btn('فتح لوحة النادي',()=>{visit=activeClub();go('board','leader')},'ghost'))),
   card('w6',h('h3',{},'جديد نَسْج'),empty('أي خبر يظهر كشاشة لكل من يدخل الموقع.'),h('div',{class:'nj-row start'},btn('+ خبر جديد',newsForm),btn('معاينة',()=>{go('home');setTimeout(()=>showNews(items('news').slice(0,5)),900)},'alt'))),
   card('w6',h('h3',{},'إطلاق مساحة الشركات'),empty(open?'ظاهرة للجميع.':'مخفية بالكامل عن المستخدمين.'),h('div',{class:'nj-row start'},btn(open?'إخفاؤها':'إظهارها للمستخدمين',()=>ask(open?'إخفاء مساحة الشركات؟':'إظهارها لكل المستخدمين؟',()=>{keep.set('nasj2:companies',!open);redraw()},open?'نعم، أخفيها':'نعم، أظهرها'),'alt')))))
}

/* ═════════ المساحة في الموقع الحقيقي ═════════ */
let tab='المجتمع'
function liveSpace(){
 const m=me(),tabs=['المجتمع','تقويمي','البورتفوليو',m.leads.length&&'فريقي'].filter(Boolean)
 if(!tabs.includes(tab))tab=tabs[0]
 const body={'المجتمع':()=>h('div',{class:'nj-grid'},community()),'تقويمي':calendar,'البورتفوليو':()=>h('div',{},skillsBlock(),journey(),projectsBlock()),'فريقي':()=>h('div',{},boardBlock(false),statsBlock(),subsBlock(false))}[tab]
 return h('section',{class:'nj-block'},h('h2',{},'مساحتي في نَسْج'),h('div',{class:'nj-seg'},tabs.map(t=>btn(t,()=>{tab=t;redraw()},t===tab?'':'ghost',{'aria-pressed':String(t===tab)}))),body(),m.founder?h('div',{class:'nj-row start'},btn('+ خبر في «جديد نَسْج»',newsForm,'alt')):'')
}
/* ═════════ التركيب ═════════ */
let comOn=false,calOn=new URLSearchParams(location.search).get('view')==='week',route='',queued=false,liveAt=''
function place(host,key,make,after){
 let n=document.querySelector('[data-nj-key="'+key+'"]')
 if(!n){n=make();n.dataset.njKey=key;after==='top'?host.insertBefore(n,host.querySelector(':scope>.page-arrival')):after?after.after(n):host.append(n)}
}
function clubsPage(a){
 const tabs=a.querySelector('.ar-tabs');if(!tabs)return
 const sub=a.querySelector('.ar-hero p');if(sub&&sub.textContent.includes('أسبوعك'))sub.textContent='اختاروا ناديكم، واحضروا فعالياته.'
 tabs.querySelectorAll('button').forEach(b=>{if(/Timeline/i.test(b.textContent)){if(b.classList.contains('selected'))tabs.querySelector('button')?.click();b.hidden=true;b.style.display='none'}})
 if(!tabs.querySelector('[data-nj-com]'))tabs.append(h('button',{type:'button','data-nj-com':'',onclick:()=>{comOn=true;sync()}},'المجتمع'))
 const t=tabs.querySelector('[data-nj-com]');t.classList.toggle('selected',comOn);a.classList.toggle('nj-com-on',comOn)
 if(comOn)place(a,'com',()=>h('div',{class:'nj-block'},h('div',{class:'nj-grid'},community())));else a.querySelector('[data-nj-key=com]')?.remove()
}
/* تعديلات داخل لوحة الأصل (Shadow DOM) */
const shadowSeen=new WeakSet()
function shadow(v){
 const root=document.querySelector('.gx-host')?.shadowRoot;if(!root)return
 if(!shadowSeen.has(root)){shadowSeen.add(root);new MutationObserver(()=>setTimeout(()=>shadow(view()),30)).observe(root,{childList:true,subtree:true});window.nasjNeutral?.()}
 let s=root.getElementById('nj-shadow');const css=v==='skills'?'.ghx>div.grid.grid-cols-2,.ghx>div.my-4,.ghx>div:first-child .btn-primary{display:none!important}':''
 if(!s){s=document.createElement('style');s.id='nj-shadow';root.append(s)}
 if(s.textContent!==css)s.textContent=css
 /* لا أثر للشركات قبل إطلاقها */
 const off=!companies()
 root.querySelectorAll('section.card').forEach(c=>{if(c.querySelector('.sx-thread,.sx-compose,.sx-feed')||/الشرك(ة|ات)/.test(c.textContent))c.style.display=off?'none':''})
 root.querySelectorAll('article p.well,article .well').forEach(p=>{if(/تحدي «/.test(p.textContent))p.style.display=off?'none':''})
}
const label=(b,text)=>{const t=[...b.querySelectorAll('*'),b].flatMap(e=>[...e.childNodes]).filter(n=>n.nodeType===3&&n.textContent.trim()).pop();if(t&&t.textContent.trim()!==text)t.textContent=text}
function tools(){
 const main=document.querySelector('.main-content');if(!main)return
 const side=document.querySelector('.sidebar'),r=role(),v=view(),m=me(),want=new Set()
 const add=(key,make,after)=>{want.add(key);place(main,key,make,after)}
 const add2=(key,make,host)=>{want.add(key);place(host,key,make)}
 if(SIM&&side&&r==='student'){
  if(v==='overview'){window.nasjGo?.('work');setTimeout(sync,60);return}
  const o=side.querySelector('[data-nav=overview]'),w=side.querySelector('[data-nav=work]');if(o)o.style.display='none';if(w)label(w,'لوحتي')
 }
 // تنبيه المنشئ: عدد ما ينتظر موافقته، وضغطة توصله للقائمة
 const pending=m?.founder&&LIVE?[...items('post'),...items('comment')].filter(i=>i.data.mod==='pending').length:0
 const bar=document.querySelector('[data-nj-key="mod"]');if(bar&&bar.dataset.n!==String(pending))bar.remove()
 if(pending&&(v==='overview'||v==='home'||v==='community'))add('mod',()=>h('div',{class:'nj-modbar','data-n':String(pending)},h('b',{},'مشاركات تنتظر موافقتكم: '+pending),btn('مراجعتها',()=>{const q=document.querySelector('.nj-queue');if(q)q.scrollIntoView({behavior:'smooth',block:'start'});else location.assign('?view=overview')})),'top')
 const gateBox=LIVE&&me()&&main.querySelector('.lead-gate');if(gateBox)add('lead',leadBlock,gateBox)
 if(calOn&&!(SIM&&side&&r==='student'&&v==='work'))calOn=false
 main.classList.toggle('nj-custom',calOn)
 if(SIM&&side&&r==='student'){side.querySelectorAll('[data-nav]').forEach(b=>b.classList.toggle('nj-on',calOn&&b.dataset.nav==='week'));side.classList.toggle('nj-cal-on',calOn)}
 // هاكاثون «قادم قريبًا»: الرئيسية، وصفحة الأندية (والمجتمع داخلها)
 const hackAfter=hackOn&&main.querySelector('.home-landing .clubs-showcase'),arena=hackOn&&main.querySelector('.arena')
 if(hackAfter){want.add('hack');place(hackAfter.parentElement,'hack',hackCard,hackAfter)}
 if(!arena)hackOpen=false
 const landing=main.querySelector('.home-landing')
 if(landing&&(m||live.ready)){
  const after=main.querySelector('.clubs-showcase');if(after&&(items('news').length||m?.founder))add('news',newsStrip,after)
  const end=main.querySelector('.audience');if(SIM&&role()==='company'&&end)add('company',companyBlock,end)
  if(LIVE&&end&&window.nasjCloud&&firmsOpen)add('firm',firmCard,end)
  // مواعيد الصفحة الرئيسية أمثلة، فنقولها صراحة حتى لا تُفهم أنها حقيقية
  const eyebrow=main.querySelector('.timeline-title')?.previousElementSibling;if(eyebrow&&!eyebrow.querySelector('.nj-sample'))eyebrow.append(h('span',{class:'nj-sample'},' · أمثلة توضيحية'))
 }
 if(SIM){
  if(calOn)add('cal',calendar,'top')
  else{
   if(side&&r==='student'){if(v==='work'){add('journey',journey);add('projects',projectsBlock)}if(v==='skills')add('skills',skillsBlock,'top')}
   if(side&&r==='leader'){if(v==='board')add('board',boardBlock,'top');if(v==='ops-stats')add('stats',statsBlock,'top');if(v==='ops-reports')add('subs',subsBlock,'top')}
   if(side&&r==='company'&&v==='work')add('company',companyBlock)
   if(side&&r==='admin'&&v==='adm')add('founder',founderBlock,'top')
   const a=main.querySelector('.arena');if(a){want.add('com');clubsPage(a)}
  }
  shadow(side&&r==='student'&&!calOn?v:'')
  const q=document.querySelector('header input[placeholder*="تحدٍّ"],input[placeholder*="تحدٍّ"]');if(q&&!companies())q.placeholder='ابحثوا عن نادٍ أو فعالية'
 }else if(LIVE&&m&&side){
  const q=new URLSearchParams(location.search),home=main.querySelector('.nasjOverview')&&!q.get('tab')&&!q.get('hub')&&!q.get('ops')
  const kindName=LIVE&&(me()?.founder?'حساب المنشئ':me()?.company||me()?.companyApply?'حساب شركة':''),small=kindName&&[...document.querySelectorAll('small')].find(x=>x.textContent==='حساب طالب')
  if(small)small.textContent=kindName
  if(home)add('space',liveSpace)
  if(home&&me()?.companyApply)add('firm',()=>h('div',{class:'nj-block'},h('div',{class:'nj-row nj-card'},h('b',{},'طلب تسجيل الشركة'),btn('فتح الطلب وحالته',()=>location.assign('?view=overview&tab=company')))),'top')
 }
 if(arena){
  const t=arena.querySelector('.ar-tabs');if(t){let k=t.querySelector('[data-nj-hack]')
   if(!k){k=h('button',{type:'button','data-nj-hack':'',onclick:()=>{hackOpen=true;comOn=false;sync()}},'الهاكاثونات',h('small',{},'قريبًا'));t.append(k)}
   k.classList.toggle('selected',hackOpen);k.setAttribute('aria-pressed',String(hackOpen));arena.classList.toggle('nj-hack-on',hackOpen)
   if(hackOpen)add2('hack',hackCard,arena)}
 }
 document.querySelectorAll('[data-nj-key]').forEach(n=>{if(!want.has(n.dataset.njKey))n.remove()})
}
/* الهاكاثونات «قريبًا»: اهتمام واقتراح فرصة. لا فرق ولا إدارة الآن */
let hk=null,hkBusy=false,hackOn=true,hackOpen=false
const HSTATE={new:'وصل',review:'قيد المراجعة',accepted:'مقبول',rejected:'لم يُقبل',archived:'مؤرشف'}
const HKEY='nasj2:hack'
function hkRedraw(){document.querySelectorAll('[data-nj-key=hack]').forEach(n=>n.remove());sync()}
async function hkLoad(){
 if(hk||hkBusy)return
 if(!LIVE){hk={user:true,...keep.get(HKEY,{interested:false,tips:[]})};return}
 hkBusy=true
 try{const r=await fetch('/api/nasj/hackathons',{credentials:'same-origin'});hk=r.ok?{user:true,...await r.json()}:{user:false,tips:[]};hkRedraw()}
 catch{hk={user:false,offline:true,tips:[]}}
 hkBusy=false
}
async function hkSend(body){
 if(!LIVE){
  if(body.action==='interest')hk.interested=body.on
  else{if(hk.tips.some(t=>t.url===body.url))throw new Error('هذا الرابط أرسلتموه من قبل');hk.tips.unshift({url:body.url,state:'new'})}
  keep.set(HKEY,{interested:hk.interested,tips:hk.tips});return}
 let r
 try{r=await fetch('/api/nasj/hackathons',{method:'POST',credentials:'same-origin',headers:{'x-nasj':'1','content-type':'application/json'},body:JSON.stringify(body)})}
 catch{throw new Error('انقطع الاتصال. أعيدوا المحاولة.')}
 if(!r.ok)throw new Error((await r.json().catch(()=>({}))).detail||'تعذّر الحفظ')
 if(body.action==='interest')hk.interested=body.on
 else hk.tips.unshift({url:body.url,state:'new'})
}
const hkGuest=()=>hk&&!hk.user&&(location.assign('/?view=overview'),true)
async function hkNotify(e){
 if(hkGuest()||!hk)return
 const b=e.currentTarget,on=!hk.interested;b.disabled=true;b.textContent='جارٍ الحفظ…'
 try{await hkSend({action:'interest',on});toast(on?'سجّلنا اهتمامكم':'ألغينا التنبيه')}catch(x){toast(x.message,true)}
 hkRedraw()
}
function hkSuggest(){
 if(hkGuest()||!hk)return
 const box=modal('اقتراح فرصة'),url=h('input',{type:'url',dir:'ltr',placeholder:'https://',maxlength:'300',inputmode:'url'}),note=h('textarea',{rows:'3',maxlength:'300'}),err=h('p',{class:'nj-err',role:'alert'})
 const go=btn('إرسال',async()=>{
  const v=url.value.trim();if(!/^https:\/\/[^\s]+\.[^\s]+/.test(v)){err.textContent='الصقوا رابط الهاكاثون الرسمي، ويبدأ بـ https://';url.focus();return}
  go.disabled=true;err.textContent='';go.textContent='جارٍ الإرسال…'
  try{await hkSend({action:'suggest',url:v,note:note.value.trim()});box.close();toast('وصل اقتراحكم، ونراجعه');hkRedraw()}
  catch(x){err.textContent=x.message;go.disabled=false;go.textContent='إرسال'}
 })
 box.append(h('h2',{},'اقترح فرصة'),h('label',{},'رابط الهاكاثون الرسمي',url),h('label',{},'ملاحظة (اختياري)',note),err,h('div',{class:'nj-row'},go,btn('إلغاء',()=>box.close(),'ghost')))
}
function hackCard(){
 hkLoad()
 const tips=(hk?.tips||[]).slice(0,3)
 return h('aside',{class:'nj-hack'},h('span',{class:'nj-hack-tag'},'قادم قريبًا'),h('h3',{},'هاكاثونات نَسْج'),h('p',{},'فرق، أفكار، وتحدٍّ واحد.'),
  h('div',{class:'nj-hack-acts'},btn(hk?.interested?'✓ بنبلغكم · إلغاء':'أبلغني عند الإطلاق',hkNotify,hk?.interested?'ghost':'',{'aria-pressed':String(!!hk?.interested)}),btn('اقترح فرصة',hkSuggest,'ghost')),
  !!tips.length&&h('ul',{class:'nj-hack-tips'},tips.map(t=>h('li',{},h('span',{dir:'ltr'},t.url.replace(/^https:\/\/(www\.)?/,'')),h('em',{},HSTATE[t.state]||t.state)))))
}
/* مصباح لكل نادٍ: يشتغل لما يظهر ويطفي لما يختفي */
const lampIO='IntersectionObserver'in window?new IntersectionObserver(es=>es.forEach(e=>e.target.classList.toggle('lit',e.isIntersecting)),{threshold:.35}):null
/* مدخل الشركات ظاهر من أول زيارة ما دام المنشئ لم يغلقه */
let firmsOpen=false
if(LIVE&&window.nasjCloud)fetch('/api/nasj/session').then(r=>r.json()).then(s=>{firmsOpen=!!s.companies;hackOn=s.hackathons!==false;if(firmsOpen||!hackOn)redraw()}).catch(()=>{})
function firmCard(){return h('section',{class:'nj-firm'},h('div',{},h('h3',{},'للشركات'),h('p',{},'سجّلوا ببريد الشركة، واطرحوا تحديات عملية للطلاب.')),
 btn('دخول مسؤول الشركة',()=>location.assign(me()?'/?view=overview&tab=company':'/?ops=work'),'wide'))}
function lamps(){
 document.querySelectorAll('.club-card,.arena:not(.nj-com-on) .ar-grid>*:has(img[src^="data:image/png"])').forEach((c,i)=>{if(c.querySelector('.nj-bulb'))return
  const name=c.querySelector('strong'),id=Object.keys(CLUBS).find(k=>c.textContent.includes(CLUBS[k]))||(c.textContent.includes('الثقافة')?'culture':'');if(id||name)c.style.setProperty('--lc',id?COLORS[id]:getComputedStyle(name).color)
  c.classList.add('nj-lamped','nj-tilt');c.style.setProperty('--d',(i%5)*180+'ms')
  c.prepend(h('span',{class:'nj-bulb','aria-hidden':'true'},h('i'),h('b')))
  lampIO?lampIO.observe(c):c.classList.add('lit')})
}
const rv=!still&&'IntersectionObserver'in window?new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('nj-in');rv.unobserve(e.target)}}),{threshold:.06}):null
function reveal(){if(!rv)return;document.querySelectorAll('.home-sections>*,.site-footer').forEach(n=>{if(n.dataset.rv)return;n.dataset.rv=1
 if(n.getBoundingClientRect().top>innerHeight*.9){n.classList.add('nj-rv');rv.observe(n)}})}
/* خلفية 3D: شاشة الدخول الحقيقية، وصفحتا «تقدّمي» و«أداء الفريق» */

/* شبكة نقاط تجري خلف شاشة الدخول */
function gateNet(on){
 let c=document.getElementById('nj-gnet');const gate=document.querySelector('.gate')
 if(c&&gate&&c.parentElement!==gate){c._stop&&c._stop();c.remove();c=null}
 if(!on||!gate){if(c){c.remove();c._stop&&c._stop()}return}
 if(c)return
 c=document.createElement('canvas');c.id='nj-gnet';c.setAttribute('aria-hidden','true')
 c.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;z-index:-1;pointer-events:none'
 gate.prepend(c)
 const x=c.getContext('2d');let W,H,P=[],raf=0,dead=false
 const fit=()=>{const d=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;c.width=W*d;c.height=H*d;x.setTransform(d,0,0,d,0,0)
  const n=Math.round(Math.min(95,Math.max(38,W*H/15000)));P=Array.from({length:n},(_,i)=>({x:Math.random()*W,y:Math.random()*H,vx:(Math.random()-.5)*1.5,vy:(Math.random()-.5)*1.5,r:1+Math.random()*1.6,h:i%11===0}))}
 fit();addEventListener('resize',fit)
 const still=matchMedia('(prefers-reduced-motion: reduce)').matches
 const D=Math.min(150,Math.max(100,W/9))
 const draw=()=>{x.clearRect(0,0,W,H)
  for(const p of P){if(!still){p.x+=p.vx;p.y+=p.vy;if(p.x<0||p.x>W)p.vx*=-1;if(p.y<0||p.y>H)p.vy*=-1}}
  for(let i=0;i<P.length;i++)for(let j=i+1;j<P.length;j++){const a=P[i],b=P[j],dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy);if(d<D){x.strokeStyle='rgba(238,221,171,'+(.34*(1-d/D)).toFixed(3)+')';x.lineWidth=1;x.beginPath();x.moveTo(a.x,a.y);x.lineTo(b.x,b.y);x.stroke()}}
  for(const p of P){x.fillStyle=p.h?'#c0384d':'rgba(243,231,196,.85)';x.beginPath();x.arc(p.x,p.y,p.r,0,6.283);x.fill()}
  if(!dead&&!still)raf=requestAnimationFrame(draw)}
 draw()
 c._stop=()=>{dead=true;cancelAnimationFrame(raf);removeEventListener('resize',fit)}
}
function backdrop(){
 const need=document.querySelector('.gate')?'gate':SIM&&document.querySelector('.sidebar')&&['lead','team-performance'].includes(view())?'team':''
 let c=document.querySelector('.nj-scene.back')
 if(c&&c.dataset.for!==need){c.remove();c=null}
 if(need&&!c){c=scene('back');c.dataset.for=need;document.body.prepend(c)}
 document.documentElement.classList.toggle('nj-backed',!!need)
 gateNet(need==='gate')
}
// تفاصيل النادي: نشيل «إنجازات منشورة» والاهتمامات، ونطوي «مهامي»
function clubDialog(){
 const body=document.querySelector('dialog[open] .nasj-club-info')?.parentElement;if(!body)return
 for(const x of body.querySelectorAll(':scope>h3')){
  const list=x.nextElementSibling;if(!list?.classList.contains('records')||x.dataset.nj)continue
  if(x.textContent.includes('منشورة')){x.dataset.nj='off';x.style.display=list.style.display='none'}
  else if(x.textContent.includes('مهامي')){x.dataset.nj='fold';x.style.display='none';list.style.display='none'
   const t=h('button',{type:'button',class:'nj-btn ghost nj-fold','aria-expanded':'false',onclick:()=>{const open=list.style.display==='none';list.style.display=open?'':'none';t.setAttribute('aria-expanded',String(open))}},'مهامي في النادي ('+list.children.length+')');x.after(t)}
 }
 for(const d of body.querySelectorAll(':scope>.detail-line'))if(d.firstChild?.textContent==='الاهتمامات')d.style.display='none'
}
// الأصوات شغالة افتراضيًا، والكتم محفوظ. على الجوال زرها داخل قائمة «⋯»
function sound(){
 const t=document.querySelector('header .sound-toggle');if(!t)return
 try{if(!localStorage.getItem('nasj2:sound-v2')){localStorage.setItem('nasj2:sound-v2','1');if(t.getAttribute('aria-pressed')==='false'){t.click();return}}}catch(_){}
 const panel=document.querySelector('header .site-menu>:not(summary)');if(!panel)return
 let b=panel.querySelector('.nj-sound');const text=t.getAttribute('aria-pressed')==='true'?'الأصوات: تعمل':'الأصوات: مكتومة'
 if(!b){b=h('button',{type:'button',class:'nj-sound',onclick:()=>document.querySelector('header .sound-toggle')?.click()},text);panel.append(b)}
 else if(b.textContent!==text)b.textContent=text
}
function sync(){
 greet();mergePrograms();lamps();reveal();backdrop();tools()
 clubDialog()
 sound()
 const main=document.querySelector('.main-content'),now=view()+role()
 route=now
 if(LIVE){const k=(document.querySelector('.sidebar')?'in':'out')+(document.querySelector('.gate')?'gate':'')+(document.querySelector('header details.hx')?'me':'');if(k!==liveAt){liveAt=k;load()}}
}
function interactions(){
 // عمق الهيدر: مشهد واحد يتحرك بقيمتين (--px,--py)، ويرجع بهدوء
 const head=()=>document.querySelector('header.site-header')
 const depth=(x,y)=>{const el=head();if(!el||still)return;el.style.setProperty('--px',x.toFixed(3));el.style.setProperty('--py',y.toFixed(3))}
 let held=false
 const at=e=>{if(phone.matches)return;const el=e.target.closest?.('header.site-header');if(!el){if(held){held=false;rest()}return}held=true;const r=el.getBoundingClientRect();depth((e.clientX-r.left)/r.width-.5,(e.clientY-r.top)/r.height-.5)}
 const phone=matchMedia('(max-width:760px),(hover:none)')
 // على الجوال ما فيه مؤشر: الضوء والطبقات تتحرك مع النزول، ومرة هادئة عند الفتح
 const rest=()=>{depth(0,0);head()?.toggleAttribute('data-deep',scrollY>8)}
 
 // وهج الهيدر لا يتبع المؤشر (قرار: بلا حركة مع الماوس في كل الموقع)
  document.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse'){held=false;rest()}},{passive:true})
 document.addEventListener('pointercancel',()=>{held=false;rest()},{passive:true})
 document.documentElement.addEventListener('pointerleave',()=>{held=false;rest()})
 addEventListener('scroll',()=>{if(!held)rest();else head()?.toggleAttribute('data-deep',scrollY>8)},{passive:true})
 document.addEventListener('click',e=>{
  if(SIM&&e.target.closest?.('header .join-btn')){e.preventDefault();e.stopPropagation();loginScreen();return}
  const b=e.target.closest?.('.sidebar [data-nav]')
  if(b&&SIM&&role()==='student'){
   if(b.dataset.nav==='week'){e.preventDefault();e.stopPropagation();calOn=true;if(view()!=='work')window.nasjGo?.('work');setTimeout(sync,60);scrollTo({top:0})}
   else if(calOn){calOn=false;setTimeout(sync,60)}
  }
  if(e.target.closest?.('.ar-tabs button:not([data-nj-com])')&&comOn){comOn=false;setTimeout(sync,30)}
  if(e.target.closest?.('.ar-tabs button:not([data-nj-hack])')&&hackOpen){hackOpen=false;setTimeout(sync,30)}
 },true)
 const tilt=document.addEventListener.bind(document)
 tilt('pointermove',e=>{if(still||e.pointerType==='touch')return
  const k=e.target.closest?.('.nj-tilt');if(k){const r=k.getBoundingClientRect();k.style.transform=`perspective(800px) rotateY(${((e.clientX-r.left)/r.width-.5)*7}deg) rotateX(${(.5-(e.clientY-r.top)/r.height)*7}deg)`;k.onpointerleave=()=>k.style.transform=''}
  const n=e.target.closest?.('.net-hero');if(n){n.style.setProperty('--nx',((e.clientX/innerWidth-.5)*22).toFixed(1)+'deg');n.style.setProperty('--ny',((.5-e.clientY/innerHeight)*12).toFixed(1)+'deg')}
 },{passive:true})
}
/* قائمة العرض ملتصقة بمربعها */
function roleMenu(){
 let menu,host
 const close=()=>{menu?.remove();menu=null;host?.classList.remove('nj-open')}
 document.addEventListener('click',e=>{
  if(menu&&menu.contains(e.target))return
  const l=e.target.closest?.('.site-header .role-picker');if(!l){close();return}
  e.preventDefault();if(menu){close();return}
  const s=l.querySelector('select');if(!s||s.disabled)return
  host=l;l.classList.add('nj-open');const r=l.getBoundingClientRect()
  menu=h('div',{class:'nj-menu',role:'listbox','aria-label':'طريقة العرض',style:`top:${r.bottom-1}px;left:${r.left}px;width:${r.width}px`},
   [...s.options].filter(o=>o.value!=='company'||companies()).map(o=>h('button',{type:'button',role:'option','aria-selected':String(o.value===s.value),onclick:()=>{close();if(o.value!==role()){visit='';window.nasjAs?.(o.value,o.value==='company'?'home':undefined)}setTimeout(sync,200)}},o.text)))
  document.body.append(menu);menu.querySelector('[aria-selected=true]')?.focus()
 },true)
 addEventListener('keydown',e=>{if(e.key==='Escape')close();if((e.key==='Enter'||e.key===' ')&&e.target.matches?.('.role-picker select')){e.preventDefault();e.target.closest('label').click()}})
 addEventListener('scroll',close,{passive:true});addEventListener('resize',close)
}
function start(){
 interactions();roleMenu()
 new MutationObserver(()=>{if(queued)return;queued=true;setTimeout(()=>{queued=false;sync()},60)}).observe(document.querySelector('#root')||document.body,{childList:true,subtree:true})
 sync();load()
}
document.readyState==='loading'?addEventListener('DOMContentLoaded',start):start()
})()

;(()=>{
let queued=false
const cut=()=>{queued=false
 const line=document.querySelector('canvas.weave-trail');if(!line)return
 const head=document.querySelector('.site-header')?.getBoundingClientRect().bottom||0,start=document.querySelector('.solve-showcase')?.getBoundingClientRect().top??0
 document.documentElement.style.setProperty('--weave-cut',Math.max(0,Math.max(head,start)-line.getBoundingClientRect().top)+'px')}
const later=()=>{if(!queued){queued=true;requestAnimationFrame(cut)}}
addEventListener('scroll',later,{passive:true,capture:true});addEventListener('resize',later)
const start=()=>{new MutationObserver(later).observe(document.body,{childList:true,subtree:true});later()}
document.readyState==='loading'?addEventListener('DOMContentLoaded',start):start()
})()

/* ═════════ مسؤول الشركة (محاكي) ═════════ */
;(()=>{
const ROLES={reviewer:'مقيّم',manager:'مدير تحديات',approver:'معتمد نهائي',viewer:'مطّلع'},invites=[]
let data=null,msg=['',''],ask=null,draft={email:'',role:'reviewer'}
const el=(t,a={},...c)=>{const n=document.createElement(t);for(const[k,v]of Object.entries(a))if(k.startsWith('on'))n[k]=v;else if(v!==false&&v!=null)n.setAttribute(k,v===true?'':v);n.append(...c.filter(x=>x!=null&&x!==false));return n}
const ar=n=>Number(n).toLocaleString('ar-SA')
function draw(root){
 const{records,team,enter}=data
 const ch=records.filter(r=>r.kind==='challenge'&&team.some(m=>m.id===r.data.by)),ids=new Set(ch.map(c=>c.id))
 const apps=records.filter(r=>r.kind==='application'&&ids.has(r.data.challenge)&&r.state!=='draft'&&r.state!=='joined')
 const waiting=list=>apps.filter(a=>['submitted','evaluated'].includes(a.state)&&list.some(c=>c.id===a.data.challenge)).length
 const go=()=>draw(root)
 const stat=(n,l)=>el('div',{class:'nj-mgr-stat'},el('b',{},ar(n)),el('span',{},l))
 const invite=e=>{e.preventDefault();const mail=draft.email.trim().toLowerCase()
  if(!/^[^\s@]+@athar\.example$/.test(mail))msg=['err','استخدموا بريدًا على نطاق الشركة: athar.example']
  else if(team.some(m=>m.email===mail)||invites.some(i=>i.email===mail))msg=['err','هذا البريد عضو أو مدعوّ من قبل.']
  else{invites.push({email:mail,role:draft.role});msg=['ok','سُجّلت الدعوة (تجريبية، لا يُرسل بريد).'];draft.email=''}
  go()}
 root.replaceChildren(
  el('header',{class:'nj-mgr-head'},el('div',{},el('h1',{},'مسؤول الشركة'),el('p',{},'شركة أثر · بيانات توضيحية')),el('button',{type:'button',class:'nj-mgr-btn ghost',onclick:()=>enter('')},'تبديل الحساب')),
  el('div',{class:'nj-mgr-stats'},stat(ch.filter(c=>c.state==='published').length,'تحديات منشورة'),stat(apps.length,'تسليمات'),stat(waiting(ch),'بانتظار التقييم'),stat(apps.filter(a=>a.state==='released').length,'نتائج منشورة')),
  el('div',{class:'nj-mgr-grid'},
   el('section',{},el('h2',{},'فريق التقييم'),
    ...team.map(m=>{const mine=ch.filter(c=>c.data.by===m.id);return el('div',{class:'nj-mgr-row'},el('div',{},el('b',{},m.name),el('small',{},m.title+' · '+ar(waiting(mine))+' بانتظار التقييم')),el('button',{type:'button',class:'nj-mgr-btn ghost',onclick:()=>enter(m.id),'aria-label':'فتح مساحة '+m.name},'مساحته'))}),
    ...invites.map((v,i)=>el('div',{class:'nj-mgr-row'},el('div',{},el('b',{dir:'ltr'},v.email),el('small',{},ROLES[v.role]+' · بانتظار القبول')),
     ask===i?el('span',{class:'nj-mgr-ask'},el('button',{type:'button',class:'nj-mgr-btn',onclick:()=>{invites.splice(i,1);ask=null;msg=['ok','أُلغيت الدعوة.'];go()}},'تأكيد الإلغاء'),el('button',{type:'button',class:'nj-mgr-btn ghost',onclick:()=>{ask=null;go()}},'تراجع'))
     :el('button',{type:'button',class:'nj-mgr-btn ghost',onclick:()=>{ask=i;go()}},'إلغاء الدعوة')))),
   el('section',{},el('h2',{},'دعوة موظف'),
    el('form',{class:'nj-mgr-form',novalidate:true,onsubmit:invite},
     el('label',{},'البريد',el('input',{type:'email',dir:'ltr',placeholder:'name@athar.example',value:draft.email,oninput:e=>draft.email=e.target.value})),
     el('label',{},'الدور',el('select',{onchange:e=>draft.role=e.target.value},...Object.entries(ROLES).map(([v,l])=>el('option',{value:v,selected:v===draft.role},l)))),
     el('button',{type:'submit',class:'nj-mgr-btn'},'إرسال الدعوة'),
     msg[1]?el('p',{class:'nj-mgr-msg '+msg[0],role:'status'},msg[1]):null))),
  el('section',{},el('h2',{},'تحديات الشركة'),
   ...ch.map(c=>{const n=apps.filter(a=>a.data.challenge===c.id).length,w=waiting([c]),who=team.find(m=>m.id===c.data.by);return el('div',{class:'nj-mgr-row'},el('div',{},el('b',{},c.data.title),el('small',{},who.name+' · '+(c.state==='published'?'منشور':'غير منشور'))),el('span',{class:'nj-mgr-num'},ar(n)+' تسليم'+(w?' · '+ar(w)+' ينتظر':'')))})))
}
window.nasjManager=(root,d)=>{if(data&&data.records===d.records&&root.childElementCount){data=d;return}data=d;draw(root)}
/* رابط العرض على الشركات: …#company */
if(window.nasjSim&&location.hash==='#company'){window.nasjNoNews=true;let n=0;const t=setInterval(()=>{if(window.nasjMgr){clearInterval(t);window.nasjMgr();scrollTo(0,0)}else if(++n>100)clearInterval(t)},100)}
})();
