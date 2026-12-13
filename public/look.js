/* اسم العلامة في الهيدر، وتبويب الأندية، و«أضف لتقويمي»، ووسم البيانات التوضيحية. */
(()=>{
const el=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text)e.textContent=text;return e}
/* ── التقويم: رابط Google أو ملف .ics (آيفون وOutlook) بتوقيت الرياض ── */
function span(d){
 const day=d.date.replaceAll('-','')
 if(!/^\d{1,2}:\d{2}$/.test(d.time)){const n=new Date(d.date+'T12:00:00Z');n.setUTCDate(n.getUTCDate()+1);return{allDay:true,start:day,end:n.toISOString().slice(0,10).replaceAll('-','')}}
 const s=new Date(d.date+'T'+d.time.padStart(5,'0')+':00+03:00'),f=x=>x.toISOString().replace(/[-:]|\.\d+/g,'')
 return{start:f(s),end:f(new Date(+s+36e5))}
}
const esc=t=>t.replace(/[\;,]/g,'\\$&').replace(/\n/g,'\\n')
window.njIcs=items=>['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//NASJ//AR',...items.flatMap(d=>{const t=span(d),v=t.allDay?';VALUE=DATE':''
 return['BEGIN:VEVENT','UID:'+encodeURIComponent(d.date+d.title)+'@nasj','DTSTAMP:'+new Date().toISOString().replace(/[-:]|\.\d+/g,''),'DTSTART'+v+':'+t.start,'DTEND'+v+':'+t.end,'SUMMARY:'+esc(d.title),'DESCRIPTION:'+esc(d.club||''),'END:VEVENT']}),'END:VCALENDAR'].join('\r\n')
window.njCal=button=>{
 const d=button.dataset,t=span(d),box=el('dialog','nj-cal');box.setAttribute('aria-label','إضافة إلى تقويمي')
 box.append(el('h2','',d.title),el('p','',d.club+' · '+new Date(d.date+'T12:00:00Z').toLocaleDateString('ar-SA-u-ca-gregory',{weekday:'long',day:'numeric',month:'long'})))
 const g=el('a','primary','أضف إلى تقويم Google');g.target='_blank';g.rel='noopener'
 g.href='https://calendar.google.com/calendar/render?action=TEMPLATE&text='+encodeURIComponent(d.title)+'&dates='+t.start+'/'+t.end+'&details='+encodeURIComponent(d.club||'')
 const f=el('a','','آيفون أو Outlook (ملف تقويم)');f.download='nasj-event.ics';f.href='data:text/calendar;charset=utf-8,'+encodeURIComponent(window.njIcs([{...d}]))
 const x=el('button','','إغلاق');x.type='button';x.onclick=()=>box.close()
 box.append(g,f,x);box.onclose=()=>{box.remove();button.focus()};document.body.append(box);box.showModal()
}
function dress(){
 const brand=document.querySelector('.site-header .brand-button')
 if(brand&&!brand.querySelector('.nj-word')){const w=el('span','nj-word');w.append(el('b','','نَسْج'),el('small','','NASJ'));brand.append(w)}
 document.documentElement.classList.toggle('nj-on-dash',!!document.querySelector('.sidebar'))
}
/* «الأندية» (في الهيدر أو القائمة الجانبية) تفتح قائمة الأندية لا الجدول */
document.addEventListener('click',e=>{const b=e.target.closest?.('.site-header .top-nav button,.site-menu-links button,.sidebar nav button[data-nav="clubs"]');if(!b||b.textContent.trim()!=='الأندية')return
 setTimeout(()=>[...document.querySelectorAll('.main-content button')].find(x=>x.textContent.trim()==='الأندية'&&x.parentElement.textContent.includes('Weekly'))?.click(),350)})
document.addEventListener('click',e=>{const a=e.target.closest?.('[data-nj]');if(!a)return
 const press=sel=>document.querySelector(sel)?.click()
 if(a.dataset.nj==='clubs'){e.preventDefault();[...document.querySelectorAll('.site-header .top-nav button,.site-menu-links button')].find(b=>b.textContent.trim()==='الأندية')?.click();scrollTo({top:0})}
 else if(window.nasjSim){e.preventDefault();press('.open-dashboard');scrollTo({top:0})}},true)
function start(){
 if(window.nasjSim)document.body.append(el('div','nj-demo','بيانات توضيحية'))
 let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;dress()})}).observe(document.body,{childList:true,subtree:true});dress()
}
document.readyState==='loading'?addEventListener('DOMContentLoaded',start):start()
})()
