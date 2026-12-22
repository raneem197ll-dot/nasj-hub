export function portal({root,btn,e,offline=false}){
 const mark='<b class="word"><img src="'+(window.nasjMark||'')+'" width="42" height="42" alt="" style="background:#fff;border-radius:11px;padding:3px">نَسْج</b>'
 const silk=`<svg class="silk" viewBox="0 0 620 500" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true"><defs><linearGradient id="thread"><stop stop-color="#ff9261"/><stop offset=".37" stop-color="#d93820"/><stop offset=".7" stop-color="#ff976d"/><stop offset="1" stop-color="#ff4925"/></linearGradient></defs>${Array.from({length:39},(_,i)=>`<path stroke="#ffce74" stroke-width="1.55" d="M-20 ${235+i*3} C190 ${480-i*2} ${160+i*5} ${-40+i*3} 395 ${120+i*4} S 590 360 690 ${75+i*4}"/>`).join('')}${Array.from({length:52},(_,i)=>`<path stroke="url(#thread)" stroke-width="2.4" d="M-30 ${48+i*4} C${228-i} ${-60+i*7} ${200+i*3} ${515-i*7} ${388+i*2} ${375-i*2} S570 ${95+i*3} 710 ${280-i*4}"/>`).join('')}</svg>`
 const frame=(html,tour=false)=>{root.innerHTML=`<main class="gate"><section class="entrance"><div class="gTop">${mark}<small>${tour?'تجربة تفاعلية':offline?'معاينة خاصة':'منصة الطلبة والأندية'}</small></div><div class="gInner">${html}</div></section><section class="fabric"><div><span>نَسْج &nbsp; / &nbsp; NASJ HUB</span><h1>من أول مشاركة<br>إلى ملف أعمالك<span>.</span></h1></div>${silk}<p>مهامك، مساهماتك وشهاداتك في مكان واحد.</p></section></main><dialog></dialog>`}
 // النسخة السحابية: الدخول بحساب Google فقط. الخادم المحلي القديم لا يرسل googleClientId فيبقى نموذج كلمة المرور.
 let hold=false
 function welcome(mode='login'){
  if(!arguments.length&&hold)return
  if(arguments.length)hold=false
  const cloud=window.nasjSession
  if(cloud&&'googleClientId' in cloud&&!offline)return google(cloud,mode)
  const join=mode==='signup',reset=mode==='recover',pw=join||reset
  frame(`<h2>${reset?'استرداد الحساب':join?'حساب جديد':'أهلًا بعودتك'}</h2><p>${reset?'استخدموا الرمز المحفوظ عند إنشاء الحساب.':join?'اختاروا نوع الحساب ثم عبّوا البيانات.':'حساب واحد لكل أدوارك في الأندية.'}</p>
  ${reset?'':`<div class="gTabs">${btn('gate-login','تسجيل الدخول','',!join?'on':'')}${btn('gate-signup','حساب جديد','',join?'on':'')}</div>`}
  <form data-form="gate-${mode}"><fieldset ${offline?'disabled':''}>${join?'<div class="gKind" role="radiogroup" aria-label="نوع الحساب"><label><input type="radio" name="kind" value="student" checked><span>طالب</span></label><label><input type="radio" name="kind" value="founder"><span>منشئ</span></label></div><label class="gInvite">رمز دعوة المنشئ<input type="password" autocomplete="off" name="invite"></label><label>الاسم الثلاثي<input name="name" autocomplete="name" required></label><label class="gStudent">الرقم الجامعي (اختياري)<input name="studentId" inputmode="numeric"></label>':''}
  <label>البريد الإلكتروني<input dir="ltr" name="email" type="email" autocomplete="username" placeholder="${join?'name@gmail.com':'name@example.com'}" required></label>
  ${reset?'<label>رمز الاسترداد<input dir="ltr" name="code" autocomplete="off" required></label>':''}
  <label for="pass">${reset?'كلمة مرور جديدة':'كلمة المرور'}</label><div class="gPass"><input dir="ltr" id="pass" type="password" name="password" autocomplete="${pw?'new':'current'}-password" ${pw?'minlength="10" placeholder="١٠ أحرف على الأقل"':''} maxlength="250" required>${btn('gate-eye','إظهار')}</div>${join?'<label>تأكيد كلمة المرور<input dir="ltr" type="password" name="confirm" autocomplete="new-password" maxlength="250" required></label><ul class="gRules" aria-live="polite"></ul>':''}</fieldset>
  ${!pw?btn('gate-recover','نسيت كلمة المرور؟','','gLink'):reset?btn('gate-login','العودة للدخول','','gLink'):''}
  <p class="error" role="alert"></p>
  ${offline?'<p class="offline">المعاينة بدون بيانات شخصية. ابدأ التجربة بالأسفل.</p>':`<button class="primary gSubmit">${join?'إنشاء حساب':reset?'تغيير كلمة المرور':'تسجيل الدخول'} <span>←</span></button>`}</form>
  <details><summary>كيف الدخول لإدارة النادي؟</summary><p>بحساب طالب عادي، ثم من الأندية «طلب صلاحية قيادية». بعد الاعتماد تظهر الأدوار في «أعمالي».</p></details>
`)
  if(pw&&!offline)rules()
  if(join&&!offline)companyKind()
 }
 const fail=text=>{const p=root.querySelector('.gate .error');if(p)p.textContent=text}
 function begin(s,provider,link=false,report=fail){
  const microsoft=provider==='microsoft',clientId=microsoft?s.microsoftClientId:s.googleClientId
  if(!clientId)return report(microsoft?'الدخول بحساب Microsoft غير مفعّل حتى الآن.':'الدخول بحساب Google غير مفعّل حتى الآن.')
  const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>v.toString(16).padStart(2,'0')).join('')
  const nonce=random(),state=random()
  const linkAccount=link?s.user?.id:''
  if(link&&!linkAccount)return report('أعيدوا الدخول إلى نسج قبل ربط Microsoft.')
  try{sessionStorage.setItem('nj-oauth',JSON.stringify({nonce,state,provider,kind:link?'':chosen,link,linkAccount,at:Date.now()}))}
  catch{return report('المتصفح يمنع حفظ محاولة الدخول. جرّبوا نافذة عادية.')}
  const auth=new URL(microsoft?'https://login.microsoftonline.com/common/oauth2/v2.0/authorize':'https://accounts.google.com/o/oauth2/v2/auth')
  auth.search=new URLSearchParams({client_id:clientId,response_type:'id_token',response_mode:'fragment',scope:'openid email profile',redirect_uri:location.origin+'/',nonce,state,prompt:'select_account'}).toString()
  location.assign(auth.href)
 }
 window.nasjLinkMicrosoft=(s,report)=>begin(s,'microsoft',true,report)
 function resume(back,s){
  google(s,back.kind?'signup':'login')
  if(back.error){hold=true;fail(back.error);return}
  if(back.link&&(!back.linkAccount||back.linkAccount!==s.user?.id)){hold=true;fail('تغيّر حساب نسج أثناء الربط. أعيدوا المحاولة من إعدادات الحساب.');return}
  chosen=back.kind||''
  signIn(back.token,s,{provider:back.provider,nonce:back.nonce,...back.link&&{link:true}},back.link?back.linkAccount:'')
 }
 function google(s,mode){
  const join=mode==='signup';if(!join)chosen=''
  const types=[['student','طالب','تنضمون للأندية وتسجلون في الأنشطة.'],['founder','منشئ','يلزمكم رمز دعوة المنشئ في الخطوة التالية.'],...(s.companies?[['company','مسؤول شركة','استخدموا بريد الشركة.']]:[])]
  if(join&&!chosen)chosen='student'
  frame(`<h2>${join?'حساب جديد':'أهلًا بعودتكم'}</h2><div class="gTabs">${btn('gate-login','تسجيل الدخول','',join?'':'on')}${btn('gate-signup','حساب جديد','',join?'on':'')}</div>
  <p>${join?'أولًا اختاروا نوع الحساب، ثم تابعوا بحساب Google.':'تابعوا بحساب Google الذي سجلتم به. دون كلمة مرور.'}</p>
  ${join?`<div class="gKind gPick" role="radiogroup" aria-label="نوع الحساب">${types.map(([k,l])=>`<label><input type="radio" name="pick" value="${k}"${k===chosen?' checked':''}><span>${l}</span></label>`).join('')}</div><p class="gHint" role="status">${types.find(t=>t[0]===chosen)[2]}</p>`:''}
  <div class="gGoogle"><button type="button" class="gMs gGo" style="display:flex;align-items:center;justify-content:center;gap:10px;width:100%;max-width:360px;min-height:44px;margin:0 auto;border-radius:999px;border:1px solid #8c8c8c;background:#fff;color:#1f1f1f;font:700 14px Almarai,system-ui;cursor:pointer" data-gg><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg><span>المتابعة بحساب Google</span></button></div>${s.microsoftClientId?'<button type="button" class="gMs" style="display:flex;align-items:center;justify-content:center;gap:10px;width:100%;max-width:360px;min-height:44px;margin:10px auto 0;border-radius:999px;border:1px solid #8c8c8c;background:#fff;color:#1f1f1f;font:700 14px Almarai,system-ui;cursor:pointer" data-ms><svg width="18" height="18" viewBox="0 0 21 21" aria-hidden="true"><path fill="#f25022" d="M1 1h9v9H1z"/><path fill="#7fba00" d="M11 1h9v9h-9z"/><path fill="#00a4ef" d="M1 11h9v9H1z"/><path fill="#ffb900" d="M11 11h9v9h-9z"/></svg><span>المتابعة بحساب مايكروسوفت</span></button>':''}<p class="error" role="alert"></p>
  ${s.emailLogin?`<details class="gEmail"><summary>الدخول برابط البريد الإلكتروني</summary><form class="gEmailRequest"><label>البريد الإلكتروني<input type="email" name="email" dir="ltr" autocomplete="email" maxlength="254" required></label><button class="primary gSubmit">أرسلوا رابط الدخول</button><p role="status" aria-live="polite"></p></form></details>`:''}
  <details class="gManual"><summary>دخول يدوي للمنشئين وأصحاب الشركات</summary><form class="gMForm" novalidate><div class="gKind" role="radiogroup" aria-label="الإجراء"><label><input type="radio" name="mact" value="login" checked><span>دخول</span></label><label><input type="radio" name="mact" value="signup"><span>تسجيل جديد</span></label></div><label>البريد<input dir="ltr" name="memail" type="email" autocomplete="username" required></label><label>كلمة المرور<input dir="ltr" name="mpass" type="password" autocomplete="current-password" minlength="10" required></label><div class="gMNew" hidden><div class="gKind" role="radiogroup" aria-label="نوع الحساب"><label><input type="radio" name="mkind" value="company" checked><span>مسؤول شركة</span></label><label><input type="radio" name="mkind" value="founder"><span>منشئ</span></label></div><label>الاسم الثلاثي<input name="mname" autocomplete="name"></label><label>الجوال<input dir="ltr" name="mphone" inputmode="tel" autocomplete="tel" placeholder="05XXXXXXXX"></label><label class="gMCo">الشركة<input name="mcompany"></label><label class="gMCo">المسمى الوظيفي<input name="mtitle"></label><label class="gMFo" hidden>الرقم الجامعي<input dir="ltr" name="msid"></label><label class="gMFo" hidden>رمز دعوة المنشئ<input dir="ltr" name="minvite" autocomplete="off"></label><p class="gHint">كلمة المرور 10 أحرف فأكثر. بريد الشركة لازم يكون رسميًا، وتبقى الشركة بانتظار اعتماد الإدارة.</p></div><p class="error gMErr" role="alert"></p><button class="primary gMGo" type="submit">دخول</button></form></details>
  <details class="gTeam"><summary>دخول الفريق التشغيلي (تجريبي)</summary><p>ببيانات وهمية للتعرف على الموقع، ولا يصل إلى أي بيانات حقيقية.</p><label>رمز الفريق<input dir="ltr" class="gTeamCode" autocomplete="off" autocapitalize="characters"></label><button type="button" class="primary gTeamGo">دخول</button><p class="gTeamErr" role="alert"></p></details>
  <details><summary>كيف الدخول لإدارة النادي؟</summary><p>بحساب طالب عادي، ثم من الأندية «طلب صلاحية قيادية». بعد الاعتماد تظهر الأدوار في «أعمالي».</p></details>`)
  const team=root.querySelector('.gTeamCode'),enterTeam=()=>{if(team.value.trim().toUpperCase()==='NASJ-TEAM')return location.assign('/?demo=1');root.querySelector('.gTeamErr').textContent='الرمز غير صحيح.'}
  {const f=root.querySelector('.gMForm'),q=n=>f.querySelector('[name='+n+']'),act=()=>f.querySelector('[name=mact]:checked').value,kd=()=>f.querySelector('[name=mkind]:checked').value
   const sync=()=>{const up=act()==='signup';f.querySelector('.gMNew').hidden=!up;f.querySelector('.gMGo').textContent=up?'إنشاء الحساب':'دخول';q('mpass').autocomplete=up?'new-password':'current-password';const fo=kd()==='founder';f.querySelectorAll('.gMCo').forEach(x=>x.hidden=fo);f.querySelectorAll('.gMFo').forEach(x=>x.hidden=!fo)}
   f.addEventListener('change',sync);sync()
   f.addEventListener('submit',ev=>{ev.preventDefault();const err=f.querySelector('.gMErr'),go=f.querySelector('.gMGo');err.textContent=''
    const up=act()==='signup',b={action:up?'signup':'login',email:q('memail').value.trim(),password:q('mpass').value}
    if(!b.email||!b.password){err.textContent='اكتبوا البريد وكلمة المرور.';return}
    if(up){Object.assign(b,{kind:kd(),name:q('mname').value,phone:q('mphone').value,company:q('mcompany').value,title:q('mtitle').value,studentId:q('msid').value,invite:q('minvite').value})}
    go.disabled=true;go.textContent='جارٍ التحقق…'
    fetch('/api/nasj/auth/manual',{method:'POST',headers:{'Content-Type':'application/json','X-Nasj':'1'},body:JSON.stringify(b)})
     .then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.detail||'تعذر الدخول. أعيدوا المحاولة.');location.replace('/')})
     .catch(e=>{err.textContent=e.message==='Failed to fetch'?'انقطع الاتصال. تحققوا من الشبكة ثم أعيدوا المحاولة.':e.message;go.disabled=false;sync()})})}
  root.querySelector('.gTeamGo').addEventListener('click',enterTeam);team.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();enterTeam()}})
  root.querySelector('.gPick')?.addEventListener('change',ev=>{chosen=ev.target.value;root.querySelector('.gHint').textContent=types.find(t=>t[0]===chosen)[2]})
  const emailForm=root.querySelector('.gEmailRequest')
  if(emailForm)emailForm.onsubmit=async event=>{
   event.preventDefault()
   const button=emailForm.querySelector('button'),status=emailForm.querySelector('[role=status]')
   button.disabled=true;status.textContent='جارٍ طلب الرابط…'
   try{
    await emailRequest({action:'request',email:emailForm.elements.email.value})
    status.textContent='تحققوا من بريدكم. قد يصل الرابط إلى البريد غير المرغوب. إذا طلبتم رابطًا للتو، انتظروا دقيقة قبل المحاولة مرة أخرى.'
   }catch(error){status.textContent=error.message}
   finally{button.disabled=false}
  }
  root.querySelector('[data-gg]').onclick=()=>begin(s,'google')
  const microsoftButton=root.querySelector('[data-ms]')
  if(microsoftButton)microsoftButton.onclick=()=>begin(s,'microsoft')

 }
 function emailRequest(body){
  return fetch('/api/nasj/auth/email',{method:'POST',headers:{'Content-Type':'application/json','X-Nasj':'1'},body:JSON.stringify(body)})
   .then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.detail||'تعذر استخدام رابط البريد. أعيدوا المحاولة.');return d},()=>{throw Error('انقطع الاتصال. تحققوا من الشبكة ثم أعيدوا المحاولة.')})
 }
 function resumeEmail(token,s){
  hold=true
  frame(`<h2>الدخول برابط البريد</h2><p>أكّدوا المتابعة لاستخدام الرابط. يرجع بكم نسج إلى لوحة الحساب بعد التحقق.</p><button type="button" class="primary gSubmit" data-email-confirm>تأكيد الدخول</button><p class="error" role="alert"></p><a href="/?view=overview">العودة إلى تسجيل الدخول</a>`)
  const button=root.querySelector('[data-email-confirm]')
  button.onclick=async()=>{
   button.disabled=true;fail('')
   try{
    const result=await emailRequest({action:'redeem',token})
    if(result.needsSignup){emailProof=token;chosen='student';signup(result,s,true)}
    else await finish()
   }catch(error){fail(error.message);button.disabled=false}
  }
 }
 function send(body,account){return fetch('/api/nasj/auth/google',{method:'POST',headers:{'Content-Type':'application/json','X-Nasj':'1',...account&&{'X-Account':account}},body:JSON.stringify(body)})
  .then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.detail||'تعذر الدخول. أعيدوا المحاولة.');return d},()=>{throw Error('انقطع الاتصال. تحققوا من الشبكة ثم أعيدوا المحاولة.')})}
 let credential='',chosen='',via={},emailProof=''
 async function finish(){
  const r=await fetch('/api/nasj/session',{cache:'no-store'})
  if(!r.ok||!(await r.json()).user)throw Error('تعذر تثبيت جلسة الدخول. افتحوا نسج في متصفح عادي وأعيدوا المحاولة.')
  location.replace('/?view=overview')
 }
 function signIn(token,s,extra={},account=''){
  fail('');hold=true;credential=token;via=extra
  send({credential,...via},account).then(d=>d.needsSignup?signup(d,s):finish())
   .catch(e=>{hold=true;credential='';fail(e.message)})
 }
 function signup(info,s,email=false){
  frame(`<h2>حساب جديد</h2><p>خطوة واحدة: أكملوا بياناتكم. <span dir="ltr" class="gMail"></span></p>
  <form data-form="gate-google"><fieldset><div class="gKind" role="radiogroup" aria-label="نوع الحساب"><label><input type="radio" name="kind" value="student" checked><span>طالب</span></label>${email?'':'<label><input type="radio" name="kind" value="founder"><span>منشئ</span></label>'}${s.companies?'<label><input type="radio" name="kind" value="company"><span>مسؤول شركة</span></label>':''}</div><div class="gCompany"><label>الشركة التي تمثلونها (اختياري)<input name="company" autocomplete="organization" maxlength="120"></label><label>المسمى الوظيفي (اختياري)<input name="title" autocomplete="organization-title" maxlength="100"></label></div><label class="gInvite">رمز دعوة المنشئ<input type="password" autocomplete="off" name="invite"></label><label>الاسم الثلاثي<input name="name" autocomplete="name" required></label><label class="gStudent">الرقم الجامعي<input name="studentId" maxlength="45" inputmode="numeric" autocomplete="off" required></label><label>رقم الجوال<input dir="ltr" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="05XXXXXXXX" required></label><small class="gWhy">نحتاجهما لتوزيع الشهادات، ولا يظهران للزوار.</small></fieldset>
  <p class="error" role="alert"></p><button class="primary gSubmit">إنشاء الحساب <span>←</span></button></form>
${email?'':`<details><summary>استعادة حساب سابق</summary><p>إن كان لكم حساب في نَسْج ببريد آخر، اطلبوا رمز استعادة من إدارة المنصة.</p><form data-form="gate-google"><fieldset><label>رمز الاستعادة<input dir="ltr" name="recover" autocomplete="off" required></label></fieldset><p class="error" role="alert"></p><button class="primary gSubmit">استعادة الحساب <span>←</span></button></form></details>`}${btn('gate-retry','استخدام حساب آخر','','gLink')}`)
  root.querySelector('.gMail').textContent=info.email||''
  root.querySelector('[name=name]').value=info.name||''
  const box=root.querySelector('.gKind'),sid=root.querySelector('[name=studentId]')
  const kindSync=()=>{const firm=box.querySelector('[value=company]')?.checked;sid.required=!firm;sid.disabled=!!firm}
  box.addEventListener('change',kindSync)
  const want=chosen&&box.querySelector('[value="'+chosen+'"]');if(want){want.checked=true;kindSync()}
 }
 const register=fields=>(emailProof?emailRequest({...fields,action:'redeem',token:emailProof}):send({...fields,credential,...via})).then(finish)
 function companyKind(){fetch('/api/nasj/session').then(r=>r.json()).then(s=>{const box=root.querySelector('.gKind');if(!s.companies||!box||box.querySelector('[value=company]'))return;box.insertAdjacentHTML('beforeend','<label><input type="radio" name="kind" value="company"><span>مسؤول شركة</span></label>');box.addEventListener('change',()=>{root.querySelector('[name=email]').placeholder=box.querySelector('[value=company]').checked?'name@company.com':'name@gmail.com'})}).catch(()=>{})}
 function rules(){const list=root.querySelector('.gRules');if(!list)return;const paint=()=>{const v=root.querySelector('#pass').value;list.replaceChildren(...window.nasjRules.pass(v).map(([l,ok])=>{const li=document.createElement('li');li.textContent=(ok?'✓ ':'○ ')+l;li.className=ok?'ok':'';return li}))};root.querySelector('#pass').addEventListener('input',paint);paint()}
 function tour(n=0){
  const screens=[
  ['طالب','طلب القيادة','اختر النادي والدور المطلوب. يبقى حسابك طالبًا حتى اعتماد الطلب.','نادي رواد الصناعة','قيادة النادي','إرسال طلب تجريبي'],
  ['إدارة نسج','مراجعة الطلب','تتحقق الإدارة من قرار التكليف وهوية صاحبه قبل منح الصلاحيات.','سارة أحمد · رواد الصناعة','تكليف تجريبي رقم ١٢','اعتماد تجريبي'],
  ['قائدة النادي','تم تفعيل القيادة','من «أعمالي» افتحي إدارة النادي لمتابعة البرامج وتفويض فريقك.','طلبات القيادة · ١','نائب لفرع ينبع','مراجعة طلب النيابة'],
  ['قائدة النادي','تفويض نائب','اختاري ما يستطيع النائب تنفيذه داخل فرع ينبع فقط.','فرع ينبع','خالد علي','حفظ التفويض التجريبي'],
  ['نائب الفرع','مساحة ينبع','تظهر للنائب الصلاحيات التي اخترتها فقط. يمكنك سحب التفويض من الأعضاء والتفويض.', 'نادي رواد الصناعة',selected.join('، '),'إعادة التجربة']]
  const [role,title,desc,club,label,next]=screens[n]
  frame(`<div class="trail">${screens.map((v,i)=>'<i class="'+(i<=n?'on':'')+'"></i>').join('')}</div><p>تجربة فقط &nbsp; / &nbsp; ${role}</p><h2>${title}</h2><p>${desc}</p><div class="sample"><b>${club}</b><br>${label}${n===3?['عرض البيانات','إضافة المهام','التقييم'].map((r,i)=>'<label class="check"><input type="checkbox" value="'+r+'" '+(i===0?'checked disabled':i===1?'checked':'')+'> '+r+'</label>').join(''):''}</div>${btn('gate-step',next,(n+1)%5,'primary gSubmit')}${btn('gate-login','إنهاء التجربة','','gLink')}`)
 }
 let selected=[]
 function click(a,id,t){
  if(a==='gate-tour')return tour()
  if(a==='gate-step'){if(id==='4')selected=[...root.querySelectorAll('input:checked')].map(el=>el.value);return tour(+id)}
  if(a==='gate-eye'){const p=root.querySelector('#pass');p.type=p.type==='password'?'text':'password';t.textContent=p.type==='text'?'إخفاء':'إظهار';return}
  emailProof=''
  welcome(a.slice(5))
 }
 return {welcome,click,register,resume,resumeEmail}
}
