from pathlib import Path
import json
from original_ui import s as original
import patches,brand
def read(k):return Path('public',k).read_text()
def render(samples=None,sim=False):
 s=patches.apply(original)
 assert s.count('d6();CN();')==1
 s=s.replace('d6();CN();','d6();window.nasjSfx=zt;CN();')
 early="""<script>for(const k of['pushState','replaceState']){const f=history[k].bind(history);history[k]=(...a)=>{try{f(...a)}catch{}}}</script><script>(()=>{const q=new URLSearchParams(location.search);let t=null;try{t=localStorage.getItem('nasj2:theme')}catch{}const dark=()=>document.documentElement.dataset.theme!=='dark'&&(document.documentElement.dataset.theme='dark');dark();new MutationObserver(dark).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});window.nasjPublic=%s;if(%s){window.nasjSim=true;document.documentElement.classList.add('nasjSim','has-cal')}if(window.nasjPublic){document.documentElement.classList.add('nasjPublic');if(!window.nasjSim&&['challenges','work','projects','skills','week','events','today','achievements'].includes(q.get('view')))location.replace(location.pathname)}})()</script><style>html{color-scheme:light;background:#f7f9ff}html[data-theme=dark]{color-scheme:dark;background:#131017}</style>""" % ('false' if samples else 'true','true' if sim else 'false')
 if not samples:
  s=s.replace('localStorage','window.nasjUiStorage')
  early+="""<script>(()=>{const m=new Map(),persist=k=>['nasj2:theme','nasj2:sound'].includes(k);window.nasjUiStorage={getItem:k=>{if(persist(k))try{return localStorage.getItem(k)}catch{}return m.get(k)??null},setItem:(k,v)=>{m.set(k,String(v));if(persist(k))try{localStorage.setItem(k,v)}catch{}},removeItem:k=>{m.delete(k);if(persist(k))try{localStorage.removeItem(k)}catch{}}}})()</script>"""
 s=s.replace('</head>','<style>'+read('olive.css')+'</style></head>',1)
 assert s.count('children:gI}')==1
 s=s.replace('children:gI}','children:gI+window.nasjShadowTheme}',1)
 early+='<script>window.nasjShadowTheme='+json.dumps(read('olive-shadow.css')).replace('<','\\u003c')+';</script>'
 if not samples:s=s.replace('connect-src \'none\'; form-action \'none\'', "connect-src 'self'; form-action 'self'")
 token='function G6(t){'
 assert s.count(token)==1
 s=s.replace(token,'''function G6(t){return (0,K.jsxs)("div",{className:"nasjOverview",children:[(0,K.jsx)("div",{className:"nativeTools",ref:window.nasjSim?void 0:window.mountNasj}),(0,K.jsx)("div",{className:"originalOverview",children:window.nasjPublic&&!window.nasjSim?null:(0,K.jsx)(OriginalG6,t)}),window.nasjPublic&&!window.nasjSim?(0,K.jsx)(NasjDashboard,{}):null]})}'''+read('community.js')+read('enterprise.js')+read('dashboard.js')+'''function OriginalG6(t){''')
 s=patches.sidebar(s)
 mark=brand.data_uri('nasj.png')
 club=brand.clubs_js()+'window.nasjMark='+json.dumps(mark)+';'+read('brand.js')
 css='\n'.join(read(k+'.css') for k in ['ops','gate','hub','native','review9'])
 config='window.nasjSample='+('null' if not samples else json.dumps(samples,ensure_ascii=False).replace('<','\\u003c'))+';window.nasjStyle='+json.dumps(css)+';'
 s=s.replace('<head>','<head>'+early+'<link rel="icon" href="'+mark+'"><script>'+club+config+read('native.js')+'</script>',1)
 script=read('ops.js').replace("import {portal} from './gate.js'",read('gate.js').replace('export function','function')).replace("document.querySelector('#ops')","window.nasjRoot").replace("url=new URLSearchParams(location.search)","url=window.nasjParams")
 script=script.replace("const multipart=body instanceof FormData","if(window.nasjSample)return window.sampleRead(route,body);const multipart=body instanceof FormData")
 script=script.replace("if(c){root.hidden=false;", "window.reloadNasj=load;if(c){root.hidden=false;")
 script=script.replace("history.replaceState(null,'','/');","").replace("history.replaceState(null,'','/?ops=industry')","void 0").replace("history.replaceState(null,'','/?ops=work')","void 0")
 script=script.replace("location.href='?ops='+","window.goNasj('?ops='+").replace("id+'&view=task';return","id+'&view=task');return").replace("window.goNasj('?ops='+t.value","window.goNasj('?ops='+t.value)").replace("window.goNasj('?ops='+result.id;","window.goNasj('?ops='+result.id);")
 script=script.replace("const session=await api('session');","const session=await api('session');window.syncNasj(session);")
 script=script.replace("roles=await api('access')","roles=await api('access');window.syncNasj(session,roles)")
 script=script.replace("if(!url.has('ops'))return dashboard()", "if(!url.has('ops'))return dashboard()")
 script=script.replace("if(a==='demo'||a==='logout'){","if(a==='demo'||a==='logout'){if(a==='logout'){url.delete('ops');c=s='industry'}")
 script=script.replace("if(a==='demo'&&!url.has('ops')","if(a==='demo'&&!url.has('ops')")
 script=script.replace("if(a==='demo'&&id==='firm')","if(a==='demo'&&id==='firm')")
 script=script.replace("'<a href=\"/original\">الواجهة السابقة</a>'","''")
 script=script.replace("if(a==='demo'&&['founder','multi'].includes(id))","if(a==='demo'&&['founder','multi'].includes(id))")
 script=script.replace("if(!demo.length)return gate.welcome()", "if(!demo.length)return gate.welcome()")
 script=script.replace("if(!url.has('ops'))return dashboard()", "if(!url.has('ops'))return dashboard()")
 s=s.replace('</head>','<style>'+read('brand.css')+'</style></head>',1)
 out=brand.refont(brand.recolor(s[:s.rindex('</body>')]+'<script type="module">'+script.replace('</script>','<\\/script>')+'</script></body></html>')).replace('<style>','<style>'+brand.font_css(),1)
 # ألوان الشعار القديمة داخل الصفحات الداخلية تُحوَّل إلى ألوان الهوية
 for old,new in {'#B04A24':'#9e2235','#F08761':'#f7e8b2','#131017':'#120d10','#1A1620':'#1c1418','#211C29':'#1c1418','#2B2535':'#261b20','#3A3247':'#35262c','#D9AF8C':'#ff9f5a'}.items():out=out.replace(old,new).replace(old.lower(),new)
 out=out.replace('%23ef7f22','%23ff6b6b')   # خط المرسام أحمر في اللوحة أيضًا
 out=out.replace('rgba(240,135,97','rgba(247,232,178').replace('rgba(176,74,36','rgba(158,34,53')
 # هوية السينما تُضاف بعد إعادة التلوين حتى تبقى ألوانها كما هي
 out=out.replace('</head>','<style>'+read('look.css')+'</style></head>',1)
 out=out.replace('</head>','<style>'+read('plus.css')+'</style></head>',1)
 i=out.rindex('</body>');return out[:i]+'<script>'+read('look.js')+'</script><script>'+read('rules.js')+'</script><script>'+read('neutral.js')+'</script><script>'+read('plus.js')+'</script>'+out[i:]
if __name__=='__main__':Path('public/index.html').write_text(render())
