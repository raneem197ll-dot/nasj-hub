// يشغّل الـWorker داخل workerd الحقيقي محليًا مع D1، ويحاكي مفاتيح Google بمفتاح اختبار.
import { Miniflare, Response as MfResponse } from 'miniflare'
import { build } from 'esbuild'
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { webcrypto as crypto } from 'node:crypto'

const ORIGIN = 'https://nasj.test', CLIENT = 'test-client'
const out = await build({ entryPoints: ['src/index.ts'], bundle: true, format: 'esm', write: false, target: 'es2022' })
const rsa = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }
const pair = await crypto.subtle.generateKey(rsa, true, ['sign', 'verify'])
const forger = await crypto.subtle.generateKey(rsa, true, ['sign', 'verify'])
const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' }

const mf = new Miniflare({
  modules: true, script: out.outputFiles[0].text, compatibilityDate: '2026-08-01',
  d1Databases: { DB: 'nasj-test' }, bindings: { NASJ_URL: ORIGIN, GOOGLE_CLIENT_ID: CLIENT },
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

class Browser {
  cookie = ''
  async req(path, body, headers = {}) {
    const h = { ...(this.cookie && { cookie: this.cookie }), ...(body && { 'x-nasj': '1', origin: ORIGIN, 'content-type': 'application/json' }), ...headers }
    const r = await mf.dispatchFetch(ORIGIN + path, { method: body ? 'POST' : 'GET', headers: h, body: body && JSON.stringify(body) })
    const set = r.headers.get('set-cookie')
    if (set) { this.cookie = set.split(';')[0]; this.flags = set }
    return { status: r.status, ...(await r.json()) }
  }
  async ok(path, body, headers) { const r = await this.req(path, body, headers); assert.equal(r.status, 200, path + ' ' + JSON.stringify(body) + ' → ' + JSON.stringify(r)); return r }
  async no(status, path, body, headers) { const r = await this.req(path, body, headers); assert.equal(r.status, status, path + ' ' + JSON.stringify(body) + ' → ' + JSON.stringify(r)); checks++; return r }
}
const G = '/api/nasj/auth/google', C = '/api/nasj/companies', A = '/api/nasj/access', NAME = 'نورة سعد العتيبي'
let checks = 0
const tests = [], test = (name, fn) => tests.push([name, fn])
async function signup(email, extra = {}, name = NAME) {
  const b = new Browser()
  await b.ok(G, { credential: await token(email, name), kind: 'student', name, ...extra })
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
    await b.no(401, G, { credential: bad, kind: 'student', name: NAME })
  assert.equal(b.cookie, '')
})
test('رفض الطلبات من خارج الموقع', async () => {
  const b = new Browser(), credential = await token('x@gmail.com', NAME)
  await b.no(403, G, { credential }, { origin: 'https://evil.test' })
  await b.no(403, G, { credential }, { 'x-nasj': '0' })
  await b.no(401, C); await b.no(401, A + '?club=1')
})
test('تسجيل الطالب وقيود البريد والاسم', async () => {
  const b = new Browser()
  await b.no(422, G, { credential: await token('a@ut.edu.sa', NAME), kind: 'student', name: NAME })
  await b.no(422, G, { credential: await token('a@gmail.com', NAME), kind: 'student', name: 'نورة العتيبي' })
  await b.no(422, G, { credential: await token('a@gmail.com', NAME), kind: 'admin', name: NAME })
  assert.equal((await b.ok(G, { credential: await token('a@gmail.com', NAME) })).needsSignup, true)
  student = await signup('student@gmail.com')
  assert.match(student.flags, /HttpOnly; SameSite=Strict.*Secure/)
  const again = new Browser(); await again.ok(G, { credential: await token('student@gmail.com', 'x') })
  assert.equal((await again.ok('/api/nasj/session')).user.id, student.id)
})
test('حساب المنشئ بدعوة واحدة لبريد محدد', async () => {
  await founderInvite('secret-1', 'founder@gmail.com'); await founderInvite('old', 'late@gmail.com', -1)
  const b = new Browser(), body = async (email, invite) => ({ credential: await token(email, NAME), kind: 'founder', name: NAME, invite })
  await b.no(403, G, await body('other@gmail.com', 'secret-1'))
  await b.no(403, G, await body('late@gmail.com', 'old'))
  await b.no(403, G, await body('founder@gmail.com', 'wrong'))
  assert.equal((await db.prepare("SELECT count(*) n FROM users WHERE email IN ('other@gmail.com','late@gmail.com','founder@gmail.com')").first()).n, 0)
  founder = await signup('founder@gmail.com', { kind: 'founder', invite: 'secret-1' })
  assert.equal((await founder.ok('/api/nasj/session')).user.founder, true)
  assert.equal((await student.ok('/api/nasj/session')).user.founder, false)
})
test('الشركات مخفية حتى يفتحها المنشئ', async () => {
  const b = new Browser()
  await b.no(403, G, { credential: await token('rep@acme.sa', NAME), kind: 'company', name: NAME })
  assert.equal((await student.ok(C)).visible, false)
  await student.no(404, C, { action: 'apply' })
  await student.no(404, C, { action: 'toggle', open: true })
  await founder.ok(C, { action: 'toggle', open: true })
})
test('مسؤول الشركة: تسجيل ثم طلب ثم اعتماد المنشئ', async () => {
  const b = new Browser()
  await b.no(422, G, { credential: await token('rep@gmail.com', NAME), kind: 'company', name: NAME })
  rep = await signup('rep@acme.sa', { kind: 'company' })
  const form = { action: 'apply', company: 'شركة أكمي', sector: 'صناعة', rep: NAME, title: 'مديرة الموارد' }
  const { id } = await rep.ok(C, form)
  await rep.no(409, C, form)
  assert.equal((await rep.ok(C)).firms.length, 0)
  await rep.no(404, C, { action: 'decide', id, approve: true, confirm: 'rep@acme.sa' })
  await founder.no(422, C, { action: 'decide', id, approve: true, confirm: 'else@acme.sa' })
  assert.equal((await founder.ok(C)).pending.length, 1)
  await founder.ok(C, { action: 'decide', id, approve: true, confirm: 'rep@acme.sa' })
  await founder.no(404, C, { action: 'decide', id, approve: true, confirm: 'rep@acme.sa' })
  const s = await rep.ok(C)
  assert.equal(s.firms[0].role, 'admin'); assert.equal(s.firms[0].roleName, 'مدير الشركة'); assert.equal(s.firms.length, 1)
})
test('دعوة المقيّمين وحدود أدوارهم', async () => {
  const firm = rep.id, invite = { action: 'invite', firm, email: 'rev@acme.sa', role: 'reviewer' }
  await rep.no(422, C, { ...invite, email: 'rev@gmail.com' })
  await rep.no(422, C, { ...invite, role: 'owner' })
  await rep.no(422, C, { ...invite, role: '__proto__' })
  await student.no(404, C, invite)
  const code = new URL((await rep.ok(C, invite)).url).searchParams.get('invite')
  const intruder = await signup('intruder@acme.sa', { kind: 'company' })
  await intruder.no(403, C, { action: 'accept', code })
  reviewer = await signup('rev@acme.sa', { kind: 'company' })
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
  role = (await boss.ok(A, { action: 'role', club, name: 'قائد', rights: ['view', 'add', 'members', 'roles'] })).id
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

let failed = 0
for (const [name, fn] of tests) {
  try { await fn(); console.log('✓', name) } catch (e) { failed++; console.log('✗', name, '\n ', e.message) }
}
console.log(`${tests.length - failed}/${tests.length} مجموعات، ${checks} حالة رفض تحققنا منها`)
await mf.dispose()
process.exit(failed ? 1 : 0)
