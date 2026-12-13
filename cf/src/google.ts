// التحقق من هوية Google على الخادم: التوقيع والجمهور والمصدر والصلاحية وتأكيد البريد.
import { Env, Fail, need, now } from './http'
export interface Identity { sub: string; email: string; name: string }
const CERTS = 'https://www.googleapis.com/oauth2/v3/certs'
let cache: { keys: (JsonWebKey & { kid: string })[]; until: number } | undefined

const bytes = (s: string) => new Uint8Array(Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))
const part = (s: string) => JSON.parse(new TextDecoder().decode(bytes(s)))

async function keys(refresh: boolean) {
  if (refresh || !cache || cache.until < now()) {
    const r = await fetch(CERTS)
    need(r.ok, 'تعذر الاتصال بخدمة Google، أعيدوا المحاولة', 503)
    cache = { keys: ((await r.json()) as any).keys, until: now() + 3600 }
  }
  return cache!.keys
}

export async function verify(env: Env, token: string): Promise<Identity> {
  need(env.GOOGLE_CLIENT_ID, 'الدخول بحساب Google لم يُفعّل بعد', 503)
  const bad = () => new Fail(401, 'تعذر التحقق من حساب Google')
  let head: any, body: any, sig: ReturnType<typeof bytes>, signed: Uint8Array<ArrayBuffer>
  try {
    const [h, p, s, extra] = token.split('.')
    if (!s || extra !== undefined) throw 0
    head = part(h); body = part(p); sig = bytes(s); signed = new TextEncoder().encode(h + '.' + p)
  } catch { throw bad() }
  if (head.alg !== 'RS256') throw bad()
  let jwk = (await keys(false)).find(k => k.kid === head.kid)
  if (!jwk) jwk = (await keys(true)).find(k => k.kid === head.kid)
  if (!jwk) throw bad()
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, signed))) throw bad()
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(body.iss) || body.aud !== env.GOOGLE_CLIENT_ID) throw bad()
  if (!(body.exp > now() - 30) || body.email_verified !== true || typeof body.sub !== 'string' || typeof body.email !== 'string') throw bad()
  return { sub: body.sub, email: body.email.toLowerCase(), name: String(body.name ?? '') }
}
