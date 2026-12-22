import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks, stripTypeScriptTypes } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { runInNewContext } from 'node:vm'

const check = file => readFileSync(new URL(file, import.meta.url), 'utf8')
for (const file of ['auth.ts', 'index.ts']) stripTypeScriptTypes(check('../src/' + file))
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './http' && context.parentURL?.endsWith('/email-login.ts')) return next('./http.ts', context)
    return next(specifier, context)
  },
})
const mail = await import('../src/email-login.ts')
const sqlite = new DatabaseSync(':memory:')
sqlite.exec(check('../migrations/0017_email_login.sql'))
const DB = { prepare(query) {
  return { bind(...params) {
    return {
      run: async () => ({ meta: { changes: Number(sqlite.prepare(query).run(...params).changes) } }),
      first: async () => sqlite.prepare(query).get(...params) ?? null,
    }
  } }
} }
const env = { DB, NASJ_URL: 'https://preview.example.org', NASJ_EMAIL_FROM: 'Nasj <login@mail.example.org>', RESEND_API_KEY: 'mock' }
const req = new Request(env.NASJ_URL, { headers: { 'cf-connecting-ip': '192.0.2.1' } })
const sent = []
globalThis.fetch = async (url, options) => {
  assert.equal(url, 'https://api.resend.com/emails')
  sent.push(JSON.parse(options.body))
  return new Response('{}')
}
assert.equal(mail.enabled({ ...env, RESEND_API_KEY: '' }), false)
await assert.rejects(mail.request({ ...env, RESEND_API_KEY: '' }, req, 'test@example.org'), { status: 503 })
await assert.rejects(mail.request(env, req, 'invalid'), { status: 422 })
assert.deepEqual(await mail.request(env, req, 'Test@Example.org'), { ok: true })
assert.deepEqual(await mail.request(env, req, 'test@example.org'), { ok: true })
assert.equal(sent.length, 1)
assert.deepEqual(sent[0].to, ['test@example.org'])
const url = new URL(sent[0].text.split('\n\n').at(-1))
assert.equal(url.origin, env.NASJ_URL)
const token = new URLSearchParams(url.hash.slice(1)).get('nasj-email')
assert.match(token, /^[a-f0-9]{64}$/)
const link = await mail.inspect(env, token)
assert.notEqual(link.id, token)
assert.equal(link.email, 'test@example.org')
const race = await Promise.allSettled([mail.consume(env, link.id), mail.consume(env, link.id)])
assert.equal(race.filter(r => r.status === 'fulfilled').length, 1)
await assert.rejects(mail.inspect(env, token), { status: 401 })
assert.equal(sqlite.prepare('SELECT email FROM email_login_links').get().email, '')
await mail.request(env, req, 'expired@example.org')
const expired = new URLSearchParams(new URL(sent.at(-1).text.split('\n\n').at(-1)).hash.slice(1)).get('nasj-email')
sqlite.prepare('UPDATE email_login_links SET requested_at=0 WHERE email=?').run('expired@example.org')
await assert.rejects(mail.inspect(env, expired), { status: 401 })
globalThis.fetch = async () => new Response('{}', { status: 429 })
await assert.rejects(mail.request(env, req, 'unavailable@example.org'), { status: 503 })
const html = check('../../public/index.html')
const bootstrap = html.match(/<head><script>([\s\S]*?)<\/script>/)?.[1]
const view = {}
runInNewContext(bootstrap, {
  URLSearchParams,
  location: { hash: url.hash },
  history: { replaceState(_state, _title, path) { view.path = path } },
  window: view,
})
assert.equal(view.nasjEmailReturn, token)
assert.equal(view.path, '/?view=overview')
console.log('Email login tests passed')
