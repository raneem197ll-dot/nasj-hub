from pathlib import Path
from hashlib import sha256
orig=Path('published.html').read_bytes()
assert sha256(orig).hexdigest()=='27e3b759ffbc8b141ef8244701b01ec582f5309902436030ad8b1a262e7cd2a3'
s=orig.decode()
a='className:"top-actions",children:['
b='T.category})]}),'
assert s.count(a)==1
s=s.replace(a,a+'(0,z.jsx)("a",{className:"hub-link",href:"?ops=industry",children:"إدارة الأندية"}),')
start=s.index(b,s.index('className:"club-detail-banner'))+len(b)
s=s[:start]+'(0,E.jsx)("a",{className:"hub-link",href:"?ops="+N.id,children:"فتح مساحة النادي"}),'+s[start:]
s=s.replace('<head>','<head><script>if(new URLSearchParams(location.search).has("ops"))document.documentElement.classList.add("hubmode")</script>',1)
s=s.replace('<body>','<body><link rel="stylesheet" href="/ops.css"><section id="ops" hidden dir="rtl"></section><script type="module" src="/ops.js"></script>',1)
assert 'id="ops"' in s
s=s.replace('headers:a?{"content-type":"application/json"}','headers:a?{"X-Nasj":"1","content-type":"application/json"}').replace('new Error(i.error||','new Error(i.detail||i.error||')
s=s.replace('className:"challenge-masthead",children:[','className:"challenge-masthead",children:[(0,z.jsx)("a",{href:"?ops=work",className:"hub-link",children:"تحديات الشركات والتقييم"}),')
s=s.replace('className:"top-actions",children:[','className:"top-actions",children:[(0,z.jsx)("a",{className:"hub-link firm-link",href:"?ops=work",children:"الشركات"}),')
s=s.replace('className:"role-picker",children:[','className:"role-picker",title:"تبديل العرض التجريبي فقط",children:[')
s=s.replace('className:"brand-button",','className:"brand-button",')
s=s.replace('<script>(()=>{var WN=', '<script>if(!document.documentElement.classList.contains("hubmode"))(()=>{var WN=',1)
s=s.replace('className:"top-actions",children:[','className:"top-actions",children:[(0,z.jsx)("button",{type:"button",className:"hub-more",onClick:ev=>{let n=ev.currentTarget;n.setAttribute("aria-expanded",String(n.parentElement.classList.toggle("expanded")))},children:"المزيد"}),')
import re
s=s.replace('id:"op-members"','id:"op-members"')
s=s.replace('className:"op-row",children:[(0,S.jsxs)("label"', 'className:"op-row",children:[(0,S.jsxs)("label"')
a=s.index('list:"op-members"');at=s.rindex('className:"op-row"',0,a)
s=s[:at]+s[at:].replace('className:"op-row"','className:"op-row points-layout"',1)
Path('legacy.html').write_text(s)
fonts=''.join(re.findall(r'@font-face\{font-family:Alexandria;[^}]+\}',s))
import theme_gen
theme_gen.generate()
from integrate import render
Path('public/index.html').write_text(render())
