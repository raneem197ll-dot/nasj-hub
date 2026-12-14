// يجهّز الملفات الثابتة للنشر من الواجهة المبنية (public/index.html في جذر المشروع). شغّلوا python build.py أولًا إن عدّلتم الواجهة.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
const src = new URL('../../public/index.html', import.meta.url), out = new URL('../public/', import.meta.url)
const from = "connect-src 'self'; form-action 'self'"
let html = readFileSync(src, 'utf8')
if (!html.includes(from)) throw new Error('سياسة المحتوى تغيّرت في الواجهة. راجعوا scripts/build.mjs')
html = html.replace(from, "connect-src 'self' https://accounts.google.com/gsi/; frame-src 'self' blob: https://accounts.google.com/gsi/; form-action 'self'; object-src 'none'; base-uri 'self'")
// علامة النسخة السحابية: تُظهر ما نُقل وتنبّه على ما لم يُنقل
html = html.replace('<head>', '<head><meta charset="utf-8"><script>window.nasjCloud=true</script><script type="module" src="/notice.js"></script>')
mkdirSync(out, { recursive: true })
// خطوط الهوية نفسها لصفحة مركز المؤسسة
writeFileSync(new URL('fonts.css', out), (html.match(/@font-face\{font-family:"(Reem Kufi|Almarai)"[^}]*\}/g) ?? []).join('\n'))
mkdirSync(new URL('vendor/', out), { recursive: true })
for (const f of ['pdf.js', 'certificates.js', 'mine.js', 'sheet.js', 'ui.js', 'data.js', 'reports.js', 'docfill.js', 'notice.js', 'welcome.js', 'start.js', 'club.js', 'founder.js', 'founder.css', 'founder.html']) copyFileSync(new URL('../web/' + f, import.meta.url), new URL(f, out))
writeFileSync(new URL('vendor/qrcode.js', out), readFileSync(new URL('../node_modules/qrcode-generator/qrcode.js', import.meta.url), 'utf8') + '\nexport default qrcode\n')
for (const f of ['privacy.html', 'terms.html']) copyFileSync(new URL('../../public/' + f, import.meta.url), new URL(f, out))
writeFileSync(new URL('index.html', out), html)
writeFileSync(new URL('_headers', out), `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
  Strict-Transport-Security: max-age=31536000
  Permissions-Policy: camera=(), microphone=(), geolocation=()
`)
console.log('public/index.html', (html.length / 1024 / 1024).toFixed(1), 'MB')
