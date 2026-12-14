// تعريف قصير بالموقع عند أول دخول للحساب فقط. الخادم يحفظ أنه ظهر.
const STEPS = [
  ['أهلًا بكم في نَسْج', 'مكان واحد لأندية الجامعة وأنشطتها. هذي جولة قصيرة، مرة واحدة فقط.'],
  ['الأندية', 'من «استكشف الأندية» تصفحوا الأندية الخمسة، وشوفوا أنشطة كل نادٍ.'],
  ['لوحتي', 'مهامكم ومشاركاتكم وشهاداتكم. تفتحونها من زر «لوحتي».'],
  ['مواعيد الأسبوع', 'في الصفحة الرئيسية تقويم الأسبوع، وتحتها جديد نَسْج.'],
]
export function welcome(done) {
  const d = document.createElement('dialog')
  d.id = 'nj-welcome'; d.setAttribute('aria-labelledby', 'nj-w-t')
  d.innerHTML = `<style>#nj-welcome{width:min(380px,calc(100vw - 32px));padding:26px 22px 18px;border:1px solid #35262c;border-radius:24px;background:#1c1418;color:#f7f3f4;text-align:center;direction:rtl;font-family:Almarai,system-ui}
#nj-welcome::backdrop{background:#0b0709cc;backdrop-filter:blur(3px)}#nj-welcome h2{font-family:Almarai,system-ui!important;margin:0 0 10px;font-size:22px;font-weight:800;letter-spacing:0}#nj-welcome p{margin:0;min-height:56px;font-size:14.5px;line-height:1.9;color:#cdbdb3}
#nj-welcome .dots{display:flex;gap:6px;justify-content:center;margin:16px 0}#nj-welcome .dots i{width:7px;height:7px;border-radius:9px;background:#4a383f;transition:width .25s}#nj-welcome .dots i.on{width:22px;background:#eeddab}
#nj-welcome button{min-height:46px;border-radius:999px;font:800 15px Almarai,system-ui;cursor:pointer}#nj-welcome .next{width:100%;border:0;background:#eeddab;color:#1d1306}#nj-welcome .nj-later{margin-top:6px;border:0;background:none;color:#b9a69a;min-width:88px;font-size:13px}</style>
<h2 id="nj-w-t"></h2><p aria-live="polite"></p><div class="dots" aria-hidden="true">${STEPS.map(() => '<i></i>').join('')}</div><button type="button" class="next"></button><button type="button" class="nj-later">تخطي</button>`
  let n = 0
  const paint = () => {
    d.querySelector('h2').textContent = STEPS[n][0]; d.querySelector('p').textContent = STEPS[n][1]
    d.querySelectorAll('.dots i').forEach((el, i) => el.classList.toggle('on', i === n))
    d.querySelector('.next').textContent = n === STEPS.length - 1 ? 'ابدأ' : 'التالي'
  }
  d.querySelector('.next').onclick = () => { if (n === STEPS.length - 1) return d.close(); n++; paint() }
  d.querySelector('.nj-later').onclick = () => d.close()
  d.addEventListener('close', () => { d.remove(); done() })
  paint(); document.body.append(d); d.showModal()
}
