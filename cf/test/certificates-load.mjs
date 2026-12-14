// يشغّل الـWorker داخل workerd الحقيقي محليًا مع D1، ويحاكي مفاتيح Google بمفتاح اختبار.
import miniflare from 'miniflare'
const { Miniflare, Response: MfResponse, FormData } = miniflare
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
  d1Databases: { DB: 'nasj-test' }, kvNamespaces: ['FILES'], bindings: { NASJ_URL: ORIGIN, GOOGLE_CLIENT_ID: CLIENT, COUNT_QUERIES: '1' },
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
    const q = Number(r.headers.get('x-queries') ?? 0)
    if (q > worst.n) worst = { n: q, path: path + ' ' + (body?.action ?? '') }
    const type = r.headers.get('content-type') ?? ''
    return { status: r.status, ...(type.includes('json') ? await r.json() : { text: await r.text() }) }
  }
  async upload(fields, name, bytes) {
    const form = new FormData()
    for (const [k, v] of Object.entries(fields)) form.set(k, v)
    form.set('file', new File([bytes], name))
    const r = await mf.dispatchFetch(ORIGIN + '/api/nasj/files', { method: 'POST', headers: { cookie: this.cookie, 'x-nasj': '1', origin: ORIGIN }, body: form })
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


// قياس إصدار ٥٠ و١٠٠ و٥٠٠ و١٠٠٠ شهادة على D1 وKV داخل workerd. التخزين محلي، والأرقام ليست من حساب Cloudflare.
let sum = { q: 0, rows: 0, written: 0, requests: 0, maxQ: 0, slow: 0 }
const call = async (b, path, data) => {
  const t = performance.now()
  const r = await mf.dispatchFetch(ORIGIN + path, { method: data ? 'POST' : 'GET', headers: { cookie: b.cookie, ...(data && { 'x-nasj': '1', origin: ORIGIN, 'content-type': 'application/json' }) }, body: data && JSON.stringify(data) })
  const d = await r.json(), ms = performance.now() - t, q = +r.headers.get('x-queries')
  assert.equal(r.status, 200, path + ' ' + JSON.stringify(d))
  sum.requests++; sum.q += q; sum.rows += +r.headers.get('x-rows'); sum.written += +r.headers.get('x-written'); sum.maxQ = Math.max(sum.maxQ, q); sum.slow = Math.max(sum.slow, ms)
  return d
}
const size = async () => (await db.prepare('SELECT 1').all()).meta.size_after
await founderInvite('load-invite', 'founder@gmail.com')
boss = await signup('founder@gmail.com', { kind: 'founder', studentId: '4400', phone: '0500000000', invite: 'load-invite' }, 'سارة أحمد القحطاني')
const club = (await boss.ok(A, { action: 'club', name: 'نادي القياس', owner: 'founder@gmail.com' })).id
// نصف المشاركين لهم حسابات
for (let i = 0; i < 500; i++) await db.prepare('INSERT INTO users(id,email,name) VALUES(?,?,?)').bind('load' + i, `p${i * 2}@gmail.com`, 'مشارك رقم ' + i * 2).run()
const table = []
for (const n of [50, 100, 500, 1000]) {
  sum = { q: 0, rows: 0, written: 0, requests: 0, maxQ: 0, slow: 0 }
  const before = await size(), started = performance.now()
  const made = await call(boss, '/api/nasj/certificates', { action: 'draft', club, scope: club, title: 'شهادة قياس ' + n, program: 'برنامج ' + n, date: '2026-12-01', request: crypto.randomUUID() })
  for (let i = 0; i < n; i += 250) await call(boss, '/api/nasj/certificates', { action: 'add', id: made.id, rows: Array.from({ length: Math.min(250, n - i) }, (_, j) => ({ position: i + j, name: 'مشارك رقم ' + (i + j), email: `p${i + j}@gmail.com` })) })
  const k = await call(boss, `/api/nasj/certificates/${made.id}/check`)
  const t = performance.now()
  const done = await call(boss, '/api/nasj/certificates', { action: 'approve', id: made.id, skip: [], again: [] })
  const approveMs = performance.now() - t
  assert.equal(done.count, n); assert.equal(k.rows.length, n)
  table.push({ 'شهادات': n, 'طلبات': sum.requests, 'استعلامات': sum.q, 'أعلى/طلب': sum.maxQ, 'صفوف مقروءة': sum.rows, 'صفوف مكتوبة': sum.written, 'KB في D1': Math.round((await size() - before) / 1024), 'اعتماد ms': Math.round(approveMs), 'الكل ms': Math.round(performance.now() - started) })
  const again = await call(boss, '/api/nasj/certificates', { action: 'approve', id: made.id, skip: [], again: [] })
  assert.equal(again.count, n); assert.equal(again.repeated, true)
}
console.table(table)
const total = (await db.prepare('SELECT count(*) n FROM certificates').first()).n
assert.equal(total, 1650)
const kv = await mf.getKVNamespace('FILES'); console.log('مفاتيح KV بعد إصدار', total, 'شهادة دون قالب:', (await kv.list()).keys.length)
await mf.dispose()
