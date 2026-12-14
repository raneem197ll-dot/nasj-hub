// نشر نَسْج خطوة بخطوة من جهاز صاحبة الحساب. يعاد تشغيله بأمان: ما أُنشئ من قبل لا يُنشأ ثانية.
//   node scripts/deploy.mjs              ← موقع تجربة (لا يلمس nasjhub.com)
//   node scripts/deploy.mjs production   ← الموقع الرسمي
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const WRANGLER = process.env.NASJ_WRANGLER || join(ROOT, 'node_modules/.bin/wrangler')
const STATE = process.env.NASJ_STATE || join(homedir(), '.nasj-deploy.json')
const env = process.argv[2] === 'production' ? 'production' : 'staging'
const name = env === 'production' ? 'nasj' : 'nasj-staging'
const kvName = name + '-files'
const rl = createInterface({ input: process.stdin, output: process.stdout })
const lines = rl[Symbol.asyncIterator]()
const ask = async q => { process.stdout.write('\n' + q + '\n> '); const l = await lines.next(); if (l.done) stop('توقف الإدخال.'); return l.value.trim() }
const stop = m => { console.error('\n✗ ' + m); process.exit(1) }
const step = m => console.log('\n── ' + m)
const opts = { cwd: ROOT, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } }
// quiet: نقرأ الناتج · show: يظهر ويسأل عند الحاجة
const quiet = args => execFileSync(WRANGLER, args, { ...opts, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 })
const show = (args, input = 'inherit') => { rl.pause(); const r = spawnSync(WRANGLER, args, { ...opts, stdio: [input, 'inherit', 'inherit'] }); rl.resume(); if (r.status !== 0) stop('توقف الأمر: wrangler ' + args.join(' ') + '\nانسخوا آخر الأسطر وأرسلوها.') }
const list = args => { const out = quiet(args); return JSON.parse(out.slice(out.indexOf('['))) }

const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {}
const saved = state[env] ??= {}
const note = f => { const p = join(ROOT, '..', f); return existsSync(p) ? readFileSync(p, 'utf8').trim() : '' }
const keep = () => writeFileSync(STATE, JSON.stringify(state, null, 2), { mode: 0o600 })

if (env === 'production') {
  console.log('\nهذا ينشر على https://nasjhub.com ويحل محل ما يظهر هناك الآن.\nتأكدوا أنكم جرّبتم موقع التجربة أولًا.')
  if (await ask('للمتابعة اكتبوا كلمة: انشر') !== 'انشر') stop('لم يُنشر شيء.')
}

step('١) الدخول إلى Cloudflare (يفتح المتصفح، اضغطوا Allow)')
let who = ''
try { who = quiet(['whoami']) } catch (e) { who = String(e.stdout ?? '') }
if (/not authenticated|wrangler login/i.test(who) || !who) show(['login'])

step('٢) قاعدة البيانات ومخزن الملفات')
let db = list(['d1', 'list', '--json']).find(d => d.name === name)
if (!db) { quiet(['d1', 'create', name]); db = list(['d1', 'list', '--json']).find(d => d.name === name) }
if (!db) stop('لم تُنشأ قاعدة البيانات.')
let kv = list(['kv', 'namespace', 'list']).find(k => k.title === kvName)
if (!kv) { quiet(['kv', 'namespace', 'create', kvName]); kv = list(['kv', 'namespace', 'list']).find(k => k.title === kvName) }
if (!kv) stop('لم يُنشأ مخزن الملفات.')
console.log('جاهزان: ' + name)

// نكتب المعرّفات داخل قسم هذه البيئة فقط
const config = join(ROOT, 'wrangler.jsonc')
function write(url, client) {
  const text = readFileSync(config, 'utf8')
  const start = text.indexOf(`"${env}": {`), end = env === 'staging' ? text.indexOf('"production": {') : text.length
  if (start < 0 || end < 0) stop('ملف wrangler.jsonc تغيّر شكله.')
  const block = text.slice(start, end)
    .replace(/"database_id": "[^"]*"/, `"database_id": "${db.uuid}"`)
    .replace(/("kv_namespaces": \[\{ "binding": "FILES", "id": )"[^"]*"/, `$1"${kv.id}"`)
    .replace(/"NASJ_URL": "[^"]*"/, `"NASJ_URL": "${url}"`)
    .replace(/"GOOGLE_CLIENT_ID": "[^"]*"/, `"GOOGLE_CLIENT_ID": "${client}"`)
  writeFileSync(config, text.slice(0, start) + block + text.slice(end))
}
let url = env === 'production' ? 'https://nasjhub.com' : saved.url ?? 'https://pending.invalid'
write(url, saved.client ?? '')

step('٣) تجهيز الواجهة وقاعدة البيانات')
execFileSync(process.execPath, [join(ROOT, 'scripts/build.mjs')], { ...opts, stdio: 'inherit' })
show(['d1', 'migrations', 'apply', 'DB', '--remote', '--env', env], env === 'staging' ? 'ignore' : 'inherit')

step('٤) الرفع')
show(['deploy', '--env', env])
if (env === 'staging' && !saved.url) {
  const out = quiet(['deploy', '--env', env])
  url = out.match(/https:\/\/nasj-staging\.[a-z0-9-]+\.workers\.dev/)?.[0] ?? await ask('انسخوا هنا رابط الموقع الذي ظهر فوق (ينتهي بـ workers.dev):')
  url = url.replace(/\/+$/, '')
  if (!/^https:\/\/[a-z0-9.-]+$/.test(url)) stop('الرابط غير صحيح.')
}
saved.url = url; keep()

step('٥) مفتاح التحقق بخطوتين')
let secrets = []
try { secrets = list(['secret', 'list', '--env', env, '--format', 'json']) } catch { stop('تعذرت قراءة أسرار المشروع.') }
if (secrets.some(s => s.name === 'MFA_KEY')) console.log('موجود، تركناه كما هو.')
else {
  // يولَّد على جهازكم ويذهب إلى Cloudflare مباشرة، ولا يُحفظ في ملف
  const r = spawnSync(WRANGLER, ['secret', 'put', 'MFA_KEY', '--env', env], { ...opts, input: randomBytes(48).toString('base64url'), stdio: ['pipe', 'inherit', 'inherit'] })
  if (r.status !== 0) stop('لم يُحفظ المفتاح.')
}

step('٦) دخول Google')
const given = note('client-id.txt')
if (given) {
  if (!/^[0-9a-z-]+\.apps\.googleusercontent\.com$/i.test(given)) stop('ملف client-id.txt لا يحوي Client ID صحيحًا.')
  saved.client = given; keep()
}
if (!saved.client) console.log('الموقع مرفوع، ودخول Google لم يُفعَّل بعد.\nأرسلي رابط الموقع لـ Claude ليكمل معك خطوة Google.')
write(url, saved.client ?? '')
show(['deploy', '--env', env])

step('٧) حساب المالكة')
const email = note('owner.txt').toLowerCase()
if (saved.client && email) {
  if (!/^[a-z0-9._+-]+@gmail\.com$/.test(email)) stop('ملف owner.txt يجب أن يحوي بريدًا ينتهي بـ @gmail.com')
  const code = randomBytes(18).toString('base64url'), hash = createHash('sha256').update(code).digest('hex')
  quiet(['d1', 'execute', 'DB', '--remote', '--env', env, '-y', '--command', `INSERT INTO founder_invites VALUES('${hash}','${email}',${Math.floor(Date.now() / 1000) + 3600},NULL)`])
  console.log(`\nرمز الدعوة (ساعة واحدة، مرة واحدة). لا ترسليه لأحد:\n\n   ${code}\n\nافتحي الموقع ← دخول ← Google ← «منشئ» ← الصقي الرمز في «رمز دعوة المنشئ».`)
} else console.log('يُنشأ رمز الدعوة بعد تفعيل دخول Google.')
console.log('\n✓ تم. الموقع: ' + url + '\n')
rl.close()
