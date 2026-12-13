from pathlib import Path
p=Path('public')
def read(name):return (p/name).read_text()
js=read('ops.js')
helpers=js[js.index('const e=v=>'):js.index('const link=')]
Path('Nasj-Login.html').write_text(read('index.html').split('<link')[0]+'<style>'+read('ops.css')+read('gate.css')+'</style></head><body><section id="ops"></section><script>'+helpers+read('gate.js').replace('export function','function')+"""
const root=document.querySelector('#ops'),g=portal({root,e,btn,offline:true})
root.onclick=ev=>{const t=ev.target.closest('[data-a]');if(t)g.click(t.dataset.a,t.dataset.id,t)}
root.onsubmit=ev=>ev.preventDefault()
g.welcome()
</script></body></html>""")
