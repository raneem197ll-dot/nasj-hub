"""كل تعديل على الواجهة الأصلية المجمّعة يمر من هنا.
كل مرساة يجب أن تطابق مرة واحدة بالضبط، وإلا يتوقف البناء برسالة واضحة."""
import re

PUB = 'window.nasjPublic'

def once(s, old, new):
    n = s.count(old)
    if n != 1: raise SystemExit(f'patch failed: {n} matches for {old[:70]!r}')
    return s.replace(old, new)

def expr_end(s, start):
    """نهاية تعبير (0,X.jsx)(...) يبدأ عند start، مع تجاهل ما داخل النصوص."""
    i = s.index(')(', start) + 1
    depth, quote = 0, ''
    while i < len(s):
        ch = s[i]
        if quote:
            if ch == '\\': i += 1
            elif ch == quote: quote = ''
        elif ch in '"\'`': quote = ch
        elif ch == '(': depth += 1
        elif ch == ')':
            depth -= 1
            if not depth: return i + 1
        i += 1
    raise SystemExit('patch failed: unbalanced expression')

def swap(s, anchor, alternative):
    if s.count(anchor) != 1: raise SystemExit(f'patch failed: {s.count(anchor)} matches for {anchor[:70]!r}')
    a = s.index(anchor); b = expr_end(s, a)
    return s[:a] + f'({PUB}?{alternative}:{s[a:b]})' + s[b:]

def esc(text):
    return ''.join(c if ord(c) < 128 else '\\u%04X' % ord(c) for c in text)

def text(s, original, public):
    old = f'"{esc(original)}"'
    return once(s, old, f'({PUB}?"{public}":{old})')

EXAMPLE = '''(0,Ne.jsxs)("section",{id:"how",className:"showcase solve-showcase",children:[
(0,Ne.jsx)("div",{className:"editorial-head",children:(0,Ne.jsxs)("div",{children:[
(0,Ne.jsx)("span",{className:"eyebrow",children:"مثال توضيحي"}),
(0,Ne.jsx)("h2",{children:["من مشاركة إلى عمل ",(0,Ne.jsx)("mark",{className:"nj-mark",children:"موثّق"}),"."]}),
(0,Ne.jsx)("p",{children:"تصمّم إعلان ورشة في ناديك، ويعتمده قائدك، فيثبت في ملفك باسمك ودورك وتاريخه."})]})}),
(0,Ne.jsx)("ol",{className:"solve-steps mini",children:[[Vt,"انضم لنادٍ"],[li,"نفّذ مهمتك"],[di,"سلّم مع دليلك"],[xn,"يعتمدها قائدك"]].map(([c,p],f)=>(0,Ne.jsxs)("li",{style:{"--i":f},children:[(0,Ne.jsx)("span",{className:"solve-icon",children:(0,Ne.jsx)(c,{size:16,"aria-hidden":"true"})}),(0,Ne.jsx)("h3",{children:p})]},f))})]})'''

HERO = '''children:window.nasjPublic?(0,Ne.jsxs)(Ne.Fragment,{children:[
(0,Ne.jsxs)("a",{className:"hero-cta",href:"?view=overview","data-nj":"enter",children:["ادخل مساحتك",(0,Ne.jsx)(Zo,{size:20,"aria-hidden":"true"})]}),
(0,Ne.jsx)("a",{className:"hero-ghost",href:"#njClubs","data-nj":"clubs",children:"استكشف الأندية"})]}):r?'''

def home(s):
    a = s.index('function zk({showcase'); b = s.index('function Dk({columns')
    z = s[a:b]
    z = text(z, ' وتحديات ', ' وأنشطة ')
    k = esc('تبني مهاراتك') if esc('تبني مهاراتك') in z else 'تبني مهاراتك'
    z = once(z, '["' + k + ' "', '["' + k.replace(esc('تبني'), esc('تصقل')).replace('تبني', 'تصقل') + ' "')
    z = once(z, f'className:"landing-intro rise-in",style:{{"--d":1}},children:', f'className:"landing-intro rise-in",style:{{"--d":1}},children:{PUB}?"في نَسْج نحفظ لك كل مشاريعك في مكان واحد، ونعرض لك كل الفرص المتاحة.":')
    z = swap(z, '(0,Ne.jsxs)("button",{type:"button",onClick:()=>n(""),children:[(0,Ne.jsx)("i"', 'null')
    z = once(z, 'children:r?(0,Ne.jsxs)("a",{className:"hero-cta"', HERO + '(0,Ne.jsxs)("a",{className:"hero-cta"')
    z = once(z, 'VH.filter(c=>', f'VH.filter(c=>!({PUB}&&c.page==="challenges")&&')
    z = swap(z, '(0,Ne.jsxs)("section",{id:"how"', EXAMPLE)
    z = swap(z, '(0,Ne.jsxs)("div",{className:"aud aud-company"', 'null')
    z = text(z, 'حلّي تحديات حقيقية، وتُضاف مهاراتك لملفك.', 'كل عمل يعتمده قائدك يضيف إلى سجلّك المهني.')
    z = swap(z, f'(0,Ne.jsxs)("button",{{type:"button",onClick:()=>n(""),children:["{esc("التحديات ")}"',
             '(0,Ne.jsx)("button",{type:"button",onClick:()=>location.assign("?view=overview"),children:"أعمالي"})')
    return s[:a] + z + s[b:]

def footer(s):
    s = once(s, 'children:n.map(([i,r])=>(0,ei.jsx)("li"',
             f'children:n.filter(([i])=>!({PUB}&&/تحديات|الشركات|Timeline|مشاريعي|مهاراتي|مركز الأعمال|الفعاليات/.test(i))).map(([i,r])=>(0,ei.jsx)("li"')
    s = once(s, 'children:[(0,ei.jsx)(JE,{}),', f'children:[(0,ei.jsx)(JE,{{}}),')
    return text(s, 'أندية وتحديات ومهارات في مكان واحد.', 'أنديتك وأعمالك وأثرك في مكان واحد.')

def theme(s):
    # يزيل قواعد الداكن القديمة (فلاتر وكحلي) من التنسيق الأصلي
    a = s.index('<style>') + 7; b = s.index('</style>')
    css = re.sub(r'(?<=})[^{}@]*data-theme=dark[^{}]*\{[^{}]*\}', '', s[a:b])
    s = s[:a] + css + s[b:]
    # يزيل فلتر SVG المحقون ويتابع مظهر الجهاز ما لم يختر المستخدم
    i = s.index('let e="http://www.w3.org/2000/svg",a=document.createElementNS(e,"svg")', s.index('function CN(){'))
    j = s.index('document.body.appendChild(a)}', i) + len('document.body.appendChild(a)')
    s = s[:i] + 'matchMedia("(prefers-color-scheme: dark)").addEventListener("change",q=>{let v=null;try{v=localStorage.getItem(kN)}catch{}v||(q.matches?document.documentElement.dataset.theme="dark":delete document.documentElement.dataset.theme,Xk.forEach(f=>f()))})' + s[j:]
    # مظهر الجزء المعزول (Shadow DOM) يتبع الثيم دون مراقبة كل الصفحة
    return once(s, 'i(r.shadowRoot||r.attachShadow({mode:"open"}))},[])',
        'i(r.shadowRoot||r.attachShadow({mode:"open"}));let h=document.documentElement,u=()=>r.toggleAttribute("data-night",h.dataset.theme==="dark"),m=new MutationObserver(u);u();m.observe(h,{attributes:!0,attributeFilter:["data-theme"]});return()=>m.disconnect()},[])')

def nav(s):
    s = once(s, f'{{id:"challenges",label:"{esc("التحديات")}",icon:pn}}]', f'{{id:"challenges",label:"{esc("التحديات")}",icon:pn}}].filter(x=>!({PUB}&&x.id==="challenges"))')
    # عقدة «تحدي شركة» في خيوط المقدمة
    return once(s, f'["{esc("تحدي شركة")}","#c08a52"]', f'[{PUB}?"برنامج نادي":"{esc("تحدي شركة")}","#c08a52"]')

def sidebar(s):
    """القائمة الجانبية الأصلية: في الخادم تعرض وجهات حقيقية واسم صاحب الحساب."""
    s = once(s, f'tS={{student:[', f'tS={{student:window.nasjSim?[["overview","{esc("نظرة عامة")}"],["work","{esc("أعمالي")}"],["clubs","{esc("الأندية")}"],["week","{esc("تقويمي")}"],["skills","{esc("مهاراتي")}"]]:{PUB}?[["overview","{esc("نظرة عامة")}"],["work","{esc("أعمالي")}"],["clubs","{esc("الأندية")}"],["discover","{esc("الأنشطة")}"],["week","{esc("تقويمي")}"],["adm-ann","{esc("الإشعارات")}"],["achievements","{esc("إنجازاتي")}"],["requests","{esc("طلباتي")}"],["help","{esc("المزيد")}"]]:[')
    s = once(s, '["skills","' + esc("مهاراتي") + '"]],leader:IN', '["skills","' + esc("مهاراتي") + '"]],leader:IN')
    s = once(s, 'onClick:()=>at(O),children:[(0,z.jsx)(Pe,{size:20', '"data-nav":O,onClick:()=>window.nasjPublic&&!window.nasjSim?window.nasjNav(O):at(O),children:[(0,z.jsx)(Pe,{size:20')
    s = once(s, 'children:t==="company"&&Br?Br.name:Ae[t]}),', f'children:{PUB}?(window.nasjName||"{esc("حسابي")}"):t==="company"&&Br?Br.name:Ae[t]}}),')
    s = once(s, f'children:[sc[t]," \\xB7 {esc("حساب تجريبي")}"]', f'children:{PUB}?"{esc("حساب طالب")}":[sc[t]," \\xB7 {esc("حساب تجريبي")}"]')
    s = once(s, 'className:"foot-avatar",children:(t==="company"&&Br?Br.name:Ae[t])[0]', f'className:"foot-avatar",children:{PUB}?(window.nasjName||"{esc("ن")}")[0]:(t==="company"&&Br?Br.name:Ae[t])[0]')
    return s

def drop_tuwaiq(s):
    """نادي طويق حُذف من المنصة بطلب رنيم."""
    a = s.index('n("club","tuwaiq"')
    b = s.index('n("club","culture"', a)
    s = s[:a] + s[b:]
    name = esc('نادي طويق')
    s = once(s, f'["tuwaiq","{name}"],["industry"', '["industry"') if s.count(f'YH=[["tuwaiq","{name}"],') == 0 else s.replace(f'YH=[["tuwaiq","{name}"],', 'YH=[').replace(f'fN=[["tuwaiq","{name}"],', 'fN=[')
    s = once(s, f'Jd={{tuwaiq:"{name}",', 'Jd={')
    return once(s, '["tuwaiq","industry","culture","finance","innovation"]', '["industry","culture","leadership","finance","innovation"]')

def clubs(s):
    """شعار نسج، وشعارات الأندية ومعلوماتها الرسمية، دون تغيير مصدر الأصل."""
    a = s.index("qx='data:image/svg"); b = s.index("'", a + 4) + 1
    s = s[:a] + "qx=window.nasjMark" + s[b:]
    # الشعار الجديد صورة ثابتة؛ لا رسم ثلاثي الأبعاد لشعار قديم فوقها
    s = once(s, 'let o;try{o=new Jt({canvas:i,antialias:!0,alpha:!0})}catch{return}let s=()=>{};', 'return;let o;let s=()=>{};')
    s = once(s, ',(0,_h.jsx)("canvas",{ref:a,width:t,height:t})]', ']')
    s = once(s, 'function kl({id:t,size:e=27}){return(', 'function kl({id:t,size:e=27}){let c=window.nasjClubs&&window.nasjClubs[t];if(c)return(0,Qt.jsx)("img",{className:"nasj-club-logo",src:c.logo,alt:"",width:e,height:e});return(')
    s = once(s, 'Ii=({name:t,size:e="",color:a="var(--gold)"})=>', 'Ii=({name:t,size:e="",color:a="var(--gold)"})=>window.nasjClubLogo(t)?(0,ze.jsx)("img",{src:window.nasjClubLogo(t),alt:"",className:"av "+e,style:{objectFit:"contain",background:"transparent"}}):')
    s = once(s, '$h=["innovation","industry","tuwaiq","culture","finance"]', '$h=["innovation","industry","leadership","finance","culture"]')
    s = drop_tuwaiq(s)
    # أعداد الأعضاء والمشاركات في الأصل بيانات تجريبية، فلا تُعرض على أنها حقيقية
    s = once(s, 'A.date>=ot(u,-30)).length]];', 'A.date>=ot(u,-30)).length]].slice(0,1);')
    # التحديات مخفية عن المستخدمين الجدد، فلا يذكرها إعلان الترحيب
    s = once(s, '\\u060C \\u0648\\u062C\\u0631\\u0651\\u0628\\u0648\\u0627 \\u0623\\u0648\\u0644 \\u062A\\u062D\\u062F\\u064D\\u0651 \\u0647\\u0630\\u0627 \\u0627\\u0644\\u0623\\u0633\\u0628\\u0648\\u0639', '')
    # أسماء الدكاترة تُحذف من البيانات التوضيحية أيضًا
    s = s.replace('\\u062F. \\u0644\\u0642\\u0645\\u0627\\u0646', '\\u0644\\u0642\\u0645\\u0627\\u0646')
    s = once(s, 'Ip=Oa("club").sort(', 'Ip=window.nasjClubRecords(Oa("club")).sort(')
    detail = '(0,E.jsx)("span",{children:T.category})]}),(0,E.jsx)("p",{className:"detail-description",children:T.description}),'
    s = once(s, detail, detail + 'window.nasjClubs&&window.nasjClubs[N.id]?(0,E.jsx)(NasjClubInfo,{id:N.id}):null,')
    s = once(s, '{className:"detail-description",children:T.description}),window.nasjClubs', '{className:"detail-description",hidden:!!(window.nasjClubs&&window.nasjClubs[N.id]),children:T.description}),window.nasjClubs')
    head = '(0,E.jsx)("h3",{children:"' + esc('القيادة واللجان') + '"}),Ye("member").filter(le=>le.club===N.id&&Bi.includes(le.owner))'
    return once(s, head, '!window.nasjClubs[N.id]&&(0,E.jsx)("h3",{children:"' + esc('القيادة واللجان') + '"}),Ye("member").filter(le=>!window.nasjClubs[N.id]&&le.club===N.id&&Bi.includes(le.owner))')

def marks(s):
    """تظليل كلمة واحدة مهمة في العنوان، وتبويب للجدول الأسبوعي في الهيدر."""
    s = once(s, '["Weekly ",(0,Ne.jsx)("span",{className:"ink-line",children:"Timeline."})]', '["Weekly ",(0,Ne.jsx)("mark",{className:"nj-mark",children:"Timeline"}),"."]')
    name = esc('الأندية.')
    return once(s, f'["{esc("تجمّع ")}",(0,Ne.jsx)("span",{{className:"ink-line",children:"{name}"}})]', f'["{esc("تجمّع ")}",(0,Ne.jsx)("mark",{{className:"nj-mark",children:"{esc("الأندية")}"}}),"."]')

def extras(s):
    s = once(s, 'return(0,ct.jsxs)("button",{className:R?"agenda-task":"agenda-event",onClick:()=>i(P),children:[', 'return(0,ct.jsxs)("div",{className:"nj-entry",children:[(0,ct.jsxs)("button",{type:"button",className:R?"agenda-task":"agenda-event",onClick:()=>i(P),children:[')
    s = once(s, ',children:[(0,ct.jsx)(ts,{size:12}),Q]})]},P.kind+P.id)})})]', ',children:[(0,ct.jsx)(ts,{size:12}),Q]})]}),(0,ct.jsx)("button",{type:"button",className:"nj-addcal","data-date":x,"data-time":P.data.time||"","data-title":P.data.title,"data-club":n(P.club),"aria-label":"أضف «"+P.data.title+"» إلى تقويمي",onClick:ev=>window.njCal(ev.currentTarget),children:"+ تقويمي"})]},P.kind+P.id)})})]')
    s = once(s, '(0,z.jsx)("option",{value:"company",', '(!window.nasjPublic||window.nasjSim)&&(0,z.jsx)("option",{value:"company",')
    s = once(s, '(et||se?.admin)&&(0,z.jsx)("option",{value:"admin",', '(et||se?.admin||window.nasjSim)&&(0,z.jsx)("option",{value:"admin",')
    return s

def dash(s):
    # المحاكي: الشركات والتحديات مخفية، فلا تظهر أرقامها ولا ودجاتها في لوحة الطالبة.
    stat = '(0,K.jsx)(Wt,{label:"\\u062A\\u062D\\u062F\\u064A\\u0627\\u062A \\u0634\\u0627\\u0631\\u0643\\u062A \\u0641\\u064A\\u0647\\u0627",value:p.mine.length,icon:ci,onClick:()=>l("projects")})'
    mine = '(0,K.jsx)(Wt,{label:"\\u0645\\u0647\\u0627\\u0645 \\u0645\\u0639\\u062A\\u0645\\u062F\\u0629",value:g.length,icon:ci,onClick:()=>l("work")})'
    s = once(s, stat, '(window.nasjSim?' + mine + ':' + stat + ')')
    s = once(s, 'p.contributions.length]].map(([M,P])=>', 'p.contributions.length]].slice(window.nasjSim?2:0).map(([M,P])=>')
    head = '(0,K.jsx)(lt,{className:"lg:col-span-4",title:"\\u0645\\u0647\\u0627\\u0631\\u0627\\u062A\\u0643 \\u0645\\u0642\\u0627\\u0628\\u0644'
    s = once(s, head, '!window.nasjSim&&' + head)
    # قائمة الأعمال بلا تحديات، ولا زر ولا مرشّح لها
    s = once(s, 'v=[...new Set([...c.map(u=>u.data.challenge),...i])]', 'v=[...new Set(window.nasjSim?[]:[...c.map(u=>u.data.challenge),...i])]')
    new = 'actions:(0,K.jsxs)("button",{className:"btn btn-primary",onClick:()=>s("challenges")'
    s = once(s, new, 'actions:!window.nasjSim&&(0,K.jsxs)("button",{className:"btn btn-primary",onClick:()=>s("challenges")')
    s = once(s, '["\\u0628\\u0631\\u0646\\u0627\\u0645\\u062C","\\u0627\\u0644\\u0628\\u0631\\u0627\\u0645\\u062C"]]})}),', '["\\u0628\\u0631\\u0646\\u0627\\u0645\\u062C","\\u0627\\u0644\\u0628\\u0631\\u0627\\u0645\\u062C"]].filter(o=>!window.nasjSim||o[0]!=="\\u062A\\u062D\\u062F\\u064D\\u0651")})}),')
    s = once(s, '\\u0643\\u0644 \\u0645\\u0647\\u0627\\u0645\\u0643 \\u0648\\u062A\\u062D\\u062F\\u064A\\u0627\\u062A\\u0643 \\u0648', '\\u0643\\u0644 \\u0645\\u0647\\u0627\\u0645\\u0643 \\u0648')
    s = once(s, 'rows:Object.keys(E2).map(', 'rows:Object.keys(E2).filter(x=>!window.nasjSim||x!=="\\u062A\\u062D\\u062F\\u064D\\u0651").map(')
    s = once(s, 'Cq=t=>{if(t==="company"||t==="student")return!0;', 'Cq=t=>{if(window.nasjSim||t==="company"||t==="student")return!0;')
    # صاحبة المنصة تجرّب دور المنشئ والشركة من المحاكي دون قيود التخزين المحلي
    s = once(s, 'if(t==="admin")return localStorage.getItem("nasj2:admin")==="1";', 'if(t==="admin")return!!window.nasjSim||localStorage.getItem("nasj2:admin")==="1";')
    s = once(s, 'k.row&&(0,K.jsx)("button",{className:"btn btn-sm"', '!window.nasjSim&&k.row&&(0,K.jsx)("button",{className:"btn btn-sm"')
    sub = 'sub:"\\u062A\\u062C\\u062A\\u0627\\u0632\\u064A\\u0646 \\u062A\\u062D\\u062F\\u064A\\u064B\\u0627'
    s = once(s, sub, 'sub:window.nasjSim?"' + esc("كل مهارة تعرض من أين أتت.") + '":"\\u062A\\u062C\\u062A\\u0627\\u0632\\u064A\\u0646 \\u062A\\u062D\\u062F\\u064A\\u064B\\u0627')
    return s


def v22(s):
    """مربعات «منضمّون/تسليمات» عند الشركة كانت بيضاء ونصها أبيض."""
    # الهيدر كان يصغر ويكبر بلا توقف قرب أعلى الصفحة: عتبتان بدل عتبة واحدة
    # القيادة طلاب: نص صندوق الإدارة وأسماء التكليف بلا تأنيث أو تذكير
    s = once(s, '"' + esc('قائدة أو عضوة قيادة؟ ادخلي إدارة ناديك من حسابك.') + '"', '"' + esc('في قيادة نادٍ؟ إدارة النادي من حسابكم هنا.') + '"')
    for old, new in [('قائدة الابتكار', 'قيادة الابتكار'), ('قائد رواد الصناعة', 'قيادة رواد الصناعة'), ('قائدة لجنة الإعلام', 'قيادة لجنة الإعلام'), ('نائب قائدة الابتكار', 'نيابة قيادة الابتكار')]:
        key = {'قائدة الابتكار': 'leader', 'قائد رواد الصناعة': 'leader2', 'قائدة لجنة الإعلام': 'committee', 'نائب قائدة الابتكار': 'deputy'}[old]
        s = once(s, key + ':"' + esc(old) + '"', key + ':"' + esc(new) + '"')
    s = once(s, 'let O=()=>s(scrollY>24);', 'let O=()=>s(v=>v?scrollY>2:scrollY>64);')
    s = once(s, 'we>24?O.dataset.scrolled', '(O.dataset.scrolled?we>2:we>64)?O.dataset.scrolled')
    s = once(s, 'onClick:()=>location.assign("?view=overview"),children:"أعمالي"', 'onClick:()=>window.nasjSim?window.nasjGo("work"):location.assign("?view=overview"),children:"أعمالي"')
    return once(s, '["#e8ecff","#f1eafd","#e0f6f2"]', '["rgba(79,216,203,.16)","rgba(181,156,255,.18)","rgba(247,232,178,.16)"]')


def v20(s):
    def u(t): return esc(t)
    # بيانات المحاكي تقرأها طبقة نسج (تقويم، لوحات، مجتمع) دون نسخ ثانية
    s = once(s, 'let Pr=i==="home"||eS(i),', 'window.nasjData=l,window.nasjNames=Ae,window.nasjView=i,window.nasjRole=t,window.nasjGo=at,window.nasjAs=(r,v)=>Pi(r,Tt.current,v);let Pr=i==="home"||eS(i),')
    s = once(s, 'title:"' + u('اعرفوا من يستحق الفرصة بالدليل.') + '",sub:"' + u('تدريب أو توظيف: أرقام كل مسؤولي الشركة معًا، والطلاب الذين يثبتون مهاراتهم الآن.') + '"',
             'title:"' + u('المواهب هنا تشتغل قدّامكم.') + '"')
    s = once(s, '["docs","' + u('الوثائق') + '"],["qa"', '...window.nasjSim?[]:[["docs","' + u('الوثائق') + '"]],["qa"')
    s = once(s, '(0,_e.jsx)("div",{className:"ar-counters",', '!window.nasjSim&&(0,_e.jsx)("div",{className:"ar-counters",')
    return s


THREADS = r'''function Pk(){let t=(0,T0.useRef)(null);return(0,T0.useEffect)(()=>{let e=t.current,a=e&&e.getContext("2d");if(!e||!a)return;let n=0,i=-1,last=0,r=matchMedia("(prefers-reduced-motion: reduce)");function o(now){n=0;let still=r.matches;if(!still&&now&&now-last<32){n=requestAnimationFrame(o);return}last=now||0;let d=e.clientWidth,c=e.clientHeight;if(!d||!c)return;let p=Math.min(devicePixelRatio,2);(e.width!==Math.round(d*p)||e.height!==Math.round(c*p))&&(e.width=Math.round(d*p),e.height=Math.round(c*p));a.setTransform(p,0,0,p,0,0);a.clearRect(0,0,d,c);let f=scrollY,h=Math.max(1,document.documentElement.scrollHeight-innerHeight),g=still?0:Math.min(1,f/h),sec=still?0:(now||0)/1000;i=i<0?g:i+(g-i)*.07;let v=c*(.28+.5*i),X=(u,m)=>{let b=u+f,x=WH((v-u)/(c*.5)),k=1-x*.86,w=Math.sin(b*.008+m*.9+sec*.55)*.55+Math.sin(b*.0029+m*1.7-sec*.3)*.45,C=Math.sin(b*.03+m*1.05-sec*.8)*x*d*.08;return d*.5+w*d*.36*k+C};jH.forEach((y,m)=>{a.beginPath();for(let u=-6;u<=c+6;u+=4)u===-6?a.moveTo(X(u,m),u):a.lineTo(X(u,m),u);a.strokeStyle=y,a.globalAlpha=.55,a.lineWidth=.8,a.stroke(),a.globalAlpha=.07,a.lineWidth=2,a.stroke();if(!still){let q=(sec*(34+m*4)+m*173)%(c+120)-60,G=a.createLinearGradient(0,q-44,0,q+44);G.addColorStop(0,"transparent"),G.addColorStop(.5,y),G.addColorStop(1,"transparent");a.beginPath();for(let u=q-44;u<=q+44;u+=4)u===q-44?a.moveTo(X(u,m),u):a.lineTo(X(u,m),u);a.strokeStyle=G,a.globalAlpha=1,a.lineWidth=1.5,a.stroke()}});a.globalAlpha=1;still||(n=requestAnimationFrame(o))}let s=()=>{n||(n=requestAnimationFrame(o))};addEventListener("scroll",s,{passive:!0}),addEventListener("resize",s);let l=new ResizeObserver(s);return l.observe(document.documentElement),r.addEventListener("change",s),s(),()=>{cancelAnimationFrame(n),removeEventListener("scroll",s),removeEventListener("resize",s),l.disconnect(),r.removeEventListener("change",s)}},[]),(0,$A.jsx)("canvas",{ref:t,className:"weave-trail","aria-hidden":"true"})}'''


def threads(s):
    """خيوط الجانب: أنحف، وتتحرك بهدوء مع ومضة تنساب على كل خيط. تقف مع «تقليل الحركة»."""
    a = s.index('function Pk(){'); b = s.index('className:"weave-trail","aria-hidden":"true"})}', a)
    b += len('className:"weave-trail","aria-hidden":"true"})}')
    return once(s, s[a:b], THREADS)


def manager(s):
    """حساب «مسؤول الشركة»: يرى الشركة كلها وفريقها، لا تحديات مقيّم واحد."""
    # صفحة الحسابات داخل نطاق أنماط معزول، فتنسيق البطاقة مكتوب عليها مباشرة
    s = once(s, 'className:"accounts",children:Hr.map((n,i)=>{',
        'className:"accounts",children:[{mgr:1},...Hr].map((n,i)=>{if(n.mgr)return(0,be.jsxs)("button",{type:"button",className:"nj-mgr-card",onClick:()=>e("mgr"),style:{gridColumn:"1 / -1",display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:"12px",width:"100%",padding:"18px 22px",borderRadius:"20px",background:"#261b20",border:"1px solid #f7e8b2",color:"#f6f0f2",textAlign:"start",font:"inherit",cursor:"pointer",boxShadow:"0 18px 40px rgba(0,0,0,.35)"},children:[(0,be.jsxs)("span",{style:{display:"grid",gap:"4px"},children:[(0,be.jsx)("b",{style:{fontSize:"1.25rem"},children:"' + esc('مسؤول الشركة') + '"}),(0,be.jsx)("span",{style:{fontSize:".88rem",opacity:.75},children:"' + esc('الشركة كلها: الفريق والدعوات والتحديات') + '"})]}),(0,be.jsx)("span",{style:{background:"#f7e8b2",color:"#120d10",borderRadius:"12px",padding:"10px 26px",fontWeight:700},children:"' + esc('دخول') + '"})]},"mgr");')
    s = once(s, 'let O=Hr.find(we=>we.id===U);if(t==="company"&&!O&&i!=="home")',
        'if(t==="company"&&U==="mgr"&&i!=="home")return(0,z.jsx)("div",{className:"nj-mgr",ref:we=>{we&&window.nasjManager&&window.nasjManager(we,{records:l,team:Hr,enter:qt=>ee(qt)})}},"mgr");let O=Hr.find(we=>we.id===U);if(t==="company"&&!O&&i!=="home")')
    s = once(s, 'window.nasjAs=(r,v)=>Pi(r,Tt.current,v);', 'window.nasjAs=(r,v)=>Pi(r,Tt.current,v);window.nasjMgr=()=>{ee("mgr");Pi("company",!1,"work")};')
    # اختيار الشركة من القائمة يفتح مساحتها مباشرة بدل البقاء في الرئيسية
    return once(s, 'Rp(O.target.value)&&_n(O.target.value)', 'Rp(O.target.value)&&(O.target.value==="company"?Pi("company",!1,"work"):_n(O.target.value))')

def apply(s):
    return manager(threads(v22(v20(dash(extras(marks(clubs(nav(footer(home(theme(s))))))))))))
