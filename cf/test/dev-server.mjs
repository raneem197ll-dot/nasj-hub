// خادم تجربة محلي فقط: Worker وD1 وKV والملفات الثابتة داخل workerd، ومفتاح Google مقلّد.
// المنفذ 8788 للموقع، و8789 يصدر رموز دخول تجريبية للاختبار. لا يُنشر ولا يُستعمل في الإنتاج.
import miniflare from 'miniflare'
import { build } from 'esbuild'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { webcrypto as crypto } from 'node:crypto'

const { Miniflare, Response } = miniflare
const PORT = Number(process.env.PORT ?? 8788), ORIGIN = `http://localhost:${PORT}`
const out = await build({ entryPoints: ['src/index.ts'], bundle: true, format: 'esm', write: false, target: 'es2022' })
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' }
const mf = new Miniflare({
  host: '127.0.0.1', port: PORT, modules: true, script: out.outputFiles[0].text, compatibilityDate: '2026-08-01',
  d1Databases: { DB: 'dev' }, kvNamespaces: ['FILES'], bindings: { NASJ_URL: ORIGIN, GOOGLE_CLIENT_ID: 'dev-client', MICROSOFT_CLIENT_ID: 'dev-ms', MFA_KEY: 'dev-only-mfa-key-not-for-production' },
  assets: { directory: 'public', binding: 'ASSETS', routerConfig: { has_user_worker: true, static_routing: { user_worker: ['/api/*', '/verify/*', '/p/*'] } } },
  outboundService: () => new Response(JSON.stringify({ keys: [jwk] }), { headers: { 'content-type': 'application/json' } }),
})
const db = await mf.getD1Database('DB')
for (const f of readdirSync('migrations').sort())
  for (const q of readFileSync('migrations/' + f, 'utf8').replace(/--.*$/gm, '').split(';').map(x => x.trim()).filter(Boolean)) await db.prepare(q).run()
const invite = Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from('dev-invite'))).toString('hex')
await db.prepare('INSERT INTO founder_invites VALUES(?,?,?,NULL)').bind(invite, 'founder@gmail.com', Math.floor(Date.now() / 1000) + 86400).run()

const b64 = x => Buffer.from(x).toString('base64url')
createServer(async (req, res) => {
  const email = new URL(req.url, 'http://x').searchParams.get('email')
  const now = Math.floor(Date.now() / 1000)
  const head = b64(JSON.stringify({ alg: 'RS256', kid: 'k1' })) + '.' + b64(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'dev-client', sub: 'sub-' + email, email, email_verified: true, name: '', exp: now + 600 }))
  res.end(head + '.' + b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, Buffer.from(head))))
}).listen(PORT + 1, '127.0.0.1')
await mf.ready
console.log('NASJ dev', ORIGIN)
