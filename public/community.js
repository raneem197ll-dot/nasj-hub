// الأنشطة والمجتمع: نفس مكوّنات الموقع الأصلي (Ua, Zi, lt, ta, Ii) وبيانات الخادم فقط.
const NasjPageTabs=['activities','activity','checkin','notifications','club','support','inbox','interests','company','companies','challenges','challenge']
const NasjMine={pending:'بانتظار القبول',accepted:'مقبول',waitlist:'في قائمة الانتظار',rejected:'لم يُقبل',cancelled:'ألغيته'}
const nasjGet=u=>fetch(u,{cache:'no-store'}).then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.detail||'تعذّر التحميل.');return d})
const nasjGo=q=>location.assign('?view=overview'+(q?'&'+q:''))
const nasjDay=x=>x?Ti(x):''
function useNasj(url){
 const [s,set]=(0,Hn.useState)({data:null,error:''})
 const load=()=>nasjGet(url).then(data=>set({data,error:''})).catch(e=>set(v=>({...v,error:e.message})))
 ;(0,Hn.useEffect)(()=>{load()},[url])
 return {...s,load}
}
// كل إرسال: حالة تحميل، ورسالة نجاح أو خطأ.
function useSend(after){
 const [busy,setBusy]=(0,Hn.useState)(false),[note,setNote]=(0,Hn.useState)(null)
 const send=(url,body,done)=>{setBusy(true);setNote(null);return nasjPost(url,body).then(r=>{setNote(done?{ok:true,text:typeof done==='function'?done(r):done}:null);after&&after(r);return r}).catch(e=>{setNote({ok:false,text:e.message});return null}).finally(()=>setBusy(false))}
 const msg=note?NasjH('p',{role:note.ok?'status':'alert',className:'well p-3 text-sm '+(note.ok?'text-good':'text-warn')},note.text):null
 return {busy,send,msg}
}
const nasjField=(label,name,extra={})=>NasjH('label',{className:'grid gap-1 text-sm'},NasjH('span',{className:'text-ink2'},label),NasjH(extra.rows?'textarea':'input',{name,className:'well p-2 w-full',...extra}))
const nasjSelect=(label,name,options,extra={})=>NasjH('label',{className:'grid gap-1 text-sm'},NasjH('span',{className:'text-ink2'},label),NasjH('select',{name,className:'well p-2 w-full',...extra},options.map(([v,n])=>NasjH('option',{key:v,value:v},n))))
const nasjCheck=(label,name,extra={})=>NasjH('label',{className:'flex items-center gap-2 text-sm'},NasjH('input',{type:'checkbox',name,...extra}),NasjH('span',null,label))
const nasjBtn=(label,onClick,extra={})=>NasjH('button',{type:'button',onClick,...extra,className:'btn '+(extra.primary?'btn-primary':''),primary:undefined},label)
const nasjRow=(key,title,small,...actions)=>NasjH('div',{key,className:'well p-3 flex flex-wrap items-center gap-3',style:{overflowWrap:'anywhere'}},NasjH('span',{className:'flex-1 min-w-0'},NasjH('span',{className:'block text-sm font-semibold'},title),small?NasjH('span',{className:'block text-xs text-muted mt-0.5'},small):null),...actions)
const nasjList=(items,empty)=>items.length?NasjH('div',{className:'grid gap-2'},items):NasjH(ta,null,empty)
const nasjHead=(title,sub,actions)=>NasjH(Zi,{eyebrow:'نظرة عامة ← '+title,title,sub,actions:NasjH('div',{className:'flex flex-wrap gap-2'},actions,nasjBtn('العودة للوحة',()=>nasjGo('')))})
const nasjWait=q=>NasjH(Ua,null,NasjH(ta,null,q.error?NasjH('span',null,q.error+' ',nasjBtn('إعادة المحاولة',q.load)):'جارٍ التحميل…'))

// ── مشاركة إنجاز موثّق: نص قابل للتعديل، ولا يُنشر شيء إلا بيدك ──
function NasjShare({kind,itemRef,title,club,day,skill}){
 if(window.nasjCloud)return null  // مشاركة الروابط لم تُنقل بعد
 const texts={
  ar:{task:'أنجزت «'+title+'» ضمن '+club+'، واعتُمد العمل رسميًا.'+(skill?' طوّرت فيه مهارة '+skill+'.':''),
   activity:'سعدت بحضوري «'+title+'» مع '+club+(day?' بتاريخ '+day:'')+'، وأتطلع لتبادل ما تعلمته.',
   certificate:'حصلت على «'+title+'» من '+club+'.',
   role:'يسعدني تولي تكليف «'+title+'» في '+club+'، وأتطلع لأثر يُلمس.'},
  en:{task:'I completed “'+title+'” with '+club+', and the work was officially approved.',activity:'Glad to have attended “'+title+'” with '+club+'.',certificate:'I received “'+title+'” from '+club+'.',role:'Happy to take on the role “'+title+'” at '+club+'.'}}
 const base=lang=>texts[lang][kind]+(lang==='ar'?'\n\n#نسج #جامعة_طيبة':'\n\n#Nasj')
 const [open,setOpen]=(0,Hn.useState)(false),[text,setText]=(0,Hn.useState)(()=>base('ar')),[url,setUrl]=(0,Hn.useState)(''),[linked,setLinked]=(0,Hn.useState)(false)
 const {busy,send,msg}=useSend()
 const [copied,setCopied]=(0,Hn.useState)('')
 if(!open)return nasjBtn('مشاركة',()=>setOpen(true),{'aria-label':'مشاركة '+title})
 const full=url?text+'\n'+url:text
 const copy=note=>{try{navigator.clipboard.writeText(full).then(()=>setCopied(note)).catch(()=>setCopied('تعذّر النسخ. حدّد النص وانسخه.'))}catch{setCopied('تعذّر النسخ. حدّد النص وانسخه.')}}
 const link=(label,href,onClick)=>NasjH('a',{className:'btn',href,target:'_blank',rel:'noopener noreferrer',onClick},label)
 return NasjH('div',{className:'grid gap-2',style:{flexBasis:'100%'}},
  NasjH('label',{className:'grid gap-1 text-sm'},NasjH('span',{className:'text-ink2'},'عدّل النص قبل نشره من حسابك'),NasjH('textarea',{className:'well p-3 w-full',rows:5,value:text,dir:'auto',onChange:e=>setText(e.target.value)})),
  NasjH('div',{className:'flex flex-wrap items-center gap-3'},nasjBtn('عربي',()=>setText(base('ar'))),nasjBtn('English',()=>setText(base('en'))),NasjH('span',{className:'text-xs text-muted'},full.length+' حرفًا'+(full.length>280?' · أطول من حد X المجاني':''))),
  nasjCheck('أضف رابط تحقق عام (يعرض اسمك وهذا الإنجاز فقط)','verify',{checked:linked,disabled:busy,onChange:e=>{const on=e.target.checked;setLinked(on);send('/api/nasj/share',{action:on?'create':'revoke',kind,ref:itemRef},on?'':'أُلغي رابط التحقق.').then(r=>{if(r)setUrl(on?r.url:'');else setLinked(!on)})}}),
  msg,
  NasjH('div',{className:'flex flex-wrap gap-2'},
   link('LinkedIn','https://www.linkedin.com/feed/?shareActive=true&text='+encodeURIComponent(full),()=>copy('نُسخ النص. إن لم يظهر في LinkedIn فالصقه.')),
   link('X','https://x.com/intent/post?text='+encodeURIComponent(full)),
   nasjBtn('نسخ النص',()=>copy('نُسخ النص.')),nasjBtn('إغلاق',()=>setOpen(false))),
  copied?NasjH('p',{role:'status',className:'text-xs text-muted'},copied):null)
}

function NasjInterests(){
 const q=useNasj('/api/nasj/activities'),{busy,send,msg}=useSend()
 const [pick,setPick]=(0,Hn.useState)(null)
 if(!q.data)return nasjWait(q)
 const d=q.data,v=pick||d.interests
 const toggle=(k,x)=>setPick({...v,[k]:v[k].includes(x)?v[k].filter(y=>y!==x):[...v[k],x]})
 const chips=(k,list)=>NasjH('div',{className:'flex flex-wrap gap-2'},list.map(([id,name])=>nasjBtn((v[k].includes(id)?'✓ ':'')+name,()=>toggle(k,id),{key:id,primary:v[k].includes(id),'aria-pressed':v[k].includes(id)})))
 return NasjH(Ua,null,nasjHead('اهتماماتي','نذكّرك بما يطابقها، إضافة لتذكيرات أنديتك الأساسية.'),
  NasjH('div',{className:'grid gap-3'},
   NasjH(lt,{title:'نوع النشاط'},chips('types',Object.entries(d.types))),
   NasjH(lt,{title:'المجالات'},chips('topics',d.topics.map(t=>[t,t]))),
   nasjCheck('ذكّرني بالأنشطة المطابقة لاهتماماتي','reminders',{checked:v.reminders,onChange:e=>setPick({...v,reminders:e.target.checked})}),
   msg,NasjH('div',null,nasjBtn(busy?'جارٍ الحفظ…':'حفظ',()=>send('/api/nasj/activities',{action:'interests',types:v.types,topics:v.topics,reminders:v.reminders},'حُفظت اهتماماتك.'),{primary:true,disabled:busy}))))
}

function NasjActivityForm({data,old,onDone,onCancel}){
 const clubs=data.publish
 const [c,setC]=(0,Hn.useState)(old?.c||clubs[0]?.c),[preset,setPreset]=(0,Hn.useState)(null)
 const {busy,send,msg}=useSend(r=>onDone(r.id))
 const club=clubs.find(x=>x.c===c)
 const submit=e=>{e.preventDefault();const f=new FormData(e.target),body=Object.fromEntries(f);body.topics=f.getAll('topics');body.qr=f.has('qr');body.action=old?'update':'create';if(old)body.id=old.id;send('/api/nasj/activities',body)}
 const v=old||preset||{}
 return NasjH(lt,{title:old?'تعديل النشاط':'نشر نشاط'},NasjH('form',{key:preset?.program||'new',className:'grid gap-3',onSubmit:submit},
  old?null:nasjSelect('النادي','club',clubs.map(x=>[x.c,x.club]),{value:c,onChange:e=>{setC(e.target.value);setPreset(null)}}),
  old||!club?null:nasjSelect('الجهة','scope',club.scopes.map(s=>[s.id,s.name]),{key:c}),
  old||!club?.programs.length?null:nasjSelect('من فعالية في برنامج (اختياري)','program',[['','—'],...club.programs.map(p=>[p.id,p.program+' · '+p.title])],{defaultValue:preset?.program||'',onChange:e=>{const p=club.programs.find(x=>x.id===e.target.value);setPreset(p?{program:p.id,title:p.title,day:p.day}:null)}}),
  NasjH('div',{className:'grid lg:grid-cols-2 gap-3'},
   nasjSelect('النوع','type',Object.entries(data.types),{defaultValue:v.type||'meetup'}),
   nasjField('العنوان','title',{required:true,maxLength:100,defaultValue:v.title||''}),
   nasjField('التاريخ','day',{type:'date',required:true,min:old?undefined:data.today,defaultValue:v.day||''}),
   nasjField('آخر موعد للتسجيل (اختياري)','deadline',{type:'date',defaultValue:v.deadline||''}),
   nasjField('البداية','start',{type:'time',defaultValue:v.start||''}),
   nasjField('النهاية','finish',{type:'time',defaultValue:v.finish||''}),
   nasjField('المكان أو رابط الحضور','place',{maxLength:150,defaultValue:v.place||''}),
   nasjField('عدد المقاعد (0 = بلا حد)','capacity',{type:'number',min:0,defaultValue:v.capacity||0}),
   nasjSelect('القبول','approval',[['auto','تلقائي'],['manual','بعد مراجعتي']],{defaultValue:v.approval||'auto'}),
   nasjSelect('لمن؟','audience',[['public','كل الطلاب'],['members','أعضاء النادي']],{defaultValue:v.audience||'public'})),
  nasjField('التفاصيل','details',{rows:3,maxLength:3000,defaultValue:v.details||''}),
  nasjField('سؤال في نموذج التسجيل (اختياري)','question',{maxLength:200,defaultValue:v.question||''}),
  window.nasjCloud?nasjField('المتحدثون (اختياري، بين كل اسم فاصلة)','speakers',{maxLength:300,defaultValue:v.speakers||''}):null,
  NasjH('fieldset',{className:'flex flex-wrap gap-3'},NasjH('legend',{className:'text-sm text-ink2 mb-1'},'المجالات (للتذكير حسب الاهتمام)'),data.topics.map(t=>NasjH('label',{key:t,className:'flex items-center gap-1 text-sm'},NasjH('input',{type:'checkbox',name:'topics',value:t,defaultChecked:(v.topics||[]).includes(t)}),t))),
  nasjCheck('تذكرة دخول برمز QR','qr',{defaultChecked:!!v.qr}),
  msg,NasjH('div',{className:'flex gap-2'},NasjH('button',{className:'btn btn-primary',disabled:busy},busy?'جارٍ الحفظ…':old?'حفظ التعديل':'نشر'),nasjBtn('إلغاء',onCancel))))
}

function NasjActivities(){
 const q=useNasj('/api/nasj/activities')
 const [type,setType]=(0,Hn.useState)(''),[only,setOnly]=(0,Hn.useState)('all'),[form,setForm]=(0,Hn.useState)(false)
 if(!q.data)return nasjWait(q)
 const d=q.data
 const items=d.items.filter(a=>a.day>=d.today&&(!type||a.type===type)&&(only==='all'||(only==='match'&&a.match)||(only==='mine'&&a.mine&&['pending','accepted','waitlist'].includes(a.mine.state))||(only==='manage'&&(a.canEdit||a.canReview))))
 const card=a=>NasjH(lt,{key:a.id,title:a.title,right:a.typeName},
  NasjH('p',{className:'text-sm text-ink2'},[a.club,nasjDay(a.day),a.start,a.place].filter(Boolean).join(' · ')),
  NasjH('p',{className:'text-xs text-muted mt-2'},[a.state!=='open'?'ملغي':a.mine?NasjMine[a.mine.state]:a.closed?'انتهى التسجيل':a.left===0?'المقاعد مكتملة':a.left?'بقي '+a.left+' مقعدًا':'التسجيل مفتوح',a.match?'ضمن اهتمامك':'',a.pending?a.pending+' بانتظار قبولك':''].filter(Boolean).join(' · ')),
  NasjH('div',{className:'mt-3'},nasjBtn(a.mine||a.canReview?'التفاصيل':'التفاصيل والتسجيل',()=>nasjGo('tab=activity&id='+a.id),{primary:!a.mine&&!a.closed})))
 return NasjH(Ua,null,nasjHead('الأنشطة','لقاءات وورش وهاكاثونات ومؤتمرات من كل الأندية.',[
   nasjBtn('التقويم',()=>nasjGo('tab=calendar'),{key:'cal'}),nasjBtn('اهتماماتي',()=>nasjGo('tab=interests'),{key:'int'}),d.publish.length?nasjBtn('نشر نشاط',()=>setForm(true),{key:'new',primary:true}):null]),
  d.interests.chosen?null:NasjH('div',{className:'well p-3 mb-3 flex flex-wrap items-center gap-3'},NasjH('span',{className:'flex-1 text-sm'},'اختر اهتماماتك لنذكّرك بما يهمك فقط.'),nasjBtn('اختيار الاهتمامات',()=>nasjGo('tab=interests'),{primary:true})),
  form?NasjH('div',{className:'mb-3'},NasjH(NasjActivityForm,{data:d,onCancel:()=>setForm(false),onDone:id=>nasjGo('tab=activity&id='+id)})):null,
  NasjH('div',{className:'flex flex-wrap gap-2 mb-3'},
   nasjSelect('النوع','type',[['','كل الأنواع'],...Object.entries(d.types)],{value:type,onChange:e=>setType(e.target.value)}),
   nasjSelect('العرض','only',[['all','القادمة'],['match','ضمن اهتماماتي'],['mine','تسجيلاتي'],...(d.publish.length?[['manage','ما أديره']]:[])],{value:only,onChange:e=>setOnly(e.target.value)})),
  items.length?NasjH('div',{className:'grid md:grid-cols-2 lg:grid-cols-3 gap-3'},items.map(card)):NasjH(ta,null,'لا أنشطة قادمة في هذا العرض.'))
}

function NasjActivity(){
 const id=new URLSearchParams(location.search).get('id')
 const q=useNasj('/api/nasj/activities/'+encodeURIComponent(id)),all=useNasj('/api/nasj/activities')
 const {busy,send,msg}=useSend(()=>q.load())
 const [edit,setEdit]=(0,Hn.useState)(false),[chosen,setChosen]=(0,Hn.useState)([]),[sure,setSure]=(0,Hn.useState)('')
 if(!q.data)return nasjWait(q)
 const a=q.data,m=a.mine,live=m&&['pending','accepted','waitlist'].includes(m.state)
 const post=(body,done)=>send('/api/nasj/activities',{id:a.id,...body},done)
 const twice=(key,label,run)=>nasjBtn(sure===key?'اضغط للتأكيد':label,()=>sure===key?(setSure(''),run()):setSure(key),{disabled:busy})
 const info=[['النادي',a.club],['التاريخ',nasjDay(a.day)],['الوقت',[a.start,a.finish].filter(Boolean).join(' – ')],['المكان',a.place],['المقاعد',a.capacity?a.taken+' من '+a.capacity:'بلا حد'],['آخر تسجيل',nasjDay(a.deadline)]].filter(x=>x[1])
 const share=()=>{try{navigator.clipboard.writeText(location.href);setSure('copied')}catch{setSure('copyfail')}}
 const regs=a.registrants||[]
 return NasjH(Ua,null,NasjH(Zi,{eyebrow:'الأنشطة ← '+a.typeName,title:a.title,sub:a.state!=='open'?'هذا النشاط ملغي.':a.club,actions:NasjH('div',{className:'flex flex-wrap gap-2'},nasjBtn('كل الأنشطة',()=>nasjGo('tab=activities')),nasjBtn(sure==='copied'?'نُسخ رابط التسجيل':sure==='copyfail'?'انسخ الرابط من شريط العنوان':'نسخ رابط التسجيل',share))}),
  msg,
  NasjH('div',{className:'grid lg:grid-cols-2 gap-3'},
   NasjH(lt,{title:'التفاصيل'},NasjH('dl',{className:'grid gap-2 text-sm'},info.map(([k,v])=>NasjH('div',{key:k,className:'flex justify-between gap-3'},NasjH('dt',{className:'text-ink2'},k),NasjH('dd',{className:'font-semibold'},v)))),a.details?NasjH('p',{className:'text-sm mt-3',style:{whiteSpace:'pre-wrap'}},a.details):null,a.topics.length?NasjH('p',{className:'text-xs text-muted mt-3'},a.topics.join(' · ')):null),
   NasjH(lt,{title:'تسجيلي'},
    live?NasjH('div',{className:'grid gap-3'},NasjH('p',{className:'text-sm font-semibold',role:'status'},NasjMine[m.state]+(m.attended?' · حضرت ✓':'')),
      m.state==='accepted'&&a.qr&&!m.attended&&a.state==='open'?NasjH('div',{className:'grid gap-2',style:{justifyItems:'center'}},NasjH('img',{src:'/api/nasj/ticket/'+m.id,alt:'رمز QR لتذكرة الدخول',width:200,height:200,style:{background:'#fff',borderRadius:12}}),NasjH('span',{className:'text-xs text-muted'},'اعرض الرمز عند الدخول. لا تشاركه.')):null,
      m.attended?NasjH(NasjShare,{kind:'activity',itemRef:m.id,title:a.title,club:a.club,day:a.day}):a.state==='open'?NasjH('div',null,twice('out','إلغاء تسجيلي',()=>post({action:'withdraw'},'أُلغي تسجيلك.'))):null):
    a.closed?NasjH(ta,null,m?NasjMine[m.state]:'التسجيل مغلق.'):
    m?.state==='rejected'?NasjH(ta,null,'لم يُقبل تسجيلك هذه المرة.'):
    NasjH('form',{className:'grid gap-3',onSubmit:e=>{e.preventDefault();post({action:'register',answer:new FormData(e.target).get('answer')||''},r=>r.state==='accepted'?'تأكّد تسجيلك.':r.state==='waitlist'?'أُضفت لقائمة الانتظار.':'أُرسل طلبك للمنظمين.')}},
      a.question?nasjField(a.question,'answer',{required:true,maxLength:500}):null,
      NasjH('p',{className:'text-xs text-muted'},'يرى المنظمون اسمك وبريدك.'),
      NasjH('button',{className:'btn btn-primary',disabled:busy},busy?'جارٍ التسجيل…':a.left===0&&a.approval==='auto'?'الانضمام لقائمة الانتظار':'تسجيل')))),
  a.canReview?NasjH('div',{className:'mt-3'},NasjH(lt,{title:'المسجلون',right:regs.length+''},
    regs.some(r=>r.state!=='accepted')?NasjH('div',{className:'flex flex-wrap gap-2 mb-2'},nasjBtn('تحديد المنتظرين',()=>setChosen(regs.filter(r=>r.state==='pending'||r.state==='waitlist').map(r=>r.id))),nasjBtn('قبول المحدد'+(chosen.length?' ('+chosen.length+')':''),()=>post({action:'accept',registrations:chosen},r=>'قُبل '+r.done+' ووصلهم التأكيد.').then(r=>r&&setChosen([])),{primary:true,disabled:busy||!chosen.length}),twice('no','اعتذار للمحدد',()=>chosen.length&&post({action:'reject',registrations:chosen},'أُرسل الاعتذار.').then(r=>r&&setChosen([])))):null,
    nasjList(regs.map(r=>NasjH('div',{key:r.id,className:'well p-3 flex flex-wrap items-center gap-3'},
      r.attended?null:NasjH('input',{type:'checkbox','aria-label':'تحديد '+r.name,checked:chosen.includes(r.id),onChange:e=>setChosen(e.target.checked?[...chosen,r.id]:chosen.filter(x=>x!==r.id))}),
      NasjH('span',{className:'flex-1 min-w-0',style:{overflowWrap:'anywhere'}},NasjH('span',{className:'block text-sm font-semibold'},r.name),NasjH('span',{className:'block text-xs text-muted'},[r.email,NasjMine[r.state],r.answer].filter(Boolean).join(' · '))),
      r.attended?NasjH('span',{className:'text-sm text-good'},'حضر ✓'):r.state==='accepted'&&a.day<=all.data?.today?nasjBtn('تسجيل الحضور',()=>post({action:'checkin',registration:r.id},x=>'سُجّل حضور '+x.name),{disabled:busy}):null)),'لم يسجّل أحد بعد. انسخ رابط التسجيل وشاركه.'),
    NasjH('div',{className:'mt-3'},NasjH('a',{className:'btn',href:'/api/nasj/activities/'+a.id+'/names.csv',download:true},'تنزيل أسماء المقبولين')))):null,
  a.canEdit&&a.state==='open'?NasjH('div',{className:'mt-3'},edit&&all.data?NasjH(NasjActivityForm,{data:all.data,old:a,onCancel:()=>setEdit(false),onDone:()=>{setEdit(false);q.load()}}):NasjH('div',{className:'flex gap-2'},nasjBtn('تعديل النشاط',()=>setEdit(true)),twice('cancel','إلغاء النشاط',()=>post({action:'cancel'},'أُلغي النشاط وأُبلغ المسجلون.')))):null)
}

function NasjCheckin(){
 const code=new URLSearchParams(location.search).get('code')||'',{busy,send,msg}=useSend()
 return NasjH(Ua,null,nasjHead('تسجيل الحضور','للمنظمين: امسح تذكرة الطالب ثم أكّد.'),NasjH(lt,{title:'تأكيد الحضور'},msg,
  NasjH('form',{className:'grid gap-3 mt-3',onSubmit:e=>{e.preventDefault();send('/api/nasj/activities',{action:'checkin',code:new FormData(e.target).get('code')},r=>(r.repeated?'سبق تسجيل حضور ':'سُجّل حضور ')+r.name+' · '+r.title)}},
   nasjField('رمز التذكرة','code',{required:true,defaultValue:code,dir:'ltr'}),NasjH('button',{className:'btn btn-primary',disabled:busy},busy?'جارٍ التحقق…':'تسجيل الحضور'))))
}

function NasjNotifications(){
 const q=useNasj('/api/nasj/notifications'),{send}=useSend(()=>q.load())
 if(!q.data)return nasjWait(q)
 const items=q.data.items,open=n=>nasjPost('/api/nasj/notifications',{id:n.id}).finally(()=>n.link?location.assign(n.link):q.load())
 return NasjH(Ua,null,nasjHead('الإشعارات','داخل الموقع. لا نرسل بريدًا بعد.',[items.some(n=>!n.read)?nasjBtn('تعليم الكل كمقروء',()=>send('/api/nasj/notifications',{}),{key:'all'}):null,nasjBtn('اهتماماتي',()=>nasjGo('tab=interests'),{key:'i'})]),
  nasjList(items.map(n=>nasjRow(n.id,(n.read?'':'● ')+n.title,n.body,nasjBtn('فتح',()=>open(n),{primary:!n.read,'aria-label':'فتح '+n.title}))),'لا إشعارات بعد.'))
}

// ملف النادي: رؤية ورسالة هادئة، إنجازات على خط زمني، وهيكل الإدارة مرسومًا
function NasjClubBody({c,done=[]}){
 const card=(title,body)=>NasjH('section',{key:title},NasjH('h4',null,title),NasjH('p',null,body))
 const line=[...done.map(a=>({key:a.id,title:a.title,date:nasjDay(a.day),more:''})),...[...c.activities].reverse().map(([t,d])=>({key:t,title:t,date:'',more:d}))]
 const item=x=>NasjH('li',{key:x.key},x.more?NasjH('details',null,NasjH('summary',null,x.title),NasjH('p',null,x.more)):NasjH('div',null,x.title,NasjH('small',null,x.date)))
 const node=([n,r],cls='')=>NasjH('div',{key:n,className:'ci-node '+cls},NasjH('b',null,n),NasjH('small',null,r))
 const [head,...rest]=c.team,branch=rest.filter(([,r])=>r.includes('فرع')),deputies=rest.filter(([,r])=>!r.includes('فرع'))
 const row=list=>list.length?NasjH('div',{className:'ci-row'},list.map(m=>node(m))):null
 return NasjH('div',{className:'nasj-club-info'},
  NasjH('div',{className:'ci-vm'},card('الرؤية',c.vision),card('الرسالة',c.mission)),
  NasjH('h3',null,'إنجازات النادي'),
  NasjH('ol',{className:'ci-line'},line.slice(0,4).map(item)),
  line.length>4?NasjH('details',{className:'ci-more'},NasjH('summary',null,'عرض الكل ('+line.length+')'),NasjH('ol',{className:'ci-line'},line.slice(4).map(item))):null,
  NasjH('h3',null,'هيكل الإدارة'),
  NasjH('div',{className:'ci-org'},head?node(head,'top'):null,row(deputies),row(branch)))
}
function NasjClubInfo({id}){
 const [done,setDone]=(0,Hn.useState)([])
 ;(0,Hn.useEffect)(()=>{if(window.nasjCloud)fetch('/api/nasj/club/'+encodeURIComponent(id),{headers:{'X-Nasj':'1'}}).then(r=>r.ok?r.json():null).then(d=>d&&setDone(d.done||[])).catch(()=>{})},[id])
 return NasjH(NasjClubBody,{c:window.nasjClubs[id],done})
}

function NasjClub(){
 const id=new URLSearchParams(location.search).get('id')
 const q=useNasj('/api/nasj/club/'+encodeURIComponent(id)),{busy,send,msg}=useSend(()=>q.load())
 const [edit,setEdit]=(0,Hn.useState)(false)
 if(!q.data)return nasjWait(q)
 const c=q.data,p=c.profile,o=c.official,logo=o&&window.nasjClubLogo(o.name)
 const text=(title,v)=>v?NasjH(lt,{title},NasjH('p',{className:'text-sm',style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},v)):null
 return NasjH(Ua,null,NasjH(Zi,{eyebrow:'الأندية ← الملف التعريفي',title:c.name,sub:c.about||c.university,actions:NasjH('div',{className:'flex flex-wrap gap-2'},nasjBtn('دليل الأندية',()=>nasjGo('hub=clubs')),c.member?nasjBtn('دخول النادي',()=>window.goNasj('?ops='+c.c),{primary:true}):null,c.canEdit?nasjBtn(edit?'إغلاق التعديل':'تعديل الملف',()=>setEdit(!edit)):null)}),
  msg,
  logo?NasjH('div',{className:'card card-pad mb-3',style:{display:'grid',justifyItems:'center',background:'#fff'}},NasjH('img',{src:logo,alt:'شعار '+c.name,style:{width:180,height:180,objectFit:'contain'}})):null,
  o&&!edit?NasjH('div',{className:'card card-pad mb-3'},NasjH(NasjClubBody,{c:o,done:c.done||[]})):null,
  edit?NasjH(lt,{title:'تعديل الملف'},NasjH('form',{className:'grid gap-3',onSubmit:e=>{e.preventDefault();send('/api/nasj/club/'+c.c,Object.fromEntries(new FormData(e.target)),'حُفظ الملف.').then(r=>r&&setEdit(false))}},
   nasjField('الأهداف','goals',{rows:3,maxLength:2000,defaultValue:p.goals}),nasjField('الرؤية','vision',{rows:2,maxLength:600,defaultValue:p.vision}),nasjField('الهيكلة (تُضاف لأقسامك المسجلة)','structure',{rows:3,maxLength:1500,defaultValue:p.structure}),nasjField('آلية التسجيل','joining',{rows:2,maxLength:1000,defaultValue:p.joining}),
   nasjField('بريد التواصل (يظهر للمسجلين)','email',{type:'email',dir:'ltr',defaultValue:p.email}),nasjField('رقم رائد النادي (اختياري، يظهر للمسجلين)','phone',{type:'tel',dir:'ltr',defaultValue:p.phone}),
   NasjH('button',{className:'btn btn-primary',disabled:busy},busy?'جارٍ الحفظ…':'حفظ'))):
  NasjH('div',{className:'grid lg:grid-cols-2 gap-3'},text('الأهداف',p.goals),o?null:text('الرؤية',p.vision),
   c.units.length||p.structure?NasjH(lt,{title:'الهيكلة'},c.units.map(u=>NasjH('p',{key:u,className:'text-sm'},u)),p.structure?NasjH('p',{className:'text-sm mt-2',style:{whiteSpace:'pre-wrap'}},p.structure):null):null,
   NasjH(lt,{title:'التسجيل في النادي'},p.joining?NasjH('p',{className:'text-sm mb-3',style:{whiteSpace:'pre-wrap'}},p.joining):null,
    c.member?NasjH('p',{className:'text-sm text-good'},'أنت من أعضاء النادي.'):c.asked?NasjH('p',{className:'text-sm',role:'status'},'طلب انضمامك قيد المراجعة.'):c.open?nasjBtn('طلب انضمام',()=>send('/api/nasj/do',{action:'new',club:c.c,scope:c.c,kind:'application',title:'طلب انضمام'},'أُرسل طلبك.'),{primary:true,disabled:busy}):NasjH('p',{className:'text-sm text-muted'},'التسجيل مغلق حاليًا.')),
   NasjH(lt,{title:'للتواصل عند الضرورة'},o?null:NasjH('p',{className:'text-sm'},'رائد النادي: '+c.leader),p.email?NasjH('p',{className:'text-sm mt-2'},NasjH('a',{className:'btn',href:'mailto:'+p.email},p.email)):null,p.phone?NasjH('p',{className:'text-sm mt-2'},NasjH('a',{className:'btn',href:'tel:'+p.phone.replace(/\s/g,''),dir:'ltr'},p.phone)):null),
   NasjH(lt,{title:'أنشطة قادمة'},nasjList(c.upcoming.map(a=>nasjRow(a.id,a.title,a.typeName+' · '+nasjDay(a.day),nasjBtn('التفاصيل',()=>nasjGo('tab=activity&id='+a.id)))),'لا أنشطة معلنة.'))))
}

function NasjSupport(){
 const q=useNasj('/api/nasj/support'),{busy,send,msg}=useSend(()=>q.load())
 if(!q.data)return nasjWait(q)
 const d=q.data
 const submit=e=>{e.preventDefault();const form=e.target;send('/api/nasj/support',{action:'send',...Object.fromEntries(new FormData(form))},'وصلت رسالتك. ستصلك إشعارة بالرد.').then(r=>r&&form.reset())}
 return NasjH(Ua,null,nasjHead('الدعم','شكوى أو اقتراح أو مشكلة تقنية، مع تقييمك.'),NasjH('div',{className:'grid lg:grid-cols-2 gap-3'},
  NasjH(lt,{title:'رسالة جديدة'},NasjH('form',{className:'grid gap-3',onSubmit:submit},
   nasjSelect('النوع','kind',Object.entries(d.kinds)),nasjSelect('إلى','club',[['','إدارة نسج'],...d.clubs.map(c=>[c.id,c.name+' (يقرؤها قائد النادي)'])]),
   nasjField('رسالتك','message',{rows:5,required:true,maxLength:2000}),nasjSelect('تقييمك للتجربة','rating',[['0','بلا تقييم'],['5','ممتازة'],['4','جيدة'],['3','متوسطة'],['2','ضعيفة'],['1','سيئة']]),
   NasjH('p',{className:'text-xs text-muted'},'للشكوى من قيادة نادٍ اختر «إدارة نسج».'),msg,NasjH('button',{className:'btn btn-primary',disabled:busy},busy?'جارٍ الإرسال…':'إرسال'))),
  NasjH(lt,{title:'رسائلي'},nasjList(d.mine.map(t=>nasjRow(t.id,d.kinds[t.kind]+' · '+d.states[t.state],t.message+(t.reply?' — الرد: '+t.reply:''))),'لم ترسل شيئًا بعد.'))))
}

function NasjInbox(){
 const [month,setMonth]=(0,Hn.useState)(new URLSearchParams(location.search).get('month')||'')
 const q=useNasj('/api/nasj/inbox'+(month?'?month='+month:'')),{busy,send,msg}=useSend(()=>q.load())
 if(!q.data)return nasjWait(q)
 const d=q.data
 if(!d.manages)return NasjH(Ua,null,nasjHead('المتابعة',''),NasjH(ta,null,'هذه الصفحة لقادة الأندية وإدارة المنصة.'))
 const s=d.stats
 const csv=()=>{const safe=v=>{v=String(v??'');return '"'+(/^[=+\-@]/.test(v)?"'"+v:v).replace(/"/g,'""')+'"'};const out=[['النادي','الأنشطة','المسجلون','المقبولون','الحضور','نسبة الحضور'],...s.clubs.map(c=>[c.club,c.activities,c.registrations,c.accepted,c.attended,c.rate==null?'':c.rate+'%'])].map(r=>r.map(safe).join(',')).join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+out],{type:'text/csv'}));a.download='nasj-'+s.month+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
 const fact=(k,v)=>NasjH('div',{key:k,className:'flex justify-between gap-3 text-sm'},NasjH('span',{className:'text-ink2'},k),NasjH('span',{className:'num font-semibold'},v))
 return NasjH(Ua,null,nasjHead('المتابعة','رسائل الدعم وطلبات التعاون والإحصائية الشهرية.'),msg,
  NasjH(lt,{title:'إحصائية الشهر',right:s.frozen?'مثبتة':'حتى الآن'},
   NasjH('div',{className:'flex flex-wrap items-end gap-2 mb-3'},nasjField('الشهر','month',{type:'month',value:s.month,onChange:e=>e.target.value&&setMonth(e.target.value)}),s.clubs.length?nasjBtn('تنزيل الجدول',csv):null),
   nasjList(s.clubs.map(c=>nasjRow(c.c,c.club,[c.activities+' أنشطة',c.registrations+' تسجيل',c.accepted+' مقبول',c.attended+' حضور',c.rate==null?'':'نسبة الحضور '+c.rate+'%'].filter(Boolean).join(' · '))),'لا أنشطة في هذا الشهر.'),
   NasjH('div',{className:'grid gap-2 mt-3'},fact('رسائل الدعم',s.support.total),fact('تم حلها',s.support.done),fact('متوسط التقييم',s.support.rating??'—'),fact('متوسط ساعات الحل',s.support.hours??'—'),fact('طلبات التعاون',s.partners.total),fact('المقبول منها',s.partners.accepted))),
  NasjH('div',{className:'grid lg:grid-cols-2 gap-3 mt-3'},
   NasjH(lt,{title:'رسائل الدعم'},nasjList(d.tickets.map(t=>NasjH('form',{key:t.id+t.state+t.reply,className:'well p-3 grid gap-2',onSubmit:e=>{e.preventDefault();send('/api/nasj/support',{action:'handle',id:t.id,...Object.fromEntries(new FormData(e.target))},'حُفظ وأُبلغ المرسل.')}},
     NasjH('p',{className:'text-sm font-semibold'},d.kinds[t.kind]+' · '+t.sender+(t.club?' · '+t.club:'')+(t.rating?' · تقييم '+t.rating+'/5':'')),NasjH('p',{className:'text-sm',style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},t.message),
     nasjField('الرد','reply',{rows:2,maxLength:2000,defaultValue:t.reply}),nasjSelect('الحالة','state',Object.entries(d.states),{defaultValue:t.state}),NasjH('button',{className:'btn',disabled:busy},'حفظ'))),'لا رسائل.')),
   NasjH(lt,{title:'طلبات التعاون والرعاية',right:NasjH('a',{href:'partners.html',target:'_blank'},'نموذج الجهات')},nasjList(d.partners.map(p=>NasjH('div',{key:p.id,className:'well p-3 grid gap-2'},
     NasjH('p',{className:'text-sm font-semibold'},p.org+' · '+d.offers[p.kind]+(p.club?' · '+p.club:' · المنصة')),NasjH('p',{className:'text-sm',style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},p.message+(p.amount?'\nالمقترح: '+p.amount:'')),
     NasjH('p',{className:'text-xs text-muted',style:{overflowWrap:'anywhere'}},[p.person,p.email,p.phone].filter(Boolean).join(' · ')),
     nasjSelect('الحالة','state',Object.entries(d.partnerStates),{value:p.state,disabled:busy,onChange:e=>send('/api/nasj/inbox',{id:p.id,state:e.target.value},'تحدّثت الحالة.')}))),'لا طلبات.'))))
}

function NasjPage({tab}){
 const map={activities:NasjActivities,activity:NasjActivity,checkin:NasjCheckin,notifications:NasjNotifications,club:NasjClub,support:NasjSupport,inbox:NasjInbox,interests:NasjInterests,company:NasjCompany,companies:NasjCompaniesAdmin,challenges:NasjChallenges,challenge:NasjChallenge}
 return NasjH(map[tab])
}

// ── التقويم الموحّد: مهامي واجتماعاتي وأنشطتي وكل الأنشطة المعلنة ──
function NasjCalendar({events,today}){
 const [month,setMonth]=(0,Hn.useState)(today.slice(0,7)),[day,setDay]=(0,Hn.useState)(today),[kind,setKind]=(0,Hn.useState)('')
 const shown=events.filter(e=>!kind||e.kind===kind||(kind==='activity'&&e.kind==='mine')),[y,m]=month.split('-').map(Number)
 const first=new Date(Date.UTC(y,m-1,1)),count=new Date(Date.UTC(y,m,0)).getUTCDate(),lead=first.getUTCDay()
 const iso=n=>month+'-'+String(n).padStart(2,'0')
 const move=n=>{const d=new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7);setMonth(d);setDay(d+'-01')}
 const list=shown.filter(e=>e.due===day)
 return NasjH('div',{className:'grid gap-3'},
  NasjH('div',{className:'flex flex-wrap items-end justify-between gap-2'},
   NasjH('div',{className:'flex items-center gap-2'},nasjBtn('‹ السابق',()=>move(-1)),NasjH('strong',{'aria-live':'polite'},wu(month+'-01',{month:'long',year:'numeric'})),nasjBtn('التالي ›',()=>move(1))),
   nasjSelect('النوع','kind',[['','الكل'],['task','مهامي'],['meeting','اجتماعاتي'],['activity','الأنشطة'],['mine','تسجيلاتي']],{value:kind,onChange:e=>setKind(e.target.value)})),
  NasjH('div',{style:{display:'grid',gridTemplateColumns:'repeat(7,minmax(0,1fr))',gap:4}},
   ['أحد','اثنين','ثلاثاء','أربعاء','خميس','جمعة','سبت'].map(n=>NasjH('span',{key:n,className:'text-xs text-muted',style:{textAlign:'center',overflow:'hidden'}},n)),
   Array.from({length:lead},(_,i)=>NasjH('span',{key:'x'+i})),
   Array.from({length:count},(_,i)=>{const id=iso(i+1),n=shown.filter(e=>e.due===id).length
    return NasjH('button',{key:id,type:'button',onClick:()=>setDay(id),'aria-pressed':id===day,'aria-label':nasjDay(id)+(n?'، '+n+' مواعيد':''),className:'well',style:{padding:'8px 0',minHeight:48,minWidth:0,outline:id===day?'2px solid var(--gold)':'none',fontWeight:id===today?700:400}},
     NasjH('span',{className:'block num text-sm'},i+1),NasjH('span',{className:'block text-xs','aria-hidden':true},n?'•'.repeat(Math.min(n,3)):' '))})),
  NasjH(lt,{title:nasjDay(day),right:list.length?list.length+'':''},nasjList(list.map(e=>nasjRow(e.id,e.title,e.small,nasjBtn('فتح',e.go))),'لا مواعيد في هذا اليوم.')))
}
