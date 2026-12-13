import { Env, digest, need, now, one, run, txt, uid } from './http'
import { verify } from './google'
import { limit, start } from './session'
import { FREE_MAIL, companiesOpen } from './company'

function tripleName(v: unknown) {
  const words = txt(v).replace(/[ً-ٰٟـ]/g, '').split(/\s+/)
  need(words.length >= 3 && words.every(w => /^\p{L}{2,}$/u.test(w)), 'يلزم الاسم الثلاثي بحروف فقط', 422)
  return txt(v)
}

export async function google(env: Env, req: Request, d: any): Promise<{ body: object; cookie?: string }> {
  // الحرم الجامعي يشترك في عنوان واحد، فالحد واسع للدخول وأضيق لإنشاء الحسابات
  const ip = req.headers.get('cf-connecting-ip') ?? ''
  await limit(env, 'auth' + ip, 300)
  const id = await verify(env, txt(d.credential, 4000))
  const known = await one<{ user: string }>(env.DB, 'SELECT user FROM identities WHERE sub=?', id.sub)
  if (known) return { body: { ok: true }, cookie: await start(env, req, known.user) }
  if (!d.kind) return { body: { needsSignup: true, email: id.email, name: id.name } }

  const kind = d.kind
  await limit(env, 'signup' + ip, 60)
  need(['student', 'founder', 'company'].includes(kind), 'نوع حساب غير معروف', 422)
  const name = tripleName(d.name)
  if (kind === 'company') {
    need(await companiesOpen(env.DB), 'تسجيل الشركات لم يُفتح بعد')
    need(!FREE_MAIL.has(id.email.split('@')[1]), 'سجلوا ببريد الشركة، لا ببريد شخصي', 422)
  } else need(id.email.endsWith('@gmail.com'), 'البريد لازم ينتهي بـ @gmail.com', 422)
  need(!(await one(env.DB, 'SELECT id FROM users WHERE email=?', id.email)), 'تعذر التسجيل بهذا البريد', 409)

  const user = uid(), db = env.DB
  if (kind === 'founder') {
    const code = await digest(txt(d.invite, 100, false))
    const valid = 'SELECT 1 FROM founder_invites WHERE code=? AND person IS NULL AND email=? AND expires>?'
    await db.batch([
      db.prepare(`INSERT INTO users(id,email,name,student) SELECT ?,?,?,'' WHERE EXISTS(${valid})`).bind(user, id.email, name, code, id.email, now()),
      db.prepare('UPDATE founder_invites SET person=? WHERE code=? AND person IS NULL AND email=? AND expires>? AND EXISTS(SELECT 1 FROM users WHERE id=?)').bind(user, code, id.email, now(), user),
      db.prepare('INSERT INTO identities SELECT ?,id FROM users WHERE id=?').bind(id.sub, user),
    ])
    need(await one(db, 'SELECT id FROM users WHERE id=?', user), 'دعوة غير صالحة لهذا البريد أو منتهية')
    await run(db, 'INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)', user, 'تفعيل منشئ', user, 'دعوة خاصة', now())
  } else {
    await db.batch([
      db.prepare('INSERT INTO users(id,email,name,student) VALUES(?,?,?,?)').bind(user, id.email, name, txt(d.studentId ?? '', 45, false)),
      db.prepare('INSERT INTO identities VALUES(?,?)').bind(id.sub, user),
    ])
  }
  return { body: { ok: true, created: true }, cookie: await start(env, req, user) }
}
