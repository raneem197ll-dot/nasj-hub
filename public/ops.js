const menuGroups={home:'مساحتي',hier:'إدارة النادي',programs:'التنفيذ',builder:'التوثيق',tree:'الأدوات السابقة',audit:'الضبط'}
const menuSets=[['مساحتي',['home','timeline','task','announcement','meeting']],['إدارة النادي',['hier','members','application','points']],['اللجان والبرامج',['programs','studio','gallery']],['الوثائق',['cert','file','data','deanery','report']],['الشراكات والمالية',['partner','finance']],['السجلات والضبط',['tree','audit','trash']]]
// في السحابة: ما لم يُنقل لا يظهر في القائمة، والأقسام مجمّعة يُفتح منها ما تعملون فيه فقط
const menuOrder=['home','timeline','task','announcement','meeting','hier','members','application','points','programs','studio','gallery','builder','library','document','cert','file','deanery','data','report','partner','finance','tree','audit','trash'].filter(k=>window.nasjCloud?!['builder','library','document'].includes(k):k!=='gallery')
let focusId='',chosen=[],filters={},summarySeq=0,coreKey='',coreId='',coreVersion=0
const stages={planned:'مخطط',live:'قيد التنفيذ',done:'منتهٍ',cancelled:'ملغى'}
const ft={text:'نص أو قائمة',number:'عدد أو مبلغ',ids:'معرّفات موثوقة',ratio:'نسبة من إجمالي',photo:'صور',files:'مرفقات'}
const metricNames={attendance:'مرات الحضور',unique:'معرفات المستفيدين',hours:'ساعات',budget:'ميزانية',spend:'مصروفات',media:'تفاعل إعلامي',survey:'رضا الاستبيان',goals:'تحقيق الهدف'}
const modes={event:'فعالية محددة',combined:'تقرير موحّد',separate:'لكل برنامج ملف',stats:'إحصائي مجمع',monthly:'شهري',mid:'منتصف الفصل',term:'ختامي فصلي',year:'سنوي',zip:'ZIP بالتقارير والمرفقات',custom:'مخصص'}
const extra={hier:'هيكل النادي',programs:'سجلات البرامج',builder:'تقارير العمادة',library:'القوالب والإصدارات'}
const check3=(n,t,on=false)=>`<label class="check"><input type="checkbox" name="${n}" ${on?'checked':''}> ${t}</label>`
const opt3=(n,t,list,v)=>pick(n,t,list,v).replace(' required','')
const act=(a,title,id='',style='')=>btn('core-'+a,title,id,style)
const orgs=()=>Object.fromEntries([c,...data.org.map(n=>n.id)].map(k=>[k,k===c?label(k):chain(k).slice(1).map(label).join(' / ')]))
const pby=id=>data.programs.find(p=>p.id===id)
const tlist=kind=>Object.fromEntries(data.templates.filter(t=>t.kind===kind).map(t=>[t.id,t.title]))
const getfile=id=>P+'core/download/'+id+'?club='+c
const badge=p=>`<span class="pill ${p.ready?'approved':''}">${p.percent}% جاهزية</span>`
const value3=o=>o.spec.type==='ids'?o.body.value?.length+' معرّفات':o.spec.type==='ratio'?o.body.value?.join(' / '):o.body.value
function hierarchy(){
 const sub=(id,level=0)=>data.org.filter(u=>u.parent===id).sort((a,b)=>(JSON.parse(a.info).rank||1)-(JSON.parse(b.info).rank||1)).map(u=>{
 const info=JSON.parse(u.info),n=data.members.filter(v=>v.unit===u.id)
 return `<div style="margin-inline-start:${Math.min(level,4)*12}px">${row('<small>'+e(info.level||units[u.kind]||u.kind)+' · '+n.length+' أعضاء</small><h3>'+e(u.name)+'</h3>'+e(n.map(v=>v.name+' · '+v.position).join('، ')),act('access','الأعضاء',u.id)+(owner()?act('orgEdit','تعديل',u.id)+act('orgMerge','دمج',u.id)+act('orgDelete','حذف',u.id):''))}</div>`+sub(u.id,level+1)
 }).join('')
 return '<div class="row">'+(owner()?act('orgEdit','+ وحدة','','primary')+act('orgSave','حفظ الهيكل')+act('orgApply','استخدام قالب'):'')+act('access','عضوية مباشرة',c)+'</div><p class="mut">الوحدات اختيارية. يمكن إسناد أي مخرج لشخص مباشرة. حدّدي المستوى والعلاقة والوصف عند إنشاء الوحدة.</p>'+(sub(c)||'<div class="panel">النادي يعمل حاليًا بعضويات مباشرة.</div>')
}
function programUI(){
 const p=pby(focusId)
 if(!p)return '<div class="overview">'+[['البرامج الظاهرة',data.programs.length],['مكتملة البيانات',data.programs.filter(v=>v.ready).length],['مخرجات تنتظر المراجعة',data.programs.reduce((n,v)=>n+v.outputs.filter(o=>o.state==='submitted').length,0)]].map(([t,v])=>'<div><strong>'+v+'</strong><br>'+t+'</div>').join('')+'</div><div class="row spread"><h3>البرامج ومتابعة المخرجات</h3>'+(data.manager?act('program','+ برنامج','','primary'):'')+'</div>'+data.inbox.map(t=>row(e(t.msg),act('focus','فتح',data.programs.find(p=>p.outputs.some(o=>o.id===t.o))?.id||''))).join('')+panels(data.programs.filter(t=>inScope(t.org)&&t.title.includes(q)).map(t=>`<div class="prog" style="--pc:${pcolor(t.meta.color)}">`+row('<small>'+e(t.year+' · '+t.term+' · '+t.unitName)+'</small><h2>'+e(t.title)+'</h2>'+t.day+' · '+t.events.length+' فعاليات · '+stages[t.stage],badge(t)+act('focus','فتح',t.id))+'</div>'))
 return (p.meta.legacy?'<p class="panel">سجل سابق · راجعي السنة والفصل والتاريخ قبل الاعتماد. المساهمات المعتمدة سابقًا '+p.legacyTasks.length+'</p>':'')+'<div class="row">'+act('focus','→ البرامج')+(chosen.includes(p.id)?btn('page','العودة للتقرير','builder'):'')+badge(p)+'<b>'+e(p.title)+'</b> · '+(p.approval==='approved'?'معتمد':'بانتظار الاعتماد')+'</div><div class="panel prog" style="--pc:'+pcolor(p.meta.color)+'"><p>'+e(p.meta.goal)+'</p><p>'+e([p.unitName,p.ptype,p.year,p.term,p.day,stages[p.stage]].join(' · '))+'</p><small>'+e(p.events.map(v=>v.title+' '+v.day).join('، '))+'</small><div class="row actions">'+(p.manager?act('output','+ مخرج',p.id,'primary')+act('event','+ فعالية',p.id)+act('stage','الحالة',p.id)+act('editProgram','تعديل',p.id)+act('distribution','حفظ التوزيع',p.id)+(p.report&&!window.nasjCloud?act('include','إعداد التقرير',p.id):'')+(can('approve',p.org)?act('approveProgram','اعتماد البرنامج',p.id):''):'')+'</div></div>'+panels(p.outputs.map(o=>{
 const b=o.body,spec=o.spec,m=p.manager
 let actions=''
 if(m&&['open','returned'].includes(o.state))actions+=act('editOutput','تعديل',o.id)
 if(o.canSubmit&&['open','returned'].includes(o.state))actions+=act('submit','تسليم',o.id,'primary')
 if(o.state==='submitted'&&o.canReview)actions+=act('accept','اعتماد',o.id,'primary')+act('return','إرجاع',o.id)
 if(m&&o.state==='submitted')actions+=act('changeReviewer','تغيير المراجع',o.id)
 if(m&&o.state!=='approved')actions+=act('remind','تذكير',o.id)+act('task','إنشاء مهمة',o.id)
 return row('<small>'+e(p.events.find(v=>v.id===o.event)?.title||'على مستوى البرنامج')+' · '+(spec.required?'إلزامي':'اختياري')+'</small><h3>'+e(spec.title)+' · '+states[o.state]+'</h3><p>'+e(o.assigned)+' · '+spec.due+'</p><small>المراجعة · '+e(o.reviewer)+' · المطلوب '+spec.count+' · '+ft[spec.type]+'</small><p>'+e(b.author||'')+' '+e(value3(o)??'')+' '+e(b.feedback)+'</p>'+(b.files||[]).map((k,j)=>link(getfile(k),'ملف '+(j+1))).join(''),actions)
 }),'حدّدي مخرجات البرنامج قبل اعتماده.')
}
function matches(p){
 let f=filters
 return p.report&&inScope(p.org)&&p.title.includes(q)&&(!f.org||p.path.includes(f.org))&&(!f.branch||p.path.includes(f.branch))&&['ptype','year','term','stage','approval'].every(k=>!f[k]||f[k]===p[k])&&(!f.ready||String(p.ready)===f.ready)&&(!f.month||p.day.startsWith(f.month))&&(!f.from||p.day>=f.from)&&(!f.to||p.day<=f.to)
}
function builder(){
 let list=data.programs.filter(p=>p.report),uniq=k=>Object.fromEntries(list.map(p=>[p[k],p[k]]))
 const select=(k,t,o)=>opt3(k,t,{'':'الكل',...o},filters[k])
 let f=select('branch','الفرع',Object.fromEntries(data.org.filter(n=>n.kind==='branch').map(n=>[n.id,n.name])))+select('org','الوحدة',orgs())+select('ptype','نوع البرنامج',uniq('ptype'))+select('year','السنة',uniq('year'))+select('term','الفصل',uniq('term'))+select('stage','حالة البرنامج',stages)+select('approval','الاعتماد',{pending:'معلّق',approved:'معتمد'})+select('ready','البيانات',{true:'مكتملة',false:'ناقصة'})+['month','from','to'].map((k,j)=>field(k,['الشهر','من','إلى'][j],filters[k],j?'date':'month',false)).join('')
 let ps=list.filter(matches);chosen=chosen.filter(k=>list.some(p=>p.id===k))
 setTimeout(refreshSummary,0)
 return `<details class="panel" ${Object.values(filters).some(Boolean)?'open':''}><summary>تصفية البرامج · ${ps.length} نتيجة</summary><div class="grid" id="filter3">${f}</div>${act('clear','مسح الفلاتر')}</details>
 <div class="row">${act('select','تحديد النتائج')}${act('term','كل الفصل')}${act('year','كل السنة')}${act('empty','إفراغ الاختيار')}</div>
 <div class="panel compare"><table><thead><tr><th>البرنامج</th><th>الفترة</th><th>الجاهزية</th><th>الاعتماد</th></tr></thead><tbody>${ps.map(p=>`<tr><td><label><input type="checkbox" data-select="${p.id}" ${chosen.includes(p.id)?'checked':''}> ${e(p.title)}</label><small>${e(p.unitName)}</small></td><td>${e(p.year+' · '+p.term)}<br>${p.day}</td><td>${badge(p)}</td><td>${p.approval==='approved'?'معتمد':'معلّق'}</td></tr>`).join('')}</tbody></table></div><div id="picked"></div>`
}
const missingRows=()=>chosen.flatMap(k=>pby(k).outputs.filter(o=>pby(k).missing.includes(o.id)).map(o=>[pby(k),o]))
const recipient=o=>o.state==='submitted'?'المراجعة · '+o.reviewer:'التسليم · '+o.assigned
function pendingView(){
 const list=missingRows(),blocked=chosen.map(pby).filter(p=>p.approval!=='approved'&&p.ready)
 if(!list.length&&!blocked.length)return ''
 return '<section class="pendingBox"><div class="row spread"><h2>قبل الاعتماد</h2>'+(list.some(([p])=>p.manager)?act('batch','متابعة النواقص','','primary'):'')+'</div>'+list.map(([p,o])=>'<div class="line4"><div><small>'+e(p.title)+'</small><h3>'+e(o.spec.title)+'</h3></div><span>'+e(recipient(o))+'</span><small>'+e(o.spec.due)+'</small>'+act('focus','فتح',p.id)+'</div>').join('')+blocked.map(p=>'<div class="line4"><b>'+e(p.title)+'</b><span>اكتمل بانتظار الاعتماد</span>'+act('focus','فتح',p.id)+'</div>').join('')+'</section>'
}
function myCertificates(local){
 const list=data.mine.filter(t=>!local||t.c===c)
 return list.length?'<section class="pendingBox"><h2>شهاداتي</h2>'+list.map(t=>'<div class="line4"><div><small>'+e(t.name)+' · إصدار '+t.version+'</small><h3>'+e(t.title)+'</h3></div><span>'+e(t.caption||'شهادة عضوية')+'</span><small>'+new Date(t.stamp*1000).toLocaleDateString('ar-SA')+'</small>'+link(P+'core/mine/'+t.id,'فتح الشهادة')+'</div>').join('')+'</section>':''
}
async function refreshSummary(){
 if(!$('#picked'))return
 const n=++summarySeq
 if(!chosen.length){$('#picked').innerHTML='حدّدي البرامج لإظهار ملخص الجاهزية.';return}
 try{
 const {stats:t}=await api('core',{a:'summary',ids:chosen,club:c})
 if(!$('#picked')||n!==summarySeq)return
 $('#picked').innerHTML=`<div class="stats">${[['برامج محددة',t.programs],['مكتملة',t.complete],['ناقصة',t.programs-t.complete],['جاهزية',t.progress+'%']].map(([l,v])=>'<div class="panel"><small>'+l+'</small><br><strong>'+v+'</strong></div>').join('')}</div><p>مرفقات ناقصة ${t.missing} · بانتظار المراجعة ${t.pending} · ${t.members} أعضاء · ${t.contributions} مساهمات</p>
 <p class="mut">${Object.keys(metricNames).filter(k=>t[k]!=null).map(k=>metricNames[k]+' '+t[k]+(['survey','goals'].includes(k)?'%':'')+(k==='unique'&&!t.uniqueComplete?' (جزئي)':'')).join(' · ')}</p>
 ${pendingView()}<h3>ترتيب التقرير</h3>${chosen.map((k,i)=>{const p=pby(k);return row((i+1)+' · '+e(p.title)+'<br><small>'+e(p.outputs.filter(o=>p.missing.includes(o.id)).map(o=>o.spec.title+' — '+o.assigned).join('، ')||(!p.outputs.length?'لم تُحدّد المخرجات':''))+'</small>',act('focus','تفاصيل',k)+act('up','↑',k)+act('down','↓',k)+act('exclude','استثناء',k))}).join('')}<div class="row">${act('estimate','تقدير صفحات PDF')+act('release','تجهيز التقرير','','primary')}${act('cert3','إصدار الشهادات')}</div>`
 }catch(err){fail(err)}
}
function libraryUI(){
 return '<div class="row">'+(can('reports',c)?act('report','+ قالب عمادة'):'')+(can('issue',c)?act('cert','+ قالب شهادة')+act('cert3','إصدار شهادات'):'')+'</div><h3>قوالب النادي</h3>'+panels(data.templates.map(t=>row(e(t.title)+' · '+({cert:'شهادة',report:'تقرير',org:'هيكل',distribution:'توزيع'}[t.kind])+'<br><small>'+e(t.config.levels)+'</small>',t.kind==='report'&&can('reports',c)?act('map','ربط الحقول',t.id):'')))+'<h3>سجل الإصدارات</h3>'+panels(data.releases.map(r=>row('<b>'+e(r.title)+'</b> · '+e(r.status)+'<br><small>إصدار '+r.version+' · '+new Date(1000*r.stamp).toLocaleString('ar-SA')+'</small>',link(getfile(r.id),'تحميل '+r.ext.toUpperCase()))))
}
function corePage(){
 return ({hier:hierarchy,programs:programUI,builder,library:libraryUI}[page])()
}
function coreOpen(a,id){
 const p=pby(focusId),o=p?.outputs.find(v=>v.id===id),spec=o?.spec||{},par=data.org.find(n=>n.id===id),info=JSON.parse(par?.info||'{}')
 let h='',b='',send='حفظ'
 coreKey=a;coreId=id;coreVersion=o?.version
 const title=(v='')=>field('title','الاسم',v)
 if(a==='orgEdit'){
 h='بيانات الوحدة';b=title(par?.name)+field('level','المسمى الإداري',info.level||units[par?.kind])+pick('parent','تتبع إلى',Object.fromEntries(Object.entries(orgs()).filter(([k])=>!id||!chain(k).includes(id))),par?.parent||c)+field('rank','الترتيب بين الوحدات',info.rank||1,'number')+check3('branch','تعمل كفرع مستقل في الفلاتر',par?.kind==='branch')+'<small>تغيير التبعية يغيّر الصلاحيات الموروثة.</small>'
 }else if(a==='orgSave'||a==='distribution'){h='حفظ قالب';b=title()+'<small>قالب الهيكل ينسخ الوحدات دون الأعضاء. توزيع المخرجات يحفظ متطلبات البرنامج ومواعيدها نسبة لتاريخه.</small>'}
 else if(a==='orgApply'){h='إضافة هيكل من قالب';b=pick('id','القالب',tlist('org'))+pick('parent','تحت',orgs())}
 else if(a==='orgDelete'||a==='orgMerge'){h='أرشفة '+par.name;b=(a==='orgMerge'?pick('parent','دمج في',Object.fromEntries(Object.entries(orgs()).filter(([k])=>!chain(k).includes(id)))):'تنتقل العضويات والوحدات الفرعية إلى المستوى الأعلى.')+'<p>سيُسحب التفويض المباشر للوحدة وتتغير الصلاحيات الموروثة. تبقى الإصدارات السابقة محفوظة.</p>';send='تأكيد'}
 else if(['program','editProgram','launch'].includes(a)){
 h='سجل البرنامج';b=title(p?.title)+field('ptype','نوع البرنامج',p?.ptype)+field('day','التاريخ',p?.day,'date')+field('year','السنة الدراسية',p?.year)+field('term','الفصل',p?.term)+colorField(p?.meta?.color)+(a==='editProgram'&&window.nasjCloud?area('goal','الهدف',p.meta.goal):'')
 if(a==='launch'){
 const plan=data.plans.find(v=>v.id===id)
 h='بدء التنفيذ';send='إنشاء سجل التنفيذ'
 b='<div class="launchIntro"><small>نسخة '+plan.revision+' · '+e(plan.due)+'</small><h2>'+e(plan.title)+'</h2><p>ينتقل الاسم والموعد فقط. تبقى ملاحظات الإعداد خاصة بالمحررين، ويظل نشر الإعلان خطوة مستقلة.</p></div>'+field('ptype','نوع البرنامج')+field('year','السنة الدراسية')+field('term','الفصل')
 }
 if(a!=='editProgram')b+=pick('org','الجهة المالكة',Object.fromEntries(Object.entries(orgs()).filter(([k])=>can('programs',k))),s)+area('goal','الهدف')+(window.nasjCloud?'':opt3('template','استخراج متطلبات القالب',{'':'بدون',...tlist('report')}))+opt3('distribution','نسخ توزيع سابق',{'':'بدون',...tlist('distribution')})
 }else if(a==='stage'){h='حالة البرنامج';b=pick('stage','الحالة',stages,p.stage)}
 else if(a==='event'){h='فعالية تابعة للبرنامج';b=title()+field('day','التاريخ',p.day,'date')}
 else if(a==='output'||a==='editOutput'){
 h='مواصفات المخرج'
 let people=Object.fromEntries(Object.entries(data.people).map(([k,v])=>['person:'+k,'عضو · '+v]))
 let groups=Object.fromEntries(Object.entries(orgs()).map(([k,v])=>['unit:'+k,'وحدة · '+v]))
 b=title(spec.title)+(o?'':opt3('event','النطاق',{'':'البرنامج',...Object.fromEntries(p.events.map(v=>[v.id,v.title]))}))+pick('assignee','الجهة أو الفرد',{...groups,...people},spec.assignee)+pick('reviewer','المراجع المستقل',data.people,spec.reviewer||user.id)+field('due','الموعد',spec.due||p.day,'date')+(o?'':opt3('quickField','الحقل في التقرير',{'':'مخرج مخصص',...metricNames,images:'صور البرنامج'}))+field('field','مفتاح الحقل',spec.field,'text',true,o?'readonly':'')+pick('type','نوع البيانات',ft,spec.type)+field('count','الحد الأدنى للعناصر',spec.count||1,'number')+field('ext','الامتدادات مثل pdf,mp4',spec.ext,'text',false)+check3('required','إلزامي للاعتماد',spec.required??true)
 }else if(a==='submit'){
 h=spec.title;b=spec.type==='ratio'?field('value','المتحقق أو عدد الراضين','','number')+field('base','الإجمالي أو عدد المستجيبين','','number'):spec.type==='number'?field('value','القيمة','','number',true,'step="any"'):['photo','files'].includes(spec.type)?field('attachments','المرفقات · حتى '+(window.nasjCloud?'٥':'٨')+' ميجابايت للملف','','file',true,'multiple'):area('value',spec.type==='ids'?'معرّفات موثوقة فقط، كل معرّف بسطر':'كل عنصر في سطر','',true)
 }else if(a==='changeReviewer'){h='المراجعة';b=pick('reviewer','المراجع الجديد',data.people)}else if(a==='return'){h='إرجاع للمراجعة';b=area('reason','ملاحظات مطلوبة','',true)}
 else if(a==='cert'||a==='report'){
 h='رفع قالب';b=title()+field('templateFile',a==='cert'?'صفحة PDF واحدة أو صورة':'مستند Word بصيغة DOCX','','file')
 if(a==='cert')b+=['x','y','line','size'].map((k,j)=>field(k,['موضع الاسم أفقيًا','موضع الاسم رأسيًا','موضع أسماء البرامج رأسيًا','حجم الخط'][j],[.5,.48,.64,.045][j],'number',true,'step=".001"')).join('')+field('color','لون الكتابة','#38253d','color')
 else b+=field('levels','أنواع الاستخدام','برنامج، مجمع، شهري، فصلي، سنوي')+'<small>ضعي {{#programs}} و{{/programs}} في فقرتين مستقلتين حول الجزء المتكرر، و{{outputs}} و{{photos}} في فقرات مستقلة. الحقول الأخرى مثل {{title}} و{{attendance}}. يتوفر مثال داخل الحزمة.</small>'
 }else if(a==='map'){
 let t=data.templates.find(r=>r.id===id);h='حفظ نسخة مرتبطة';b=title(t.title+' · مرتبطة')+t.config.tokens.map(k=>field('map_'+k,k,t.config.map[k]||k)).join('')+'<small>استخدمي مفتاح المخرج أو حقلاً عامًا مثل title أو day أو org.</small>'
 }else if(a==='release'||a==='cert3'){
 let cert=a==='cert3';h=cert?'شهادات المستحقين':'إصدار التقرير';b=title(cert?'شهادات المشاركة':'تقرير البرامج')+(cert?pick('template','قالب محفوظ',tlist('cert'))+pick('method','المستحقون',{combined:'شهادة لكل مساهم تجمع البرامج المحددة',each:'شهادة لكل مساهم في كل برنامج',members:'الأعضاء في النطاق الحالي',manual:'قائمة أسماء'})+'<p class="mut">تصل الشهادة إلى حساب العضو عند الاختيار من السجلات. الأسماء اليدوية للتصدير فقط.</p>'+area('names','الأسماء اليدوية، كل اسم بسطر')+check3('zip','PDF منفصل لكل شهادة داخل ZIP'):pick('mode','النوع',modes,'combined')+(chosen.length===1?opt3('event','الفعالية عند اختيار تقرير فعالية',{'':'على مستوى البرنامج',...Object.fromEntries(pby(chosen[0]).events.map(v=>[v.id,v.title]))}):'')+opt3('template','القالب',{'':'PDF تلقائي',...tlist('report')})+check3('final','اعتماد نهائي · اتركيه فارغًا للمسودة'))+'<p class="mut">عدد البرامج المحددة '+chosen.length+' · الفترة تعتمد على اختيارك في مركز التقارير.</p>';send='إصدار وحفظ'
 }else{h=({accept:'اعتماد التسليم',approveProgram:'اعتماد البرنامج',task:'إنشاء مهمة للمسؤولين',remind:'إرسال تذكير داخل النادي'})[a];b=e(o?.spec.title||p?.title);send='تأكيد'}
 show(h,form('core',b,send))
}
async function coreClick(a,id){
 if(a==='batch'){
 coreKey='batch';coreId='';coreVersion=0
 const list=missingRows().filter(([p])=>p.manager)
 const body=list.map(([p,o])=>'<label class="check"><input type="checkbox" checked name="pending" value="'+o.id+'"> '+e(p.title+' · '+o.spec.title)+'<br><small>'+e(recipient(o))+'</small></label>').join('')
 return show('متابعة النواقص',form('core','<p class="mut">التذكير داخل حساب المستلم. لن نكرر الإجراء لنفس النسخة خلال ٢٤ ساعة. عند إسناد المخرج لوحدة، يصل لكل أعضائها النشطين عدا المراجع.</p>'+pick('kind','نوع المتابعة',{remind:'تذكير داخل النادي',task:'إنشاء مهمة مرتبطة'})+body,'تنفيذ للصفوف المحددة'))
 }
 if(a==='estimate'){const r=await api('core',{a,club:c,ids:chosen});return message('القالب التلقائي · نحو '+r.pages+' صفحات')}
 if(a==='focus'){page='programs';focusId=id;draw();window.scrollTo(0,0);return}
 if(a==='include'){chosen=[id];page='builder';draw();return}
 if(a==='access'){page='members';s=id;draw();return}
 if(a==='clear')filters={}
 else if(a==='empty')chosen=[]
 else if(['year','term','select'].includes(a)){
  if(a!=='select'&&(!filters.year||a==='term'&&!filters.term))throw Error('حددي السنة، وأضيفي الفصل عند اختيار تقرير فصلي')
  chosen=data.programs.filter(p=>p.report&&(a==='select'?matches(p):p.year===filters.year&&(a==='year'||p.term===filters.term)&&p.stage!=='cancelled')).map(p=>p.id)
 }else if(['up','down','exclude'].includes(a)){
  let index=chosen.indexOf(id);chosen.splice(index,1)
  if(a!=='exclude')chosen.splice(Math.max(0,index+(a==='up'?-1:1)),0,id)
 }else return coreOpen(a,id)
 content()
}
async function coreSubmit(fd){
 let d={a:coreKey,id:coreId,club:c,version:coreVersion,...Object.fromEntries(fd)}
 if(coreKey==='launch')d.revision=data.plans.find(v=>v.id===coreId).revision
 if(coreKey==='batch'){
 const items=Object.fromEntries(fd.getAll('pending').map(id=>[id,data.programs.flatMap(p=>p.outputs).find(o=>o.id===id).version]))
 const result=await api('core',{club:c,a:'batch',items,kind:d.kind})
 dialog.close();await load();message(result.count?'حُفظت '+result.count+' متابعات داخل النادي':'لا توجد متابعة جديدة. تم تجاوز المكرر.');return
 }
 if(['cert','report'].includes(coreKey)){
  let file=d.templateFile;delete d.templateFile
  const f=new FormData();f.set('file',file);f.set('club',c);f.set('kind',coreKey);f.set('meta',JSON.stringify(d))
  await api('core/upload',f)
 }else{
  if(coreKey==='map')d.map=Object.fromEntries(Object.entries(d).filter(([k])=>k.startsWith('map_')).map(([k,v])=>[k.slice(4),v]))
  if(coreKey==='submit'&&d.attachments){
   d.files=[]
   for(const file of fd.getAll('attachments')){
    const f=new FormData();f.set('file',file);f.set('club',c);f.set('kind','evidence');f.set('meta',JSON.stringify({id:coreId}))
    d.files.push((await api('core/upload',f)).id)
   }
   delete d.attachments
  }
  if(['release','cert3'].includes(coreKey)){
   d.a='release';d.ids=chosen;d.scope=s
   if(coreKey==='cert3'){d.mode='cert';d.final=true;if(['manual','members'].includes(d.method))d.ids=[]}
  }
  const res=await api('core',d)
  if(['program','launch'].includes(d.a)){focusId=res.id;page='programs'}
  if(d.a==='release')page='library'
  if(d.a==='orgDelete'||d.a==='orgMerge')s=c
 }
 dialog.close();await load();message('حُفظ التغيير')
}

const root=document.querySelector('#ops'),$=q=>root.querySelector(q),P='/api/nasj/',url=new URLSearchParams(location.search)
let workEnabled=false,folder='',c=url.get('ops')||'industry',s=c,user,data,page='home',q='',demo,dialog
const e=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const btn=(a,t,id='',style='')=>`<button type="button" data-a="${a}" data-id="${e(id)}" class="${style}">${t}</button>`
const link=(href,title)=>`<a href="${e(href)}" target="_blank" rel="noopener">${title} ↗</a>`
const opts=(obj,v)=>Object.entries(obj).map(([k,t])=>`<option value="${e(k)}" ${v===k?'selected':''}>${e(t)}</option>`).join('')
const pick=(name,label,obj,v)=>`<label>${label}<select name="${name}" required>${opts(obj,v)}</select></label>`
const field=(n,label,v='',type='text',req=true,extra='')=>`<label>${label}<input name="${n}" type="${type}" value="${e(v)}" ${req?'required':''} ${extra}></label>`
const area=(n,label,v='',req=false)=>`<label>${label}<textarea name="${n}" rows="3" ${req?'required':''}>${e(v)}</textarea></label>`
const form=(a,body,title='حفظ')=>`<form data-form="${a}">${body}<p class="error" role="alert"></p><div class="row actions"><button class="primary">${title}</button></div></form>`
const panels=(a,empty='لا توجد عناصر هنا حاليًا')=>a.join('')||`<div class="panel mut">${empty}</div>`
const row=(left,right='')=>`<div class="item"><div>${left}</div><div class="row">${right}</div></div>`
// بلا # حتى لا يغيّر مولّد الثيم ألوان البرامج
const PCOLORS=Object.fromEntries(Object.entries({f7e8b2:'أصفر',ff7d6b:'مرجاني','5fd08a':'أخضر','4fd8cb':'فيروزي',c79bff:'بنفسجي',ff8fc4:'وردي',ffb257:'برتقالي',e0435c:'أحمر'}).map(([k,n])=>['#'+k,n]))
const pcolor=v=>PCOLORS[v]?v:'#f7e8b2'
const colorField=v=>window.nasjCloud?`<fieldset class="swatches"><legend>لون البرنامج</legend>${Object.entries(PCOLORS).map(([c,n])=>`<label title="${n}"><input type="radio" name="color" value="${c}" aria-label="${n}" ${c===pcolor(v)?'checked':''}><span style="--pc:${c}"></span></label>`).join('')}</fieldset>`:''
const weave=`<svg viewBox="0 0 490 220" preserveAspectRatio="xMinYMid slice" fill="none" aria-hidden="true">${Array.from({length:29},(_,i)=>`<path stroke="${i<14?'#f78558':'#fbd081'}" stroke-width="1.6" d="M -15 ${-55+i*8} C 120 ${355-i*6} 245 ${-175+i*8} ${350+i*5} 260"/>`).join('')}</svg>`
const kinds={task:'المهام',document:'الوثائق',meeting:'الاجتماعات',announcement:'الإعلانات',application:'الانضمام',partner:'الشراكات',finance:'المالية',file:'أرشيف الوثائق',report:'تقارير المهام'}
const units={branch:'فرع',department:'قسم',committee:'لجنة',plan:'خطة',program:'برنامج',event:'فعالية',task:'مهمة'}
const states={open:'جديدة',requested:'بانتظار القرار',active:'قيد التنفيذ',submitted:'للمراجعة',approved:'معتمدة',returned:'تحتاج تعديل',issued:'صادرة',revoked:'ملغاة',rejected:'مرفوضة',waiting:'قائمة الانتظار'}
const pages={...extra,home:'لوحة النادي',timeline:'جدولي',task:'المهام',tree:'سجل الخطط',members:'الأعضاء والتفويض',document:'طلبات الوثائق',cert:window.nasjCloud?'الشهادات':'طباعة الشهادات',...(window.nasjCloud&&{data:'استيراد وتصدير'}),meeting:'الاجتماعات',application:'الانضمام',announcement:'الإعلانات',report:'تقارير المهام',file:'أرشيف الوثائق',partner:'الشراكات',finance:'المالية',audit:'سجل العمليات',trash:'المحذوفات',studio:'إعداد البرامج',points:'سجل النقاط',...(window.nasjCloud&&{gallery:'المعرض الإعلامي',programs:'تسليم اللجان'}),...(window.nasjCloud&&{deanery:'تقارير العمادة'})}
const paths=['M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z','M4 5h16v16H4zM8 3v5m8-5v5M4 11h16','M4 4h16v16H4zM8 12l3 3 6-7','M3 6h7l2 3h9v11H3z','M15 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 21a8 7 0 0 1 16 0M18 5q7 4 0 8','M5 3h10l4 4v14H5zM9 11h6m-6 5h5','M12 16a6 6 0 1 1 0-12 6 6 0 1 1 0 12M9 16l-1 6 4-2 4 2-1-6','M3 6h12v12H3zM15 10l6-4v12l-6-4','M4 12h16M12 4v16','M3 10l16-6v16L3 14zM6 16l2 5','M4 20V9m7 11V4m7 16v-7','M3 6h18v14H3zM3 10h18','M3 13l6-6 12 7-6 6z','M3 5h18v14H3zM8 12h8','M12 21a9 9 0 1 1 0-18 9 9 0 1 1 0 18M12 7v5l4 2','M3 6h18M9 3h6M6 6v15h12V6']
const can=(p,id=s)=>data.scope[id]?.includes(p),any=p=>Object.values(data.scope).some(a=>a.includes(p)),owner=()=>roles.admin||data.club.owner===user.id
const node=id=>data.units.find(x=>x.id===id),label=id=>id===c?data.club.name:node(id)?.name||'',chain=id=>id===c?[c]:[...chain(node(id).parent),id]
const people=()=>Object.fromEntries(data.members.map(m=>[m.user,m.name])),name=id=>people()[id]||id
const own=()=>data.members.filter(m=>m.user===user.id)
const scopes=()=>Object.fromEntries([c,...data.units.filter(t=>!JSON.parse(t.info).retired).map(t=>t.id)].map(id=>[id,chain(id).slice(id===c?0:1).map(label).join(' / ')]))
const inScope=id=>chain(id).includes(s)
const authFields=()=>field('email','البريد الإلكتروني','','email',true,'autocomplete="username"')+field('password','كلمة المرور','','password',true,'autocomplete="current-password"')
async function api(route,body,blob=false){
 const multipart=body instanceof FormData
 const identity=user&&route!=='session'?{'X-Account':user.id}:{}
 let r
 try{r=await fetch(P+route,body?{method:'POST',headers:{...identity,'X-Nasj':'1',...multipart?{}:{'Content-Type':'application/json'}},body:multipart?body:JSON.stringify(body)}:{headers:identity})}catch{throw Error('انقطع الاتصال. تحققي من الشبكة ثم أعيدي المحاولة.')}
 if(user&&r.status===401&&route!=='login'){window.goNasj('/');throw Error('انتهت الجلسة')}
 if(!r.ok){const err=await r.json().catch(()=>({}));if(err.detail?.startsWith?.("تغيّر الحساب"))window.goNasj("/");throw Error(typeof err.detail==='string'?err.detail:'تعذر تنفيذ الطلب. تحققي من الحقول وحجم الملف.')}
 return blob?r.blob():r.json()
}
function show(title,body){
 dialog=$('dialog');dialog.innerHTML=`<div class="row spread"><h2>${e(title)}</h2>${btn('close','إغلاق')}</div>${body}`
 dialog.showModal()
}
function message(t){if(window.nasjCloud)window.nasjSfx?.(/شهاد/.test(t)?'success':'pop');let el=document.createElement('div');el.className='notice';el.textContent=t;root.append(el);setTimeout(()=>el.remove(),3800)}
async function load(){
 const session=await api('session');window.nasjSession=session;user=session.user;demo=session.demo;workEnabled=session.work
 if(!user){
 taskFilter11='all';clubFilter11='';data=null;roles=null;folder='';chosen=[];filters={};focusId='';q='';section7='overview';page='home'
 if(!demo.length)return gate.welcome()
 root.innerHTML=`<div class="bar"><a class="logo" href="/">نَسْج</a>${c==="work"?"مساحة الشركات":"مساحة الأندية"}</div><div class="login"><div class="hero">${weave}<h1>${c==="work"?"تحديات الشركات":"أهلًا بك في النادي"}</h1><p>${demo.length?'بيانات تجريبية على جهازك. اختاري شخصية لتجربة صلاحياتها.':'سجّلي الدخول لمتابعة مهامك ووثائقك.'}</p></div>${demo.length?'<div class="grid">'+demo.map(v=>btn('demo',e(v.name)+' · '+({owner:'قائدة النادي',leader:'ينبع',student:'طالبة',camera:'عضوة',other:'الابتكار'}[v.id]||'تجربة'),v.id)).join('')+'</div><div class="row">'+btn('gate-login','فتح شاشة الدخول والتسجيل','','primary')+'</div><details><summary>دخول بحساب محلي مسجّل</summary>'+form('login',authFields(),'دخول')+'</details>':form('login',authFields(),'تسجيل الدخول')}</div>`;return}
 roles=await api('access')
 if(roles.admin&&url.has('tab'))return dashboard()
 if(roles.admin&&(!url.has('ops')||!roles.clubs.some(t=>t.id===c))){data={records:[],members:[],club:{info:'{}'}};return reviewPage()}
 if(c==='work'&&workEnabled){location.replace('?view=overview&tab=company&from=work');return}
 if(c==='work'){history.replaceState(null,'','/');url.delete('ops');c=s='industry'}
 
 if(!roles.clubs.length){data={timeline:[],mine:[],myDocs:[],clubs:[]};return dashboard()}
 if(!roles.clubs.some(v=>v.id===c))c=s=roles.live[0]?.id||roles.clubs[0].id
 try{data=await api('state?club='+encodeURIComponent(c))}
 catch(err){root.innerHTML='<div class="login">'+e(err.message)+' · '+link('?ops=industry','رواد الصناعة')+btn('logout','تغيير الحساب')+btn('club','إنشاء نادٍ')+'</div><dialog></dialog>';return}
 if(!url.has('ops'))return dashboard()
 Object.assign(data,await api('core?club='+encodeURIComponent(c)))
 if(url.has('unit')){s=url.get('unit');url.delete('unit')}
 if(!Object.hasOwn(data.scope,s)||s!==c&&!node(s))s=c
 if(!owner()&&!own().length&&!['home','application'].includes(page))page='home'
 draw()
 const meet=url.get('meeting')
 if(meet&&location.hash&&data.records.some(r=>r.id===meet&&r.kind==='meeting')){
 const code=location.hash.slice(1);history.replaceState(null,'','?ops='+c);url.delete('meeting')
 open('attend',meet);if($('[name=code]'))$('[name=code]').value=code
 }
}
function draw(){
 const restricted={deanery:'reports',builder:'reports',cert:'issue',data:'export',finance:'finance',file:'files',audit:'audit',trash:'delete',report:'reports'}
 const items=menuOrder.filter(k=>pages[k]).map(k=>[k,pages[k]]).map(([k,t],i)=>[k,!owner()&&!own().length&&!['application','home'].includes(k)||restricted[k]&&!any(restricted[k])&&!(window.nasjCloud&&(k==='cert'&&any('approve')||k==='data'&&(any('members')||any('programs'))))?'':btn('page',`<svg viewBox="0 0 24 24"><path d="${paths[Object.keys(pages).indexOf(k)%paths.length]||paths[k==='studio'?3:13]}"/></svg>${t}`,k,page===k?'active':'')])
 const nav=window.nasjCloud?menuSets.map(([head,keys])=>{const part=items.filter(x=>x[1]&&keys.includes(x[0])).map(x=>x[1]).join('');return part?'<details class="navFold"'+(keys.includes(page)?' open':'')+'><summary>'+head+'</summary>'+part+'</details>':''}).join(''):items.map(x=>x[1]?(menuGroups[x[0]]?'<small class="navGroup">'+menuGroups[x[0]]+'</small>':'')+x[1]:'').join('')
 root.innerHTML=`${nav7(roles.admin?'إدارة المنصة':'مساحة النادي',true)}
 <div class="context7">${btn('menus7','☰ الأقسام')}<select aria-label="النادي" id="club">${opts(Object.fromEntries(data.clubs.map(t=>[t.id,t.name])),c)}</select>
 ${roles.admin?'<b>وضع الإدارة</b>':roles.live.some(v=>v.id===c)?'<small>'+roles.live.filter(v=>v.id===c).map(v=>e(v.title)).join(' · ')+'</small>':''}
 ${workEnabled?'<a href="/?ops=work">مساحة خاصة</a>':''}${demo.length?btn('club','+ نادٍ')+'<a href="/original">الواجهة السابقة</a>':''}</div>
 <div class="layout"><aside>${nav}</aside><div><div class="row spread"><h2>${pages[page]}</h2><div class="row">${owner()&&(!window.nasjCloud||roles.inbox.some(r=>r.c===c))?btn('lead-refresh','طلبات القيادة · '+roles.inbox.filter(r=>r.c===c).length):''}${owner()&&(!window.nasjCloud||page==='home')?btn('settings','إعدادات النادي'):''}${!window.nasjCloud&&can('members')&&can('add')?btn('import','استيراد مهام'):''}${can('add')&&(!window.nasjCloud||page==='home'||page==='task')?btn('new','+ مهمة جديدة','task','primary'):''}</div></div>
 ${page==='timeline'||window.nasjCloud&&(page==='home'||page==='gallery')?'':`<div class="filters"><select id="scope" aria-label="تصفية حسب النطاق">${opts({...scopes(),[c]:'كل الفروع واللجان'},s)}</select>${window.nasjCloud&&(page==='cert'||page==='data'||page==='deanery')?'':`<input id="search" type="search" placeholder="ابحثي بالاسم أو المهمة أو المهارة" value="${e(q)}">`}</div>`}
 ${page==='home'?(owner()?accessPanel():btn('lead-apply','طلب صلاحية قيادية')):''}<div id="content"></div></div></div><dialog></dialog>`
 content()
}
function card(r){
 const b=r.body,id=r.id,k=r.kind,st=r.state,mine=r.target===user.id,ok=p=>can(p,r.scope)
 let a='',add=(key,t,style)=>a+=btn(key,t,id,style)
 if(b.output)return row('<h3>'+e(r.title)+'</h3>'+e(b.due),act('focus','فتح المخرج',b.program))
 if(r.deleted)add('restore','استعادة')
 else{
 if(k==='file'&&ok('edit'))add('move','نقل')
 if(b.file)a+=link(P+'file/'+id+'?club='+c,'المرفق')
 if(k==='task'&&mine&&['open','active','returned'].includes(st))add('submit','تسليم المهمة','primary')
 if(k==='document'&&['requested','issued'].includes(st))a+=link(P+'doc/'+id+'?club='+c,st==='issued'?'فتح الوثيقة':'معاينة المسودة')
 if(k==='document'&&st==='issued'){a+=link('/verify/'+r.token,'تحقق');if(ok('issue'))add('cancel','إلغاء الإصدار')}
 if(!mine&&ok('approve')){
 if(k==='document'&&ok('issue')&&['requested','revoked'].includes(st))add('issue','اعتماد وإرفاق','primary')
 if(st==='submitted'||k==='application'&&['requested','waiting'].includes(st))add('approve','اعتماد','primary')
 }
 if(k==='application'&&st==='requested'&&ok('members'))add('wait','انتظار')
 if(['requested','submitted','waiting'].includes(st)&&ok('reject'))add('reject','إرجاع مع سبب')
 if(k==='meeting')add('attend','تسجيل الحضور')
 if(ok('edit')&&['open','active','returned'].includes(st))add('edit','تعديل')
 if(ok('delete')&&st!=='issued')add('delete','حذف')
 }
 return row(`<div class="row"><h3>${e(r.title)}</h3><span class="pill ${st}">${states[st]}</span></div><small>${e([r.person,...chain(r.scope).slice(1).filter(x=>node(x).kind!=='task').map(label),b.due,b.skill,b.priority,b.earned!=null?b.earned+' نقاط':'',b.amount?b.amount+' ر.س · '+b.category:''].filter(Boolean).join(' · '))}</small>${[b.details,b.evidence,b.feedback,b.reason,k==="meeting"?b.start:"",b.attendance?'الحضور المسجل لديك '+b.attendance.length:''].filter(Boolean).map(v=>'<p>'+e(v)+'</p>').join('')}`,a)
}
// في النسخة السحابية: أقسام لم تُنقل بعد، وصفحة الشهادات تعمل بتوليد الملف داخل المتصفح
const notMoved=['builder','library','document']
function clubExtra(host,kind){
 import('/club.js').then(m=>m.render(host,{club:c,kind,open:k=>{page=k;q='';draw();window.scrollTo(0,0)}})).catch(()=>{host.innerHTML='<p class="error">تعذر تحميل الصفحة. تحققوا من الاتصال وأعيدوا المحاولة.</p>'})
}
function content(){
 if(window.nasjCloud&&notMoved.includes(page)){$('#content').innerHTML=(page==='document'?myCertificates(true):'')+'<div class="panel"><h2>هذا القسم لم يُنقل بعد</h2><p>سيعمل في دفعة لاحقة من النقل. المهام والأعضاء والاجتماعات والإعلانات والشهادات تعمل الآن.</p></div>';return}
 if(window.nasjCloud&&page==='gallery'){clubExtra($('#content'),'gallery');return}
 if(window.nasjCloud&&page==='deanery'){const host=$('#content');import('/reports.js').then(m=>m.render(host,{club:c,scope:s})).catch(()=>{host.innerHTML='<p class="error">تعذر تحميل الصفحة. تحققوا من الاتصال وأعيدوا المحاولة.</p>'});return}
 if(window.nasjCloud&&(page==='cert'||page==='data')){const host=$('#content');if(page==='cert'&&!can('issue')&&!can('approve'))return host.innerHTML='<p>اختاروا نطاقًا تملكون فيه صلاحية الإصدار.</p>';import(page==='cert'?'/certificates.js':'/data.js').then(m=>m.render(host,{club:c,scope:s})).catch(()=>{host.innerHTML='<p class="error">تعذر تحميل الصفحة. تحققوا من الاتصال وأعيدوا المحاولة.</p>'});return}
 const rr=data.records.filter(r=>!!r.deleted===(page==='trash')&&inScope(r.scope)&&JSON.stringify(r).includes(q))
 const tasks=rr.filter(r=>r.kind==='task'),done=tasks.filter(r=>r.state==='approved'),queue=rr.filter(r=>['submitted','requested','returned','waiting'].includes(r.state))
 let html=''
 if(extra[page])html=corePage()
 else if(page==='studio')html=studio()
 else if(page==='file')html=filesView(rr)
 else if(page==='points')html=pointView(rr)
 else if(page==='home'&&window.nasjCloud){
 html=`<div class="hero">${weave}<h1>${e(label(s))}</h1><p>${queue.length?'عندكم '+queue.length+' عناصر بانتظار إجراء أو متابعة.':'لا طلبات معلّقة في هذا النطاق.'} اكتمل ${done.length} من ${tasks.length} مهام.</p>${roles.admin?btn('page','سجل العمليات','audit'):own().length?'':btn('new','طلب انضمام','application')}</div><div id="dash"></div>${queue.length?'<h2>تحتاج متابعة</h2>'+panels(queue.map(card)):''}`
 }else if(page==='home'){
 html=`<div class="hero">${weave}<h1>${e(label(s))}</h1><p>${queue.length?'عندك '+queue.length+' عناصر بانتظار إجراء أو متابعة.':'ما عندك طلبات معلّقة في هذا النطاق.'} اكتمل ${done.length} من ${tasks.length} مهام.</p>${roles.admin?btn('page','سجل العمليات','audit'):own().length?(window.nasjCloud?'':btn('new','طلب وثيقة ختامية','document')):btn('new','طلب انضمام','application')}</div>
 <div class="stats">${[['task','المهام المفتوحة',tasks.length-done.length],['task','المهام المعتمدة',done.length],['document','طلبات الوثائق',rr.filter(t=>t.kind==='document'&&t.state==='requested').length],['points','نقاط النشاط',done.reduce((n,t)=>n+t.body.earned,0)+data.points.filter(t=>inScope(t.scope)).reduce((n,t)=>n+t.delta,0)]].map(([k,t,n])=>btn('page',t+'<strong>'+n+'</strong>',k)).join('')}</div><h2>تحتاج متابعة</h2>${panels(queue.map(card),'تمت متابعة جميع الطلبات')}<h2>أقرب التسليمات</h2>${panels(tasks.filter(r=>!['approved','submitted'].includes(r.state)).sort((a,b)=>a.body.due.localeCompare(b.body.due)).slice(0,5).map(card))}`
 }else if(page==='timeline'){
 let all=data.timeline.map(r=>({...r,b:JSON.parse(r.body)})).sort((a,b)=>a.b.due.localeCompare(b.b.due))
 html='<div class="panel">مهامي في كل الأندية · '+all.filter(r=>r.state==='approved').reduce((n,r)=>n+r.b.earned,0)+' نقطة معتمدة</div>'+panels(all.map(r=>row('<b>'+e(r.b.due)+' · '+e(r.title)+'</b><br>'+e(r.name)+' · '+states[r.state]+(all.some(t=>t.id!==r.id&&t.b.due===r.b.due&&t.state!=='approved'&&r.state!=='approved')?' · أكثر من تسليم في اليوم نفسه':''),btn('jump','فتح المهام',r.c))))
 }else if(page==='members'){
 html='<div class="row">'+(can('members')?btn('member','إضافة عضو'):'' )+(can('roles')?btn('grant','تفويض صلاحيات','','primary'):'')+(owner()?btn('transfer','تسليم القيادة'):'')+'</div>'+panels(data.members.filter(m=>inScope(m.unit)&&m.name.includes(q)).map(m=>row('<b>'+e(m.name)+'</b> · '+e(m.position)+'<br><small>'+e(label(m.unit))+' · '+e(m.since)+'</small>',m.user===data.club.owner?'قيادة كاملة':'')))+'<h2>التفويضات السارية</h2>'+panels(data.grants.filter(g=>inScope(g.scope)).map(g=>row('<b>'+e(name(g.user))+' · '+e(g.name.split(' · ')[0])+'</b> / '+e(label(g.scope))+'<br>'+JSON.parse(g.rights).map(k=>data.rights[k]).join('، ')+'<br><small>'+(g.expires?new Date(g.expires*1000).toLocaleString('ar-SA'):'دون انتهاء')+'</small>',owner()||g.issuer===user.id?btn('revoke','سحب',g.id):'')))
 }else if(page==='tree'){
 html=(can('programs')?btn('unit','+ إضافة تحت '+e(label(s))):'')+panels(data.units.filter(t=>!JSON.parse(t.info).retired&&inScope(t.id)&&t.name.includes(q)).map(t=>row('<small>'+e(JSON.parse(t.info).level||units[t.kind]||'وحدة')+' · '+e(label(t.parent))+'</small><h3>'+e(t.name)+'</h3>'+e(Object.values(JSON.parse(t.info)).filter(Boolean).join(' · ')),btn('scope','فتح النطاق',t.id))))
 }else if(page==='cert')html=certUI()
 else if(page==='audit')html=panels(data.audit.filter(r=>JSON.stringify(r).includes(q)).map(r=>row(e(r.name)+' · '+e(r.action)+'<br><small>'+e(r.details)+'</small>',new Date(1000*r.ts).toLocaleString('ar-SA'))))
 else if(page==='trash')html=panels(rr.map(card))
 else{
 const right={finance:'finance',file:'files',report:'reports'}[page]
 let allow=page==='document'?own().length:page==='application'?!roles.admin&&!own().length&&data.club.open:page!=='task'&&can('add')&&(!right||can(right))
 html='<div class="row">'+(allow?btn('new',page==='document'?'طلب وثيقة':page==='application'?'تقديم طلب':'إضافة سجل',page,'primary'):'')+(!window.nasjCloud&&can('reports')&&can('export')?['pdf','xlsx','docx'].map(f=>link(P+'export?club='+c+'&scope='+s+'&kind='+(page==='report'?'task':page)+'&fmt='+f,(page==='report'?'تقرير المهام ':'تصدير ')+f.toUpperCase())).join(''):'')+'</div>'+panels(rr.filter(r=>r.kind===page).map(card))
 }
 $('#content').innerHTML=(page==='document'?myCertificates(true):'')+html
 if(window.nasjCloud&&page==='home'&&$('#dash'))clubExtra($('#dash'),'home')
}
function certUI(){
 if(!can('issue')||!can('export'))return '<p>اختاري نطاقًا تملكين فيه الإصدار والتصدير.</p>'
 return `<div class="panel"><h2>من ردود النموذج إلى الشهادات</h2><p class="mut">راجعي الأسماء قبل التصدير. هذه طباعة على قالبك ولا تضيف اعتمادًا أو توقيعًا.</p><form data-form="cert">
 ${field('file','قالب فارغ من صفحة واحدة · PDF أو صورة','','file',true,'accept=".png,.jpg,.jpeg,.pdf"')}
 ${field('sheet','ردود النموذج · CSV أو Excel (اختياري)','','file',false,'accept=".xlsx,.csv"')}
 <div id="count"></div>${area('people','اسم في كل سطر · ١٠٠ اسم كحد أقصى','',true)}
 <div class="grid">${[['x','أفقيًا من اليسار',.5],['y','رأسيًا من الأعلى',.5],['size','حجم الخط نسبةً للعرض',.04]].map(([n,t,v])=>field(n,t,v,'number',true,'step="0.001" min="0.01" max="0.95"')).join('')}${field('color','اللون','#39252c','color')}</div>
 <div class="row"><button value="preview">معاينة الاسم الأول</button><button class="primary" value="pdf">PDF واحد</button><button value="zip">ملف لكل اسم ZIP</button></div><p class="error"></p><div id="preview"></div></form></div>`
}
let current='',kind=''
function open(a,id){
 current=id;const r=data.records.find(r=>r.id===id),b=r?.body||{},sel=pick('target','المسؤول',people(),r?.target),title=field('title','العنوان',r?.title),details=area('details','التفاصيل',b.details),due=field('due','التاريخ',b.due,'date'),attachment=field('attachment','إرفاق ملف','','file',false)
 const clubFields=()=>{let info=JSON.parse(data?.club.info||'{}');return field('title','اسم النادي',a==='settings'?data.club.name:'')+field('university','الجامعة',info.university)+field('term','الفصل',info.term)}
 let body='',heading='',ok='حفظ'
 if(a==='import'){
 return show('استيراد مهام',form('import','<p>ارفعي جدولًا فيه المهمة والمسؤول والمهارة وموعد التسليم، والفرع أو البرنامج اختياري. استخدمي تاريخ 2027-01-31.</p>'+field('file','Excel أو CSV','','file'),'مطابقة الأعمدة'))
 }
 if(a==='new'||a==='edit'){
 kind=r?.kind||id;heading=kinds[kind]+' · '+label(r?.scope||s)
 body=title+details
 if(kind==='document')body=pick('scope','العضوية',Object.fromEntries(own().map(m=>[m.unit,scopes()[m.unit]])),s)+pick('title','نوع الوثيقة',Object.fromEntries(['وثيقة ختامية','شهادة عضوية','شهادة مشاركة','سجل المساهمات','شهادة قيادة','شهادة إنجاز','شهادة شكر وتقدير','إفادة بمنصب'].map(v=>[v,v])))+area('details','ملاحظة للنادي')
 if(kind==='task')body+=sel+due+field('skill','المهارة الممارسة',b.skill)+(a==='new'?field('points','نقاط التنفيذ',5,'number')+pick('priority','الأولوية',{'متوسطة':'متوسطة','عالية':'عالية','منخفضة':'منخفضة'}):'')
 if(a==='new'){
 if(kind==='meeting')body+=due+field('start','الوقت','','time')
 if(kind==='finance')body+=field('amount','المبلغ بالريال الصحيح','','number')+pick('category','النوع',{'مصروفات':'مصروفات','إيرادات':'إيرادات'})
 if(kind!=='document')body+=attachment
 }
 }else if(a==='grant'){
 heading='تفويض · '+label(s);body=pick('target','العضو',Object.fromEntries(Object.entries(people()).filter(([v])=>![user.id,data.club.owner].includes(v))))+field('title','اسم الدور مثل نائبة النادي')+pick('category','مجموعة النشر',{none:'بدون مجموعة',leader:'القيادات',deputy:'النواب'})+field('until','ينتهي في (اختياري)','','datetime-local',false)+'<div class="grid">'+data.scope[s].map(p=>`<label><input type="checkbox" name="rights" value="${p}"> ${data.rights[p]}</label>`).join('')+'</div><small>يسري على النطاق الحالي وكل ما يتبعه. إدارة الأدوار تتيح إعادة التفويض ضمن الحدود نفسها.</small>'
 }else if(a==='settings'){
 heading='إعدادات النادي';body=clubFields()+area('details','الوصف',JSON.parse(data.club.info).description)+`<label><input type="checkbox" name="open" ${data.club.open?'checked':''}> قبول طلبات الانضمام</label>`
 }else if(a==='club'){heading='تأسيس نادٍ محلي';body=clubFields()}
 else if(a==='member'){heading='عضوية في '+label(s);body=field('email','بريد الحساب المسجل','','email')+field('position','المنصب')+field('since','البداية','','date',false)+(demo.length?'<small>'+demo.map(m=>e(m.name)+' · '+m.id+'@example.test').join('<br>')+'</small>':'')}
 else if(a==='unit'){heading='إضافة تحت '+label(s);body=pick('kind','المستوى',units)+title+details+field('location','المكان','','text',false)+field('due','الموعد','','date',false)}
 else if(a==='transfer'){heading='تسليم القيادة';body=sel+field('confirm','ستُسحب كل التفويضات. اكتبي '+data.club.name+' للتأكيد')}
 else if(a==='submit'){heading='تسليم '+r.title;body=area('evidence','وصفي مساهمتك أو أضيفي رابط الدليل',b.evidence,true)+attachment}
 else if(a==='attend'){heading='الحضور';body=b.code?sel+(window.nasjCloud?'<p>رمز حضور اليوم</p><p dir="ltr" style="font-size:2rem;font-weight:800;letter-spacing:.18em;margin:0">'+e(b.code)+'</p><small>يكتبه العضو من هاتفه في يوم الاجتماع.</small>':'<img alt="رمز الاجتماع" style="max-width:210px;display:block" src="'+P+'meeting/'+r.id+'?club='+c+'"><small>للتجربة على الجهاز نفسه · </small>'+e(b.code)):field('code','رمز الاجتماع')}
 else if(a==='approve'&&r.kind==='task'){heading='اعتماد المساهمة';body='<p>'+e(b.evidence)+'</p>'+(can('score',r.scope)?field('quality','جودة التنفيذ من ٠ إلى ٥',0,'number',true,'min="0" max="5"'):'')+'<small>التسليم المبكر يضيف ٣ نقاط والتأخر يخصم ٣.</small>'}
 else{heading={issue:'اعتماد الوثيقة وإرفاقها للطالب',cancel:'إلغاء الوثيقة',reject:'سبب القرار',delete:'نقل للمحذوفات',restore:'استعادة',approve:'قبول الطلب',revoke:'سحب التفويض وما يعتمد عليه',wait:'نقل إلى الانتظار'}[a];body=['reject','cancel'].includes(a)?area('reason','السبب','',true):'<p>'+e(r?.title)+'</p>';ok='تأكيد'}
 show(heading,form(a,body,ok))
}
function fail(err){const out=$('dialog[open] .error')||$('form .error');if(out)out.textContent=err.message;else message(err.message)}
root.addEventListener('change',ev=>{if(ev.target.matches('[data-tasks11]')){clubFilter11=ev.target.value;taskFilter11='all';dashboard();$('[data-tasks11]')?.focus({preventScroll:true})}})
root.onclick=async ev=>{
 const t=ev.target.closest('[data-a]');if(!t)return
 const {a,id}=t.dataset
 try{
 if(a==='filter11'){taskFilter11=id;dashboard();root.querySelector('[data-a=filter11][aria-pressed=true]')?.focus({preventScroll:true});return}
 if(a==='section7'){section7=id;return reviewPage()}
 if(a==='heavy7')return heavy7(id)
 if(a==='recover7')return recover7(id)
 if(a.startsWith('fix-'))return fix7(a,id)
 if(a==='menus7')return show('أقسام النادي','<div class="all7">'+(workEnabled?'<a href="/?ops=work">مساحة خاصة</a>':'')+$('aside').innerHTML+'</div>')
 if(a.startsWith('gate-'))return gate.click(a,id,t)
 if(a.startsWith('lead-'))return await leadClick(a,id)
 if(a.startsWith('core-'))return await coreClick(a.slice(5),id)
 if(a==='remove')return t.closest('fieldset').remove()
 if(a==='main'){page=id;dashboard();return window.scrollTo(0,0)}
 if(a==='signup'||a==='signin'){
 page=id||'my';show(a==='signup'?'حساب طالب جديد':'تسجيل الدخول',form(a==='signup'?'signup':'login',(a==='signup'?field('name','الاسم الكامل')+field('studentId','الرقم الجامعي'):'')+authFields()+(a==='signup'?'<small>كلمة مرور محلية من ١٠ أحرف على الأقل. لا تستخدمي كلمة مرور حسابك الجامعي.</small>':''),a==='signup'?'إنشاء الحساب':'دخول'));return}
 if(a==='browse'){folder=id;q='';draw();return}
 if(['minus','plus'].includes(a)){let v=$('[name=delta]');v.value=Math.max(-50,Math.min(100,Number(v.value)+(a==='minus'?-1:1)));$('[name=presetPoints]').value='custom';return}
 if(['rename','arrange','draft','publish','withdraw','seen','folder','move','points','undo'].includes(a)){current=id;return specialForm(a,id)}
 if(a==='close')return dialog.close()
 if(a==='demo'||a==='logout'){chosen=[];filters={};focusId='';if(a==='demo'&&['founder','multi'].includes(id)){url.delete('ops');history.replaceState(null,'','/');section7='overview';c=s='industry'}
 if(a==='demo'&&!url.has('ops')&&!['founder','multi','firm'].includes(id)){url.set('ops','industry');c=s='industry';history.replaceState(null,'','/?ops=industry')}
 if(a==='demo'&&id==='firm'){c=s='work';url.set('ops','work');history.replaceState(null,'','/?ops=work')}await api('login',a==='demo'?{demo:id}:{logout:true});page='home';q='';s=c;if(a==='logout'&&!demo.length)return window.goNasj('/');return await load()}
 if(a==='jump'){location.href='?ops='+id+'&view=task';return}
 if(a==='page'||a==='scope'){focusId='';if(a==='scope')s=id;else page=id;q='';draw();window.scrollTo(0,0);$('aside .active')?.scrollIntoView({block:'nearest',inline:'nearest'});return}
 open(a,id)
 }catch(err){fail(err)}
}
root.oninput=ev=>{
 if(ev.target.id==='find7'){
 let visible=0;for(const card of root.querySelectorAll('[data-find]')){card.hidden=!card.dataset.find.toLowerCase().includes(ev.target.value.trim().toLowerCase());if(!card.hidden)visible++}
 $('#empty7').hidden=!!visible;return}
 if(ev.target.id==='search'){q=ev.target.value;content()}}
root.onchange=async ev=>{
 if(ev.target.closest('[data-form=lead-apply]')&&['kind','club'].includes(ev.target.name))return setScope()
 const t=ev.target
 if(t.dataset.select){chosen=chosen.filter(k=>k!==t.dataset.select);if(t.checked)chosen.push(t.dataset.select);return refreshSummary()}
 if(t.closest('#filter3')){filters[t.name]=t.value;return content()}
 if(t.name==='quickField'){
  $('dialog [name=field]').value=t.value
  $('dialog [name=type]').value=t.value==='images'?'photo':!t.value?'text':['survey','goals'].includes(t.value)?'ratio':t.value==='unique'?'ids':'number'
 }
 if(t.name==='field'&&metricNames[t.value]&&$('dialog [name=type]'))$('dialog [name=type]').value=['survey','goals'].includes(t.value)?'ratio':t.value==='unique'?'ids':'number'
 if(t.name==='presetPoints'&&t.value!=='custom')$('[name=delta]').value=t.value
 if(t.name==='preset'){
 $('[name=rules]').value={common:'فهم المشكلة,35\nدقة الحل,40\nوضوح العرض,25',screen:'استيفاء المتطلبات,60\nوضوح المنهج,40',code:'صحة الحل,60\nالكفاءة,20\nقابلية الصيانة,20',auto:'مطابقة الإجابة,100'}[t.value]
 $('#key').innerHTML=t.value==='auto'?field('answer','الإجابة النصية الصحيحة'):''
 }
 if(t.id==='club')location.href='?ops='+t.value
 if(t.id==='scope'){s=t.value;q='';draw()}
 if(t.name==='sheet'&&t.files.length){
 const f=new FormData();f.set('file',t.files[0])
 try{const r=await api('names',f);$('[name=people]').value=r.names.join('\n');$('#count').textContent='عمود '+r.column+' · '+r.names.length+' اسمًا، منها '+(r.names.length-new Set(r.names).size)+' تكرارات';$('.error').textContent=''}catch(err){fail(err)}
 }
}
root.onsubmit=async ev=>{
 ev.preventDefault()
 const f=ev.target,a=f.dataset.form,fd=new FormData(f),submit=ev.submitter
 if(submit)submit.disabled=true
 f.querySelector('.error').textContent=''
 try{
 if(a==='platform'){await api('platform',Object.fromEntries(fd));dialog.close();await load();message('تم التغيير وتسجيل السبب');return}
 if(a.startsWith('gate-')||a.startsWith('lead-'))return await gateSubmit(a,fd)
 if(a==='core')return await coreSubmit(fd)
 if(a==='import'){
 fd.set('club',c);fd.set('scope',s)
 const {items}=await api('import',fd)
 const options=Object.fromEntries(Object.entries(scopes()).filter(([id])=>inScope(id)&&can('members',id)&&can('add',id)&&node(id)?.kind!=='task'))
 dialog.close();return show('راجعي وجهة كل مهمة',form('batch',items.map((r,j)=>'<fieldset><legend>'+(j+1)+' · '+e(r.hint)+'</legend>'+field('title','المهمة',r.title)+pick('target','المسؤول',{'':'اختاري',...people()},r.target)+pick('scope','الوجهة',{'':'اختاري',...options},r.scope)+field('skill','المهارة',r.skill)+field('due','التاريخ',r.due,'date')+btn('remove','تجاهل الصف')+'</fieldset>').join(''),'اعتماد الدفعة'))
 }
 if(a==='batch'){
 const items=[...f.querySelectorAll('fieldset')].map(set=>Object.fromEntries([...set.elements].filter(i=>i.name).map(i=>[i.name,i.value])))
 await api('batch',{club:c,items});dialog.close();page='task';await load();message('تم حفظ '+items.length+' مهام');return
 }
 if(a==='cert'){
 const mode=submit?.value||'preview';fd.delete('sheet');fd.set('mode',mode);fd.set('club',c);fd.set('scope',s)
 const blob=await api('cert',fd,true),src=URL.createObjectURL(blob)
 if(mode==='preview')$('#preview').innerHTML='<iframe title="معاينة" src="'+src+'"></iframe>'
 else{const el=document.createElement('a');el.download='Nasj.'+mode;el.href=src;el.click();setTimeout(()=>URL.revokeObjectURL(src),30000)}
 return
 }
 if(a==='signup'){await api('../signup',{...Object.fromEntries(fd),kind:'student'});return await load()}
 if(a==='login'){await api('login',Object.fromEntries(fd));return await load()}
 const d={action:a,club:c,scope:s,...Object.fromEntries(fd)}
 if(a==='new')d.kind=kind
 else{d.id=current;d.rev=data?.records.find(r=>r.id===current)?.rev}
 if(a==='folder')d.parent=folder||c
 if(a==='new'&&kind==='file')d.folder=folder||c
 if(['draft','publish','withdraw'].includes(a)){d.revision=data.plans.find(p=>p.id===current)?.revision;d.editors=fd.getAll('editors');d.audience=fd.getAll('audience')}
 if(a==='grant'){d.rights=fd.getAll('rights');d.expires=d.until?Math.floor(new Date(d.until).getTime()/1000):0}
 if(d.attachment?.size){let up=new FormData();up.set('file',d.attachment);up.set('club',c);if(window.nasjCloud){up.set('purpose','attachment');up.set('scope',d.scope||data.records.find(v=>v.id===current)?.scope||s);d.file=(await api('files',up)).id}else d.file=(await api('upload',up)).id}
 delete d.attachment
 const result=await api('do',d)
 if(a==='club'){location.href='?ops='+result.id;return}
 if(a==='new'){page=kind;s=d.scope}
 if(a==='transfer')page='home'
 dialog.close();q='';await load();message('تم الحفظ في مساحة النادي')
 }catch(err){fail(err)}finally{if(submit)submit.disabled=false}
}
import {portal} from './gate.js'
const gate=portal({root,btn,e,offline:location.protocol==='file:'})
let roles
const roleNames={owner:'قيادة النادي',deputy:'نيابة',leader:'قيادة وحدة'}
const titleRole=r=>roleNames[r.kind]+' · '+e(r.club)+(r.label?' / '+e(r.label):'')
function accessPanel(){
 if(window.nasjCloud&&!roles.inbox.length)return ''  // لا لوحة فارغة: زر «طلبات القيادة» في الأعلى يكفي
 // نصفّي حسب النادي فقط حين تكون الصفحة داخل نادٍ موجود فعلًا، وإلا ظهر العداد صفرًا للمنشئ
 const here=url.has('ops')&&roles.clubs.some(t=>t.id===c),waiting=roles.inbox.filter(r=>!here||r.c===c),inbox=waiting.map(r=>row('<b>'+e(r.name)+'</b><small>'+titleRole(r)+'</small>',btn('lead-review','مراجعة',r.id,'primary'))).join('')
 return ((roles.admin||roles.owners.length)?`<section class="leadBox"><div class="row spread"><h2>طلبات القيادة · ${waiting.length}</h2>${btn('lead-refresh','تحديث')}</div>${inbox||'لا توجد طلبات بانتظارك.'}</section>`:'')
}
let section7='overview'
const action7={recover:'إصدار رمز استعادة',recovered:'استعادة حساب',email:'تغيّر البريد',heavyOff:'إيقاف العمليات الثقيلة',heavyOn:'تشغيل العمليات الثقيلة',company:'تفعيل حساب شركة',hold:'تعليق الحساب',release:'إعادة التفعيل',reopen:'إعادة التقييم للشركة',settings:'تعديل الإعدادات',grant:'منح صلاحيات',revoke:'سحب التفويض',transfer:'نقل القيادة',new:'إضافة سجل',club:'إنشاء نادٍ',member:'عضوية',delete:'حذف',approve:'اعتماد',issue:'إصدار',restore:'استعادة الإعدادات السابقة',pause:'إيقاف التحدي',resume:'استئناف التحدي',signout:'إنهاء الجلسات',enable:'إتاحة التحديات',disable:'حجب التحديات',rename:'تعديل اسم الشركة'}
const nav7=(title,inside=false)=>`<header class="top7"><div><a class="brand7" href="/">نَسْج</a><span>${e(title)}</span></div><div>${roles.admin?'<a href="/?view=overview&tab=activities">الأنشطة</a><a href="/?view=overview&tab=companies">الشركات</a>':''}${roles.admin&&window.nasjCloud?btn('section7','حالة النظام','system',section7==='system'?'selected':''):''}${inside?`<a href="/?view=overview&hub=my">${roles.admin?'مركز التحكم':'كل أدواري'}</a>`:''}<small>${e(user.name)}</small>${btn('logout',demo.length?'تبديل الحساب':'خروج')}</div></header>`
const url7=(club,scope=club,view='home')=>'?ops='+encodeURIComponent(club)+'&unit='+encodeURIComponent(scope)+'&view='+encodeURIComponent(view)
function banner7(title,sub,stats){
 return `<section class="banner7">${weave}<div><small>نَسْج &nbsp; / &nbsp; ${roles.admin?'إدارة المنصة':'مساحتي'}</small><h1>${e(title)}</h1><p>${e(sub)}</p></div><div class="counts7">${stats.map(([v,l])=>'<div><strong>'+v+'</strong>'+l+'</div>').join('')}</div></section>`
}
function queue7(list){
 return list.length?`<section class="box7"><h2>بانتظار المراجعة <small>${list.length}</small></h2>${list.map(t=>row('<b>'+e(t.title)+'</b><small>'+e(t.club)+' · '+e(kinds[t.kind])+'</small>','<a href="'+url7(t.c,t.scope,t.kind)+'">مراجعة ←</a>')).join('')}</section>`:''
}
function groups7(list,admin=false){
 return '<div class="cards7">'+list.map((club,n)=>{
  const links=roles.live.filter(v=>v.id===club.id)
  const count=roles.pending.filter(v=>v.c===club.id).length
  return `<article class="box7" data-find="${e(club.name+' '+(club.owner||'')+' '+links.map(v=>v.title+' '+(v.unit||'')).join(' '))}"><div class="head7">${window.nasjClubLogo(club.name)?`<img class="logo7" src="${window.nasjClubLogo(club.name)}" alt="">`:`<i>${e(club.name.replace(/^نادي\s*/,'').charAt(0))}</i>`}<div><h3>${e(club.name)}</h3><a href="?view=overview&tab=club&id=${encodeURIComponent(club.id)}">الملف التعريفي</a><small>${admin?e(club.owner)+' · '+club.members+' أعضاء':links.length?links.length+' من الأدوار':'دليل الأندية'}</small></div></div>
  ${admin?`<p><span class="tag7">${club.open?'الانضمام مفتوح':'الانضمام مغلق'}</span> ${count?'للمراجعة · '+count:'لا توجد مراجعات معلقة'}</p>`:links.map(r=>`<a class="role7" href="${url7(r.id,r.scope)}"><span>${e(r.title)}<small>${e(r.unit||'على مستوى النادي')}</small></span>←</a>`).join('')}
  <footer><a class="primary" href="${url7(club.id)}">${admin?'إدارة النادي':'دخول النادي ←'}</a>${admin?`<a href="${url7(club.id,club.id,'members')}">الصلاحيات</a>${roles.platform.restore.includes(club.id)?btn('fix-restore','تراجع عن الإعدادات',club.id):''}`:count?'<small>'+count+' للمراجعة</small>':''}</footer></article>`
 }).join('')+'</div>'
}
function search7(text){return `<div class="search7"><input id="find7" type="search" placeholder="${text}" aria-label="${text}"><small hidden id="empty7">ما لقينا نتيجة بهذا الاسم.</small></div>`}
// حالة النظام (النسخة السحابية): ما يقيسه الموقع بنفسه فقط
const size7=n=>n>=1048576?(n/1048576).toFixed(1)+' م.ب':n>=1024?Math.round(n/1024)+' ك.ب':n+' بايت'
const when7=t=>new Date(t*1000).toLocaleString('ar-SA-u-ca-gregory')
async function systemPage(){
 const shell=body=>root.innerHTML=nav7('حالة النظام')+'<main class="hub7">'+btn('section7','→ مركز التحكم','overview')+body+'</main><dialog></dialog>'
 shell('<section class="box7" aria-busy="true">جارٍ قراءة الأرقام…</section>')
 let s
 try{s=await api('system')}catch(x){return section7==='system'&&shell('<section class="box7" role="alert">'+e(x.message)+' '+btn('section7','إعادة المحاولة','system')+'</section>')}
 if(section7!=='system')return
 const gauge=g=>'<div data-gauge="'+g.key+'">'+row('<b>'+g.label+'</b><small>'+(g.used===null?'غير متاح':(g.unit?size7(g.used)+' من '+size7(g.limit):g.used+' من '+g.limit)+' · '+g.percent+'٪')+'</small>',g.level?'<span class="tag7" role="alert">⚠ تجاوز '+g.level+'٪</span>':'<span class="tag7">ضمن الحد</span>')+'<progress max="100" value="'+(g.percent||0)+'" aria-label="'+g.label+'" style="width:100%"></progress></div>'
 shell('<section class="box7"><h2>الأعداد</h2><div class="counts7" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr))">'+s.totals.map(([l,v])=>'<div><strong>'+v+'</strong>'+l+'</div>').join('')+'</div></section>'
 +'<section class="box7"><h2>الحدود المجانية</h2><small>قياس الموقع نفسه، وعدّادات اليوم تُصفّر ٣ فجرًا بتوقيت الرياض.</small>'+s.gauges.map(gauge).join('')+'</section>'
 +'<section class="box7"><h2>غير متاح من داخل الموقع</h2><p>عدد الطلبات، زمن الاستجابة، وقراءات وكتابات قاعدة البيانات تُعرض في <a href="https://dash.cloudflare.com" target="_blank" rel="noopener">لوحة Cloudflare</a>.</p></section>'
 +'<section class="box7"><h2>الأمان والأعطال</h2>'+row('أعطال اليوم',s.errorsToday)+row('محاولات محسوبة على حد السرعة (آخر ١٠ دقائق)',s.attempts)+row('حسابات موقوفة',s.held)+row('آخر نسخة احتياطية',s.lastBackup?e(when7(s.lastBackup)):'<span class="tag7" role="alert">لم تُسجَّل بعد</span>')
 +(s.errors.length?'<details><summary>آخر الأعطال</summary>'+s.errors.map(x=>'<p dir="ltr"><small>'+e(when7(x.ts))+' · '+e(x.route)+' · '+e(x.error)+'</small></p>').join('')+'</details>':'')+'</section>'
 +'<section class="box7"><h2>العمليات الثقيلة</h2><p>'+(s.heavyOff?'رفع الملفات وإصدار الشهادات <b>موقوفان</b> الآن.':'رفع الملفات وإصدار الشهادات يعملان.')+'</p>'+btn('heavy7',s.heavyOff?'إعادة التشغيل':'إيقاف مؤقت',s.heavyOff?'on':'off',s.heavyOff?'primary':'')+'</section>')
}
async function recover7(id){
 const who=roles.platform.accounts.find(v=>v.id===id)
 const email=prompt('استعادة وصول «'+who.name+'». تأكدوا من هوية صاحب الحساب أولًا.\nبريد Google الجديد:');if(!email)return
 const reason=prompt('سبب الاستعادة (يُحفظ في السجل):');if(!reason)return
 try{const r=await api('platform',{action:'recover',id,email:email.trim(),reason})
  show('رمز الاستعادة','<p>يظهر مرة واحدة، ويصلح ٢٤ ساعة لهذا البريد فقط. أرسلوه لصاحب الحساب: يدخل بـ Google ثم «استعادة حساب سابق».</p><p dir="ltr"><b data-code>'+e(r.code)+'</b></p>')
 }catch(x){alert(x.message)}
}
async function heavy7(id){
 if(id==='off'&&!confirm('إيقاف رفع الملفات وإصدار الشهادات لكل المستخدمين؟'))return
 try{await api('system',{action:'heavy',off:id==='off'});await systemPage()}catch(x){alert(x.message)}
}
function reviewPage(){
 if(section7==='system'&&window.nasjCloud)return systemPage()
 const p=roles.platform
 const tabs={overview:'الأندية',requests:'طلبات القيادة · '+roles.inbox.length,accounts:'الحسابات',decisions:'الرقابة على التقييم',firms:'الشركات',history:'سجل التغييرات'}
 let body=''
 if(section7==='accounts')body=search7('ابحث بالاسم أو البريد')+'<section class="box7">'+p.accounts.map(v=>`<div data-find="${e(v.name+' '+v.email)}">${row('<b>'+e(v.name)+'</b><small>'+e(v.email)+'</small>',(window.nasjCloud&&!v.protected&&!v.held?btn('recover7','استعادة وصول',v.id):'')+(v.firm?'حساب شركة':window.nasjCloud?'':btn(v.access?'fix-disable':'fix-enable',v.access?'حجب التحديات':'إتاحة التحديات',v.id))+(!window.nasjCloud&&!v.protected&&!v.held&&!v.firm?btn('fix-company','تفعيل شركة',v.id):'')+(!v.protected?btn('fix-signout','إنهاء الجلسات',v.id)+btn(v.held?'fix-release':'fix-hold',v.held?'إعادة التفعيل':'تعليق الحساب',v.id):''))}</div>`).join('')+'</section>'
 if(section7==='firms')body=p.firms.map(f=>`<section class="box7"><div class="row spread"><h2>${e(f.name)}</h2>${window.nasjCloud?'':btn('fix-rename','تعديل الاسم',f.user)}</div>${f.challenges.map(t=>row(e(t.title),btn(t.paused?'fix-resume':'fix-pause',t.paused?'استئناف التحدي':'إيقاف التحدي',t.id))).join('')||'لا توجد تحديات.'}</section>`).join('')||'لا توجد شركات.'
 if(section7==='decisions')body='<section class="box7"><h2>التسليمات ونتائج الشركات</h2>'+p.decisions.map(d=>'<details class="score9"><summary>'+e(d.title)+' · '+e(d.name)+' · '+(d.result?JSON.parse(d.result).total+' / 100':'بانتظار التقييم')+'</summary><p dir="auto">'+e(d.work)+'</p>'+(d.result?'<p>'+e(JSON.parse(d.result).note)+'</p>'+btn('fix-reopen','إعادة للشركة مع السبب',d.id):'')+d.history.map(h=>'<p>إصدار '+h.version+' · '+JSON.parse(h.result).total+' / 100 · '+e(h.reason)+'</p>').join('')+'</details>').join('')+'</section>'
 if(section7==='history')body='<section class="box7"><h2>آخر التغييرات</h2>'+p.history.map(h=>row('<b>'+e(h.actor)+'</b> · '+e(action7[h.action]||h.action)+'<small>'+e(h.target)+' · '+e(h.detail)+'</small>',e(new Date(h.stamp*1000).toLocaleString('ar-SA')))).join('')+'</section>'
 if(section7==='requests')body=accessPanel()+queue7(roles.pending)
 if(section7==='overview')body=`<div class="cols7"><div><div class="row spread"><h2>إدارة الأندية</h2>${btn('club','+ إنشاء نادٍ')}</div>${search7('ابحث باسم النادي أو القائد')}${groups7(roles.clubs,true)}</div><div>${accessPanel()}${queue7(roles.pending)}</div></div>`
 root.innerHTML=nav7('مركز التحكم')+`<main class="hub7">${banner7('مركز التحكم','تدخل مباشر باسمك مع بقاء قيادة النادي لصاحبها.',[[roles.clubs.length,'أندية'],[p.accounts.length,'حسابات'],[p.firms.length,'شركات']])}<nav class="tabs7">${Object.entries(tabs).map(([id,t])=>btn('section7',t,id,section7===id?'selected':'')).join('')}</nav>${body}</main><dialog></dialog>`
}
function fix7(a,id){
 const p=roles.platform,op=a.slice(4),firm=p.firms.find(f=>f.user===id)
 const decision=p.decisions.find(d=>d.id===id),target=op==='reopen'?decision.title:op==='restore'?roles.clubs.find(r=>r.id===id)?.name:op==='rename'?firm?.name:['pause','resume'].includes(op)?p.firms.flatMap(f=>f.challenges).find(t=>t.id===id)?.title:p.accounts.find(v=>v.id===id)?.email
 show(action7[op],form('platform','<h3>'+e(target)+'</h3><input type="hidden" name="id" value="'+e(id)+'"><input type="hidden" name="action" value="'+e(op)+'">'+(op==='company'?'<p>تحققي من تفويض الممثل وملكية البريد قبل التفعيل. سيخرج الحساب من كل الجلسات ويصبح تقييم التحديات متاحًا له باسم شركته.</p>'+field('name','اسم الشركة')+field('confirm','أعيدي كتابة البريد للتأكيد'):'')+(op==='reopen'?'<p>ستختفي النتيجة الحالية من حساب الطالب وتُحفظ في السجل، ويعود التسليم إلى الشركة للمراجعة ويُزال من المختصرة.</p><input type="hidden" name="version" value="'+decision.version+'">':'')+(op==='rename'?field('name','الاسم الجديد',firm.name)+'<input type="hidden" name="old" value="'+e(firm.name)+'">':'')+area('reason','سبب الإجراء في سجل التغييرات','',true),'تأكيد الإجراء'))
}
let taskFilter11='all',clubFilter11=''
function dashboard(){
 // على الخادم: لوحة الطالب الأصلية هي الرئيسية (dashboard.js). هنا نُبقي النوافذ فقط.
 if(window.nasjPublic&&!url.has('ops')&&!url.has('hub')){root.innerHTML='<dialog></dialog>'
  // الحالة الداخلية انتقلت للرئيسية (بعد دخول أو رفض وصول): نطابق العنوان حتى لا تبقى الصفحة فارغة.
  if(/[?&](ops|hub)=/.test(location.search)){history.replaceState(null,'','?view=overview');dispatchEvent(new Event('nasj:session'))}
  document.documentElement.classList.add('nasjHome');return}
 const personal=page!=='clubs'
 const mine=data.timeline.map(r=>({...r,b:JSON.parse(r.body)})).sort((a,b)=>String(a.b.due).localeCompare(String(b.b.due)))
 const clubs=roles.clubs.filter(t=>roles.live.some(r=>r.id===t.id))
 const today11=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date())
 const taskGroup=r=>r.state==='approved'?'done':r.state==='submitted'?'review':r.state==='returned'?'returned':r.b.due&&r.b.due<today11?'late':'open'
 const priorities=['returned','late','open','review','done']
 const active=mine.filter(r=>priorities.indexOf(taskGroup(r))<3).length
 const options11={all:'الكل',returned:'تحتاج تعديل',late:'متأخرة',open:'قيد العمل',review:'للمراجعة',done:'معتمدة'}
 const byClub=mine.filter(r=>!clubFilter11||r.c===clubFilter11)
 const filtered=byClub.filter(r=>taskFilter11==='all'||taskGroup(r)===taskFilter11).sort((a,b)=>priorities.indexOf(taskGroup(a))-priorities.indexOf(taskGroup(b)))
 const toolbar11=!mine.length?'':'<div class="filters11"><select aria-label="مهام النادي" data-tasks11><option value="">كل الأندية</option>'+[...new Map(mine.map(r=>[r.c,r.name]))].map(([id,name])=>'<option value="'+e(id)+'" '+(clubFilter11===id?'selected':'')+'>'+e(name)+'</option>').join('')+'</select>'+Object.entries(options11).map(([k,label])=>'<button type="button" data-a="filter11" data-id="'+k+'" aria-pressed="'+(k===taskFilter11)+'">'+label+' · '+byClub.filter(r=>k==='all'||taskGroup(r)===k).length+'</button>').join('')+'</div>'
 const intro=personal?banner7('أهلًا، '+user.name.split(' ')[0],clubs.length?'كل أدوارك ومهامك عبر الأندية في مكان واحد.':'تابع مهامك وشهاداتك وطلباتك من هنا.',[[clubs.length,'أندية بأدوار نشطة'],[roles.live.length,'أدوار حالية'],[active,'مهام مفتوحة']]):banner7('دليل الأندية','افتح النادي للانضمام أو اطلب تكليفًا قياديًا.',[[roles.clubs.length,'أندية'],[roles.mine.filter(r=>r.state==='pending').length,'طلباتك المعلقة']])
 const tasks=filtered.map(r=>row('<b>'+e(r.title)+'</b><small>'+e(r.name)+' · '+e(r.b.due||'بدون موعد')+' · '+e(taskGroup(r)==='late'?'متأخرة':states[r.state])+'</small>',btn('jump','التفاصيل',r.c))).join('')
 const docs=data.myDocs.map(r=>row(e(r.title)+' · '+e(r.name),link(P+'doc/'+r.id+'?club='+r.c,'فتح الوثيقة'))).join('')
 const history=roles.mine.length?'<section class="box7"><h2>سجل طلباتي</h2>'+roles.mine.map(r=>row(titleRole(r)+'<small>'+({pending:'قيد المراجعة',approve:'سبق اعتماد الطلب',reject:'أُعيد الطلب',cancel:'ألغيت الطلب'})[r.state]+' '+e(r.note)+'</small>',r.state==='pending'?btn('lead-cancel','إلغاء الطلب',r.id):'')).join('')+'</section>':''
 root.innerHTML=nav7('مساحتي')+`<main class="hub7">${intro}<nav class="tabs7">${btn('main','أعمالي','my',personal?'selected':'')}${btn('main','الأندية','clubs',personal?'':'selected')}${btn('lead-apply','طلب صلاحية قيادية','','primary')}</nav>
 <div class="cols7"><div><h2>${personal?'أدواري الحالية':'كل الأندية'}</h2>${!personal||clubs.length?search7('ابحث بالنادي أو الدور')+groups7(personal?clubs:roles.clubs):'<section class="box7">ستظهر أدوارك هنا بعد اعتمادها. '+btn('main','استكشاف الأندية','clubs')+'</section>'}
 ${personal?'<section class="box7"><h2>مهامي</h2>'+toolbar11+(tasks||(mine.length?'لا توجد مهام مطابقة للتصفية.':'لا توجد مهام مسندة إليك حاليًا.'))+'</section>'+myCertificates(false)+(docs?'<section class="box7"><h2>وثائقي</h2>'+docs+'</section>':''):''}</div><div>${accessPanel()}${queue7(roles.pending)}${history}${!roles.pending.length&&!roles.owners.length&&!history?'<section class="box7"><h2>عندك أكثر من دور؟</h2>قدّم لكل تكليف من حسابك نفسه. بعد الاعتماد اختر الدور المطلوب للدخول إلى نطاقه مباشرة.</section>':''}</div></div></main><dialog></dialog>`
}
function setScope(){
 const club=roles.clubs.find(r=>r.id===$('dialog [name=club]').value),k=$('dialog [name=kind]').value
 $('#gScope').innerHTML=k==='owner'?'<p>تراجعه إدارة نسج. الاعتماد ينقل قيادة النادي بالكامل.</p>':pick('scope','نطاق المسؤولية',{'':'اختيار النطاق',...k==='deputy'?{[club.id]:'النادي كاملًا'}:{},...club.units})+'<p>يراجعه قائد النادي ويحدد صلاحياتك.</p>'
}
async function leadClick(a,id){
 if(a==='lead-refresh'){if(url.has('ops'))page='home';await load();$('.leadBox')?.scrollIntoView({block:'center'});return}
 if(a==='lead-apply'){
  if(!roles.clubs.length)return message('لا توجد أندية مسجلة حتى الآن')
  show('طلب صلاحية قيادية',form('lead-apply',pick('club','النادي',Object.fromEntries(roles.clubs.map(v=>[v.id,v.name])),c)+pick('kind','الدور المطلوب',roleNames)+'<div id="gScope"></div>'+area('reference','مرجع التكليف والجهة المصدرة دون بيانات حساسة','',true),'إرسال للمراجعة'))
  return setScope()
 }
 const key='<input type="hidden" name="id" value="'+e(id)+'">'
 if(a==='lead-cancel')return show('إلغاء الطلب؟',form(a,key,'تأكيد الإلغاء'))
 if(a==='lead-reject')return show('إعادة الطلب لصاحبه',form(a,key+area('note','سبب الإعادة وما يلزم تصحيحه','',true),'إرسال السبب'))
 const r=roles.inbox.find(v=>v.id===id)
 const info=`<div class="sample"><b>${e(r.name)}</b><p>${e(r.email)} · ${e(r.student)}</p><p>${titleRole(r)}</p><p>مرجع التكليف · ${e(r.reference)}</p></div>`
 const controls=r.kind==='owner'?`<p>القائد الحالي · ${e(r.holder)}</p><strong>سيُنقل التحكم الكامل وتُلغى جميع تفويضات النادي السابقة.</strong>`+field('confirm','للتأكيد اكتب اسم النادي كاملًا'):field('title','المسمى في النادي',roleNames[r.kind])+'<p>حدّد الصلاحيات داخل النطاق المطلوب فقط</p>'+Object.entries(roles.rights).map(([k,v])=>'<label class="check"><input type="checkbox" name="rights" value="'+k+'" '+(k==='view'?'checked':'')+'> '+e(v)+'</label>').join('')
 show('مراجعة التكليف',info+btn('lead-reject','إعادة مع السبب',id)+(r.stale?'<p>تغيّر النطاق أو القائد. أعيدي الطلب لتحديثه.</p>':form('lead-approve',key+controls+field('until','ينتهي التكليف في (اختياري)','','date',false)+'<label class="check"><input type="checkbox" required name="checked"> تحققت من الهوية والتكليف لدى الجهة المصدرة</label>','اعتماد الصلاحيات')))
}
async function gateSubmit(a,fd){
 const d=Object.fromEntries(fd)
 if(a.startsWith('lead-')){
  await api('access',{...d,action:a.slice(5),rights:fd.getAll('rights'),checked:fd.has('checked')})
  dialog.close();await load();message('تم تحديث طلب القيادة');return
 }
 if(a==='gate-google')return gate.register(d)
 const reset=a==='gate-recover',signup=a==='gate-signup'
 if(signup){const bad=window.nasjRules&&window.nasjRules.check(d);if(bad)throw new Error(bad)}
 const result=await api(reset?'recover':signup?'../signup':'login',{...d,kind:signup&&['founder','company'].includes(d.kind)?d.kind:'student'})
 if(reset)gate.welcome()
 else{if(!url.has('ops')&&!url.has('hub'))page='my';await load()}
 if(result.code)show('احفظ رمز الاسترداد','<p>هذا الرمز خاص بك ويظهر مرة واحدة. احفظه في مدير كلمات المرور لاستعادة حسابك. لا تشاركه مع أي شخص.</p><code class="gCode" dir="ltr">'+e(result.code)+'</code>'+(signup&&d.kind==='company'?'<a class="primary" href="/?view=overview&tab=company">حفظته، متابعة لطلب الشركة</a>':btn('close','حفظته','','primary')))
}

// ملف المعاينة (file://) بلا خادم: اعرض شاشة الدخول معطّلة مع الجولة التعريفية.
const previewFile=location.protocol==='file:'
if(c){root.hidden=false;if(previewFile){gate.welcome()}else{page=url.get('hub')==='clubs'?'clubs':menuOrder.includes(url.get('view'))?url.get('view'):'home';load().catch(err=>{root.innerHTML='<section class="box7" role="alert"><h2>تعذر فتح المساحة</h2><p>'+e(err.message)+'</p><button type="button">إعادة المحاولة</button></section>';root.querySelector('button').onclick=()=>location.reload()})}}
function audienceName(k){
 const [role,branch]=k.split('-')
 return ({members:'كل أعضاء النادي',leader:'القادة',deputy:'النواب'}[role])+(branch?' · '+label(branch):'')
}
function studio(){
 let tools=Object.keys(data.groups).length
 return (tools?'<div class="row spread"><h2>مساحة الإعداد الخاصة</h2>'+btn('draft','+ برنامج جديد','','primary')+'</div>':'')+
 panels(data.plans.filter(p=>p.title.includes(q)).map(p=>{
 const manage=p.creator===user.id||p.c===c&&owner()
 return row(`<small>${e(p.club)} · نسخة ${p.revision} · ${p.stage==='published'?'منشور':p.sent?'تعديلات لم تنشر':'مسودة خاصة'}</small><h2>${e(p.title)}</h2><p class="copy">${e(p.content)}</p><small>${e(p.due)} · ${p.editors.length} في الإعداد ${p.sent?' · فتح الإعلان '+p.seen+' من '+p.sent:''}</small><details><summary>سجل التحرير</summary>${p.versions.map(v=>'<p>نسخة '+v.rev+' · '+e(v.name)+' · '+new Date(v.ts*1000).toLocaleString('ar-SA')+'</p>').join('')||'النسخة الأولى'}</details>`,btn('draft','تحرير',p.id)+(p.linked&&pby(p.linked.program)?act('focus','فتح سجل التنفيذ',p.linked.program,'primary'):!p.linked&&manage&&p.c===c&&data.manager?act('launch','بدء التنفيذ',p.id,'primary'):'')+(manage?btn('publish','اختيار الجمهور والنشر',p.id,'primary')+(p.sent?btn('withdraw','سحب الإعلان',p.id):''):''))
 }),'لا توجد مسودات مشتركة معك')+'<h2>وصلني من النادي</h2>'+panels(data.feed.filter(p=>p.title.includes(q)).map(p=>row('<h3>'+e(p.title)+'</h3><p class="copy">'+e(p.content)+'</p><small>'+e(p.due)+'</small>',p.seen?'تم الاطلاع':btn('seen','تأكيد الاطلاع',p.id))))
}
function folderPath(id){
 if(id===c)return [c]
 const t=data.folders.find(t=>t.id===id);return t?[...folderPath(t.parent),id]:[c]
}
function folderLabel(id){return id===c?'وثائق النادي':data.folders.find(v=>v.id===id)?.name||''}
function filesView(rr){
 if(!folder||!data.folders.some(t=>t.id===folder))folder=c
 const list=data.folders.filter(t=>q?t.name.includes(q):t.parent===folder)
 const files=rr.filter(r=>r.kind==='file'&&(q||(r.body.folder||c)===folder))
 return '<div class="row">'+folderPath(folder).map(id=>btn('browse',e(folderLabel(id)),id)).join(' ← ')+'</div><div class="row actions">'+(can('files',c)?btn('folder','+ مجلد')+(folder===c?'':btn('rename','تغيير الاسم',folder)+btn('arrange','تغيير الترتيب',folder)):'')+(can('files')&&can('add')?btn('new','رفع ملف','file','primary'):'')+'</div><div class="grid tiles">'+list.map(t=>btn('browse','<svg viewBox="0 0 32 26" width="30"><path fill="#db9952" d="M1 5Q1 2 4 2H13L17 6H28Q31 6 31 9V22H1Z"/><rect x="1" y="9" width="30" height="15" rx="3" fill="#f3c27b"/></svg>'+e(t.name)+' <small>'+data.folders.filter(f=>f.parent===t.id).length+' مجلدات</small>',t.id)).join('')+'</div>'+panels(files.map(card),list.length?'اختاري مجلدًا لعرض محتوياته':'لا توجد ملفات في هذا المجلد')
}
function pointView(rr){
 let ledger=data.points.filter(r=>inScope(r.scope)&&[r.reason,r.name].join(' ').includes(q))
 let earned=rr.filter(r=>r.kind==='task'&&r.state==='approved').map(r=>({id:r.id,name:r.person,delta:r.body.earned,reason:r.title+' · '+r.body.reason,task:true,created:r.updated}))
 let all=[...ledger,...earned].sort((a,b)=>b.created-a.created)
 return '<div class="row spread"><h2>الرصيد الظاهر · '+all.reduce((a,b)=>a+b.delta,0)+'</h2>'+(can('score')?btn('points','إضافة أو خصم','','primary'):'')+'</div><p class="mut">نقاط النشاط مستقلة عن مستوى إتقان المهارة. التصحيح يضيف حركة عكسية تحفظ الأصل.</p>'+panels(all.map(r=>row('<b>'+e(r.name)+'</b><p>'+e(r.reason)+'</p><small>'+new Date(r.created*1000).toLocaleDateString('ar-SA')+'</small>','<strong class="number" dir="ltr">'+(r.delta>0?'+':'')+r.delta+'</strong>'+(!r.task&&can('score',r.scope)&&!r.cancels&&!data.points.some(t=>t.cancels===r.id)?btn('undo','عكس الحركة',r.id):''))))
}
function specialForm(a,id){
 const plan=data.plans.find(p=>p.id===id),manage=!plan||plan.creator===user.id||plan.c===c&&owner()
 const check=(n,k,t,on)=>`<label class="check"><input type="checkbox" name="${n}" value="${e(k)}" ${on?'checked':''}>${e(t)}</label>`
 if(a==='draft')show('إعداد برنامج',form(a,field('title','اسم البرنامج',plan?.title)+field('due','موعد البرنامج',plan?.due,'date')+area('content','الهدف والخطة وتوزيع المسؤوليات',plan?.content,true)+(manage?'<h3>مَن يشارك في التحرير؟</h3><small>يبقى صاحب المسودة وقائد النادي ضمن المحررين. لن يرى الجمهور التعديلات حتى نشرها.</small>'+Object.entries(data.editors).filter(([k])=>k!==user.id&&k!==data.club.owner).map(([k,v])=>check('editors',k,v,plan?.editors.includes(k))).join(''):''),'حفظ مسودة خاصة'))
 if(a==='publish')show('نشر داخل النادي',form(a,'<h2>'+e(plan.title)+'</h2><p class="copy">'+e(plan.content)+'</p><small>يمكن جمع أكثر من فئة. يصل الإعلان مرة واحدة لكل عضو، ولا يفتح له صلاحية التحرير.</small>'+Object.entries(data.groups).map(([k,n])=>check('audience',k,audienceName(k)+' ('+n+')',JSON.parse(plan.audience).includes(k))).join(''),'نشر للجهات المحددة'))
 if(a==='withdraw'||a==='seen')show(a==='withdraw'?'سحب الإعلان من جميع المستلمين':'تأكيد قراءة الإعلان',form(a,'','تأكيد'))
 if(a==='rename')show('تعديل اسم المجلد',form(a,field('title','اسم المجلد',folderLabel(folder))))
 if(a==='arrange')show('ترتيب المجلد',form(a,field('rank','مكان المجلد بين المجلدات المجاورة · يبدأ من ١',1,'number',true,'min="1"')))
 if(a==='folder')show('مجلد داخل '+folderLabel(folder),form(a,field('title','اسم المجلد')))
 if(a==='move')show('نقل الملف',form(a,pick('folder','المجلد الجديد',Object.fromEntries([c,...data.folders.map(t=>t.id)].map(k=>[k,folderPath(k).map(folderLabel).join(' / ')])),folder)))
 if(a==='undo')show('عكس الحركة',form(a,area('reason','سبب التصحيح','',true),'تأكيد العكس'))
 if(a==='points'){
 const targets=Object.fromEntries(data.members.filter(m=>m.user!==user.id&&inScope(m.unit)).map(m=>[m.user,m.name]))
 show('تسجيل نقاط النشاط',form(a,pick('target','العضو',targets)+pick('presetPoints','البند',{'5':'تنفيذ إضافي · +٥','3':'مبادرة · +٣','2':'مساعدة · +٢','-3':'تأخير · −٣','-5':'عدم تنفيذ · −٥','custom':'قيمة أخرى'},'5')+'<div class="stepper">'+btn('minus','−')+field('delta','النقاط',5,'number',true,'min="-50" max="100" dir="ltr"')+btn('plus','+')+'</div>'+area('reason','سبب الإضافة أو الخصم','',true)+'<small>لا تكرري احتساب مهمة سبق اعتمادها.</small>','تسجيل الحركة'))
 }
}
