from pathlib import Path
from hashlib import sha256
s=Path('published.html').read_text()
assert sha256(s.encode()).hexdigest()=='27e3b759ffbc8b141ef8244701b01ec582f5309902436030ad8b1a262e7cd2a3'
i=s.index('w&&(0,K.jsxs)("button"',s.index('function G6('))
j=s.index(',(0,K.jsxs)("div",{className:"grid lg:grid-cols-12',i)
part="""p.clubs.length>0&&(0,K.jsx)(lt,{className:"mt-3",title:"أدواري في الأندية",right:"اختاري دورك لفتح النادي",children:(0,K.jsx)("div",{style:{display:"grid",gap:12,gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,260px),1fr))"},children:p.clubs.map((club,idx)=>(0,K.jsxs)("button",{type:"button",className:"well p-3 flex items-center gap-3",style:{textAlign:"start",minWidth:0,overflowWrap:"anywhere"},onClick:()=>d(club.id),children:[
 (0,K.jsx)("span",{className:"role-ico",children:(0,K.jsx)(ui,{})}),
 (0,K.jsxs)("span",{className:"flex-1 min-w-0",children:[
 (0,K.jsx)("span",{className:"block text-sm font-semibold",children:o(club.id)}),
 (0,K.jsx)("span",{className:"block text-sm text-gold",children:[club.role,club.committee].filter(Boolean).join(" · ")}),
 (0,K.jsx)("span",{className:"block text-xs text-muted",children:rt(club.given)+" أعمال معتمدة"+(w&&w.id===club.id?" · الأكثر مساهمة":"")})
 ]}),(0,K.jsx)(Wa,{size:17})]},club.id+"-"+idx))})})"""
s=s[:i]+part+s[j:]
s=s.replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="connect-src \'none\'; form-action \'none\'">',1)
Path('NasjHub-Original-Preview.html').write_text(s)
