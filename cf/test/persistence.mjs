// الحسابات واستمرارية البيانات: من أول تسجيل، عبر الخروج وجهاز آخر وإعادة التشغيل وإعادة النشر والأعطال.
// محلي على workerd مع D1 وKV محفوظين على القرص. مفاتيح Google هنا للاختبار فقط.
import miniflare from 'miniflare'
const { Miniflare, Response: MfResponse, FormData } = miniflare
import { build } from 'esbuild'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { createHash, webcrypto as crypto } from 'node:crypto'

const ORIGIN = 'https://nasj.test', CLIENT = 'test-client', dir = mkdtempSync(join(tmpdir(), 'nasj-persist-'))
const rsa = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }
const pair = await crypto.subtle.generateKey(rsa, true, ['sign', 'verify'])
const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' }
const b64 = x => Buffer.from(x).toString('base64url')
async function token(sub, email, name) {
  const t = Math.floor(Date.now() / 1000)
  const head = b64(JSON.stringify({ alg: 'RS256', kid: 'k1' })) + '.' + b64(JSON.stringify({ iss: 'https://accounts.google.com', aud: CLIENT, sub, email, email_verified: true, name, exp: t + 600 }))
  return head + '.' + b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, Buffer.from(head)))
}

let mf, db, deploy = 0
async function start() {
  // كل «نشر» حزمة جديدة من الكود فوق البيانات نفسها
  const out = await build({ entryPoints: ['src/index.ts'], bundle: true, format: 'esm', write: false, target: 'es2022', banner: { js: `// deploy ${++deploy}` } })
  mf = new Miniflare({
    modules: true, script: out.outputFiles[0].text, compatibilityDate: '2026-08-01',
    d1Databases: { DB: 'nasj-persist' }, kvNamespaces: ['FILES'], d1Persist: join(dir, 'd1'), kvPersist: join(dir, 'kv'),
    bindings: { NASJ_URL: ORIGIN, GOOGLE_CLIENT_ID: CLIENT },
    outboundService: () => new MfResponse(JSON.stringify({ keys: [jwk] }), { headers: { 'content-type': 'application/json' } }),
  })
  db = await mf.getD1Database('DB')
}
const restart = async () => { await mf.dispose(); await start() }
const sql = async text => { for (const q of text.replace(/--.*$/gm, '').split(';').map(x => x.trim()).filter(Boolean)) await db.prepare(q).run() }
const migration = f => sql(readFileSync('migrations/' + f, 'utf8'))
const count = async (q, ...p) => (await db.prepare(q).bind(...p).first()).n
const digest = s => createHash('sha256').update(s).digest('hex')

class Device {
  cookie = ''
  async req(path, body, headers = {}) {
    const h = { ...(this.cookie && { cookie: this.cookie }), ...(body && { 'x-nasj': '1', origin: ORIGIN, 'content-type': 'application/json' }), ...headers }
    const r = await mf.dispatchFetch(ORIGIN + path, { method: body ? 'POST' : 'GET', headers: h, body: body && JSON.stringify(body) })
    const set = r.headers.get('set-cookie'); if (set) { this.cookie = set.split(';')[0]; this.flags = set }
    return { status: r.status, ...((r.headers.get('content-type') ?? '').includes('json') ? await r.json() : { text: await r.text() }) }
  }
  async ok(path, body, h) { const r = await this.req(path, body, h); assert.equal(r.status, 200, `${path} ${JSON.stringify(body)} → ${JSON.stringify(r).slice(0, 300)}`); return r }
  async no(status, path, body, h) { const r = await this.req(path, body, h); assert.equal(r.status, status, `${path} ${JSON.stringify(body)} → ${r.status} ${JSON.stringify(r).slice(0, 200)}`); return r }
  async login(sub, email, name, extra) { const r = await this.req(G, { credential: await token(sub, email, name), ...extra }); return r }
  async id() { return (await this.ok('/api/nasj/session')).user?.id }
  async upload(fields, name, bytes) {
    const form = new FormData(); for (const [k, v] of Object.entries(fields)) form.set(k, v); form.set('file', new File([bytes], name))
    const r = await mf.dispatchFetch(ORIGIN + '/api/nasj/files', { method: 'POST', headers: { cookie: this.cookie, 'x-nasj': '1', origin: ORIGIN }, body: form })
    assert.equal(r.status, 200); return r.json()
  }
  async bytes(path) { const r = await mf.dispatchFetch(ORIGIN + path, { headers: { cookie: this.cookie } }); return { status: r.status, data: Buffer.from(await r.arrayBuffer()) } }
}
const G = '/api/nasj/auth/google', A = '/api/nasj/access', D = '/api/nasj/do', R = '/api/nasj/records', CERT = '/api/nasj/certificates', P = '/api/nasj/platform'
const STUDENT = ['sub-student', 'noura@gmail.com', 'نورة سعد العتيبي']
const results = []
async function step(name, fn) { try { await fn(); results.push(true); console.log('✓', name) } catch (e) { results.push(false); console.log('✗', name, '\n ', e.message) } }

await start()
let founder = new Device(), student = new Device(), other = new Device(), ids = {}, clubs = [], cert, file, task

await step('الترقية لا تمس الحسابات: بيانات على المخطط السابق ثم تطبيق آخر migration', async () => {
  const all = readdirSync('migrations').sort()
  for (const f of all.slice(0, -1)) await migration(f)
  await db.prepare("INSERT INTO users(id,email,name,student) VALUES('old1','old@gmail.com','حساب سابق للترقية','77')").run()
  await db.prepare("INSERT INTO identities VALUES('sub-old','old1')").run()
  const before = await db.prepare('SELECT * FROM users').all()
  await migration(all.at(-1))
  assert.deepEqual((await db.prepare('SELECT * FROM users').all()).results, before.results.map(r => ({ ...r, welcomed: null })))
  const d = new Device(); assert.equal((await d.login('sub-old', 'old@gmail.com', 'x')).status, 200); assert.equal(await d.id(), 'old1')
})
await step('لا migration تحذف بيانات', async () => {
  for (const f of readdirSync('migrations')) for (const q of readFileSync('migrations/' + f, 'utf8').replace(/--.*$/gm, '').split(';')) assert.doesNotMatch(q.trim(), /^(DROP|DELETE|TRUNCATE|UPDATE|REPLACE|INSERT OR REPLACE|ALTER TABLE \S+ (DROP|RENAME))\b/i, f)
})
await step('تسجيل جديد يُحفظ في D1 بمعرّف دائم فريد، والجلسة آمنة', async () => {
  await db.prepare('INSERT INTO founder_invites VALUES(?,?,?,NULL)').bind(digest('inv'), 'boss@gmail.com', Math.floor(Date.now() / 1000) + 600).run()
  assert.equal((await founder.login('sub-boss', 'boss@gmail.com', 'سارة أحمد القحطاني', { kind: 'founder', studentId: '4400', phone: '0500000000', invite: 'inv', name: 'سارة أحمد القحطاني' })).status, 200)
  assert.equal((await student.login(...STUDENT)).needsSignup, true)
  assert.equal(await count('SELECT count(*) n FROM users WHERE email=?', STUDENT[1]), 0, 'لا يُنشأ حساب قبل إكمال التسجيل')
  assert.equal((await student.login(...STUDENT, { kind: 'student', studentId: '4400', phone: '0500000000', name: STUDENT[2], studentId: '4411' })).created, true)
  ids.student = await student.id(); ids.founder = await founder.id()
  const row = await db.prepare('SELECT u.*,i.sub FROM users u JOIN identities i ON i.user=u.id WHERE u.id=?').bind(ids.student).first()
  assert.deepEqual([row.email, row.sub, row.student], [STUDENT[1], 'sub-student', '4411'])
  assert.match(student.flags, /HttpOnly/); assert.match(student.flags, /Secure/); assert.match(student.flags, /SameSite=Strict/)
  assert.equal(await count('SELECT count(*) n FROM sessions WHERE id=?', student.cookie.slice(4)), 0, 'الرمز الخام لا يُخزَّن')
})
await step('دخول متكرر ومتزامن لا يكرر الحساب', async () => {
  assert.equal((await new Device().login(...STUDENT, { kind: 'student', studentId: '4400', phone: '0500000000', name: STUDENT[2] })).status, 200)
  const five = Array.from({ length: 5 }, () => new Device())
  const rs = await Promise.all(five.map(d => d.login('sub-race', 'race@gmail.com', 'ريم سعد العتيبي', { kind: 'student', studentId: '4400', phone: '0500000000', name: 'ريم سعد العتيبي' })))
  assert.deepEqual(rs.map(r => r.status), [200, 200, 200, 200, 200], JSON.stringify(rs))
  assert.equal(await count("SELECT count(*) n FROM users WHERE email='race@gmail.com'"), 1)
  assert.equal(new Set(await Promise.all(five.map(d => d.id()))).size, 1)
  assert.equal(await count('SELECT count(*) n FROM users WHERE email=?', STUDENT[1]), 1)
})
await step('عضوية في ناديين بحساب واحد، ومهمة ومهارة وملف وشهادة', async () => {
  for (const title of ['نادي الأول', 'نادي الثاني']) {
    const id = (await founder.ok(D, { action: 'club', title, university: 'تبوك', term: 'الأول' })).id; clubs.push(id)
    await founder.ok(A, { club: id, action: 'member', email: STUDENT[1] })
  }
  const [c] = clubs
  task = (await founder.ok(R, { club: c, action: 'new', kind: 'task', title: 'تصميم', target: ids.student, due: '2027-01-01', skill: 'تصميم', points: 5 })).id
  file = await student.upload({ club: c, purpose: 'attachment' }, 'work.pdf', Buffer.from('%PDF-1.4 my work'))
  let rev = (await student.ok(R + '?club=' + c)).records.find(x => x.id === task).rev
  await student.ok(R, { club: c, action: 'submit', id: task, rev, evidence: 'تم', file: file.id })
  rev = (await founder.ok(R + '?club=' + c)).records.find(x => x.id === task).rev
  await founder.ok(R, { club: c, action: 'approve', id: task, rev, quality: 5 })
  // شهادة لمسجَّلة، وأخرى لبريد لم يسجّل بعد
  cert = await founder.ok(CERT, { action: 'issue', club: c, title: 'شهادة مشاركة', request: 'r1', people: [{ name: STUDENT[2], email: STUDENT[1] }, { name: 'هدى علي الحربي', email: 'late@gmail.com' }] })
})
async function intact(d, where) {
  assert.equal(await d.id(), ids.student, where + ': المعرّف')
  const s = await d.ok('/api/nasj/me/summary')
  assert.equal(s.clubs.length, 2, where + ': الأندية')
  assert.deepEqual(s.tasks.map(t => [t.id, t.state, t.skill]), [[task, 'approved', 'تصميم']], where + ': المهمة والمهارة')
  assert.ok(s.points.tasks > 0, where + ': النقاط')
  assert.equal(s.certificates.length, 1, where + ': الشهادة')
  const f = await d.bytes('/api/nasj/files/' + file.id)
  assert.equal(f.data.toString(), '%PDF-1.4 my work', where + ': الملف')
}
await step('شهادة صدرت قبل التسجيل تظهر لصاحبتها بعده', async () => {
  const late = new Device()
  await late.login('sub-late', 'late@gmail.com', 'هدى علي الحربي', { kind: 'student', studentId: '4400', phone: '0500000000', name: 'هدى علي الحربي' })
  assert.equal((await late.ok('/api/nasj/me/summary')).certificates.length, 1)
})
await step('تسجيل الخروج يلغي الجلسة (كل مسارات الواجهة)', async () => {
  for (const [path, body] of [['/api/logout', {}], ['/api/nasj/auth/logout', {}], ['/api/nasj/login', { logout: true }]]) {
    const d = new Device(); await d.login(...STUDENT); const stolen = d.cookie
    await d.ok(path, body); assert.match(d.flags, /Max-Age=0/)
    d.cookie = stolen; await d.no(401, '/api/nasj/me/summary')
  }
})
await step('من جهاز ومتصفح آخر: البيانات نفسها، وإنهاء الأجهزة الأخرى يعمل', async () => {
  const phone = new Device(); await phone.login(...STUDENT); await intact(phone, 'الجوال')
  await student.ok('/api/nasj/me/summary')
  await phone.ok('/api/nasj/devices', {}); await student.no(401, '/api/nasj/me/summary'); await intact(phone, 'بعد إنهاء الأخرى')
  student = phone
})
await step('بعد إعادة التشغيل وإعادة النشر: كل شيء باقٍ، والجلسة مستمرة', async () => {
  await restart(); await intact(student, 'إعادة التشغيل')
  await restart(); const d = new Device(); await d.login(...STUDENT); await intact(d, 'نشر جديد ودخول جديد')
  assert.equal(await count('SELECT count(*) n FROM users WHERE email=?', STUDENT[1]), 1)
})
await step('انتهاء الجلسة: 401 دون فقدان شيء', async () => {
  await db.prepare('UPDATE sessions SET expires=? WHERE user=?').bind(Math.floor(Date.now() / 1000) - 1, ids.student).run()
  await student.no(401, '/api/nasj/me/summary')
  await student.login(...STUDENT); await intact(student, 'بعد انتهاء الجلسة')
})
await step('تعطل القاعدة: لا حساب ناقص، ولا خروج قسري، ولا تكرار بعد العودة', async () => {
  const users = await count('SELECT count(*) n FROM users')
  const cookie = student.cookie
  await db.prepare('ALTER TABLE sessions RENAME TO sessions_x').run()
  await student.no(500, '/api/nasj/me/summary')
  await db.prepare('ALTER TABLE sessions_x RENAME TO sessions').run()
  assert.equal(student.cookie, cookie); await intact(student, 'بعد عودة القاعدة')
  await db.prepare('ALTER TABLE identities RENAME TO identities_x').run()
  const d = new Device()
  assert.equal((await d.login('sub-fail', 'fail@gmail.com', 'منى سعد العتيبي', { kind: 'student', studentId: '4400', phone: '0500000000', name: 'منى سعد العتيبي' })).status, 500)
  await db.prepare('ALTER TABLE identities_x RENAME TO identities').run()
  assert.equal(await count('SELECT count(*) n FROM users'), users)
  assert.equal((await d.login('sub-fail', 'fail@gmail.com', 'منى سعد العتيبي', { kind: 'student', studentId: '4400', phone: '0500000000', name: 'منى سعد العتيبي' })).created, true)
  // فشل في منتصف إنشاء الحساب: الدفعة كلها تتراجع
  await db.prepare("CREATE TRIGGER boom BEFORE INSERT ON identities BEGIN SELECT RAISE(ABORT,'boom'); END").run()
  assert.equal((await new Device().login('sub-half', 'half@gmail.com', 'لمى سعد العتيبي', { kind: 'student', studentId: '4400', phone: '0500000000', name: 'لمى سعد العتيبي' })).status, 500)
  await db.prepare('DROP TRIGGER boom').run()
  assert.equal(await count("SELECT count(*) n FROM users WHERE email='half@gmail.com'"), 0)
})
await step('لا وصول لبيانات غيرك، ولا استيلاء بالبريد', async () => {
  await other.login('sub-other', 'other@gmail.com', 'دانة سعد العتيبي', { kind: 'student', studentId: '4400', phone: '0500000000', name: 'دانة سعد العتيبي' })
  assert.equal((await other.bytes('/api/nasj/files/' + file.id)).status, 404)
  const peek = await other.req(R + '?club=' + clubs[0])
  assert.ok(peek.status !== 200 || peek.records.length === 0, JSON.stringify(peek).slice(0, 400))
  assert.doesNotMatch(JSON.stringify(peek), new RegExp(STUDENT[1] + '|' + ids.student + '|تصميم'))
  const mine = (await student.ok('/api/nasj/me/summary')).certificates[0].id
  await other.no(404, '/api/nasj/my-certificate/' + mine)
  assert.equal((await other.ok('/api/nasj/me/summary')).certificates.length, 0)
  await other.no(409, '/api/nasj/me/summary', undefined, { 'x-account': ids.student })
  await other.no(404, P, { action: 'recover', id: ids.student, email: 'other@gmail.com', reason: 'x' })
  // حساب Google آخر يحمل البريد نفسه لا يدخل الحساب القائم
  const thief = new Device()
  assert.equal((await thief.login('sub-thief', STUDENT[1], STUDENT[2])).needsSignup, true)
  assert.equal((await thief.login('sub-thief', STUDENT[1], STUDENT[2], { kind: 'student', studentId: '4400', phone: '0500000000', name: STUDENT[2] })).status, 409)
  await thief.no(401, '/api/nasj/me/summary')
})
await step('تغيّر بريد حساب Google نفسه: الحساب والبيانات كما هي، ولا يأخذ بريد غيره', async () => {
  const d = new Device(); await d.login('sub-student', 'noura.new@gmail.com', STUDENT[2]); await intact(d, 'بريد جديد')
  assert.equal(await count("SELECT count(*) n FROM users WHERE email='noura.new@gmail.com' AND id=?", ids.student), 1)
  await db.prepare("UPDATE certificates SET person=NULL,email='other@gmail.com' WHERE email='late@gmail.com'").run()
  assert.equal(await count("SELECT count(*) n FROM certificates WHERE person IS NULL AND email='other@gmail.com'"), 1)
  const e = new Device(); await e.login('sub-student', 'other@gmail.com', STUDENT[2]); assert.equal(await e.id(), ids.student)
  assert.equal(await count("SELECT count(*) n FROM users WHERE email='other@gmail.com' AND id=?", ids.student), 0)
  assert.equal(await count("SELECT count(*) n FROM certificates WHERE person IS NULL AND email='other@gmail.com'"), 1)
})
await step('استعادة حساب فُقد حساب Google الخاص به', async () => {
  const lost = new Device(); await lost.login('sub-student', 'noura.new@gmail.com', STUDENT[2])
  const ask = { action: 'recover', id: ids.student, email: 'noura2@gmail.com', reason: 'فقدت الوصول، تحققنا من البطاقة' }
  await founder.no(409, P, { ...ask, email: 'other@gmail.com' })
  await founder.no(403, P, { ...ask, id: ids.founder })
  const first = (await founder.ok(P, ask)).code, code = (await founder.ok(P, ask)).code
  const d = new Device()
  assert.equal((await d.login('sub-new', 'noura2@gmail.com', STUDENT[2], { recover: first })).status, 403, 'رمز أقدم يبطل')
  assert.equal((await d.login('sub-wrong', 'wrong@gmail.com', STUDENT[2], { recover: code })).status, 403, 'بريد آخر')
  assert.equal((await d.login('sub-new', 'noura2@gmail.com', STUDENT[2], { recover: code })).status, 200)
  await intact(d, 'بعد الاستعادة')
  await lost.no(401, '/api/nasj/me/summary')
  assert.equal((await new Device().login('sub-student', 'noura.new@gmail.com', STUDENT[2])).needsSignup, true, 'الحساب القديم لا يدخل')
  assert.equal((await new Device().login('sub-again', 'noura2@gmail.com', STUDENT[2], { recover: code })).status, 403, 'مرة واحدة')
  student = d
})
await step('حساب موقوف لا يدخل، وبياناته محفوظة', async () => {
  await founder.ok(P, { action: 'hold', id: ids.student, reason: 'تجربة' })
  await student.no(401, '/api/nasj/me/summary')
  assert.equal((await new Device().login('sub-new', 'noura2@gmail.com', STUDENT[2])).status, 403)
  await founder.ok(P, { action: 'release', id: ids.student, reason: 'تجربة' })
  await student.login('sub-new', 'noura2@gmail.com', STUDENT[2]); await restart(); await intact(student, 'في النهاية')
})
await step('المؤسسة تفقد حساب Google: رمز من الطرفية يعيدها بصلاحياتها', async () => {
  await db.prepare("INSERT INTO account_recovery VALUES(?,?,?,'cli',?,NULL)").bind(digest('cli-code'), ids.founder, 'boss2@gmail.com', Math.floor(Date.now() / 1000) + 600).run()
  const d = new Device()
  assert.equal((await d.login('sub-boss2', 'boss2@gmail.com', 'سارة أحمد القحطاني', { recover: 'cli-code' })).status, 200)
  assert.equal(await d.id(), ids.founder)
  assert.equal((await d.ok('/api/nasj/session')).user.founder, true)
  await founder.no(401, '/api/nasj/me/summary'); founder = d
})
await mf.dispose(); rmSync(dir, { recursive: true, force: true })
console.log(`${results.filter(Boolean).length}/${results.length} سيناريو`)
process.exit(results.every(Boolean) ? 0 : 1)
