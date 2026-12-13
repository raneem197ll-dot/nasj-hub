window.nasjClubFind=n=>Object.entries(window.nasjClubs||{}).find(([k,c])=>n===k||n===c.name||n===c.short)
window.nasjClubLogo=n=>{const f=window.nasjClubFind(n);return f?f[1].logo:''}
window.nasjClubRecords=rows=>{const all=window.nasjClubs||{},have=new Set(rows.map(r=>r.id))
 const extra=Object.keys(all).filter(k=>!have.has(k)).map(k=>({kind:'club',id:k,club:k,owner:'admin',state:'published',revision:0,data:{tone:'mint',college:'جامعة طيبة'}}))
 return rows.concat(extra).filter(r=>r.id!=='tuwaiq').map(r=>{const c=all[r.id];return c?{...r,data:{...r.data,title:c.name,short:c.short,category:'نادٍ طلابي · جامعة طيبة',description:c.mission,tags:''}}:r})}
