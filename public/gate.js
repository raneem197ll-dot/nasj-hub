export function portal({root,btn,e,offline=false}){
 const mark='<b class="word"><img src="'+(window.nasjMark||'')+'" width="42" height="42" alt="" style="background:#fff;border-radius:11px;padding:3px">نَسْج</b>'
 const silk=`<svg class="silk" viewBox="0 0 620 500" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true"><defs><linearGradient id="thread"><stop stop-color="#ff9261"/><stop offset=".37" stop-color="#d93820"/><stop offset=".7" stop-color="#ff976d"/><stop offset="1" stop-color="#ff4925"/></linearGradient></defs>${Array.from({length:39},(_,i)=>`<path stroke="#ffce74" stroke-width="1.55" d="M-20 ${235+i*3} C190 ${480-i*2} ${160+i*5} ${-40+i*3} 395 ${120+i*4} S 590 360 690 ${75+i*4}"/>`).join('')}${Array.from({length:52},(_,i)=>`<path stroke="url(#thread)" stroke-width="2.4" d="M-30 ${48+i*4} C${228-i} ${-60+i*7} ${200+i*3} ${515-i*7} ${388+i*2} ${375-i*2} S570 ${95+i*3} 710 ${280-i*4}"/>`).join('')}</svg>`
 const frame=(html,tour=false)=>{root.innerHTML=`<main class="gate"><section class="entrance"><div class="gTop">${mark}<small>${tour?'تجربة تفاعلية':offline?'معاينة خاصة':'منصة الطلبة والأندية'}</small></div><div class="gInner">${html}</div></section><section class="fabric"><div><span>نَسْج &nbsp; / &nbsp; NASJ HUB</span><h1>من أول مشاركة<br>إلى ملف أعمالك<span>.</span></h1></div>${silk}<p>مهامك، مساهماتك وشهاداتك في مكان واحد.</p></section></main><dialog></dialog>`}
 function welcome(mode='login'){
  const join=mode==='signup',reset=mode==='recover',pw=join||reset
  frame(`<h2>${reset?'استرداد الحساب':join?'حساب جديد':'أهلًا بعودتك'}</h2><p>${reset?'استخدموا الرمز المحفوظ عند إنشاء الحساب.':join?'اختاروا نوع الحساب ثم عبّوا البيانات.':'حساب واحد لكل أدوارك في الأندية.'}</p>
  ${reset?'':`<div class="gTabs">${btn('gate-login','تسجيل الدخول','',!join?'on':'')}${btn('gate-signup','حساب جديد','',join?'on':'')}</div>`}
  <form data-form="gate-${mode}"><fieldset ${offline?'disabled':''}>${join?'<div class="gKind" role="radiogroup" aria-label="نوع الحساب"><label><input type="radio" name="kind" value="student" checked><span>طالب</span></label><label><input type="radio" name="kind" value="founder"><span>منشئ</span></label></div><label class="gInvite">رمز دعوة المنشئ<input type="password" autocomplete="off" name="invite"></label><label>الاسم الثلاثي<input name="name" autocomplete="name" required></label><label>الرقم الجامعي (اختياري)<input name="studentId" inputmode="numeric"></label>':''}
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
  welcome(a.slice(5))
 }
 return {welcome,click}
}
