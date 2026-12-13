/* نَسْج يخاطب الجميع: لا مذكر ولا مؤنث. نحوّل صيغ المؤنث في نصوص الواجهة إلى صيغة الجمع.
   محتوى المستخدمين (منشورات وتعليقات) لا يُمس. */
(()=>{
const plural=w=>w.replace(/ي$/,'وا').replace(/ي(ها|ه|هم|نا)$/,'و$1')
const M=new Map()
;('أخفي أرسلي أرفقي أضيفي أعطي أعلني أنشئي ابحثي ابدئي احذفي احضري اختاري اختبري ادخلي اذكري ارفعي استخدمي استعيني استقبلي استكشفي استمري اشتغلي اشرحي اضغطي اعتمدي اعرضي افتحي اقترحي اكتبي امنحي انضمي انشري تسلّمي تصفّحي تعرّفي جرّبي جهّزي حدّثي حدّدي حلّلي خصّصي سجّلي سلّمي شغّلي صمّمي عبّئي عدّلي عرّفي علّقي عيّني فكّري قارني قدّمي كمّلي مرّي ساعدي شاركي شاهدي ضعي شجّعي حمّلي حلّي شوفي وثّقي رتّبي '+
 'أرسليه أرسليها ارفعيه ارفعيها اطبعيه افتحيه افتحيها انسخيه انسخيها انشريها جرّبيها راجعيه راجعيها رتّبيها عاينيه عاينيها علّميه سلّميه واذكريها وثّقيها قدّميها أضيفيها اختاريها يسويه').split(' ').forEach(w=>M.set(w,plural(w)))
;'وابدئي وانشري وانضمي واحفظي واضغطي واقترحي وثّقي وحلّي وردّي وسلّمي وشجّعي وخلي وشوفي وجرّبيها وأرسليه وارسليه وسلّميه واكتبي وأضيفي واختاري'.split(' ').forEach(w=>M.set(w,plural(w)))
;'تجتازين تحبين تحسين تحضرين تدخلين تراجعين ترجعين تسلّمين تسوين تشوفين تضيفين تقدرين تقدمين تكتبين تكونين تملكين تنشرين تنضمين تولين وتقودين وتكتبين'.split(' ').forEach(w=>M.set(w,w.replace(/ين$/,'ون')))
for(const w of 'أسندتِ أكملتِ أنجزتِ اجتزتِ استخدمتِ انسحبتِ انضممتِ حضرتِ سلّمتِ شاركتِ وصلتِ وثّقتِ'.split(' '))M.set(w,w.replace(/تِ$/,'تم'))
for(const[a,b]of Object.entries({'أنتِ':'أنتم','ابنِ':'ابنوا','كوني':'كونوا','الطالبة':'الطلاب','للطالبة':'للطلاب','طالبة':'طالب','القائدة':'القيادة','قائدة':'قيادة','كقائدة':'في القيادة','وقائدتك':'وقيادة ناديك','قائدتك':'قيادة ناديك','عضوة':'عضو','مسجلة':'مسجّل','مسجّلة':'مسجّل','المسجّلة':'المسجّلة'}))M.set(a,b)
for(const[a,b]of Object.entries({'ابدئي':'ابدؤوا','وابدئي':'وابدؤوا','اقرئي':'اقرؤوا','املئي':'املؤوا'}))M.set(a,b)
/* صيغ المذكر المخاطَب في النصوص الأصلية: عبارات كاملة */
const PH=[['ابدئوا','ابدؤوا'],['أضف «','أضيفوا «'],['ابحث بالاسم','ابحثوا بالاسم'],['اعتمد القيادات','اعتماد القيادات'],['اكتب الاسم أو اختر','اكتبوا الاسم أو اختاروا'],['شاهد العمل','مشاهدة العمل'],['ويعتمده قائدك','وتعتمده قيادة ناديك'],['يعتمده قائدك','تعتمده قيادة ناديك'],['يعتمدها قائدك','تعتمدها قيادة النادي'],['انضم لنادٍ','انضموا لنادٍ'],['نفّذ مهمتك','نفّذوا المهمة'],['سلّم مع دليلك','سلّموا مع الدليل'],['تصمّم إعلان','تصمّمون إعلان'],['فيثبت في ملفك باسمك ودورك','فيثبت في ملفكم بالاسم والدور']]
const RE=/[ء-ْ]+/g
const word=s=>PH.reduce((t,[a,b])=>t.includes(a)?t.split(a).join(b):t,s).replace(RE,w=>M.get(w)||w)
/* ما يكتبه الناس (أسماء، عناوين، أوصاف) يبقى كما كتبوه: نلتقطه من ردود الخادم */
const KEEP=new Set()
function collect(v){if(typeof v==='string'){if(v.length<400&&word(v)!==v)KEEP.add(v)}else if(v&&typeof v==='object')Object.values(v).forEach(collect)}
const raw=window.fetch?.bind(window)
if(raw)window.fetch=async(...a)=>{const r=await raw(...a);if(String(a[0]?.url||a[0]).includes('/api/'))try{collect(await r.clone().json())}catch{}return r}
const fix=s=>{const own=[...KEEP].filter(k=>s.includes(k)).sort((a,b)=>b.length-a.length);if(!own.length)return word(s)
 own.forEach((k,i)=>s=s.split(k).join('\u0001'+i+'\u0001'));return word(s).replace(/\u0001(\d+)\u0001/g,(_,i)=>own[i])}
const SKIP='script,style,textarea,.nj-post,.nj-thread,.sx-thread'
function text(n){const p=n.parentElement;if(p&&p.closest(SKIP))return;const v=fix(n.nodeValue);if(v!==n.nodeValue)n.nodeValue=v}
function attrs(e){for(const a of['placeholder','aria-label','title']){const v=e.getAttribute?.(a);if(v){const f=fix(v);if(f!==v)e.setAttribute(a,f)}}}
function walk(root){const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);let n=root;do{if(n.nodeType===3)text(n);else if(n.nodeType===1){attrs(n);if(n.shadowRoot)watch(n.shadowRoot)}}while(n=w.nextNode())}
const seen=new WeakSet()
function watch(root){if(seen.has(root))return;seen.add(root);walk(root)
 new MutationObserver(ms=>{for(const m of ms){if(m.type==='characterData')text(m.target);else if(m.type==='attributes')attrs(m.target);else m.addedNodes.forEach(n=>n.nodeType===3?text(n):n.nodeType===1&&walk(n))}}).observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','aria-label','title']})}
window.nasjNeutral=()=>{watch(document.body);document.querySelectorAll('.gx-host').forEach(e=>e.shadowRoot&&watch(e.shadowRoot))}
document.readyState==='loading'?addEventListener('DOMContentLoaded',window.nasjNeutral):window.nasjNeutral()
})()
