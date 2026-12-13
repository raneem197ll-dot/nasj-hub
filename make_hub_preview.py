import os,tempfile
tmp=tempfile.TemporaryDirectory()
os.environ.update(NASJ_DEMO='1',NASJ_DB=tmp.name+'/demo.sqlite')
from seed import *
from app import *
from fastapi.testclient import TestClient
init()
with connect() as db:seed(db)
samples={}
for role in ['multi','founder']:
 b=TestClient(app,headers={'X-Nasj':'1'})
 b.get('/review?key='+REVIEW)
 assert b.post(P+'/login',json={'demo':role}).is_success
 payload={}
 for path in ['session','access',*[prefix+'?club='+club for club in ['innovation','industry'] for prefix in ['state','core']]]:
  r=b.get(P+'/'+path);assert r.is_success
  payload[path]=r.json()
 samples[role]=payload
def read(file):return (ROOT/'public'/file).read_text()
script=read('ops.js').replace("import {portal} from './gate.js'",read('gate.js').replace('export function','function'))
script=script[:script.index('async function api(')]+"""
const role7=location.hash==='#admin'?'founder':'multi'
async function api(route,body){
 if(!body&&snap[role7][route])return structuredClone(snap[role7][route])
 throw Error('معاينة للقراءة فقط. استخدم المشروع المحلي للحفظ والتصدير.')
}
"""+script[script.index('function show('):]
script=script.replace("if(t.id==='club')location.href='?ops='+t.value","if(t.id==='club')location.href='?ops='+t.value+location.hash")
script=script.replace("demo=session.demo","demo=[]").replace("btn('logout',demo.length?'تبديل الحساب':'خروج')","btn('logout','تبديل العرض')")
script=script.replace("if(a==='jump'){location.href='?ops='+id+'&view=task'","if(a==='jump'){location.href='?ops='+id+'&view=task'+location.hash")
script=script.replace('if(c){root.hidden',"""function goto7(role){location.href=location.pathname+'#'+role;location.reload()}
document.addEventListener('click',ev=>{
 const t=ev.target.closest('a,[data-a=logout],[data-mode]')
 if(!t)return
 ev.preventDefault();ev.stopPropagation()
 if(t.dataset.mode||t.dataset.a==='logout')return goto7(t.dataset.mode||(role7==='multi'?'admin':'multi'))
 const href=t.getAttribute('href')
 if(href==='/'||href.startsWith('?ops='))location.href=location.pathname+(href==='/'?'':href)+location.hash
 else message('فتح الملفات متاح في المشروع المحلي')
},true)
if(c){root.hidden""")
page=read('index.html').split('<link')[0]+'<style>'+''.join(read(x+'.css') for x in ['ops','gate','hub','firm'])+'''
#switch7{background:#2d1b2a;color:white;font:12px Alexandria;display:flex;gap:10px;align-items:center;justify-content:center;padding:10px;flex-wrap:wrap}
#switch7 button{background:#fff1dc;color:#362531;font:inherit;border:none;border-radius:8px;padding:10px;cursor:pointer}
</style></head><body><div id="switch7">معاينة ببيانات افتراضية · دون حفظ <button data-mode="multi">قائدة في ناديين</button><button data-mode="admin">إدارة نسج</button></div><section id="ops"></section><script type="module">const snap='''+js(samples).replace('<','\\u003c')+';\n'+script+'</script></body></html>'
Path('Nasj-Control.html').write_text(page)
