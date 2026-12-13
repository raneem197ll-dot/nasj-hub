;(()=>{
 const form=document.getElementById('f'),msg=document.getElementById('m'),button=form.querySelector('button')
 const fill=(name,list)=>list.forEach(([v,t])=>form.elements[name].add(new Option(t,v)))
 fetch('/api/partners').then(r=>r.json()).then(d=>{fill('kind',Object.entries(d.offers));fill('club',d.clubs.map(c=>[c.id,c.name]))}).catch(()=>{msg.textContent='تعذّر الاتصال بالخادم.'})
 form.addEventListener('submit',async e=>{
  e.preventDefault()
  if(!form.reportValidity())return
  button.disabled=true;button.textContent='جارٍ الإرسال…';msg.textContent=''
  try{
   const r=await fetch('/api/partners',{method:'POST',headers:{'Content-Type':'application/json','X-Nasj':'1'},body:JSON.stringify(Object.fromEntries(new FormData(form)))})
   const d=await r.json().catch(()=>({}))
   if(!r.ok)throw Error(d.detail||'تعذّر الإرسال.')
   form.reset();msg.className='ok';msg.textContent='وصل طلبكم. سنتواصل معكم على البريد.'
  }catch(err){msg.className='';msg.textContent=err.message}
  button.disabled=false;button.textContent='إرسال الطلب'
 })
})()
