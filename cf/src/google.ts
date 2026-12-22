// التحقق من هوية Google على الخادم: التوقيع والجمهور والمصدر والصلاحية وتأكيد البريد.
import { Env, Fail, need, now } from './http'
export interface Identity { sub: string; email: string; name: string }
const CERTS = 'https://www.googleapis.com/oauth2/v3/certs'
const MS_CERTS = 'https://login.microsoftonline.com/common/discovery/v2.0/keys'
const caches = new Map<string, { keys: (JsonWebKey & { kid: string })[]; until: number }>()

const bytes = (s: string) => new Uint8Array(Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))
const part = (s: string) => JSON.parse(new TextDecoder().decode(bytes(s)))

async function keys(refresh: boolean, url = CERTS) {
  let cache = caches.get(url)
  if (refresh || !cache || cache.until < now()) {
    const r = await fetch(url)
    need(r.ok, 'تعذر الاتصال بخدمة الدخول، أعيدوا المحاولة', 503)
    cache = { keys: ((await r.json()) as any).keys, until: now() + 3600 }
    caches.set(url, cache)
  }
  return cache.keys
}

/** التوقيع فقط: يعيد محتوى الرمز إن كان موقّعًا بمفتاح المزوّد. */
async function signed(token: string, url: string, fail: () => Fail) {
  let head: any, body: any, sig: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>
  try {
    const [h, p, s, extra] = token.split('.')
    if (!s || extra !== undefined) throw 0
    head = part(h); body = part(p); sig = bytes(s); data = new TextEncoder().encode(h + '.' + p)
  } catch { throw fail() }
  if (head.alg !== 'RS256') throw fail()
  let jwk = (await keys(false, url)).find(k => k.kid === head.kid)
  if (!jwk) jwk = (await keys(true, url)).find(k => k.kid === head.kid)
  if (!jwk) throw fail()
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, data))) throw fail()
  return body
}

/**
 * مايكروسوفت: يأتي البريد من الحساب نفسه فلا يُكتب باليد. الهوية = المستأجر + المعرّف الثابت،
 * والنونس يربط الرمز بمحاولة الدخول التي بدأها هذا المتصفح.
 */
export async function verifyMicrosoft(env: Env, token: string, nonce: string): Promise<Identity> {
  need(env.MICROSOFT_CLIENT_ID, 'الدخول بحساب مايكروسوفت لم يُفعّل بعد', 503)
  const bad = () => new Fail(401, 'تعذر التحقق من حساب مايكروسوفت')
  const body = await signed(token, MS_CERTS, bad)
  const tenant = typeof body.tid === 'string' && /^[0-9a-f-]{36}$/i.test(body.tid) ? body.tid : ''
  if (!tenant || body.iss !== `https://login.microsoftonline.com/${tenant}/v2.0` || body.aud !== env.MICROSOFT_CLIENT_ID) throw bad()
  if (!(body.exp > now() - 30) || !nonce || body.nonce !== nonce) throw bad()
  const who = String(body.oid ?? body.sub ?? '')
  need(who, 'تعذر التحقق من حساب مايكروسوفت', 401)
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'حساب مايكروسوفت هذا بلا بريد. استخدموا حسابًا فيه بريد أو سجلوا بحساب Google', 422)
  return { sub: `ms:${tenant}:${who}`, email, name: String(body.name ?? '') }
}

export async function verify(env: Env, token: string, nonce = ''): Promise<Identity> {
  need(env.GOOGLE_CLIENT_ID, 'الدخول بحساب Google لم يُفعّل بعد', 503)
  const bad = (why = 'sig') => Object.assign(new Fail(401, 'تعذر التحقق من حساب Google'), { why })
  const body = await signed(token, CERTS, () => bad('sig'))
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(body.iss)) throw bad('iss')
  if (body.aud !== env.GOOGLE_CLIENT_ID) throw bad('aud')
  if (!(body.exp > now() - 30)) throw bad('exp')
  if (body.email_verified !== true || typeof body.sub !== 'string' || typeof body.email !== 'string') throw bad('email')
  if (nonce && body.nonce !== nonce) throw bad('nonce')
  return { sub: body.sub, email: body.email.toLowerCase(), name: String(body.name ?? '') }
}

