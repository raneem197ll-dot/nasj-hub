/* شروط الحساب الجديد: نفس القواعد في الخادم (app.py). الواجهة للتوضيح فقط. */
(()=>{
const bare=s=>s.replace(/[ً-ٰٟـ]/g,'')
const R=window.nasjRules={
 name:v=>{const w=bare(String(v||'')).trim().split(/\s+/);return w.length>=3&&w.every(x=>/^\p{L}{2,}$/u.test(x))},
 email:v=>/^[a-z0-9._%+-]+@gmail\.com$/i.test(String(v||'').trim()),
 pass:v=>[['١٠ خانات على الأقل',v.length>=10],['حرف إنجليزي كبير وصغير',/[a-z]/.test(v)&&/[A-Z]/.test(v)],['رقم',/[0-9]/.test(v)],['رمز مثل ‎! @ # $',/[^A-Za-z0-9\s؀-ۿ]/.test(v)]],
 check:d=>!R.name(d.name)?'اكتبوا الاسم الثلاثي (ثلاث كلمات بحروف فقط).':d.kind==='company'&&(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(d.email||'').trim())||/@(gmail|hotmail|outlook|yahoo|icloud|live|proton|protonmail)\./i.test(d.email))?'سجلوا ببريد الشركة، لا ببريد شخصي.':d.kind!=='company'&&!R.email(d.email)?'البريد لازم ينتهي بـ ‎@gmail.com':!R.pass(d.password||'').every(x=>x[1])?'كلمة المرور ما استوفت الشروط.':d.password!==d.confirm?'تأكيد كلمة المرور غير مطابق.':''
}
})()
