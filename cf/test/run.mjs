// يشغّل الـWorker داخل workerd الحقيقي محليًا مع D1، ويحاكي مفاتيح Google بمفتاح اختبار.
import miniflare from 'miniflare'
const { Miniflare, Response: MfResponse, FormData } = miniflare
import { build } from 'esbuild'
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { webcrypto as crypto, createHmac } from 'node:crypto'

const ORIGIN = 'https://nasj.test', CLIENT = 'test-client'
const out = await build({ entryPoints: ['src/index.ts'], bundle: true, format: 'esm', write: false, target: 'es2022' })
const rsa = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }
const pair = await crypto.subtle.generateKey(rsa, true, ['sign', 'verify'])
const forger = await crypto.subtle.generateKey(rsa, true, ['sign', 'verify'])
const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' }

const mf = new Miniflare({
  modules: true, script: out.outputFiles[0].text, compatibilityDate: '2026-08-01',
  d1Databases: { DB: 'nasj-test' }, kvNamespaces: ['FILES'], bindings: { NASJ_URL: ORIGIN, GOOGLE_CLIENT_ID: CLIENT, MICROSOFT_CLIENT_ID: 'ms-client', COUNT_QUERIES: '1', MFA_KEY: 'test-only-mfa-key-0123456789' },
  outboundService: () => new MfResponse(JSON.stringify({ keys: [jwk] }), { headers: { 'content-type': 'application/json' } }),
})
const db = await mf.getD1Database('DB')
for (const f of readdirSync('migrations').sort())
  for (const q of readFileSync('migrations/' + f, 'utf8').replace(/--.*$/gm, '').split(';').map(x => x.trim()).filter(Boolean))
    await db.prepare(q).run()

const b64 = x => Buffer.from(x).toString('base64url')
async function token(email, name, over = {}, key = pair.privateKey, alg = 'RS256') {
  const now = Math.floor(Date.now() / 1000)
  const body = { iss: 'https://accounts.google.com', aud: CLIENT, sub: 'sub-' + email, email, email_verified: true, name, exp: now + 600, ...over }
  const head = b64(JSON.stringify({ alg, kid: 'k1' })) + '.' + b64(JSON.stringify(body))
  return head + '.' + b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, Buffer.from(head)))
}

const TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad'
const msToken = (email, over = {}, key = pair.privateKey) => token(email, 'سارة محمد الحربي', { iss: `https://login.microsoftonline.com/${TENANT}/v2.0`, aud: 'ms-client', tid: TENANT, oid: 'oid-' + email, sub: 'sub-' + email, nonce: 'n-1', email_verified: undefined, ...over }, key)

class Browser {
  cookie = ''
  async req(path, body, headers = {}) {
    const h = { ...(this.cookie && { cookie: this.cookie }), ...(body && { 'x-nasj': '1', origin: ORIGIN, 'content-type': 'application/json' }), ...headers }
    const r = await mf.dispatchFetch(ORIGIN + path, { method: body ? 'POST' : 'GET', headers: h, body: body && JSON.stringify(body) })
    const set = r.headers.get('set-cookie')
    if (set) { this.cookie = set.split(';')[0]; this.flags = set }
    const q = Number(r.headers.get('x-queries') ?? 0)
    if (q > worst.n) worst = { n: q, path: path + ' ' + (body?.action ?? '') }
    const type = r.headers.get('content-type') ?? ''
    return { status: r.status, ...(type.includes('json') ? await r.json() : { text: await r.text() }) }
  }
  async upload(fields, name, bytes, to = '/api/nasj/files') {
    const form = new FormData()
    for (const [k, v] of Object.entries(fields)) form.set(k, v)
    form.set('file', new File([bytes], name))
    const r = await mf.dispatchFetch(ORIGIN + to, { method: 'POST', headers: { cookie: this.cookie, 'x-nasj': '1', origin: ORIGIN }, body: form })
    return { status: r.status, ...await r.json() }
  }
  async get(path) { return mf.dispatchFetch(ORIGIN + path, { headers: this.cookie ? { cookie: this.cookie } : {} }) }
  async ok(path, body, headers) { const r = await this.req(path, body, headers); assert.equal(r.status, 200, path + ' ' + JSON.stringify(body) + ' → ' + JSON.stringify(r)); return r }
  async no(status, path, body, headers) { const r = await this.req(path, body, headers); assert.equal(r.status, status, path + ' ' + JSON.stringify(body) + ' → ' + JSON.stringify(r)); checks++; return r }
}
const G = '/api/nasj/auth/google', C = '/api/nasj/companies', A = '/api/nasj/access', NAME = 'نورة سعد العتيبي'
let checks = 0, worst = { n: 0, path: '' }
const tests = [], test = (name, fn) => tests.push([name, fn])
async function signup(email, extra = {}, name = NAME) {
  const b = new Browser()
  await b.ok(G, { credential: await token(email, name), kind: 'student', studentId: '4400', phone: '0500000000', name, ...extra })
  b.id = (await b.ok('/api/nasj/session')).user.id
  return b
}
const founderInvite = async (code, email, ttl = 3600) => db.prepare('INSERT INTO founder_invites VALUES(?,?,?,NULL)')
  .bind(Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(code))).toString('hex'), email, Math.floor(Date.now() / 1000) + ttl).run()

let founder, student, rep, reviewer, boss, lead, helper

test('رفض رموز Google المزوّرة', async () => {
  const b = new Browser(), e = 'x@gmail.com'
  for (const bad of [await token(e, NAME, {}, forger.privateKey), await token(e, NAME, { aud: 'other' }), await token(e, NAME, { exp: 1 }),
    await token(e, NAME, { email_verified: false }), await token(e, NAME, { iss: 'https://evil.test' }), await token(e, NAME, {}, pair.privateKey, 'none'), 'a.b.c', 'junk'])
    await b.no(401, G, { credential: bad, kind: 'student', studentId: '4400', phone: '0500000000', name: NAME })
  assert.equal(b.cookie, '')
})
test('رفض الطلبات من خارج الموقع', async () => {
  const b = new Browser(), credential = await token('x@gmail.com', NAME)
  await b.no(403, G, { credential }, { origin: 'https://evil.test' })
  await b.no(403, G, { credential }, { 'x-nasj': '0' })
  await b.no(401, C); await b.no(401, A + '?club=1')
})
test('الدخول بمايكروسوفت: البريد من الحساب، والنونس والتوقيع والجمهور تُفحص', async () => {
  const b = new Browser(), MS = { provider: 'microsoft', nonce: 'n-1' }, full = { kind: 'student', studentId: '4400', phone: '0500000000', name: NAME }
  await b.no(401, G, { ...MS, credential: await msToken('ms@ut.edu.sa', {}, forger.privateKey) })
  await b.no(401, G, { ...MS, credential: await msToken('ms@ut.edu.sa', { aud: 'other' }) })
  await b.no(401, G, { ...MS, credential: await msToken('ms@ut.edu.sa', { iss: 'https://login.microsoftonline.com/evil/v2.0' }) })
  await b.no(401, G, { ...MS, credential: await msToken('ms@ut.edu.sa', { exp: 1 }) })
  await b.no(401, G, { ...MS, nonce: 'other', credential: await msToken('ms@ut.edu.sa') })
  await b.no(401, G, { provider: 'microsoft', credential: await msToken('ms@ut.edu.sa') })
  await b.no(422, G, { ...MS, credential: await msToken('', { email: undefined }), ...full })
  const first = await b.ok(G, { ...MS, credential: await msToken('ms@ut.edu.sa') })
  assert.equal(first.needsSignup, true); assert.equal(first.email, 'ms@ut.edu.sa')
  await b.ok(G, { ...MS, credential: await msToken('ms@ut.edu.sa'), ...full })
  const again = await b.ok(G, { ...MS, credential: await msToken('ms@ut.edu.sa') })
  assert.ok(again.ok && !again.needsSignup)
  // البريد نفسه لا يُربط بحساب ثانٍ مجهول المصدر: Google ثم مايكروسوفت بالبريد ذاته مرفوض
  const c = new Browser()
  await c.ok(G, { credential: await token('same@gmail.com', NAME), kind: 'student', studentId: '5500', phone: '0500000001', name: NAME })
  await new Browser().no(409, G, { ...MS, credential: await msToken('same@gmail.com'), kind: 'student', studentId: '5501', phone: '0500000002', name: NAME })
})
test('تسجيل الطالب وقيود البريد والاسم', async () => {
  const b = new Browser()
  await b.no(422, G, { credential: await token('a@gmail.com', NAME), kind: 'student', studentId: '4400', phone: '0500000000', name: 'نورة العتيبي' })
  await b.no(422, G, { credential: await token('a@gmail.com', NAME), kind: 'admin', name: NAME })
  assert.equal((await b.ok(G, { credential: await token('a@gmail.com', NAME) })).needsSignup, true)
  student = await signup('student@gmail.com')
  assert.match(student.flags, /HttpOnly; SameSite=Strict.*Secure/)
  const again = new Browser(); await again.ok(G, { credential: await token('student@gmail.com', 'x') })
  assert.equal((await again.ok('/api/nasj/session')).user.id, student.id)
})
test('حساب المنشئ بدعوة واحدة لبريد محدد', async () => {
  await founderInvite('secret-1', 'founder@gmail.com'); await founderInvite('old', 'late@gmail.com', -1)
  const b = new Browser(), body = async (email, invite) => ({ credential: await token(email, NAME), kind: 'founder', studentId: '4400', phone: '0500000000', name: NAME, invite })
  await b.no(403, G, await body('other@gmail.com', 'secret-1'))
  await b.no(403, G, await body('late@gmail.com', 'old'))
  await b.no(403, G, await body('founder@gmail.com', 'wrong'))
  assert.equal((await db.prepare("SELECT count(*) n FROM users WHERE email IN ('other@gmail.com','late@gmail.com','founder@gmail.com')").first()).n, 0)
  founder = await signup('founder@gmail.com', { kind: 'founder', studentId: '4400', phone: '0500000000', invite: 'secret-1' })
  assert.equal((await founder.ok('/api/nasj/session')).user.founder, true)
  assert.equal((await student.ok('/api/nasj/session')).user.founder, false)
})
test('الشركات ظاهرة من أول دخول، والمنشئ يقدر يغلقها', async () => {
  const b = new Browser()
  assert.equal((await student.ok(C)).visible, true)
  await student.no(404, C, { action: 'toggle', open: false })
  await founder.ok(C, { action: 'toggle', open: false })
  await b.no(403, G, { credential: await token('rep@acme.sa', NAME), kind: 'company', phone: '0500000000', name: NAME })
  assert.equal((await student.ok(C)).visible, false)
  await student.no(404, C, { action: 'apply' })
  await student.no(404, C, { action: 'toggle', open: true })
  await founder.ok(C, { action: 'toggle', open: true })
})
test('مسؤول الشركة: تسجيل ثم طلب ثم اعتماد المنشئ', async () => {
  const b = new Browser()
  await b.no(422, G, { credential: await token('rep@gmail.com', NAME), kind: 'company', phone: '0500000000', name: NAME })
  rep = await signup('rep@acme.sa', { kind: 'company', phone: '0500000000' })
  const form = { action: 'apply', company: 'شركة أكمي', sector: 'صناعة', rep: NAME, title: 'مديرة الموارد' }
  const { id } = await rep.ok(C, form)
  await rep.no(409, C, form)
  assert.equal((await rep.ok(C)).firms.length, 0)
  await rep.no(404, C, { action: 'decide', id, approve: true, confirm: 'rep@acme.sa' })
  await founder.no(422, C, { action: 'decide', id, approve: true, confirm: 'else@acme.sa' })
  assert.equal((await founder.ok(C)).pending.length, 1)
  assert.equal((await founder.ok(C + '/admin')).applications[0].data.company, 'شركة أكمي')
  await student.no(404, C + '/admin')
  await founder.ok(C, { action: 'decide', id, approve: true, confirm: 'rep@acme.sa' })
  await founder.no(404, C, { action: 'decide', id, approve: true, confirm: 'rep@acme.sa' })
  const s = await rep.ok(C)
  assert.equal(s.firms[0].role, 'admin'); assert.equal(s.firms[0].roleName, 'مدير الشركة'); assert.equal(s.firms.length, 1)
  // من كتب اسم الشركة عند التسجيل يصير له طلب ينتظر المنشئ، دون خطوة ثانية
  const early = await signup('hr@globex.sa', { kind: 'company', phone: '0500000000', company: 'شركة قلوبكس', title: 'مسؤولة التوظيف' })
  assert.equal((await early.ok(C)).application.state, 'pending')
})
test('دعوة المقيّمين وحدود أدوارهم', async () => {
  const firm = rep.id, invite = { action: 'invite', firm, email: 'rev@acme.sa', role: 'reviewer' }
  await rep.no(422, C, { ...invite, email: 'rev@gmail.com' })
  await rep.no(422, C, { ...invite, role: 'owner' })
  await rep.no(422, C, { ...invite, role: '__proto__' })
  await student.no(404, C, invite)
  const code = new URL((await rep.ok(C, invite)).url).searchParams.get('invite')
  const intruder = await signup('intruder@acme.sa', { kind: 'company', phone: '0500000000' })
  await intruder.no(403, C, { action: 'accept', code })
  reviewer = await signup('rev@acme.sa', { kind: 'company', phone: '0500000000' })
  await reviewer.ok(C, { action: 'accept', code })
  await reviewer.no(404, C, { action: 'accept', code })
  assert.deepEqual((await reviewer.ok(C)).firms[0].perms, ['review'])
  await reviewer.no(403, C, { ...invite, email: 'z@acme.sa' })
  await reviewer.no(403, C, { action: 'member', firm, user: reviewer.id, role: 'admin' })
  await intruder.no(404, C, { action: 'member', firm, user: reviewer.id, role: 'admin' })
  await rep.no(409, C, { action: 'member', firm, user: firm, role: 'viewer' })
  const T = '/api/nasj/company/team?firm=' + firm
  assert.equal((await rep.ok(T)).members.length, 2)
  await reviewer.no(403, T); await intruder.no(404, T); await student.no(404, T)
  await rep.ok(C, { action: 'member', firm, user: reviewer.id, role: 'reviewer', active: false })
  assert.equal((await reviewer.ok(C)).firms.length, 0)
})
let club, unitA, unitB, role, grant, otherClub
test('هيكل النادي حر وغير مرئي لغير أعضائه', async () => {
  boss = await signup('boss@gmail.com'); lead = await signup('lead@gmail.com'); helper = await signup('helper@gmail.com')
  await student.no(404, A, { action: 'club', name: 'x', owner: 'student@gmail.com' })
  club = (await founder.ok(A, { action: 'club', name: 'نادي الفنون', owner: 'boss@gmail.com' })).id
  otherClub = (await founder.ok(A, { action: 'club', name: 'نادي آخر', owner: 'student@gmail.com' })).id
  await lead.no(404, A + '?club=' + club)
  await student.no(404, A, { action: 'unit', club, kind: 'قسم', name: 'تسلل' })
  unitA = (await boss.ok(A, { action: 'unit', club, kind: 'فريق فرقة', name: 'المسرح' })).id
  unitB = (await boss.ok(A, { action: 'unit', club, kind: 'لجنة', name: 'التصوير' })).id
  await boss.ok(A, { action: 'member', club, email: 'lead@gmail.com', unit: unitA, position: 'قائد' })
  await boss.ok(A, { action: 'member', club, email: 'helper@gmail.com', unit: unitA })
  await lead.no(403, A, { action: 'unit', club, kind: 'قسم', name: 'x', parent: unitA })
})
test('التفويض لا يتجاوز صلاحية المفوِّض', async () => {
  role = (await boss.ok(A, { action: 'role', club, name: 'قائد', rights: ['view', 'add', 'programs', 'members', 'roles'] })).id
  grant = (await boss.ok(A, { action: 'grant', club, user: lead.id, scope: unitA, role })).id
  await lead.ok(A, { action: 'unit', club, kind: 'مجموعة', name: 'إضاءة', parent: unitA })
  await lead.no(403, A, { action: 'unit', club, kind: 'قسم', name: 'x', parent: unitB })
  await lead.no(403, A, { action: 'member', club, email: 'student@gmail.com', unit: unitB })
  await lead.no(403, A, { action: 'member', club, email: 'student@gmail.com' })
  await lead.no(403, A, { action: 'role', club, name: 'سوبر', rights: ['finance'] })
  const money = (await boss.ok(A, { action: 'role', club, name: 'مالية', rights: ['finance'] })).id
  await lead.no(403, A, { action: 'grant', club, user: helper.id, scope: unitA, role: money })
  await lead.no(403, A, { action: 'grant', club, user: helper.id, scope: club, role })
  await lead.no(422, A, { action: 'grant', club, user: student.id, scope: unitA, role })
  await boss.no(404, A, { action: 'unit', club: otherClub, kind: 'قسم', name: 'x' })
  await lead.no(403, A, { action: 'unit', club, kind: 'قسم', name: 'x', parent: otherClub })
})
test('السحب يسقط السلسلة كلها', async () => {
  await lead.ok(A, { action: 'grant', club, user: helper.id, scope: unitA, role })
  await helper.ok(A, { action: 'unit', club, kind: 'مجموعة', name: 'صوت', parent: unitA })
  await helper.no(404, A, { action: 'revoke', club: otherClub, id: grant })
  await boss.ok(A, { action: 'revoke', club, id: grant })
  await lead.no(403, A, { action: 'unit', club, kind: 'مجموعة', name: 'x', parent: unitA })
  await helper.no(403, A, { action: 'unit', club, kind: 'مجموعة', name: 'y', parent: unitA })
})
test('انتهاء المدة وإنهاء العضوية', async () => {
  const past = Math.floor(Date.now() / 1000) - 5
  await boss.no(422, A, { action: 'grant', club, user: lead.id, scope: unitA, role, expires: past })
  const g = (await boss.ok(A, { action: 'grant', club, user: lead.id, scope: unitA, role, expires: past + 3600 })).id
  await lead.no(403, A, { action: 'grant', club, user: helper.id, scope: unitA, role, expires: 0 })
  await db.prepare('UPDATE grants SET expires=? WHERE id=?').bind(past, g).run()
  await lead.no(403, A, { action: 'unit', club, kind: 'مجموعة', name: 'z', parent: unitA })
  await boss.ok(A, { action: 'member', club, email: 'lead@gmail.com', unit: unitA, active: false })
  await lead.no(404, A + '?club=' + club)
  const view = await helper.ok(A + '?club=' + club)
  assert.ok(view.members.every(m => m.user === helper.id), 'العضو العادي يرى نفسه فقط')
})
test('الخروج وإيقاف الحساب وتغيّر الحساب', async () => {
  await student.no(409, C, undefined, { 'x-account': founder.id })
  await student.no(404, '/api/nasj/admin/hold', { user: boss.id, hold: true, reason: 'x' })
  await founder.ok('/api/nasj/admin/hold', { user: student.id, hold: true, reason: 'اختبار' })
  await student.no(401, C)
  await new Browser().no(403, G, { credential: await token('student@gmail.com', NAME) })
  await founder.ok('/api/nasj/admin/hold', { user: student.id, hold: false })
  const old = rep.cookie
  await rep.ok('/api/nasj/auth/logout', {})
  rep.cookie = old
  await rep.no(401, C)
})

const V = '/api/nasj/activities', R = '/api/nasj/records', N = '/api/nasj/notifications'
const day = (d = 0) => new Date(Date.now() + 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10)
let chief, s1, s2, s3, outsider, org, org2
const make = (over = {}) => ({ action: 'create', club: org, type: 'workshop', title: 'ورشة', day: day(1), capacity: 2, ...over })
const states = async (act) => (await chief.ok(V + '/' + act)).registrants.map(r => r.state).sort()

test('الأنشطة: الصلاحيات والمدخلات', async () => {
  chief = await signup('chief@gmail.com'); s1 = await signup('s1@gmail.com'); s2 = await signup('s2@gmail.com'); s3 = await signup('s3@gmail.com'); outsider = await signup('out@gmail.com')
  org = (await founder.ok(A, { action: 'club', owner: 'chief@gmail.com', name: 'نادي التجربة' })).id
  org2 = (await founder.ok(A, { action: 'club', owner: 'out@gmail.com', name: 'نادي آخر' })).id
  await s1.no(403, V, make())
  await outsider.no(403, V, make())
  await chief.no(422, V, make({ day: day(-1) }))
  await chief.no(422, V, make({ day: '2026-13-40' }))
  await chief.no(422, V, make({ type: 'x' }))
  await chief.no(422, V, make({ start: '10:00', finish: '09:00' }))
})
test('التسجيل المتزامن لا يتجاوز السعة، والانسحاب يرقّي قائمة الانتظار', async () => {
  const id = (await chief.ok(V, make({ qr: true, question: 'لماذا؟' }))).id
  await s1.no(422, V, { action: 'register', id })
  const got = await Promise.all([s1, s2, s3].map((s, i) => s.ok(V, { action: 'register', id, answer: i ? 'ok' : '=HYPERLINK(1)' })))
  assert.deepEqual(got.map(r => r.state).sort(), ['accepted', 'accepted', 'waitlist'])
  const first = [s1, s2, s3][got.findIndex(r => r.state === 'accepted')], waiting = [s1, s2, s3][got.findIndex(r => r.state === 'waitlist')]
  await first.no(409, V, { action: 'register', id, answer: 'x' })
  await chief.no(409, V, make({ action: 'update', id, capacity: 1 }))
  await first.ok(V, { action: 'withdraw', id })
  assert.deepEqual(await states(id), ['accepted', 'accepted'])
  assert.ok((await waiting.ok(N)).items.some(n => n.title.startsWith('تأكّد حضورك')))
  const csv = (await chief.req(V + '/' + id + '/names.csv')).text
  assert.ok(csv.includes('الاسم') && !/(^|,)=HYPERLINK/m.test(csv))
  await s1.no(403, V + '/' + id + '/names.csv')
  await outsider.no(403, V + '/' + id + '/names.csv')
  assert.equal((await s2.ok(V + '/' + id)).registrants, undefined)
})
test('لوحة خفيفة بنفس الصلاحيات والمهام ومواعيد النشاط', async () => {
  const route = '/api/nasj/me/dashboard'
  await new Browser().no(401, route)
  for (const b of [chief, s1, outsider, founder]) {
    const combined = await b.ok(route)
    const {status:st, ...data} = await b.ok('/api/nasj/me/summary')
    const {status:pt, ...paths} = await b.ok('/api/nasj/paths')
    assert.deepEqual(combined.data, data)
    assert.deepEqual(combined.paths, paths)
    const brief = await b.ok(V+'?view=dashboard'), full = await b.ok(V)
    assert.deepEqual(brief.attended, full.attended)
    assert.equal(brief.unread,full.unread)
    assert.equal(brief.interests.chosen,full.interests.chosen)
    assert.deepEqual(brief.items, full.items.map(({id,c,title,day,start,state,typeName,closed,match,canEdit,mine,pending})=>({
      id,c,title,day,start,state,typeName,closed,match,canEdit,mine:mine ? {state:mine.state} : null,
      ...(pending!==undefined && {pending})
    })))
  }
})
test('القبول اليدوي: لا تجاوز للسعة، ولا مراجعة لطلب النفس، ولا من نادٍ آخر', async () => {
  const id = (await chief.ok(V, make({ approval: 'manual', capacity: 2 }))).id
  const regs = []
  for (const s of [s1, s2, s3, chief]) regs.push((await s.ok(V, { action: 'register', id })).id)
  await s1.no(403, V, { action: 'accept', id, registrations: [regs[0]] })
  await outsider.no(403, V, { action: 'accept', id, registrations: [regs[0]] })
  await chief.no(403, V, { action: 'accept', id, registrations: [regs[3]] })
  await chief.no(409, V, { action: 'accept', id, registrations: regs.slice(0, 3) })
  assert.deepEqual(await states(id), ['pending', 'pending', 'pending', 'pending'])
  const race = await Promise.all([chief.req(V, { action: 'accept', id, registrations: [regs[0], regs[1]] }), chief.req(V, { action: 'accept', id, registrations: [regs[1], regs[2]] })])
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409])
  assert.equal((await states(id)).filter(x => x === 'accepted').length, 2)
  const no = (await chief.ok(V + '/' + id)).registrants.find(r => r.state === 'pending' && r.id !== regs[3]).id
  await chief.ok(V, { action: 'reject', id, registrations: [no] })
  await chief.no(409, V, { action: 'accept', id, registrations: [no] })
})
test('الأعضاء فقط، والحضور يوم النشاط، والتذكرة لصاحبها', async () => {
  const closed = (await chief.ok(V, make({ audience: 'members' }))).id
  await s1.no(403, V + '/' + closed)
  await s1.no(403, V, { action: 'register', id: closed })
  assert.ok(!(await s1.ok(V)).items.some(a => a.id === closed))
  await chief.ok(A, { action: 'member', club: org, email: 's1@gmail.com' })
  await s1.ok(V, { action: 'register', id: closed })
  const today_ = (await chief.ok(V, make({ day: day(0), qr: true }))).id, later = (await chief.ok(V, make({ day: day(5) }))).id
  const reg = (await s2.ok(V, { action: 'register', id: today_ })).id, far = (await s2.ok(V, { action: 'register', id: later })).id
  await chief.no(409, V, { action: 'checkin', id: later, registration: far })
  await s2.no(403, V, { action: 'checkin', id: today_, registration: reg })
  assert.equal((await chief.ok(V, { action: 'checkin', id: today_, registration: reg })).repeated, false)
  assert.equal((await chief.ok(V, { action: 'checkin', id: today_, registration: reg })).repeated, true)
  assert.ok((await s2.req('/api/nasj/ticket/' + reg)).text.startsWith('<svg'))
  await s3.no(404, '/api/nasj/ticket/' + reg)
  await s2.no(409, V, { action: 'withdraw', id: today_ })
})
test('الإشعارات: اهتمام وتذكير دون تكرار', async () => {
  await outsider.ok(V, { action: 'interests', types: ['hackathon'], topics: [] })
  const id = (await chief.ok(V, make({ type: 'hackathon', title: 'هاكاثون' }))).id
  const count = async () => (await outsider.ok(N)).items.filter(n => n.link.endsWith(id)).length
  assert.equal(await count(), 1)
  const worker = await mf.getWorker()
  await worker.scheduled(); await worker.scheduled()
  assert.equal(await count(), 2)
  assert.ok((await outsider.ok(N)).items.some(n => n.title.startsWith('قريبًا وضمن اهتمامك') && n.body.startsWith('هاكاثون')))
  await outsider.ok(N, {})
  assert.ok((await outsider.ok(N)).items.every(n => n.read))
})
test('المهام: التسليم والاعتماد وحماية رقم النسخة', async () => {
  await chief.ok(A, { action: 'member', club: org, email: 's2@gmail.com' })
  const s1id = s1.id, s2id = s2.id
  const task = { action: 'new', club: org, kind: 'task', title: 'تصميم', target: s1id, due: day(3), skill: 'تصميم', points: 5 }
  await s2.no(403, R, task)
  await outsider.no(404, R, task)
  await chief.no(422, R, { ...task, target: s3.id })
  await chief.no(501, R, { ...task, kind: 'document' })
  const id = (await chief.ok(R, task)).id
  assert.equal((await s2.ok(R + '?club=' + org)).records.length, 0)
  assert.equal((await s1.ok(R)).records[0].id, id)
  await outsider.no(404, R, { action: 'approve', club: org2, id, rev: 1 })
  await s2.no(404, R, { action: 'submit', club: org, id, rev: 1, evidence: 'x' })
  await chief.no(403, R, { action: 'submit', club: org, id, rev: 1, evidence: 'x' })
  await s1.ok(R, { action: 'submit', club: org, id, rev: 1, evidence: 'رابط' })
  await s1.no(409, R, { action: 'submit', club: org, id, rev: 1, evidence: 'رابط' })
  await s1.no(403, R, { action: 'approve', club: org, id, rev: 2 })
  await chief.ok(R, { action: 'reject', club: org, id, rev: 2, reason: 'ينقصه' })
  await s1.ok(R, { action: 'submit', club: org, id, rev: 3, evidence: 'معدّل' })
  const race = await Promise.all([1, 2].map(() => chief.req(R, { action: 'approve', club: org, id, rev: 4, quality: 4 })))
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409])
  const row = (await s1.ok(R + '?club=' + org)).records[0]
  assert.equal(row.body.earned, 5 + 4 + 3)
  assert.equal((await db.prepare("SELECT count(*) n FROM history WHERE record=? AND action='approve'").bind(id).first()).n, 1)
  await s1.no(403, R, { action: 'delete', club: org, id, rev: 5 })
  await chief.ok(R, { action: 'delete', club: org, id, rev: 5 })
  assert.equal((await s1.ok(R + '?club=' + org)).records.length, 0)
  await chief.ok(R, { action: 'restore', club: org, id, rev: 6 })
})
test('طلب العضوية: يراه صاحبه والمسؤول فقط', async () => {
  const id = (await s3.ok(R, { action: 'new', club: org, kind: 'application', title: 'أرغب بالانضمام' })).id
  await s3.no(409, R, { action: 'new', club: org, kind: 'application', title: 'مرة ثانية' })
  assert.equal((await s3.ok(R + '?club=' + org)).records.length, 1)
  assert.equal((await s2.ok(R + '?club=' + org)).records.length, 0)
  await s3.no(403, R, { action: 'approve', club: org, id, rev: 1 })
  await chief.ok(R, { action: 'wait', club: org, id, rev: 1 })
  await chief.ok(R, { action: 'approve', club: org, id, rev: 2 })
  assert.ok((await s3.ok(A + '?club=' + org)).members.some(m => m.user === s3.id))
})
test('حد 50 استعلامًا للطلب مع 500 مسجل وعشرات الأنشطة', async () => {
  const id = (await chief.ok(V, make({ approval: 'manual', capacity: 0 }))).id
  const ids = []
  for (let i = 0; i < 500; i += 25) {
    const batch = []
    for (let j = i; j < i + 25; j++) {
      ids.push('r' + j)
      batch.push(db.prepare("INSERT INTO users(id,email,name,student) VALUES(?,?,?,'')").bind('u' + j, `u${j}@gmail.com`, 'طالب ' + j))
      batch.push(db.prepare("INSERT INTO registrations(id,activity,user,state,answer,code,created) VALUES(?,?,?,'pending','',?,0)").bind('r' + j, id, 'u' + j, 'c' + j))
    }
    await db.batch(batch)
  }
  assert.equal((await chief.ok(V, { action: 'accept', id, registrations: ids })).done, 500)
  assert.equal((await db.prepare("SELECT count(*) n FROM notifications WHERE key LIKE 'in:r%'").first()).n >= 500, true)
  for (let i = 0; i < 40; i++) await chief.ok(V, make({ title: 'نشاط ' + i }))
  await founder.ok(V)
  await (await mf.getWorker()).scheduled()
  assert.ok(worst.n > 0 && worst.n <= 50, 'أعلى طلب: ' + worst.n + ' ' + worst.path)
})


// ───── مسارات الواجهة الحالية ─────
const D = '/api/nasj/do', P_ = '/api/nasj/paths', CERT = '/api/nasj/certificates'
let ui = {}
const no = (r, status) => { assert.equal(r.status, status, JSON.stringify(r)); checks++ }
test('الواجهة: الجلسة والأدوار، ولوحة المؤسسة للمنشئ فقط', async () => {
  await student.ok(G, { credential: await token('student@gmail.com', NAME) })  // اختبار سابق أوقف حسابه فخرج
  const s = await student.ok('/api/nasj/session')
  assert.deepEqual([s.demo, s.work, typeof s.companies], [[], false, 'boolean'])
  ui.owner = await signup('owner.ui@gmail.com'); ui.member = await signup('member.ui@gmail.com'); ui.outsider = await signup('outsider.ui@gmail.com')
  ui.club = (await founder.ok(D, { action: 'club', title: 'نادي الواجهة', university: 'تبوك', term: 'الأول' })).id
  ui.other = (await founder.ok(D, { action: 'club', title: 'نادي آخر' })).id
  await student.no(404, D, { action: 'club', title: 'تلاعب' })
  const boss = await founder.ok(A)
  assert.ok(boss.platform.accounts.length > 3); assert.equal(boss.admin, true)
  const mine = await student.ok(A)
  assert.equal(mine.platform, null); assert.equal(mine.admin, false)
  assert.ok(mine.clubs.some(c => c.id === ui.club) && !('members' in mine.clubs[0]))
  await student.no(404, '/api/nasj/platform', { action: 'hold', id: ui.owner.id, reason: 'x' })
})
test('طلب القيادة من الواجهة واعتماده، ولا يعتمد أحد طلبه', async () => {
  const ask = { action: 'apply', club: ui.club, kind: 'owner', reference: 'قرار ١' }
  const { id } = await ui.owner.ok(A, ask)
  await ui.owner.no(409, A, ask)
  await ui.owner.no(403, A, { action: 'approve', id, checked: true, confirm: 'نادي الواجهة' })
  await ui.outsider.no(403, A, { action: 'approve', id, checked: true, confirm: 'نادي الواجهة' })
  await founder.no(422, A, { action: 'approve', id })
  await founder.no(422, A, { action: 'approve', id, checked: true, confirm: 'اسم خاطئ' })
  await founder.ok(A, { action: 'approve', id, checked: true, confirm: 'نادي الواجهة' })
  await founder.no(409, A, { action: 'approve', id, checked: true, confirm: 'نادي الواجهة' })
  const s = await ui.owner.ok('/api/nasj/me/summary')
  assert.equal(s.clubs[0].roles[0].title, 'قيادة النادي'); assert.equal(s.clubs[0].c, ui.club)
  assert.equal((await ui.owner.ok(A)).clubs.find(c => c.id === ui.club).name, 'نادي الواجهة')
})
test('بيانات النادي: كل شخص يرى ما يخصه فقط', async () => {
  ui.unit = (await ui.owner.ok(D, { action: 'unit', club: ui.club, kind: 'لجنة', title: 'الإعلام' })).id
  await ui.owner.ok(D, { action: 'member', club: ui.club, scope: ui.unit, email: 'member.ui@gmail.com', position: 'عضو' })
  ui.task = (await ui.owner.ok(D, { action: 'new', club: ui.club, scope: ui.unit, kind: 'task', title: 'تصميم ملصق', target: ui.member.id, due: day(3), skill: 'تصميم', points: 5 })).id
  const boss = await ui.owner.ok('/api/nasj/state?club=' + ui.club)
  assert.ok(boss.records.some(r => r.id === ui.task) && boss.members.some(m => m.email === 'member.ui@gmail.com') && boss.audit.length)
  assert.ok(boss.scope[ui.club].includes('approve'))
  const mem = await ui.member.ok('/api/nasj/state?club=' + ui.club)
  assert.equal(mem.records.length, 1); assert.equal(mem.audit.length, 0); assert.deepEqual(mem.scope[ui.club], [])
  assert.ok(mem.members.every(m => m.user === ui.member.id))
  const out = await ui.outsider.ok('/api/nasj/state?club=' + ui.club)
  assert.deepEqual([out.records.length, out.members.length, out.grants.length, out.audit.length], [0, 0, 0, 0])
  await ui.outsider.no(404, D, { action: 'unit', club: ui.club, kind: 'لجنة', title: 'دخيلة' })
  await ui.member.no(403, D, { action: 'unit', club: ui.club, scope: ui.unit, kind: 'لجنة', title: 'دخيلة' })
  await ui.member.no(403, D, { action: 'settings', club: ui.club, title: 'x', open: true })
  await ui.owner.no(501, D, { action: 'issue', club: ui.club })
  const own = await ui.owner.ok('/api/nasj/core?club=' + ui.club)
  assert.equal(own.manager, true); assert.equal(own.unmigrated, undefined)
  const s = await ui.member.ok('/api/nasj/me/summary')
  assert.equal(s.tasks[0].title, 'تصميم ملصق'); assert.equal(s.clubs[0].leading, false)
})
test('التفويض من الواجهة وإلغاؤه', async () => {
  const g = (await ui.owner.ok(D, { action: 'grant', club: ui.club, scope: ui.unit, target: ui.member.id, title: 'رئيس الإعلام', rights: ['view', 'issue', 'reports'], expires: 0, category: 'leader' })).id
  assert.equal((await ui.member.ok('/api/nasj/me/summary')).clubs[0].leading, true)
  await ui.member.no(403, D, { action: 'grant', club: ui.club, scope: ui.unit, target: ui.owner.id, title: 'x', rights: ['view'], expires: 0 })
  ui.grant = g
})
test('فرص القيادة والدعوة المباشرة', async () => {
  const open = (await ui.owner.ok(P_, { action: 'open', club: ui.club, kind: 'deputy', scope: ui.club, title: 'نائب', details: 'متابعة', deadline: day(5), seats: 1 })).id
  await ui.outsider.no(403, P_, { action: 'open', club: ui.club, kind: 'deputy', scope: ui.club, title: 'x', details: 'x', deadline: day(5) })
  assert.equal((await ui.outsider.ok(P_)).openings.length, 1)
  const req = (await ui.outsider.ok(P_, { action: 'apply', id: open })).id
  await ui.owner.ok(A, { action: 'approve', id: req, checked: true, title: 'نائب النادي', rights: ['view'] })
  assert.equal((await ui.member.ok(P_)).openings.length, 0, 'المقعد امتلأ')
  assert.deepEqual(await ui.owner.ok(P_, { action: 'invite', club: ui.club, kind: 'leader', scope: ui.unit, email: 'nobody@gmail.com', title: 'x', rights: ['view'] }), { status: 200, sent: true })
  await ui.owner.ok(P_, { action: 'invite', club: ui.club, kind: 'leader', scope: ui.unit, email: 'student@gmail.com', title: 'مسؤول التصوير', rights: ['view'] })
  const inv = (await student.ok(P_)).invitations[0]
  await ui.outsider.no(403, P_, { action: 'accept', id: inv.id })
  await student.ok(P_, { action: 'accept', id: inv.id })
  await student.no(409, P_, { action: 'accept', id: inv.id })
  assert.ok((await student.ok('/api/nasj/me/summary')).clubs.some(c => c.c === ui.club && c.leading))
})

// ───── الملفات ─────
const PDF = Buffer.from('%PDF-1.4 نسج'), PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1, 2, 3])
test('الملفات: النوع من المحتوى، والصلاحية، ومنع التكرار', async () => {
  const f = { club: ui.club, scope: ui.unit, purpose: 'template' }
  ui.stranger = await signup('stranger.ui@gmail.com')
  no(await ui.stranger.upload(f, 'a.pdf', PDF), 404)
  no(await ui.owner.upload(f, 'a.pdf', Buffer.from('<html><script>x</script>')), 422)
  no(await ui.owner.upload(f, 'a.pdf', Buffer.from('MZ\x90\0')), 422)
  no(await ui.owner.upload({ ...f, purpose: 'attachment' }, 'a.docx', Buffer.from('PK\x03\x04 word/document.xml word/vbaProject.bin')), 422)
  no(await ui.owner.upload(f, 'big.pdf', Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)])), 413)
  const a = await ui.owner.upload(f, '../../قالب <x>.pdf', PDF)
  assert.equal(a.status, 200, JSON.stringify(a)); ui.file = a.id
  assert.equal((await ui.owner.upload(f, 'again.pdf', PDF)).duplicate, true)
  const got = await ui.owner.get('/api/nasj/files/' + a.id)
  assert.equal(got.status, 200); assert.equal(got.headers.get('content-type'), 'application/pdf')
  assert.match(got.headers.get('content-disposition'), /^attachment/); assert.doesNotMatch(got.headers.get('content-disposition'), /%2F|<|%3C/i)
  assert.equal(Buffer.from(await got.arrayBuffer()).toString(), PDF.toString())
  no({ status: (await ui.stranger.get('/api/nasj/files/' + a.id)).status }, 404)
  no({ status: (await new Browser().get('/api/nasj/files/' + a.id)).status }, 401)
})
test('الملفات: حد المساحة، والحذف ثم الاسترجاع', async () => {
  await db.prepare("INSERT INTO stored_files VALUES('fill',?,?,?,'report','x','application/pdf',?,'h',0,0)").bind(ui.club, ui.club, ui.owner.id, 50 * 1024 * 1024).run()
  no(await ui.owner.upload({ club: ui.club, purpose: 'photo' }, 'p.png', PNG), 413)
  await db.prepare("DELETE FROM stored_files WHERE id='fill'").run()
  assert.equal((await ui.owner.upload({ club: ui.club, purpose: 'photo' }, 'p.png', PNG)).status, 200)
  await ui.stranger.no(404, '/api/nasj/files', { action: 'delete', id: ui.file })
  await ui.owner.ok('/api/nasj/files', { action: 'delete', id: ui.file })
  no({ status: (await ui.owner.get('/api/nasj/files/' + ui.file)).status }, 404)
  assert.equal((await ui.owner.ok('/api/nasj/files?club=' + ui.club)).trash.length, 1)
  await ui.owner.ok('/api/nasj/files', { action: 'restore', id: ui.file })
  assert.equal((await ui.owner.get('/api/nasj/files/' + ui.file)).status, 200)
})

test('مرفقات المهام: ملف صاحبه فقط، ومن يقرأ المهمة ينزّله', async () => {
  const mine = await ui.member.upload({ club: ui.club, scope: ui.unit, purpose: 'attachment' }, 'work.png', PNG)
  assert.equal(mine.status, 200, JSON.stringify(mine))
  const rec = async () => (await ui.owner.ok('/api/nasj/state?club=' + ui.club)).records.find(r => r.id === ui.task)
  let r = await rec()
  await ui.member.no(422, D, { action: 'submit', club: ui.club, id: ui.task, rev: r.rev, evidence: 'تم', file: ui.file })
  await ui.member.ok(D, { action: 'submit', club: ui.club, id: ui.task, rev: r.rev, evidence: 'تم', file: mine.id })
  const link = `/api/nasj/file/${ui.task}?club=${ui.club}`
  assert.equal((await ui.owner.get(link)).status, 200); assert.equal((await ui.member.get(link)).status, 200)
  no({ status: (await ui.stranger.get(link)).status }, 404)
  assert.equal((await ui.stranger.ok('/api/nasj/support')).mine.length, 0); await ui.stranger.no(501, '/api/nasj/inbox')
})

// ───── الشهادات ─────
test('الشهادات: الإصدار من صاحب الصلاحية فقط، دون تكرار', async () => {
  const image = await ui.owner.upload({ club: ui.club, scope: ui.unit, purpose: 'template' }, 'c.png', PNG)
  assert.equal(image.status, 200, JSON.stringify(image))
  const d = { action: 'issue', club: ui.club, scope: ui.unit, title: 'شهادة مشاركة', request: 'req-1', template: image.id,
    people: [{ name: 'نورة سعد العتيبي', email: 'outsider.ui@gmail.com' }, 'خالد علي <b>'] }
  await ui.outsider.no(403, CERT, d)
  await ui.member.no(403, CERT, { ...d, scope: ui.club })
  await ui.member.no(422, CERT, d)
  d.people[1] = 'خالد علي محمد'
  const first = await ui.member.ok(CERT, d), again = await ui.member.ok(CERT, d)
  assert.equal(first.id, again.id); assert.equal(again.repeated, true)
  const b = await ui.owner.ok(CERT + '/' + first.id)
  assert.equal(b.items.length, 2); assert.ok(b.verifyBase.endsWith('/verify/')); assert.equal(new Set(b.items.map(i => i.token)).size, 2)
  await ui.outsider.no(404, CERT + '/' + first.id)
  ui.batch = first.id; ui.token = b.items[0].token
  const own = await ui.outsider.ok('/api/nasj/my-certificate/' + ui.token)
  assert.equal(own.items[0].name, 'نورة سعد العتيبي')
  assert.equal((await ui.outsider.get(own.template)).status, 200)
  await student.no(404, '/api/nasj/my-certificate/' + ui.token)
  assert.equal((await ui.outsider.ok('/api/nasj/me/summary')).certificates.length, 1)
})
test('الشهادات: صفحة التحقق، الإلغاء وإعادة الإصدار', async () => {
  const page = async t => (await new Browser().get('/verify/' + t))
  let r = await page(ui.token); assert.equal(r.status, 200); assert.match(await r.text(), /شهادة سارية/)
  assert.equal((await page('0'.repeat(32))).status, 404)
  await ui.outsider.no(404, CERT, { action: 'revoke', token: ui.token, reason: 'x' })
  const { token } = await ui.owner.ok(CERT, { action: 'reissue', token: ui.token, name: 'نورة سعد الحربي', reason: 'تصحيح الاسم' })
  await ui.owner.no(409, CERT, { action: 'reissue', token: ui.token, name: 'نورة سعد الحربي', reason: 'مكرر' })
  assert.match(await (await page(ui.token)).text(), /شهادة ملغاة/)
  assert.match(await (await page(token)).text(), /نورة سعد الحربي/)
  await ui.owner.ok(CERT, { action: 'revoke', token, reason: 'خطأ' })
  assert.match(await (await page(token)).text(), /شهادة ملغاة/)
  const five = await ui.owner.ok(CERT, { action: 'issue', club: ui.club, title: 'دفعة كبيرة', request: 'req-500', people: Array.from({ length: 500 }, (_, i) => 'طالب رقم ' + i) })
  assert.equal(five.count, 500)
})
test('الخروج من الواجهة، والدخول بكلمة المرور متوقف', async () => {
  const b = new Browser()
  await b.no(410, '/api/login', { email: 'a@gmail.com', password: 'x' })
  await b.no(410, '/api/signup', { email: 'a@gmail.com' })
  const s = await signup('leaving.ui@gmail.com')
  const cookie = s.cookie
  await s.ok('/api/nasj/login', { logout: true })
  s.cookie = cookie
  await s.no(401, '/api/nasj/me/summary')
  no({ status: (await mf.dispatchFetch(ORIGIN + '/api/nasj/devices', { method: 'HEAD' })).status }, 401)
})
test('حالة النظام للمؤسسة: أرقام فعلية، وإيقاف العمليات الثقيلة', async () => {
  const S = '/api/nasj/system'
  await student.no(404, S)
  await student.no(404, S, { action: 'heavy', off: true })
  const r = await founder.ok(S)
  const users = (await db.prepare('SELECT count(*) n FROM users').first()).n
  assert.equal(r.totals[0][1], users)
  const g = Object.fromEntries(r.gauges.map(x => [x.key, x]))
  assert.ok(g.kvWrites.used > 0 && g.dbBytes.used > 0 && g.kvBytes.used > 0, JSON.stringify(r.gauges))
  assert.equal(g.kvWrites.level, 0)
  await founder.ok(S, { action: 'heavy', off: true })
  assert.equal((await ui.owner.upload({ club: ui.club, purpose: 'attachment' }, 'a.pdf', new TextEncoder().encode('%PDF-1.4 x'))).status, 503)
  await ui.owner.no(503, '/api/nasj/certificates', { action: 'issue', club: ui.club, title: 'x', request: 'req-off', people: ['اسم'] })
  await founder.ok(S, { action: 'heavy', off: false })
  await db.prepare("INSERT OR REPLACE INTO usage_daily VALUES(?,'kvWrites',760)").bind(new Date().toISOString().slice(0, 10)).run()
  assert.equal((await founder.ok(S)).gauges[0].level, 75)
  await (await mf.getWorker()).scheduled({ cron: '' })
  await (await mf.getWorker()).scheduled({ cron: '' })
  const notes = await db.prepare("SELECT count(*) n FROM notifications WHERE key LIKE 'quota:kvWrites:75:%' AND user=?").bind(founder.id).first()
  assert.equal(notes.n, 1)
})
test('اللوحة لا تقرأ عضوية الأندية كلها، وعدد الأعضاء للمؤسسة صحيح', async () => {
  const mine = (await founder.ok(A)).clubs
  for (const c of mine) {
    const real = (await db.prepare("SELECT count(*) n FROM (SELECT user FROM members WHERE c=? AND state='active' UNION SELECT owner FROM clubs WHERE id=?)").bind(c.id, c.id).first()).n
    assert.equal(c.members, real, c.name)
  }
})
// ───── الإصدار والمطابقة ومركز البيانات ─────
const DATA = '/api/nasj/data', MINE = '/api/nasj/my/certificates'
let ix = {}
const verifyText = async t => (await new Browser().get('/verify/' + t)).text()
const count = async (q, ...p) => (await db.prepare(q).bind(...p).first()).n
test('الإصدار: المطابقة بالبريد، وتنبيه المكرر والمتشابه وغير المسجل', async () => {
  await db.prepare('DELETE FROM attempts').run()
  ix.owner = await signup('lead.ix@gmail.com', {}, 'سلمى فهد الشمري'); ix.amal = await signup('amal.ix@gmail.com', {}, 'أمل سعيد الزهراني')
  ix.maker = await signup('maker.ix@gmail.com', {}, 'رنا علي العنزي'); ix.other = await signup('other.ix@gmail.com', {}, 'ريم خالد البلوي')
  ix.club = (await founder.ok(A, { action: 'club', name: 'نادي الإصدار', owner: 'lead.ix@gmail.com' })).id
  await ix.owner.ok(A, { action: 'member', club: ix.club, email: 'amal.ix@gmail.com' })
  await ix.owner.ok(A, { action: 'member', club: ix.club, email: 'maker.ix@gmail.com' })
  const d = { action: 'draft', club: ix.club, title: 'شهادة حضور', program: 'ورشة التصوير', date: '2026-12-01', skills: ['تصوير'], request: 'ix-1' }
  await ix.other.no(403, CERT, d)
  await ix.amal.no(403, CERT, d)
  ix.batch = (await ix.owner.ok(CERT, d)).id
  assert.equal((await ix.owner.ok(CERT, d)).id, ix.batch, 'المسودة لا تتكرر')
  const rows = [['أمل سعيد الزهراني', 'amal.ix@gmail.com'], ['امل سعيد الزهرانى', ''], ['منى ناصر القحطاني', 'mona.ix@gmail.com'],
    ['منى ناصر القحطاني', 'mona.ix@gmail.com'], ['هدى سالم العمري', 'huda@stu.edu.sa'], ['ضيفة بلا بريد', ''], ['اسم مختلف تمامًا', 'other.ix@gmail.com']]
    .map(([name, email], position) => ({ position, name, email }))
  await ix.other.no(404, CERT, { action: 'add', id: ix.batch, rows })
  await ix.owner.ok(CERT, { action: 'add', id: ix.batch, rows: rows.slice(0, 3) })
  await ix.owner.ok(CERT, { action: 'add', id: ix.batch, rows: rows.slice(0, 3) })  // استكمال بعد انقطاع
  await ix.owner.ok(CERT, { action: 'add', id: ix.batch, rows: rows.slice(3) })
  const k = (await ix.owner.ok(CERT + '/' + ix.batch + '/check')).rows
  assert.equal(k.length, 7)
  assert.deepEqual(k.map(r => r.state), ['account', 'noemail', 'pending', 'pending', 'pending', 'noemail', 'account'])
  assert.ok(k[1].flags.includes('samename') && k[1].hint.includes('•••') && !k[1].account, 'الاسم المشابه تنبيه فقط، دون ربط')
  assert.ok(k[3].flags.includes('repeated') && k[4].flags.includes('domain') && k[6].flags.includes('differs'))
  await ix.other.no(404, CERT + '/' + ix.batch + '/check')
  assert.equal(await count('SELECT count(*) n FROM certificates WHERE batch=?', ix.batch), 0, 'لا شيء قبل الاعتماد')
  assert.equal((await ix.amal.ok('/api/nasj/me/summary')).certificates.length, 0)
})
test('الإصدار: الاعتماد مرة واحدة، مع إشعار، ومنع تكرار البرنامج', async () => {
  await ix.amal.no(404, CERT, { action: 'approve', id: ix.batch })
  const [a, b] = await Promise.all([ix.owner.ok(CERT, { action: 'approve', id: ix.batch, skip: [5] }), ix.owner.ok(CERT, { action: 'approve', id: ix.batch, skip: [5] })])
  assert.equal(a.count, 5, 'سبعة: يُستبعد المختار والمكرر'); assert.equal(b.count, 5)
  await ix.owner.no(409, CERT, { action: 'add', id: ix.batch, rows: [{ position: 0, name: 'تلاعب بعد الاعتماد' }] })
  const notes = (await ix.amal.ok('/api/nasj/notifications')).items.filter(n => n.title.startsWith('صدرت لك شهادة'))
  assert.equal(notes.length, 1); assert.match(notes[0].link, /core\/mine\/[0-9a-f]{32}$/)
  const again = (await ix.owner.ok(CERT, { action: 'draft', club: ix.club, title: 'شهادة أخرى', program: 'ورشة التصوير', request: 'ix-2' })).id
  await ix.owner.ok(CERT, { action: 'add', id: again, rows: [{ position: 0, name: 'أمل سعيد الزهراني', email: 'amal.ix@gmail.com' }, { position: 1, name: 'نجلاء علي الحربي', email: 'najla@gmail.com' }] })
  assert.ok((await ix.owner.ok(CERT + '/' + again + '/check')).rows[0].flags.includes('issued'))
  assert.equal((await ix.owner.ok(CERT, { action: 'approve', id: again })).count, 1, 'المكررة لا تصدر دون قصد')
  const third = (await ix.owner.ok(CERT, { action: 'draft', club: ix.club, title: 'نسخة ثانية', program: 'ورشة التصوير', request: 'ix-3' })).id
  await ix.owner.ok(CERT, { action: 'add', id: third, rows: [{ position: 0, name: 'أمل سعيد الزهراني', email: 'amal.ix@gmail.com' }] })
  assert.equal((await ix.owner.ok(CERT, { action: 'approve', id: third, again: [0] })).count, 1, 'وتصدر بقرار صريح')
  const state = await ix.owner.ok(CERT + '?club=' + ix.club)
  const first = state.batches.find(x => x.id === ix.batch)
  assert.deepEqual([first.valid, first.claimed, first.pending], [5, 2, 2])
  assert.ok(state.log.some(l => l.action === 'certificate.issue'))
})
test('غير المسجلين: المطالبة بعد تأكيد البريد، لا بالاسم', async () => {
  const namesake = await signup('mona.other@gmail.com', {}, 'منى ناصر القحطاني')
  assert.equal((await namesake.ok(MINE)).items.length, 0)
  const pending = await db.prepare("SELECT token FROM certificates WHERE email='mona.ix@gmail.com' AND batch=?").bind(ix.batch).first()
  assert.match(await verifyText(pending.token), /شهادة سارية/)
  ix.mona = await signup('mona.ix@gmail.com', {}, 'منى ناصر القحطاني')
  const mine = (await ix.mona.ok(MINE)).items
  assert.equal(mine.length, 1); assert.equal(mine[0].club, 'نادي الإصدار'); assert.equal(mine[0].program, 'ورشة التصوير'); assert.equal(mine[0].date, '2026-12-01'); assert.deepEqual(mine[0].skills, ['تصوير'])
  assert.ok((await ix.mona.ok('/api/nasj/notifications')).items.some(n => n.title.startsWith('صدرت لك شهادة')))
})
test('تصحيح الأخطاء: البريد يتغير قبل الاستلام فقط', async () => {
  const items = (await ix.owner.ok(CERT + '/' + ix.batch)).items
  const huda = items.find(i => i.email === 'huda@stu.edu.sa'), amal = items.find(i => i.email === 'amal.ix@gmail.com')
  await ix.owner.no(409, CERT, { action: 'reissue', token: amal.token, name: amal.name, email: 'other.ix@gmail.com', reason: 'نقل' })
  await ix.owner.ok(CERT, { action: 'reissue', token: huda.token, name: huda.name, email: 'other.ix@gmail.com', reason: 'تصحيح البريد' })
  assert.equal((await ix.other.ok(MINE)).items.length, 2)
  assert.match(await verifyText(huda.token), /ملغاة/)
})
test('حساب الطالب: الملف المهني يعرض ما اختاره فقط دون بريد', async () => {
  const [cert] = (await ix.mona.ok(MINE)).items
  await ix.amal.no(404, MINE, { action: 'show', id: cert.id, shown: true })
  const { profile } = await ix.mona.ok(MINE, { action: 'profile', on: true })
  const path = new URL(profile).pathname, read = async () => { const r = await new Browser().get(path); return { status: r.status, text: await r.text() } }
  assert.match((await read()).text, /لا توجد شهادات معروضة/)
  await ix.mona.ok(MINE, { action: 'show', id: cert.id, shown: true })
  const page = await read()
  assert.match(page.text, /شهادة حضور/); assert.match(page.text, /تصوير/); assert.doesNotMatch(page.text, /@/)
  await ix.mona.ok(MINE, { action: 'profile', on: false })
  assert.equal((await read()).status, 404)
})
test('القالب المعتمد يبقى حتى لو حذفه النادي', async () => {
  const image = await ix.owner.upload({ club: ix.club, purpose: 'template' }, 't.png', PNG)
  const made = await ix.owner.ok(CERT, { action: 'issue', club: ix.club, title: 'بقالب', request: 'ix-4', template: image.id, people: [{ name: 'أمل سعيد الزهراني', email: 'amal.ix@gmail.com' }] })
  const token = (await ix.owner.ok(CERT + '/' + made.id)).items[0].token
  await ix.owner.ok('/api/nasj/files', { action: 'delete', id: image.id })
  await (await mf.getWorker()).scheduled({ cron: '' })
  const own = await ix.amal.ok('/api/nasj/my-certificate/' + token)
  assert.equal((await ix.amal.get(own.template)).status, 200)
  assert.equal((await ix.owner.get(`/api/nasj/certificates/${made.id}/template`)).status, 200)
  await ix.mona.no(404, '/api/nasj/my-certificate/' + token)
})
test('اعتماد بشخصين حين يشترطه النادي', async () => {
  const unit = (await ix.owner.ok(A, { action: 'unit', club: ix.club, kind: 'committee', name: 'التوثيق' })).id
  const prep = (await ix.owner.ok(A, { action: 'role', club: ix.club, name: 'معدّ', rights: ['issue'] })).id
  const sign = (await ix.owner.ok(A, { action: 'role', club: ix.club, name: 'معتمد', rights: ['issue', 'approve'] })).id
  ix.unit = unit
  await ix.owner.ok(A, { action: 'grant', club: ix.club, scope: ix.club, role: prep, user: ix.maker.id })
  await ix.owner.ok(A, { action: 'grant', club: ix.club, scope: ix.club, role: sign, user: ix.amal.id })
  await ix.maker.no(403, CERT, { action: 'review', club: ix.club, on: true })
  await ix.owner.ok(CERT, { action: 'review', club: ix.club, on: true })
  const d = (await ix.maker.ok(CERT, { action: 'draft', club: ix.club, title: 'تحتاج اعتمادًا', request: 'ix-5' })).id
  await ix.maker.ok(CERT, { action: 'add', id: d, rows: [{ position: 0, name: 'ضيف جديد الأول' }] })
  await ix.maker.no(403, CERT, { action: 'approve', id: d })
  assert.equal((await ix.amal.ok(CERT, { action: 'approve', id: d })).count, 1)
  await ix.owner.ok(CERT, { action: 'review', club: ix.club, on: false })
})
test('المصدر من الحضور: الهوية من الحساب نفسه', async () => {
  const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)
  const act = (await ix.owner.ok('/api/nasj/activities', { action: 'create', club: ix.club, type: 'workshop', title: 'ورشة اليوم', day, audience: 'public', topics: [] })).id
  const reg = await ix.other.ok('/api/nasj/activities', { action: 'register', id: act })
  await ix.mona.ok('/api/nasj/activities', { action: 'register', id: act })
  await ix.owner.ok('/api/nasj/activities', { action: 'checkin', id: act, registration: reg.id })
  const d = (await ix.owner.ok(CERT, { action: 'draft', club: ix.club, title: 'حضور', activity: act, request: 'ix-6' })).id
  assert.equal((await ix.owner.ok(CERT, { action: 'fill', id: d, source: 'attendance' })).added, 1, 'الحاضرون فقط')
  assert.equal((await ix.owner.ok(CERT, { action: 'fill', id: d, source: 'attendance' })).added, 0)
  assert.equal((await ix.owner.ok(CERT + '/' + d + '/check')).rows[0].state, 'account')
  await ix.owner.ok(CERT, { action: 'discard', id: d })
  await ix.owner.no(404, CERT + '/' + d)
  ix.act = act
})
test('التصدير: المصرح به فقط، ومسجَّل', async () => {
  await ix.mona.no(404, DATA + '?club=' + ix.club)
  await ix.amal.no(403, DATA + '?club=' + ix.club + '&set=members')  // تصدر وتعتمد ولا تصدّر
  const meta = await ix.owner.ok(DATA + '?club=' + ix.club)
  assert.ok(meta.sets.length === 7 && meta.archive)
  const all_ = await ix.owner.ok(DATA + `?club=${ix.club}&set=members`)
  assert.equal(all_.rows.length, 2)
  const reader = (await ix.owner.ok(A, { action: 'role', club: ix.club, name: 'مصدّر اللجنة', rights: ['export', 'members'] })).id
  await ix.owner.ok(A, { action: 'member', club: ix.club, unit: ix.unit, email: 'maker.ix@gmail.com' })
  await ix.owner.ok(A, { action: 'grant', club: ix.club, scope: ix.unit, role: reader, user: ix.maker.id })
  const some = await ix.maker.ok(DATA + `?club=${ix.club}&set=members`)
  assert.deepEqual(some.rows.map(r => r.email), ['maker.ix@gmail.com'], 'لجنته فقط')
  await ix.maker.no(403, DATA + `?club=${ix.club}&set=audit`)
  await ix.maker.no(403, DATA + `?club=${ix.club}&set=archive`)
  const certs = await ix.owner.ok(DATA + `?club=${ix.club}&set=certificates&member=${ix.amal.id}`)
  assert.ok(certs.rows.length >= 3 && certs.rows.every(r => r.email === 'amal.ix@gmail.com'))
  assert.equal((await ix.owner.ok(DATA + `?club=${ix.club}&set=participants&activity=${ix.act}&from=2020-01-01&to=2030-01-01`)).rows.length, 2)
  assert.equal((await ix.owner.ok(DATA + `?club=${ix.club}&set=certificates&to=2020-01-01`)).rows.length, 0)
  const archive = await ix.owner.ok(DATA + `?club=${ix.club}&set=archive`)
  assert.equal(archive.sheets.length, 7)
  assert.ok(await count("SELECT count(*) n FROM audit WHERE c=? AND action IN ('export','export.archive')", ix.club) >= 6)
})
test('القوالب والحقول المخصصة', async () => {
  await ix.maker.no(403, DATA, { action: 'field', club: ix.club, label: 'المقاس', type: 'choice', options: ['S', 'M'] })
  await ix.owner.ok(DATA, { action: 'field', club: ix.club, label: 'المقاس', type: 'choice', options: ['S', 'M'] })
  await ix.owner.no(409, DATA, { action: 'field', club: ix.club, label: 'المقاس', type: 'text' })
  ix.field = (await ix.owner.ok(DATA + '?club=' + ix.club)).fields[0].id
  const tpl = { action: 'template', club: ix.club, name: 'كشف الأعضاء', dataset: 'members', config: { columns: [['name', 'اسم العضو'], ['f:' + ix.field, 'المقاس']] } }
  await ix.owner.ok(DATA, tpl); await ix.owner.ok(DATA, tpl)
  const saved = (await ix.owner.ok(DATA + '?club=' + ix.club)).templates
  assert.equal(saved.length, 1); assert.deepEqual(saved[0].config.columns[0], ['name', 'اسم العضو'])
  await ix.maker.no(404, DATA, { action: 'template', club: ix.club, remove: saved[0].id })
})
test('الاستيراد: معاينة ثم اعتماد، وربط بالحسابات، وانتظار من لم يسجل', async () => {
  const f = ix.field
  const rows = [{ email: 'other.ix@gmail.com', unit: 'التوثيق', position: 'مصورة', fields: { [f]: 'M' } }, { email: 'new.ix@gmail.com', fields: { [f]: 'S' } },
    { email: 'new.ix@gmail.com' }, { email: 'bad', unit: '' }, { email: 'amal.ix@gmail.com', fields: { [f]: 'XL' } }, { email: 'x@stu.edu.sa' }]
  await ix.amal.no(403, DATA, { action: 'import', kind: 'members', club: ix.club, rows })
  const dry = await ix.owner.ok(DATA, { action: 'import', kind: 'members', club: ix.club, rows })
  assert.deepEqual(dry.rows.map(r => r.status), ['add', 'pending', 'error', 'error', 'error', 'error'])
  assert.equal(await count('SELECT count(*) n FROM members WHERE c=? AND user=?', ix.club, ix.other.id), 0, 'المعاينة لا تكتب')
  const done = await ix.owner.ok(DATA, { action: 'import', kind: 'members', club: ix.club, rows, dry: false })
  assert.deepEqual([done.added, done.pending, done.skipped], [1, 1, 4])
  const later = await signup('new.ix@gmail.com', {}, 'لمى أحمد الدوسري')
  const out = await ix.owner.ok(DATA + `?club=${ix.club}&set=members`)
  const by = Object.fromEntries(out.rows.map(r => [r.email, r]))
  assert.equal(by['new.ix@gmail.com']['f:' + f], 'S'); assert.equal(by['other.ix@gmail.com']['f:' + f], 'M'); assert.equal(by['other.ix@gmail.com'].position, 'مصورة')
  assert.equal(await count('SELECT count(*) n FROM pending_members WHERE c=?', ix.club), 0)
  const past = { action: 'import', kind: 'activities', club: ix.club, rows: [{ title: 'ملتقى سابق', day: '2026-11-01', type: 'لقاء' }, { title: 'مستقبلي', day: '2031-01-01' }] }
  assert.deepEqual((await ix.owner.ok(DATA, past)).rows.map(r => r.status), ['add', 'error'])
  assert.equal((await ix.owner.ok(DATA, { ...past, dry: false })).added, 1)
  assert.equal((await ix.owner.ok(DATA, { ...past, dry: false })).added, 0)
})
// ───── مركز المؤسسة والإدارة والأحداث ─────
const ADM = '/api/nasj/admin', AN = '/api/nasj/analytics', SUP = '/api/nasj/support', ACT = '/api/nasj/activities'
const clear = () => db.prepare('DELETE FROM attempts').run()
const step = () => Math.floor(Date.now() / 30000)
function otp(secret, at = step()) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', bits = [...secret].map(c => abc.indexOf(c).toString(2).padStart(5, '0')).join('')
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2))), msg = Buffer.alloc(8)
  msg.writeUInt32BE(at, 4)
  const h = createHmac('sha1', key).update(msg).digest(), o = h[19] & 15
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0')
}
async function enroll(b) {
  const { secret } = await b.ok(ADM, { action: 'mfa_start' })
  const { codes } = await b.ok(ADM, { action: 'mfa_confirm', code: otp(secret) })
  return { secret, codes }
}
const relogin = async (b, email) => { await b.ok(G, { credential: await token(email, NAME) }); return b }
test('مركز المؤسسة مخفي عن غير المسؤولين', async () => {
  await clear()
  const x = await signup('plain.adm@gmail.com'); ix.plain = x
  await x.no(404, ADM); await x.no(404, ADM + '?view=users'); await x.no(404, AN)
  await x.no(404, ADM, { action: 'mfa_start' })
  await x.no(404, ADM, { action: 'admin_set', email: 'plain.adm@gmail.com', level: 'founder' })
  assert.equal((await x.ok('/api/nasj/session')).admin, false)
})
test('التحقق بخطوتين: مطلوب لكل تغيير، ولا يُعاد الرمز', async () => {
  const me = await founder.ok(ADM)
  assert.equal(me.owner, true); assert.equal(me.mfa.enabled, false)
  await founder.no(403, ADM, { action: 'admin_set', email: 'plain.adm@gmail.com', level: 'support' })
  const { secret } = await founder.ok(ADM, { action: 'mfa_start' })
  await founder.no(422, ADM, { action: 'mfa_confirm', code: '000000' })
  const good = otp(secret)
  ix.codes = (await founder.ok(ADM, { action: 'mfa_confirm', code: good })).codes
  assert.equal(ix.codes.length, 8)
  await founder.no(422, ADM, { action: 'mfa_verify', code: good })
  await founder.no(409, ADM, { action: 'mfa_start' })
  const stored = JSON.stringify((await db.prepare('SELECT * FROM mfa').all()).results)
  assert.ok(!stored.includes(secret) && !ix.codes.some(c => stored.includes(c)), 'لا سر ولا رمز احتياطي بنص صريح')
  await db.prepare('DELETE FROM mfa_sessions').run()
  await founder.no(428, ADM, { action: 'admin_set', email: 'plain.adm@gmail.com', level: 'support' })
  await founder.no(428, '/api/nasj/system', { action: 'heavy', off: true, reason: 'x' })
  await founder.ok(ADM, { action: 'mfa_verify', code: ix.codes[0] })
  await db.prepare('DELETE FROM mfa_sessions').run()
  await founder.no(422, ADM, { action: 'mfa_verify', code: ix.codes[0] })
  await founder.ok(ADM, { action: 'mfa_verify', code: ix.codes[1] })
})
test('الأدوار: لا ترقية ذاتية ولا مساس بالمالك', async () => {
  await clear()
  const sup = await signup('support.adm@gmail.com'), boss2 = await signup('super.adm@gmail.com')
  await founder.ok(ADM, { action: 'admin_set', email: 'support.adm@gmail.com', level: 'support' })
  await founder.ok(ADM, { action: 'admin_set', email: 'super.adm@gmail.com', level: 'super' })
  await founder.no(422, ADM, { action: 'admin_set', email: 'super.adm@gmail.com', level: 'owner' })
  await founder.no(422, ADM, { action: 'role_save', name: 'خارق', perms: ['team'] })
  await sup.no(401, ADM)  // تغيير الصلاحيات ينهي الجلسات
  await relogin(sup, 'support.adm@gmail.com'); await relogin(boss2, 'super.adm@gmail.com')
  await sup.no(403, ADM + '?view=users')  // قبل التحقق بخطوتين
  await enroll(sup); await enroll(boss2)
  await sup.ok(ADM + '?view=users'); await sup.ok(ADM + '?view=clubs')
  // «كل ما يحدث» بالأسماء للمالك وحده، حتى الإداري المفعّل لا يراه
  await sup.no(404, ADM + '?view=pulse'); await student.no(404, ADM + '?view=pulse')
  const pulse = await founder.ok(ADM + '?view=pulse')
  assert.ok(pulse.clubs.length && pulse.students.length && ['companies', 'submissions', 'challenges', 'activities', 'community'].every(k => Array.isArray(pulse[k])))
  for (const view of ['team', 'settings', 'security']) await sup.no(403, ADM + '?view=' + view)
  await sup.no(404, AN)
  await sup.no(403, ADM, { action: 'admin_set', email: 'support.adm@gmail.com', level: 'founder' })
  await boss2.no(403, ADM, { action: 'admin_set', email: 'super.adm@gmail.com', level: 'founder' })
  await boss2.no(403, ADM, { action: 'admin_remove', id: sup.id })
  await sup.no(403, ADM, { action: 'hold', id: ix.plain.id, reason: 'x' })
  await sup.no(403, ADM, { action: 'signout', id: founder.id })
  await boss2.no(403, ADM, { action: 'signout', id: founder.id })
  await boss2.no(403, ADM, { action: 'hold', id: sup.id, reason: 'x' })
  await boss2.no(403, ADM, { action: 'config', config: { maintenance: true } })
  await founder.no(409, ADM, { action: 'admin_set', email: 'founder@gmail.com', level: 'support' })
  // الصلاحية الإدارية لا تفتح بيانات الأندية ولا وظائف المالك القديمة
  await boss2.no(404, '/api/nasj/system'); await boss2.no(404, '/api/nasj/platform', { action: 'signout', id: ix.plain.id })
  await boss2.no(404, DATA + '?club=' + ix.club)
  await founder.ok(ADM, { action: 'role_save', name: 'قارئ المؤشرات', perms: ['analytics'] })
  const role = (await founder.ok(ADM + '?view=team')).roles[0].id
  await founder.ok(ADM, { action: 'admin_set', email: 'support.adm@gmail.com', level: 'custom', role })
  await relogin(sup, 'support.adm@gmail.com')
  await sup.no(428, AN)
  ix.sup = sup; ix.super = boss2
  await founder.ok(ADM, { action: 'admin_remove', id: sup.id })
  await relogin(sup, 'support.adm@gmail.com'); await sup.no(404, ADM)
})
test('المستخدمون: بحث وتفاصيل بلا أسرار، وإيقاف واستعادة', async () => {
  await clear()
  const found = await founder.ok(ADM + '?view=users&q=plain.adm')
  assert.equal(found.total, 1); assert.ok(found.rows[0].last_login > 0 && found.rows[0].verified === 1 && found.rows[0].live === 1)
  assert.equal((await founder.ok(ADM + '?view=users&q=%25')).total, 0)
  const detail = await founder.ok(ADM + '?view=user&id=' + ix.plain.id)
  assert.ok(!/password|token|"sub"/.test(JSON.stringify(detail)))
  assert.ok(await count("SELECT count(*) n FROM security_log WHERE kind='view_user' AND user=?", ix.plain.id) === 1)
  await ix.super.ok(ADM, { action: 'mfa_verify', code: (await relogin(ix.super, 'super.adm@gmail.com'), ix.codes[0]) }).catch(() => {})
  await founder.ok(ADM, { action: 'hold', id: ix.plain.id, reason: 'اختبار' })
  await ix.plain.no(401, '/api/me')
  assert.equal((await new Browser().req(G, { credential: await token('plain.adm@gmail.com', NAME) })).status, 403)
  await founder.ok(ADM, { action: 'release', id: ix.plain.id })
  await relogin(ix.plain, 'plain.adm@gmail.com'); await ix.plain.ok('/api/me')
})
test('الإعدادات والطوارئ: تُفرض في الخادم ويمكن الرجوع عنها', async () => {
  await clear()
  const base = (await founder.ok(ADM + '?view=settings')).config
  await founder.ok(ADM, { action: 'config', reason: 'صيانة', config: { ...base, maintenance: true, notice: 'نعود قريبًا' } })
  await ix.plain.ok('/api/nasj/session')
  await ix.plain.ok('/api/me')
  await ix.plain.no(503, ACT, { action: 'interests', types: [], topics: [] })
  await ix.plain.ok(SUP, { kind: 'bug', message: 'الدعم يبقى متاحًا في الصيانة' })
  assert.equal((await new Browser().req('/api/announcements')).notice, 'نعود قريبًا')
  await founder.ok(ACT, { action: 'interests', types: [], topics: [] })
  const v = (await founder.ok(ADM + '?view=settings')).versions
  await founder.ok(ADM, { action: 'rollback', version: v.at(-1).seq, reason: 'انتهت' })
  await ix.plain.ok(ACT, { action: 'interests', types: [], topics: [] })
  await founder.ok(ADM, { action: 'config', reason: 'إيقاف التسجيل', config: { ...base, signup: false } })
  await new Browser().no(503, G, { credential: await token('late.adm@gmail.com', NAME), kind: 'student', studentId: '4400', phone: '0500000000', name: NAME })
  await relogin(new Browser(), 'plain.adm@gmail.com')
  const off = { ...base, features: { ...base.features, certificates: { on: false, clubs: [] }, exports: { on: false, clubs: [ix.club] } } }
  await founder.ok(ADM, { action: 'config', reason: 'طوارئ', config: off })
  await ix.owner.no(503, CERT, { action: 'draft', club: ix.club, title: 'موقوف', request: 'off-1' })
  await ix.owner.ok(DATA + `?club=${ix.club}&set=members`)  // ناديه مستثنى
  await founder.ok(ADM, { action: 'config', reason: 'إعادة', config: base })
  await ix.owner.ok(CERT, { action: 'discard', id: (await ix.owner.ok(CERT, { action: 'draft', club: ix.club, title: 'عاد', request: 'off-2' })).id })
  assert.ok(await count("SELECT count(*) n FROM platform_log WHERE action IN ('config','rollback')") >= 4)
})
test('إيقاف نادٍ يجعله للقراءة فقط', async () => {
  await clear()
  const day = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10)
  const make = { action: 'create', club: ix.club, type: 'workshop', title: 'بعد الإيقاف', day, audience: 'public', topics: [] }
  await founder.ok(ADM, { action: 'suspend', club: ix.club, reason: 'مراجعة' })
  await ix.owner.no(403, ACT, make)
  await ix.owner.no(403, A, { action: 'member', club: ix.club, email: 'plain.adm@gmail.com' })
  await ix.owner.ok(A + '?club=' + ix.club)
  await founder.ok(ADM, { action: 'resume', club: ix.club })
  await ix.owner.ok(ACT, make)
})
test('الأحداث: من الخادم دون تكرار، وبلا محتوى شخصي', async () => {
  await clear()
  const n = async name => (await db.prepare('SELECT coalesce(sum(n),0) n FROM event_daily WHERE name=?').bind(name).first()).n
  const day = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10)
  const act = (await ix.owner.ok(ACT, { action: 'create', club: ix.club, type: 'workshop', title: 'ورشة المؤشرات', day, audience: 'public', topics: [] })).id
  const before = await n('event_registered')
  await ix.plain.ok(ACT, { action: 'register', id: act })
  await ix.plain.ok(ACT, { action: 'register', id: act }).catch(() => {})
  assert.equal(await n('event_registered'), before + 1)
  const anon = new Browser(), visitors = await n('visitor')
  await anon.ok('/api/nasj/beacon', { name: 'visitor' }, { 'user-agent': 'iPhone Safari' })
  await anon.ok('/api/nasj/beacon', { name: 'certificate_issued' })
  await anon.ok('/api/nasj/beacon', { name: 'feature_used', feature: '<script>' })
  await anon.ok('/api/nasj/beacon', { name: 'feature_used', feature: 'cert' })
  assert.equal(await n('visitor'), visitors + 1); assert.equal(await n('feature_used:cert'), 1)
  await anon.no(403, '/api/nasj/beacon', { name: 'visitor' }, { origin: 'https://evil.test' })
  const rows = JSON.stringify((await db.prepare('SELECT * FROM events').all()).results)
  assert.ok(!rows.includes('@') && !rows.includes('ورشة'))
})
test('المؤشرات تطابق القاعدة', async () => {
  const r = await founder.ok(AN + '?days=30')
  const value = label => r.metrics.find(m => m.label === label).value
  assert.equal(value('المسجلون'), await count('SELECT count(*) n FROM users'))
  assert.equal(value('حسابات جديدة'), await count('SELECT count(*) n FROM user_meta'))
  assert.equal(value('نشطون اليوم DAU'), await count("SELECT count(DISTINCT user) n FROM active_daily"))
  const club = r.clubs.find(c => c.name === 'نادي الإصدار')
  assert.equal(club.members, await count("SELECT count(DISTINCT user) n FROM members WHERE c=? AND state='active'", ix.club))
  assert.equal(r.funnels.club[0].value, await count('SELECT count(*) n FROM clubs'))
  assert.ok(r.funnels.student.every((s, i, a) => !i || s.value <= a[0].value))
  assert.ok(r.metrics.every(m => m.how) && !JSON.stringify(r).includes('@'))
})
test('البلاغات: كلٌّ يرى رسائله، والرد يصل صاحبها', async () => {
  await clear()
  const t = await ix.plain.ok(SUP, { kind: 'idea', feature: 'cert', message: 'إضافة محاذاة للاسم' })
  await ix.plain.no(422, SUP, { kind: 'x', message: 'x' })
  assert.ok(!(await ix.owner.ok(SUP)).mine.some(r => r.id === t.id))
  await ix.owner.no(404, ADM, { action: 'ticket', id: t.id, reply: 'x' })
  await founder.ok(ADM, { action: 'mfa_verify', code: ix.codes[2] })
  await founder.ok(ADM, { action: 'ticket', id: t.id, state: 'planned', priority: 'P2', reply: 'مجدولة' })
  assert.equal((await ix.plain.ok(SUP)).mine.find(r => r.id === t.id).state, 'planned')
  assert.ok((await ix.plain.ok('/api/nasj/notifications')).items.some(n => n.title === 'رد على رسالتكم'))
})
test('التراجع عن الاستيراد: المضاف فقط، وما تغيّر يبقى', async () => {
  await clear()
  const a = await signup('undo.a@gmail.com'), b = await signup('undo.b@gmail.com')
  const rows = [{ email: 'undo.a@gmail.com', position: 'كاتبة', fields: { [ix.field]: 'S' } }, { email: 'undo.b@gmail.com' }, { email: 'undo.wait@gmail.com' }]
  await ix.owner.ok(DATA, { action: 'import', kind: 'members', club: ix.club, rows, dry: false })
  await ix.owner.ok(A, { action: 'member', club: ix.club, email: 'undo.b@gmail.com', position: 'رئيسة اللجنة' })
  const run = (await ix.owner.ok(DATA + '?club=' + ix.club)).runs[0]
  assert.ok(run.canUndo && run.added === 3)
  await ix.maker.no(404, DATA, { action: 'undo_import', club: ix.club, id: run.id })
  const out = await ix.owner.ok(DATA, { action: 'undo_import', club: ix.club, id: run.id })
  assert.deepEqual([out.removed, out.kept], [2, 1])
  const has = async p => count('SELECT count(*) n FROM members WHERE c=? AND user=?', ix.club, p.id)
  assert.equal(await has(a), 0); assert.equal(await has(b), 1)
  assert.equal(await count('SELECT count(*) n FROM pending_members WHERE c=?', ix.club), 0)
  assert.equal(await count('SELECT count(*) n FROM custom_values WHERE user=?', a.id), 0)
  await ix.owner.no(409, DATA, { action: 'undo_import', club: ix.club, id: run.id })
  const past = { action: 'import', kind: 'activities', club: ix.club, dry: false, rows: [{ title: 'أرشيف للتراجع', day: '2026-10-01' }] }
  await ix.owner.ok(DATA, past)
  const last = (await ix.owner.ok(DATA + '?club=' + ix.club)).runs.find(r => r.kind === 'activities' && r.canUndo)
  assert.equal((await ix.owner.ok(DATA, { action: 'undo_import', club: ix.club, id: last.id })).removed, 1)
  assert.equal(await count("SELECT count(*) n FROM activities WHERE title='أرشيف للتراجع'"), 0)
})
test('التحقق من الأسماء والرقم الجامعي', async () => {
  await clear()
  const tryName = async (email, name, extra = {}) => (await new Browser().req(G, { credential: await token(email, NAME), kind: 'student', studentId: '4400', phone: '0500000000', name, ...extra })).status
  for (const bad of ['نورة سعد العتيبي2', 'نورة سعد ١٢٣', 'نورة سعد <b>', 'ن س ع']) assert.equal(await tryName('n1.val@gmail.com', bad), 422, bad)
  assert.equal(await tryName('n2.val@gmail.com', 'نورة سعد العتيبي', { studentId: '12a؟' }), 422)
  assert.equal(await tryName('n3.val@gmail.com', "Sara O'Brien Al-Harbi", { studentId: '٠٠٤٥١٢' }), 200)
  assert.equal((await db.prepare("SELECT student FROM users WHERE email='n3.val@gmail.com'").first()).student, '004512')
})
test('تقارير العمادة: أرقام من السجلات، واعتماد يثبّتها', async () => {
  await clear()
  const REP = '/api/nasj/reports'
  await ix.other.no(404, REP + '?club=' + 'x'.repeat(24))
  await ix.maker.no(403, REP + '?club=' + ix.club)
  const template = await ix.owner.upload({ club: ix.club, purpose: 'report' }, 'deanery.docx', Buffer.from('PK\x03\x04 word/document.xml'))
  const draft = { action: 'save', club: ix.club, title: 'تقرير الفصل', template: template.id, filters: { activities: [ix.act], people: true }, fields: { goals: 'هدف', custom: [['المشرف', 'أ. ريم'], ['', 'تُهمل']] } }
  await ix.maker.no(403, REP, draft)
  await ix.owner.no(422, REP, { ...draft, template: 'nope' })
  await ix.owner.no(422, REP, { ...draft, filters: { from: '2027-02-01', to: '2027-01-01' } })
  const { id } = await ix.owner.ok(REP, draft)
  const view = await ix.owner.ok(REP + '/' + id)
  const real = await count("SELECT count(*) n FROM registrations WHERE activity=? AND state<>'cancelled'", ix.act)
  assert.equal(view.data.registered, real); assert.equal(view.data.attended, await count('SELECT count(*) n FROM registrations WHERE activity=? AND attended>0', ix.act))
  assert.equal(view.data.people.length, view.data.attended); assert.deepEqual(view.fields.custom, [['المشرف', 'أ. ريم']])
  await ix.maker.no(404, REP + '/' + id)
  await ix.plain.no(404, REP + '/' + id)
  await ix.owner.no(409, REP, { ...draft, id, rev: 99 })
  await ix.owner.ok(REP, { action: 'approve', id, rev: view.rev })
  await db.prepare('UPDATE registrations SET attended=0 WHERE activity=?').bind(ix.act).run()
  const frozen = await ix.owner.ok(REP + '/' + id)
  assert.equal(frozen.state, 'approved'); assert.equal(frozen.data.attended, view.data.attended, 'المعتمد لا يتغير')
  await ix.owner.no(409, REP, { ...draft, id, rev: frozen.rev })
  await ix.owner.no(409, REP, { action: 'delete', id })
  await ix.owner.ok('/api/nasj/files', { action: 'delete', id: template.id })
  await db.prepare('UPDATE stored_files SET deleted=1 WHERE id=?').bind(template.id).run()
  await (await mf.getWorker()).scheduled({ cron: '' })
  assert.equal(await count('SELECT count(*) n FROM stored_files WHERE id=?', template.id), 1, 'قالب تقرير معتمد لا يُمحى')
  await ix.owner.ok(REP, { action: 'reopen', id })
  assert.equal((await ix.owner.ok(REP + '/' + id)).data.attended, 0)
})
const CO = '/api/nasj/company', CH = '/api/nasj/challenges'
const due = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10)
const spec = firm => ({ firm, action: 'publish', title: 'خطة نمو لمنتج جامعي', details: 'سياق تفصيلي للمشكلة المطلوب حلها. '.repeat(6), deliver: 'تحليل الفئة المستهدفة وثلاث قنوات', types: ['text', 'file'], skills: ['التسويق'], effort: '٤ ساعات', due, mode: 'manual', blind: true, rubric: [{ name: 'فهم الجمهور', weight: 40, levels: [{ label: 'ضعيف', points: 10 }] }, { name: 'واقعية الخطة', weight: 60 }] })
const pdf = Buffer.from('%PDF-1.4 test file content')
async function attach(who, challenge, name, bytes) {
  const form = new FormData(); form.set('file', new File([bytes], name))
  const r = await mf.dispatchFetch(ORIGIN + CH + '/' + challenge + '/file', { method: 'POST', headers: { cookie: who.cookie, 'x-nasj': '1', origin: ORIGIN }, body: form })
  return { status: r.status, ...await r.json() }
}
let tc = {}
test('التحديات: البناء والنشر وحدود الأدوار', async () => {
  const firm = rep.id
  await founder.ok(C, { action: 'toggle', open: true })
  // جلستا الشركة انتهتا في اختبارات سابقة
  for (const [who, email] of [[rep, 'rep@acme.sa'], [reviewer, 'rev@acme.sa']]) await who.ok(G, { credential: await token(email, NAME) })
  await rep.ok(C, { action: 'member', firm, user: reviewer.id, role: 'reviewer', active: true })
  await student.no(404, CO + '?firm=' + firm)
  await student.no(404, CO, spec(firm))
  await reviewer.no(403, CO, spec(firm))
  await rep.no(422, CO, { ...spec(firm), rubric: [{ name: 'أ', weight: 50 }] })
  await rep.no(422, CO, { ...spec(firm), skills: [] })
  const built = await rep.ok(CO + '?s=builder&firm=' + firm)
  assert.ok(built.data.templates.code)
  assert.equal((await rep.ok(CO, { firm, action: 'assist-draft', template: 'design', brief: 'تحسين صفحة التسجيل في تطبيقنا' })).title, 'تحسين صفحة التسجيل في تطبيقنا')
  assert.equal((await rep.ok(CO, { firm, action: 'save-draft', key: 'draft-a1', rev: 0, data: { title: 'مسودة' } })).rev, 1)
  await rep.no(409, CO, { firm, action: 'save-draft', key: 'draft-a1', rev: 0, data: {} })
  const made = await rep.ok(CO, { ...spec(firm), key: 'draft-a1' })
  tc.id = made.id
  assert.equal((await rep.ok(CO, { ...spec(firm), key: 'draft-a1' })).id, tc.id, 'لا ينشر مرتين')
  assert.equal((await rep.ok(CO + '?s=challenges&firm=' + firm)).data.items.length, 1)
  assert.equal((await rep.ok(CO + '?s=challenge&firm=' + firm + '&id=' + tc.id)).data.history.length, 1)
  for (const s of ['head', 'dashboard', 'team', 'insights', 'partners', 'reports', 'settings', 'appeals', 'queue']) await rep.ok(CO + '?s=' + s + '&firm=' + firm)
  for (const s of ['dashboard', 'team', 'reports', 'settings', 'insights']) if (s !== 'dashboard' && s !== 'team') await reviewer.no(403, CO + '?s=' + s + '&firm=' + firm)
  assert.equal((await reviewer.ok(CO + '?s=challenge&firm=' + firm + '&id=' + tc.id)).data.details, undefined)
  await rep.ok(CO, { firm, action: 'prefs', hidden: ['drafts'] })
  await rep.ok(CO, { firm, action: 'schedule', period: 'monthly', on: true })
  await rep.ok(CO, { firm, action: 'profile', sector: 'صناعة', retention: 90, color: '#123456', skills: ['التسويق'] })
  await rep.no(422, CO, { firm, action: 'profile', logo: 'data:image/png;base64,' + Buffer.from('<svg/>').toString('base64') })
})
test('مشاركة الطالب: الملفات والمحاولة الواحدة وعزل المشاركين', async () => {
  const firm = rep.id
  tc.s1 = await signup('s1ch@gmail.com', {}, 'سارة محمد الحربي'); tc.s2 = await signup('s2ch@gmail.com', {}, 'ليان فهد العنزي')
  const list = await tc.s1.ok(CH)
  assert.equal(list.left, 3); assert.equal(list.items.find(i => i.id === tc.id).entered, false)
  assert.equal((await attach(tc.s1, tc.id, 'x.exe', pdf)).status, 422)
  assert.equal((await attach(tc.s1, tc.id, 'fake.pdf', Buffer.from('hello'))).status, 422)
  tc.file = (await attach(tc.s1, tc.id, 'سارة-الحل.pdf', pdf)).id
  assert.ok(tc.file)
  const other = (await attach(tc.s2, tc.id, 'n.txt', Buffer.from('ملاحظات'))).id
  await tc.s2.no(404, CH, { action: 'discard-file', id: tc.file })
  assert.equal((await tc.s2.get('/api/nasj/submission-file/' + tc.file)).status, 404)
  assert.equal((await rep.get('/api/nasj/submission-file/' + tc.file)).status, 404, 'مسودة الطالب لا تظهر للشركة')
  const send = { action: 'submit', id: tc.id, work: 'تحليل الجمهور: طلاب السنة الأولى. خطة من ثلاث قنوات مع ميزانية واضحة.', files: [tc.file], links: ['https://example.com/a'], terms: true }
  await tc.s1.no(422, CH, { ...send, terms: false })
  await tc.s1.no(409, CH, { ...send, files: [other] })
  await tc.s1.no(422, CH, { ...send, links: ['javascript:alert(1)'] })
  await rep.no(403, CH, send)
  tc.e1 = (await tc.s1.ok(CH, send)).id
  await tc.s1.no(409, CH, send)
  tc.e2 = (await tc.s2.ok(CH, { ...send, files: [] })).id
  const view = await tc.s1.ok(CH + '/' + tc.id)
  assert.equal(view.entry.files[0].name, 'سارة-الحل.pdf'); assert.equal(view.left, 2); assert.equal(view.entry.result, null)
  assert.equal((await tc.s1.get('/api/nasj/submission-file/' + tc.file)).status, 200)
  assert.equal((await tc.s2.get('/api/nasj/submission-file/' + tc.file)).status, 404)
  await tc.s1.no(404, CO + '?s=review&firm=' + firm + '&entry=' + tc.e2)
})
test('حد ثلاث فرص أسبوعيًا يُفرض في الخادم حتى مع الإرسال المتزامن', async () => {
  const ids = []
  for (let i = 0; i < 4; i++) ids.push((await rep.ok(CO, { ...spec(rep.id), title: 'تحدٍ إضافي رقم ' + i, mode: 'auto', types: ['text'], answer: '42' })).id)
  const sent = await Promise.all(ids.map(id => tc.s2.req(CH, { action: 'submit', id, work: '42', terms: true })))
  assert.deepEqual(sent.map(r => r.status).sort(), [200, 200, 409, 409])
  assert.equal(await count('SELECT count(*) n FROM entries WHERE student=?', tc.s2.id), 3)
  assert.equal(sent.find(r => r.status === 200).result.total, 100)
})
test('التقييم: الهوية مخفية، والتوزيع، واعتماد شخص آخر، والاعتراض', async () => {
  const firm = rep.id, q = CO + '?firm=' + firm
  assert.equal((await reviewer.ok(q + '&s=queue')).data.total, 0, 'لا يرى المقيّم ما لم يوزع عليه')
  await reviewer.no(403, q + '&s=review&entry=' + tc.e1)
  await reviewer.no(403, CO, { firm, action: 'assign', ids: [tc.e1], to: reviewer.id })
  await rep.no(422, CO, { firm, action: 'assign', ids: [tc.e1], to: student.id })
  assert.equal((await rep.ok(CO, { firm, action: 'assign', ids: [tc.e1, tc.e2], to: reviewer.id })).done, 2)
  const list = (await reviewer.ok(q + '&s=queue&q=' + encodeURIComponent('سارة'))).data
  assert.equal(list.total, 0, 'البحث بالاسم لا يكشف المجهول')
  const all = (await reviewer.ok(q + '&s=queue')).data.items
  assert.ok(all.every(i => i.name.startsWith('مشاركة ')))
  const r = (await reviewer.ok(q + '&s=review&entry=' + tc.e1)).data
  assert.ok(r.name.startsWith('مشاركة ')); assert.equal(r.files[0].name, 'ملف 1.pdf'); assert.ok(!JSON.stringify(r).includes('سارة'))
  const dl = await reviewer.get('/api/nasj/submission-file/' + tc.file)
  assert.equal(dl.status, 200); assert.ok(!decodeURIComponent(dl.headers.get('content-disposition')).includes('سارة'))
  await reviewer.ok(CO, { firm, action: 'annotate', id: tc.e1, anchor: 'السطر ١', note: 'واضح' })
  await reviewer.ok(CO, { firm, action: 'canned', text: 'أحسنت' })
  await reviewer.ok(CO, { firm, action: 'star', id: tc.e1, selected: true })
  const score = { firm, id: tc.e1, scores: [35, 50], comments: ['جيد', 'واقعي'], note: 'عمل متماسك' }
  await reviewer.no(422, CO, { ...score, action: 'submit', rev: r.rev, scores: [41, 50] })
  const saved = await reviewer.ok(CO, { ...score, action: 'save', rev: r.rev, scores: [35, null] })
  await reviewer.no(409, CO, { ...score, action: 'save', rev: r.rev })
  await rep.ok(CO, { firm, action: 'publish', ...{ ...spec(firm), title: 'تحدٍ بمرحلتين للاعتماد', mode: 'staged' } })
  await db.prepare("UPDATE challenge_meta SET data=json_set(data,'$.approval',json('true')) WHERE challenge=?").bind(tc.id).run()
  assert.equal((await reviewer.ok(CO, { ...score, action: 'submit', rev: saved.rev })).state, 'submitted')
  assert.equal((await tc.s1.ok(CH + '/' + tc.id)).entry.result, null, 'لا تظهر قبل الاعتماد')
  const wait = (await rep.ok(q + '&s=review&entry=' + tc.e1)).data
  await reviewer.no(403, CO, { firm, action: 'approve', id: tc.e1, rev: wait.rev })
  // A notification key collision must roll back the entire batch.
  const key = 'result:' + tc.e1 + ':1'
  await db.prepare("INSERT INTO notifications(id,user,key) VALUES('collision',?,?)").bind(tc.s1.id,key).run()
  try {
    await rep.no(409, CO, { firm, action: 'approve', id: tc.e1, rev: wait.rev })
    assert.equal(await count('SELECT count(*) n FROM evaluation_versions WHERE entry=?', tc.e1), 0)
    assert.equal((await tc.s1.ok(CH + '/' + tc.id)).entry.result, null)
  } finally {
    await db.prepare("DELETE FROM notifications WHERE id='collision'").run()
  }
  assert.equal((await rep.ok(CO, { firm, action: 'approve', id: tc.e1, rev: wait.rev })).state, 'done')
  await rep.no(409, CO, { firm, action: 'approve', id: tc.e1, rev: wait.rev + 1 })
  const got = (await tc.s1.ok(CH + '/' + tc.id)).entry
  const fresh = new Browser()
  await fresh.ok(G, { credential: await token('s1ch@gmail.com', NAME) })
  assert.equal((await fresh.ok(CH + '/' + tc.id)).entry.result.total, 85)
  assert.equal(got.result.total, 85); assert.equal(got.canAppeal, true); assert.equal(got.result.annotations.length, 1)
  assert.equal(await count("SELECT count(*) n FROM notifications WHERE user=? AND key LIKE 'result:%'", tc.s1.id), 1)
  await tc.s2.no(409, CH, { action: 'appeal', id: tc.e1, reason: 'ليست لي' })
  await tc.s1.ok(CH, { action: 'rate', id: tc.e1, rating: 5 })
  await tc.s1.ok(CH, { action: 'appeal', id: tc.e1, reason: 'أرجو إعادة النظر في المعيار الثاني' })
  await tc.s1.no(409, CH, { action: 'appeal', id: tc.e1, reason: 'مرة ثانية' })
  await reviewer.no(403, CO, { firm, action: 'appeal', id: tc.e1, decision: 'reopen', reply: 'x' })
  assert.equal((await rep.ok(q + '&s=appeals')).data.items.length, 1)
  await rep.ok(CO, { firm, action: 'appeal', id: tc.e1, decision: 'reopen', reply: 'سنعيد المراجعة' })
  assert.equal((await tc.s1.ok(CH + '/' + tc.id)).entry.result, null)
  const again = (await reviewer.ok(q + '&s=review&entry=' + tc.e1)).data
  assert.equal(again.state, 'returned'); assert.equal(again.history.length, 1); assert.equal(again.history[0].reason.startsWith('اعتراض'), true)
  await reviewer.ok(CO, { ...score, action: 'submit', rev: again.rev, scores: [40, 50] })
  const w2 = (await rep.ok(q + '&s=review&entry=' + tc.e1)).data
  await rep.ok(CO, { firm, action: 'return', id: tc.e1, rev: w2.rev, reason: 'راجع المعيار الأول' })
  const w3 = (await reviewer.ok(q + '&s=review&entry=' + tc.e1)).data
  await reviewer.ok(CO, { ...score, action: 'submit', rev: w3.rev, scores: [38, 50] })
  const w4 = (await rep.ok(q + '&s=review&entry=' + tc.e1)).data
  await rep.ok(CO, { firm, action: 'approve', id: tc.e1, rev: w4.rev })
  assert.equal((await tc.s1.ok(CH + '/' + tc.id)).entry.result.version, 2)
  await rep.ok(q + '&s=compare&ids=' + tc.e1 + ',' + tc.e2)
  await reviewer.ok(CO, { firm, action: 'calibrate', id: tc.e2, scores: [30, 30] })
  await rep.ok(q + '&s=dashboard&days=0'); await rep.ok(q + '&s=insights'); await rep.ok(q + '&s=team')
  const rpt = (await rep.ok(q + '&s=reports&period=' + new Date().getFullYear())).data
  assert.equal(rpt.metrics.find(m => m.label === 'المشاركات').value, 4)
})
test('إدارة التحدي والتوزيع التلقائي وسحب العضو', async () => {
  const firm = rep.id, q = CO + '?firm=' + firm
  await reviewer.no(403, CO, { firm, action: 'pause', id: tc.id })
  await rep.ok(CO, { firm, action: 'pause', id: tc.id })
  const s3 = await signup('s3ch@gmail.com', {}, 'هيا خالد القحطاني')
  await s3.no(409, CH, { action: 'submit', id: tc.id, work: 'متأخر', terms: true })
  await rep.ok(CO, { firm, action: 'resume', id: tc.id })
  const e3 = (await s3.ok(CH, { action: 'submit', id: tc.id, work: 'حلي المقترح للمشكلة', terms: true })).id
  await rep.no(409, CO, { ...spec(firm), id: tc.id, version: 1, rubric: [{ name: 'آخر', weight: 100 }] })
  assert.equal((await rep.ok(CO, { firm, action: 'auto' })).done, 1)
  const off = await rep.ok(C, { action: 'member', firm, user: reviewer.id, role: 'viewer', active: true, redistribute: true })
  assert.equal(off.released, 1); assert.equal(off.moved, 1)
  assert.equal(await count('SELECT count(*) n FROM review_state s JOIN entries e ON e.id=s.entry WHERE s.assignee=? AND e.result IS NULL', reviewer.id), 0)
  await reviewer.no(403, q + '&s=review&entry=' + e3)
  await rep.ok(CO, { firm, action: 'archive', id: tc.id })
  assert.equal((await rep.ok(q + '&s=challenge&id=' + tc.id)).data.phase, 'archived')
  await s3.no(404, CO, { firm, action: 'offer', kind: 'sponsor', message: 'x' })
  await rep.ok(CO, { firm, action: 'offer', kind: 'workshop', message: 'ورشة تسويق للأعضاء', club })
  assert.equal((await rep.ok(q + '&s=partners')).data.items.length, 1)
})
test('مساحة التجربة: للمنشئ وحده، بلا بيانات مصطنعة، ومخفية عن الطلاب', async () => {
  await student.no(404, C, { action: 'sandbox' })
  const firm = (await founder.ok(C, { action: 'sandbox' })).firm, q = CO + '?firm=' + firm
  assert.equal((await founder.ok(C)).firms[0].sandbox, true)
  assert.equal((await founder.ok('/api/me')).profile.kind, 'student')
  await rep.no(404, q)
  const id = (await founder.ok(CO, { ...spec(firm), mode: 'staged' })).id
  assert.equal((await student.ok(CH)).items.some(i => i.id === id), false)
  await student.no(404, CH + '/' + id)
  await student.no(404, CH, { action: 'submit', id, work: 'x', terms: true })
  const before = (await founder.ok(CH)).left
  const e = (await founder.ok(CH, { action: 'submit', id, work: 'تجربتي الأولى للمشاركة', terms: true })).id
  assert.equal((await founder.ok(CH)).left, before, 'لا تُحتسب من الفرص')
  let r = (await founder.ok(q + '&s=review&entry=' + e)).data
  await founder.ok(CO, { firm, action: 'submit', id: e, rev: r.rev, scores: [30, 40], note: 'تجربة' })
  r = (await founder.ok(q + '&s=review&entry=' + e)).data
  await founder.ok(CO, { firm, action: 'approve', id: e, rev: r.rev })
  assert.equal((await founder.ok(CH + '/' + id)).entry.result.total, 70)
  assert.equal((await founder.ok(C + '/admin')).firms.some(f => f.id === firm), false)
  await founder.ok(C, { action: 'sandbox', reset: true })
  assert.equal((await founder.ok(q + '&s=challenges')).data.items.length, 0)
  assert.equal(await count('SELECT count(*) n FROM entries WHERE id=?', e), 0)
})
const PG = '/api/nasj/core'
async function coreUpload(who, fields, name, bytes) {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.set(k, v)
  form.set('file', new File([bytes], name))
  const r = await mf.dispatchFetch(ORIGIN + PG + '/upload', { method: 'POST', headers: { cookie: who.cookie, 'x-nasj': '1', origin: ORIGIN }, body: form })
  return { status: r.status, ...await r.json() }
}
const prog = {}
let stranger
const pspec = over => ({ title: 'ملخص الفعالية', type: 'text', field: 'summary_text', due: day(5), assignee: 'unit:' + ui.unit, reviewer: ui.owner.id, count: 1, required: true, ...over })
const coreState = who => who.ok(PG + '?club=' + ui.club)
const outOf = async (who, id) => (await coreState(who)).programs.flatMap(p => p.outputs).find(o => o.id === id)
test('البرامج: الإنشاء والمخرجات بصلاحية، ولا يراها غير المعنيين', async () => {
  stranger = await signup('stranger.pg@gmail.com')
  const ask = { a: 'program', club: ui.club, org: ui.unit, title: 'أسبوع الإعلام', ptype: 'فعالية', day: day(2), year: '١٤٤٨', term: 'الأول' }
  await ui.member.no(403, PG, ask)
  await stranger.no(404, PG, ask)
  await stranger.no(404, PG + '?club=' + ui.club)
  prog.id = (await ui.owner.ok(PG, ask)).id
  assert.equal((await coreState(ui.member)).programs.length, 0)
  prog.event = (await ui.owner.ok(PG, { a: 'event', club: ui.club, id: prog.id, title: 'اللقاء الأول', day: day(3) })).id
  const make = { a: 'output', club: ui.club, id: prog.id, ...pspec({}) }
  await ui.member.no(403, PG, make)
  await ui.owner.no(422, PG, { ...make, assignee: 'person:' + ui.owner.id })
  await ui.owner.no(422, PG, { ...make, field: 'title' })
  await ui.owner.no(422, PG, { ...make, field: 'attendance' })
  prog.out = (await ui.owner.ok(PG, make)).id
  await ui.owner.no(409, PG, make)
  prog.files = (await ui.owner.ok(PG, { a: 'output', club: ui.club, id: prog.id, ...pspec({ title: 'صور', type: 'files', field: 'gallery', required: false, assignee: 'person:' + ui.member.id }) })).id
  const mine = (await coreState(ui.member)).programs[0]
  assert.equal(mine.outputs.length, 2); assert.ok(mine.outputs.every(o => o.canSubmit && !o.canReview)); assert.equal(mine.manager, false)
  // لون البرنامج من لوحة محددة: أي قيمة أخرى ترجع للافتراضي (لا يدخل CSS من المستخدم)
  const tint = async () => (await coreState(ui.owner)).programs.find(p => p.id === prog.id).meta.color
  assert.equal(await tint(), '#f7e8b2')
  const same = { a: 'editProgram', club: ui.club, id: prog.id, title: 'أسبوع الإعلام', ptype: 'فعالية', day: day(2), year: '١٤٤٨', term: 'الأول' }
  await ui.owner.ok(PG, { ...same, color: '#5fd08a', goal: 'هدف معدّل' }); assert.equal(await tint(), '#5fd08a')
  await ui.owner.ok(PG, { ...same, color: 'red;background:url(x)' }); assert.equal(await tint(), '#f7e8b2')
})
test('البرامج: التسليم بمرفق، والمراجعة من شخص آخر، والاعتماد', async () => {
  const meta = JSON.stringify({ id: prog.files }), pdf = Buffer.from('%PDF-1.4 evidence')
  assert.equal((await coreUpload(stranger, { club: ui.club, kind: 'evidence', meta }, 'a.pdf', pdf)).status, 404)
  assert.equal((await coreUpload(ui.owner, { club: ui.club, kind: 'evidence', meta }, 'a.pdf', pdf)).status, 403)
  assert.equal((await coreUpload(ui.member, { club: ui.club, kind: 'evidence', meta }, 'a.pdf', Buffer.from('ليس ملفا'))).status, 422)
  assert.equal((await coreUpload(ui.member, { club: ui.club, kind: 'evidence', meta }, 'a.exe', pdf)).status, 422)
  assert.equal((await coreUpload(ui.member, { club: ui.club, kind: 'report', meta }, 'a.pdf', pdf)).status, 501)
  const up = await coreUpload(ui.member, { club: ui.club, kind: 'evidence', meta }, 'a.pdf', pdf)
  assert.equal(up.status, 200, JSON.stringify(up))
  let o = await outOf(ui.member, prog.files)
  await ui.member.ok(PG, { a: 'submit', club: ui.club, id: o.id, version: o.version, files: [up.id] })
  await ui.member.no(409, PG, { a: 'submit', club: ui.club, id: o.id, version: o.version, files: [up.id] })
  const file = PG + '/download/' + up.id + '?club=' + ui.club
  assert.equal((await ui.member.get(file)).status, 200)
  assert.equal(await (await ui.owner.get(file)).text(), '%PDF-1.4 evidence')
  assert.equal((await stranger.get(file)).status, 404)
  o = await outOf(ui.member, prog.out)
  await ui.member.ok(PG, { a: 'submit', club: ui.club, id: o.id, version: o.version, value: 'أقيم اللقاء بحضور الأعضاء' })
  o = await outOf(ui.owner, prog.out)
  assert.equal(o.canReview, true); assert.equal((await coreState(ui.owner)).inbox.length, 2)
  await ui.member.no(403, PG, { a: 'accept', club: ui.club, id: o.id, version: o.version })
  await ui.owner.ok(PG, { a: 'return', club: ui.club, id: o.id, version: o.version, reason: 'أضيفوا العدد' })
  o = await outOf(ui.member, prog.out)
  assert.equal(o.state, 'returned'); assert.equal(o.body.feedback, 'أضيفوا العدد')
  await ui.owner.no(409, PG, { a: 'approveProgram', club: ui.club, id: prog.id })
  await ui.member.ok(PG, { a: 'submit', club: ui.club, id: o.id, version: o.version, value: 'حضر ٤٠ عضوًا' })
  o = await outOf(ui.owner, prog.out)
  await ui.owner.ok(PG, { a: 'accept', club: ui.club, id: o.id, version: o.version })
  await ui.owner.ok(PG, { a: 'approveProgram', club: ui.club, id: prog.id })
  const p = (await coreState(ui.owner)).programs[0]
  assert.deepEqual([p.approval, p.percent, p.ready], ['approved', 100, true])
  await ui.owner.no(501, PG, { a: 'release', club: ui.club, filters: {} })
})
test('البرامج: التذكير مرة واحدة، وقالب التوزيع، وتعديل الهيكل', async () => {
  const id = (await ui.owner.ok(PG, { a: 'output', club: ui.club, id: prog.id, ...pspec({ field: 'plan_note', title: 'خطة' }) })).id
  let o = await outOf(ui.owner, id)
  await ui.owner.ok(PG, { a: 'task', club: ui.club, id, version: o.version })
  await ui.owner.no(409, PG, { a: 'task', club: ui.club, id, version: o.version })
  const people = await count("SELECT count(DISTINCT m.user) n FROM members m WHERE m.unit=? AND m.state='active' AND m.user!=?", ui.unit, ui.owner.id)
  assert.ok(people >= 1)
  assert.equal((await ui.owner.ok(PG, { a: 'batch', club: ui.club, kind: 'remind', items: { [id]: o.version } })).count, people)
  assert.equal((await ui.owner.ok(PG, { a: 'batch', club: ui.club, kind: 'remind', items: { [id]: o.version } })).count, 0)
  await ui.member.no(403, PG, { a: 'batch', club: ui.club, kind: 'remind', items: { [id]: o.version } })
  assert.equal(await count("SELECT count(*) n FROM records WHERE kind='task' AND json_extract(body,'$.output')=?", id), people)
  const dist = (await ui.owner.ok(PG, { a: 'distribution', club: ui.club, id: prog.id, title: 'توزيع الأسبوع' })).id
  const next = (await ui.owner.ok(PG, { a: 'program', club: ui.club, org: ui.unit, title: 'أسبوع ثانٍ', ptype: 'فعالية', day: day(20), year: '١٤٤٨', term: 'الأول', distribution: dist })).id
  assert.equal((await coreState(ui.owner)).programs.find(p => p.id === next).outputs.length, 3)
  const edit = { a: 'orgEdit', club: ui.club, parent: ui.club, title: 'التصميم', level: 'لجنة', rank: 2 }
  await ui.member.no(403, PG, edit)
  const sub = (await ui.owner.ok(PG, edit)).id
  await ui.owner.no(422, PG, { a: 'orgEdit', club: ui.club, id: sub, parent: sub, title: 'حلقة', level: 'لجنة' })
  await ui.owner.ok(PG, { a: 'orgSave', club: ui.club, title: 'هيكلنا' })
  const tpl = (await coreState(ui.owner)).templates.find(t => t.kind === 'org')
  await ui.owner.ok(PG, { a: 'orgApply', club: ui.club, id: tpl.id, parent: sub })
  const clash = await ui.owner.no(409, PG, { a: 'orgDelete', club: ui.club, id: sub })
  assert.match(clash.detail, /بنفس الاسم/)
  const copy = (await coreState(ui.owner)).org.find(n => n.parent === sub && n.name === 'الإعلام')
  await ui.owner.ok(PG, { a: 'orgEdit', club: ui.club, id: copy.id, parent: sub, title: 'الإعلام ٢', level: 'لجنة' })
  await ui.owner.ok(PG, { a: 'orgDelete', club: ui.club, id: sub })
  assert.ok((await coreState(ui.owner)).org.every(n => n.id !== sub))
})
test('المالية والأرشيف والتقارير والشراكات: كل قسم بصلاحيته', async () => {
  const add = (kind, over = {}) => ({ action: 'new', club: ui.club, scope: ui.club, kind, title: 'سجل ' + kind, ...over })
  await ui.member.no(403, D, add('finance', { amount: 100, category: 'مصروفات' }))
  await ui.owner.no(422, D, add('finance', { amount: 0, category: 'مصروفات' }))
  const money = (await ui.owner.ok(D, add('finance', { amount: 250, category: 'إيرادات' }))).id
  await ui.owner.ok(D, add('partner')); await ui.owner.ok(D, add('report'))
  const boss = (await ui.owner.ok('/api/nasj/state?club=' + ui.club)).records
  assert.equal(boss.find(r => r.id === money).body.amount, 250)
  assert.ok(!(await ui.member.ok('/api/nasj/state?club=' + ui.club)).records.some(r => ['finance', 'report', 'partner'].includes(r.kind)))
  await ui.member.no(404, D, { action: 'delete', club: ui.club, id: money, rev: 1 })

  const folder = (await ui.owner.ok(D, { action: 'folder', club: ui.club, parent: ui.club, title: 'العقود' })).id
  const second = (await ui.owner.ok(D, { action: 'folder', club: ui.club, parent: ui.club, title: 'الصور' })).id
  await ui.member.no(403, D, { action: 'folder', club: ui.club, parent: ui.club, title: 'دخيل' })
  await ui.owner.no(409, D, { action: 'folder', club: ui.club, parent: ui.club, title: 'العقود' })
  await ui.owner.ok(D, { action: 'arrange', club: ui.club, id: second, rank: 1 })
  await ui.owner.ok(D, { action: 'rename', club: ui.club, id: folder, title: 'العقود الموقعة' })
  const st = await ui.owner.ok('/api/nasj/state?club=' + ui.club)
  assert.deepEqual(st.folders.map(f => f.name), ['الصور', 'العقود الموقعة'])
  await ui.owner.no(422, D, add('file', { folder }))
  const up = await ui.owner.upload({ club: ui.club, purpose: 'attachment', scope: ui.club }, 'عقد.pdf', Buffer.from('%PDF-1.4 contract'))
  assert.equal(up.status, 200, JSON.stringify(up))
  const file = (await ui.owner.ok(D, add('file', { folder, file: up.id }))).id
  await ui.owner.ok(D, { action: 'move', club: ui.club, id: file, rev: 1, folder: second })
  await ui.owner.no(404, D, { action: 'move', club: ui.club, id: file, rev: 2, folder: 'لا-يوجد' })
  assert.equal((await ui.owner.get('/api/nasj/file/' + file + '?club=' + ui.club)).status, 200)
  assert.equal((await ui.member.get('/api/nasj/file/' + file + '?club=' + ui.club)).status, 404)
})
test('نقاط النشاط: بصلاحية، ولا يمنح أحد نفسه، والعكس مرة واحدة', async () => {
  const give = { action: 'points', club: ui.club, scope: ui.club, target: ui.member.id, delta: '5', reason: 'مبادرة' }
  await ui.member.no(403, D, { ...give, target: ui.owner.id })
  await ui.owner.no(403, D, { ...give, target: ui.owner.id })
  await ui.owner.no(422, D, { ...give, delta: '500' })
  const id = (await ui.owner.ok(D, give)).id
  await ui.member.no(403, D, { action: 'undo', club: ui.club, id, reason: 'x' })
  await ui.owner.ok(D, { action: 'undo', club: ui.club, id, reason: 'خطأ' })
  await ui.owner.no(409, D, { action: 'undo', club: ui.club, id, reason: 'خطأ' })
  const mine = (await ui.member.ok('/api/nasj/state?club=' + ui.club)).points
  assert.equal(mine.reduce((n, p) => n + p.delta, 0), 0); assert.equal(mine.length, 2)
})
test('استوديو الإعلانات: مسودة خاصة ثم نشر لجمهور محدد ثم سجل تنفيذ', async () => {
  // الواجهة تدمج /state ثم /core، فلا يجوز أن يمحو الثاني مسودات الأول
  const view = async who => ({ ...await who.ok('/api/nasj/state?club=' + ui.club), ...await who.ok(PG + '?club=' + ui.club) })
  const draft = { action: 'draft', club: ui.club, id: '', title: 'ليلة التصوير', content: 'الخطة وتوزيع المسؤوليات', due: day(9), editors: [] }
  await ui.member.no(404, D, draft)
  await stranger.no(404, D, draft)
  const id = (await ui.owner.ok(D, draft)).id
  assert.equal((await view(ui.member)).plans.length, 0); assert.equal((await view(ui.member)).feed.length, 0)
  await ui.owner.no(409, D, { ...draft, id, revision: 9 })
  await ui.owner.ok(D, { ...draft, id, revision: 1, title: 'ليلة التصوير الثانية' })
  await ui.member.no(404, D, { action: 'publish', club: ui.club, id, revision: 2, audience: ['members'] })
  await ui.owner.no(422, D, { action: 'publish', club: ui.club, id, revision: 2, audience: ['__proto__'] })
  await ui.owner.ok(D, { action: 'publish', club: ui.club, id, revision: 2, audience: ['members'] })
  const feed = (await view(ui.member)).feed
  assert.equal(feed[0].title, 'ليلة التصوير الثانية'); assert.equal(feed[0].seen, 0)
  await ui.member.ok(D, { action: 'seen', club: ui.club, id })
  await stranger.no(404, D, { action: 'seen', club: ui.club, id })
  const plan = (await view(ui.owner)).plans.find(p => p.id === id)
  assert.equal(plan.seen, 1); assert.ok(plan.sent >= 2); assert.equal(plan.versions.length, 2)
  const launch = { a: 'launch', club: ui.club, id, revision: plan.revision, org: ui.unit, ptype: 'فعالية', year: '١٤٤٨', term: 'الأول' }
  await ui.member.no(404, PG, launch)
  const program = (await ui.owner.ok(PG, launch)).id
  await ui.owner.no(409, PG, launch)
  assert.equal((await view(ui.owner)).plans.find(p => p.id === id).linked.program, program)
  await ui.owner.ok(D, { action: 'withdraw', club: ui.club, id, revision: plan.revision })
  assert.equal((await view(ui.member)).feed.length, 0)
})
test('ملف النادي: يقرؤه المسجل، ويعدّله قائده فقط', async () => {
  const url = '/api/nasj/club/' + ui.club
  await ui.member.no(403, url, { goals: 'x' })
  await ui.owner.no(422, url, { email: 'غلط' })
  await ui.owner.ok(url, { goals: 'ننمي مهارات التصوير', email: 'club@gmail.com', phone: '+966 500000000' })
  const seen = await stranger.ok(url)
  assert.equal(seen.profile.goals, 'ننمي مهارات التصوير'); assert.equal(seen.member, false); assert.equal(seen.canEdit, false)
  assert.equal((await ui.owner.ok(url)).canEdit, true)
  await stranger.no(404, '/api/nasj/club/unknown')
})
test('حضور الاجتماع: رمز قصير يكتبه العضو ولا يراه', async () => {
  const D = '/api/nasj/do', day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date())
  const club = (await founder.ok(D, { action: 'club', title: 'نادي الحضور' })).id
  await founder.ok(D, { action: 'member', club, scope: club, email: 'member.ui@gmail.com', position: 'عضو' })
  const { id } = await founder.ok(D, { action: 'new', club, kind: 'meeting', scope: club, title: 'اجتماع اليوم', description: '', due: day, start: '18:00' })
  const rec = async b => (await b.ok('/api/nasj/state?club=' + club)).records.find(r => r.id === id).body
  const { code } = await rec(founder)
  assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/)
  assert.equal((await rec(ui.member)).code, undefined)
  await ui.member.no(403, D, { action: 'attend', club, id, rev: 1, code: 'AAAAAAAA' })
  await ui.member.ok(D, { action: 'attend', club, id, rev: 1, code: ' ' + code.toLowerCase() })
  assert.equal((await rec(ui.member)).attendance.length, 1)
})
test('لوحة النادي: أرقامها بتفاصيلها، ولا تظهر لغير المدير', async () => {
  const D = '/api/nasj/do', day = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(Date.now() + n * 864e5))
  const club = (await founder.ok(D, { action: 'club', title: 'نادي اللوحة' })).id
  await founder.ok(D, { action: 'member', club, scope: club, email: 'member.ui@gmail.com', position: 'عضو' })
  await founder.ok(D, { action: 'new', club, kind: 'meeting', scope: club, title: 'اجتماع قادم', description: '', due: day(2), start: '18:00' })
  await founder.ok(D, { action: 'new', club, kind: 'partner', scope: club, title: 'راعي الضيافة' })
  await founder.ok('/api/nasj/activities', { action: 'create', club, scope: club, type: 'workshop', topics: [], title: 'ورشة', day: day(3), speakers: 'خالد العمري، هند الحربي' })
  const full = await founder.ok('/api/nasj/dashboard?club=' + club)
  assert.equal(full.manager, true)
  assert.deepEqual(full.speakers.map(x => x.name).sort(), ['خالد العمري', 'هند الحربي'].sort())
  assert.equal(full.partners.length, 1)
  assert.deepEqual(full.upcoming.map(x => x.kind), ['اجتماع', 'نشاط'])
  const plain = await ui.member.ok('/api/nasj/dashboard?club=' + club)
  assert.equal(plain.manager, false); assert.equal(plain.partners, undefined); assert.equal(plain.speakers, undefined)
  // أسماء المشاركين للمدير فقط، بلا بريد
  const rows = (await ix.owner.ok('/api/nasj/dashboard?club=' + ix.club)).participants.rows
  assert.ok(rows.length && rows.every(r => r.names.length >= Math.min(1, r.registered)))
  assert.ok(!JSON.stringify(rows).includes('@'))
  await stranger.no(404, '/api/nasj/dashboard?club=' + club)
  await stranger.no(404, '/api/nasj/gallery?club=' + club)
  assert.deepEqual((await founder.ok('/api/nasj/gallery?club=' + club)).items, [])
  assert.ok((await ui.owner.ok('/api/nasj/gallery?club=' + ui.club)).items.every(i => i.url.startsWith('/api/nasj/')))
})
test('المجتمع: لا يظهر منشور ولا تعليق قبل موافقة المنشئ، والصور لمن يحق له', async () => {
  const P = '/api/nasj/plus'
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9])
  const up = async (b, bytes) => b.upload({}, 'a.jpg', bytes, '/api/nasj/plus/photo')
  assert.equal((await up(ui.member, new TextEncoder().encode('<svg onload=x>'))).status, 422)
  const sent = await up(ui.member, jpeg); assert.equal(sent.status, 200, JSON.stringify(sent))
  const photo = sent.id
  await stranger.no(422, P, { op: 'add', kind: 'skill', data: { title: 'سرقة', what: 'صورة غيري', photos: [photo] } })
  const skill = (await ui.member.ok(P, { op: 'add', kind: 'skill', data: { title: 'تصوير', what: 'غطيت ورشة', photos: [photo] } })).id
  assert.deepEqual((await ui.member.ok(P)).items.find(i => i.id === skill).data.photos, [photo])
  assert.equal((await ui.member.get('/api/nasj/plus/photo/' + photo)).status, 200)
  assert.equal((await stranger.get('/api/nasj/plus/photo/' + photo)).status, 404)
  const made = await ui.member.ok(P, { op: 'add', kind: 'post', data: { type: 'إنجاز', title: 'أول تغطية', photos: [photo] } })
  assert.equal(made.pending, true)
  const sees = async b => (await b.ok(P)).items.find(i => i.id === made.id)
  assert.equal((await sees(ui.member)).data.mod, 'pending')
  assert.equal(await sees(stranger), undefined)
  assert.equal(await sees(ui.owner), undefined)  // حتى قائد النادي لا يعتمد المجتمع
  await ui.member.no(403, P, { op: 'moderate', id: made.id, approve: true })
  await ui.owner.no(404, P, { op: 'moderate', id: made.id, approve: true })
  await ui.member.no(422, P, { op: 'like', id: made.id })
  await founder.ok(P, { op: 'moderate', id: made.id, approve: true })
  assert.equal((await sees(stranger)).data.mod, 'approved')
  assert.equal((await stranger.get('/api/nasj/plus/photo/' + photo)).status, 200)
  const talk = (await stranger.ok(P, { op: 'add', kind: 'comment', data: { parent: made.id, body: 'مبروك' } })).id
  const comment = async b => (await b.ok(P)).items.find(i => i.id === talk)
  assert.equal(await comment(ui.member), undefined)
  await founder.ok(P, { op: 'moderate', id: talk, approve: false })
  assert.equal((await comment(stranger)).data.mod, 'rejected'); assert.equal(await comment(ui.member), undefined)
  await stranger.no(403, P, { op: 'add', kind: 'news', data: { title: 'x', body: 'y' } })
  await ui.member.ok(P, { op: 'add', kind: 'project', data: { title: 'مشروعي', source: 'عمل شخصي' } })
  assert.ok(!(await founder.ok(P)).items.some(i => i.kind === 'project'))
})
test('الهاكاثونات: اهتمام بلا تكرار، اقتراح برابط رسمي، والمتابعة للمنشئ فقط', async () => {
  const H = '/api/nasj/hackathons', one = await signup('hk1@gmail.com'), two = await signup('hk2@gmail.com')
  assert.equal((await new Browser().req(H)).status, 401)
  assert.deepEqual(await one.ok(H).then(r => [r.on, r.interested]), [true, false])
  await one.ok(H, { action: 'interest' }); await one.ok(H, { action: 'interest' })
  assert.equal((await one.ok(H)).interested, true)
  for (const bad of ['', 'javascript:alert(1)', 'http://example.com/h', 'https://u:p@example.com', 'https://localhost/x', 'x'])
    await one.no(422, H, { action: 'suggest', url: bad })
  await one.ok(H, { action: 'suggest', url: 'https://www.example.com/hack/', note: 'جميل' })
  await one.no(409, H, { action: 'suggest', url: 'https://example.com/hack' })
  await two.ok(H, { action: 'suggest', url: 'https://example.com/hack#x' })
  await one.no(404, H + '?manage=1'); await one.no(404, H + '?export=1')
  await one.no(404, H, { action: 'review', id: 'x', state: 'accepted' })
  const m = await founder.ok(H + '?manage=1')
  assert.equal(m.interested, 1); assert.ok(m.viewers >= 1); assert.equal(m.tips.length, 2); assert.equal(m.tips[0].times, 2)
  await founder.ok(H, { action: 'review', id: m.tips[0].id, state: 'accepted' })
  await founder.no(422, H, { action: 'review', id: m.tips[0].id, state: 'boom' })
  await founder.no(404, H, { action: 'review', id: 'nope', state: 'new' })
  const file = await founder.get(H + '?export=1')
  assert.match(await file.text(), /hk1@gmail\.com/)
  assert.ok((await db.prepare("SELECT count(*) n FROM security_log WHERE kind='hack_export'").first()).n >= 1)
  await one.ok(H, { action: 'interest', on: false })
  assert.equal((await one.ok(H)).interested, false)
  const cfg = JSON.stringify({ features: { hackathons: { on: false, clubs: [] } } })
  await db.prepare("INSERT OR REPLACE INTO platform_settings VALUES('config',?)").bind(cfg).run()
  await one.no(503, H, { action: 'interest' })
  assert.equal((await one.ok(H)).on, false)
  assert.equal((await new Browser().ok('/api/nasj/session')).hackathons, false)
  await db.prepare("DELETE FROM platform_settings WHERE key='config'").run()
})
test('تصفح أكثر من ٢٠٠ تحدٍ بنفس التاريخ مع بقاء النتيجة القديمة', async () => {
  await tc.s1.no(422, CH + '?cursor=bad')
  await db.prepare(`WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<205)
    INSERT INTO challenges(id,issuer,title,due) SELECT printf('abcde%08x',n),?,'page','2099-12-31' FROM seq`).bind(rep.id).run()
  try {
    const seen = new Set()
    let next = '', found = false
    do {
      const page = await tc.s1.ok(CH + '?cursor=' + encodeURIComponent(next))
      assert.ok(page.items.length <= 50)
      for (const item of page.items) {
        if (item.id === tc.id && item.entered && item.total != null) found = true
        if (item.title === 'page') { assert.ok(!seen.has(item.id)); seen.add(item.id) }
      }
      next = page.next
    } while (next)
    assert.equal(seen.size,205); assert.ok(found)
  } finally {
    await db.prepare("DELETE FROM challenges WHERE title='page' AND due='2099-12-31'").run()
  }
})
let failed = 0
for (const [name, fn] of tests) {
  try { await fn(); console.log('✓', name) } catch (e) { failed++; console.log('✗', name, '\n ', e.message) }
}
console.log(`${tests.length - failed}/${tests.length} مجموعات، ${checks} حالة رفض تحققنا منها`)
console.log(`أعلى عدد استعلامات في طلب واحد: ${worst.n} (${worst.path})`)
await mf.dispose()
process.exit(failed ? 1 : 0)
