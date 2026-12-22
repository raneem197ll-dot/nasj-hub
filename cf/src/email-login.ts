import { type Env, Fail, digest, need, now, one, run, txt, uid } from './http'

const lifetime = 900
const invalid = 'رابط الدخول غير صالح أو منتهي. اطلبوا رابطًا جديدًا.'

export function enabled(env: Env) {
  return Boolean(env.RESEND_API_KEY?.trim() && env.NASJ_EMAIL_FROM?.trim() && env.NASJ_URL.startsWith('https://'))
}

export async function request(env: Env, req: Request, value: unknown) {
  need(enabled(env), 'الدخول بالبريد غير متاح حاليًا. جرّبوا Google.', 503)
  const email = txt(value, 254).toLowerCase()
  need(/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(email), 'أدخلوا بريدًا إلكترونيًا صحيحًا.', 422)

  const stamp = now()
  const day = stamp - stamp % 86400
  const month = new Date(stamp * 1000).toISOString().slice(0, 7)
  const monthStart = Date.parse(month + '-01T00:00:00Z') / 1000
  const token = uid(32)
  const id = await digest(token)
  const emailHash = await digest(email)
  const ip = await digest(req.headers.get('cf-connecting-ip') ?? 'unknown')
  await run(env.DB, 'DELETE FROM email_login_links WHERE requested_at < ?', monthStart - 3600)
  await run(env.DB, "UPDATE email_login_links SET email='' WHERE requested_at<=? AND email<>''", stamp - lifetime)
  const reservation = await run(env.DB, `
    INSERT INTO email_login_links(digest,email,email_hash,ip_hash,requested_at)
    SELECT ?,?,?,?,?
    WHERE (SELECT count(*) FROM email_login_links WHERE requested_at >= ?) < 80
      AND (SELECT count(*) FROM email_login_links WHERE requested_at >= ?) < 2500
      AND (SELECT count(*) FROM email_login_links WHERE email_hash=? AND requested_at >= ?) < 3
      AND (SELECT count(*) FROM email_login_links WHERE email_hash=? AND requested_at >= ?) = 0
      AND (SELECT count(*) FROM email_login_links WHERE ip_hash=? AND requested_at >= ?) < 15
  `, id, email, emailHash, ip, stamp, day, monthStart, emailHash, stamp - 3600, emailHash, stamp - 60, ip, stamp - 3600)
  if (!reservation.meta.changes) return { ok: true }

  const link = new URL('/?view=overview', env.NASJ_URL)
  link.hash = new URLSearchParams({ 'nasj-email': token }).toString()
  try {
    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + env.RESEND_API_KEY,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'nasj-login/' + id,
      },
      body: JSON.stringify({
        from: env.NASJ_EMAIL_FROM,
        to: [email],
        subject: 'رابط الدخول إلى نسج',
        text: 'افتحوا الرابط للمتابعة إلى نسج ثم اضغطوا تأكيد الدخول. ينتهي الرابط بعد ١٥ دقيقة ويعمل مرة واحدة. تجاهلوا الرسالة إذا لم تطلبوا الدخول.\n\n' + link.href,
      }),
      signal: AbortSignal.timeout(8000),
    })
    need(result.ok, 'تعذر إرسال الرابط الآن. جرّبوا لاحقًا أو تابعوا بحساب Google.', 503)
  } catch {
    throw new Fail(503, 'تعذر إرسال الرابط الآن. جرّبوا لاحقًا أو تابعوا بحساب Google.')
  }
  return { ok: true }
}

export async function inspect(env: Env, value: unknown) {
  need(enabled(env), 'الدخول بالبريد غير متاح حاليًا.', 503)
  need(typeof value === 'string' && /^[a-f0-9]{64}$/.test(value), invalid, 401)
  const id = await digest(value)
  const row = await one<{ email: string }>(env.DB,
    'SELECT email FROM email_login_links WHERE digest=? AND consumed_at IS NULL AND requested_at > ?',
    id, now() - lifetime)
  need(row, invalid, 401)
  return { id, email: row.email }
}

export async function consume(env: Env, id: string) {
  const stamp = now()
  const used = await run(env.DB,
    "UPDATE email_login_links SET consumed_at=?,email='' WHERE digest=? AND consumed_at IS NULL AND requested_at > ?",
    stamp, id, stamp - lifetime)
  need(used.meta.changes === 1, invalid, 401)
}
