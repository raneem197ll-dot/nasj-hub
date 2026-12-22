import { Env, Fail, digest, need, now, one, run, txt, uid } from './http'
import { verify, verifyMicrosoft } from './google'
import { isFounder, limit, start, who } from './session'
import { claim } from './certificates'
import { claimMembership } from './data'
import { FREE_MAIL, companiesOpen } from './company'
import { active, track } from './events'
import * as config from './config'
import * as emailLogin from './email-login'

export function tripleName(v: unknown) {
  const words = txt(v, 90).replace(/[ً-ٰٟـ]/g, '').split(/\s+/)
  // الفاصلة العليا والشرطة داخل الاسم مشروعة (O'Brien، عبد-الله)
  need(words.length >= 3 && words.every(w => /^\p{L}+(['’-]\p{L}+)*$/u.test(w) && (w.match(/\p{L}/gu)?.length ?? 0) >= 2), 'يلزم الاسم الثلاثي بحروف فقط', 422)
  return txt(v, 90).replace(/\s+/g, ' ')
}
/** يبقى نصًا فتُحفظ أصفاره، وتُوحَّد الأرقام العربية. */
function studentId(v: unknown) {
  const s = txt(v ?? '', 45, false).replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776))
  need(!s || /^[A-Za-z0-9\-/]+$/.test(s), 'الرقم الجامعي: أرقام وحروف لاتينية فقط', 422)
  return s
}
/** جوال سعودي (05XXXXXXXX) أو دولي يبدأ بـ +. */
function phone(v: unknown) {
  let s = txt(v ?? '', 24, false).replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776)).replace(/[\s()-]/g, '')
  s = s.replace(/^(?:\+|00)?966(?=5\d{8}$)/, '0').replace(/^(?=5\d{8}$)/, '0')
  need(/^(05\d{8}|\+\d{8,15})$/.test(s), 'اكتبوا رقم جوال صحيحًا مثل 05XXXXXXXX', 422)
  return s
}

const find = (env: Env, sub: string) => one<{ user: string }>(env.DB, 'SELECT user FROM identities WHERE sub=?', sub)
// ما أُعدّ لبريده قبل تسجيله (شهادات وعضويات) يصبح في حسابه. البريد هنا مؤكد من Google.
async function claimPending(env: Env, user: string, email: string) {
  await claim(env, user, email)
  await claimMembership(env, user, email)
}

/** الهوية هي معرّف Google الثابت. إن تغيّر البريد يبقى الحساب نفسه ويُحدَّث البريد إن لم يكن لغيره. */
async function signIn(env: Env, req: Request, user: string, email: string) {
  const cookie = await start(env, req, user)
  const changed = await run(env.DB, 'UPDATE users SET email=?1 WHERE id=?2 AND email<>?1 AND NOT EXISTS(SELECT 1 FROM users WHERE email=?1)', email, user)
  if (changed.meta.changes) await run(env.DB, 'INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)', user, 'email', user, 'تغيّر بريد Google', now())
  // Preserve access by Google subject, but never claim records for a conflicting address.
  if (await one(env.DB, 'SELECT 1 FROM users WHERE id=? AND email=?', user, email))
    await claimPending(env, user, email)
  await env.DB.batch([
    env.DB.prepare('INSERT INTO user_meta(user,last_login) VALUES(?,?) ON CONFLICT(user) DO UPDATE SET last_login=excluded.last_login').bind(user, now()),
    env.DB.prepare("INSERT INTO security_log(ts,kind,user) VALUES(?,'login',?)").bind(now(), user),
  ])
  await track(env, 'login_success', { actor: user }); await active(env, user)
  return { body: { ok: true }, cookie }
}

/** ربط حساب قائم بحساب Google جديد برمز أصدرته المؤسسة لبريد محدد. المعرّف الدائم وكل البيانات تبقى. */
async function recover(env: Env, req: Request, id: { sub: string; email: string }, raw: string) {
  const code = await digest(raw)
  const r = await one<{ user: string }>(env.DB, 'SELECT user FROM account_recovery WHERE code=? AND email=? AND used IS NULL AND expires>?', code, id.email, now())
  need(r, 'رمز الاستعادة غير صالح لهذا البريد أو منتهٍ')
  need(!(await one(env.DB, 'SELECT id FROM users WHERE email=? AND id<>?', id.email, r!.user)), 'هذا البريد مرتبط بحساب آخر', 409)
  const db = env.DB, open = 'EXISTS(SELECT 1 FROM account_recovery WHERE code=? AND used IS NULL)'
  const done = await db.batch([
    db.prepare(`INSERT OR REPLACE INTO identities SELECT ?,? WHERE ${open}`).bind(id.sub, r!.user, code),
    db.prepare(`UPDATE users SET email=? WHERE id=? AND ${open}`).bind(id.email, r!.user, code),
    db.prepare(`DELETE FROM sessions WHERE user=? AND ${open}`).bind(r!.user, code),
    db.prepare(`INSERT INTO platform_log(actor,action,target,detail,stamp) SELECT ?,'recovered',?,'استعادة برمز',? WHERE ${open}`).bind(r!.user, r!.user, now(), code),
    db.prepare('UPDATE account_recovery SET used=? WHERE code=? AND used IS NULL').bind(now(), code),
  ])
  need(done.at(-1)!.meta.changes, 'استُخدم هذا الرمز', 409)
  return signIn(env, req, r!.user, id.email)
}

export async function google(env: Env, req: Request, d: any): Promise<{ body: object; cookie?: string }> {
  // الحرم الجامعي يشترك في عنوان واحد، فالحد واسع للدخول وأضيق لإنشاء الحسابات
  const ip = req.headers.get('cf-connecting-ip') ?? ''
  await limit(env, 'auth' + ip, 300)
  const microsoft = d.provider === 'microsoft'
  const nonce = txt(d.nonce ?? '', 100, false)
  let id: Awaited<ReturnType<typeof verify>>
  try { id = microsoft ? await verifyMicrosoft(env, txt(d.credential, 6000), nonce) : await verify(env, txt(d.credential, 4000), nonce) }
  catch (e) {
    await run(env.DB, "INSERT INTO security_log(ts,kind,detail) VALUES(?,'login_failed',?)", now(), String((e as Error).message).slice(0, 100))
    await track(env, 'login_failed')
    throw e
  }
  if (microsoft) {
    const linked = await one<{ user: string }>(env.DB, 'SELECT user FROM microsoft_identities WHERE sub=?', id.sub) ?? await find(env, id.sub)
    if (d.link === true) {
      need(req.headers.has('x-account'), 'أعيدوا فتح إعدادات الحساب قبل الربط', 409)
      const current = await who(env, req)
      need(!linked || linked.user === current.id, 'حساب Microsoft مرتبط بحساب نسج آخر', 409)
      if (!linked) {
        await run(env.DB, 'INSERT INTO microsoft_identities(sub,user) VALUES(?,?) ON CONFLICT DO NOTHING', id.sub, current.id)
        const saved = await one<{ user: string }>(env.DB, 'SELECT user FROM microsoft_identities WHERE sub=?', id.sub)
        need(saved?.user === current.id, 'لهذا الحساب ارتباط قائم. راجعوا إدارة نسج', 409)
      }
      return { body: { ok: true } }
    }
    need(linked, 'اربطوا حساب Microsoft من «جلسات حسابي» بعد الدخول إلى حسابكم في نسج أولًا.', 403)
    const cookie = await start(env, req, linked.user)
    await track(env, 'login_success', { actor: linked.user }); await active(env, linked.user)
    return { body: { ok: true }, cookie }
  }
  const known = await find(env, id.sub)
  if (known) return signIn(env, req, known.user, id.email)
  if (d.recover) {
    await limit(env, 'recover' + ip, 20)
    return recover(env, req, id, txt(d.recover, 100))
  }
  if (!d.kind) {
    await track(env, 'signup_started', { dedup: await digest(id.sub) })
    return { body: { needsSignup: true, email: id.email, name: id.name } }
  }

  return registerVerified(env, req, id, d)
}

export async function email(env: Env, req: Request, d: any): Promise<{ body: object; cookie?: string }> {
  const ip = req.headers.get('cf-connecting-ip') ?? ''
  await limit(env, 'email-auth' + ip, 120)
  if (d.action === 'request') return { body: await emailLogin.request(env, req, d.email) }
  need(d.action === 'redeem', 'طلب غير معروف', 422)
  const link = await emailLogin.inspect(env, d.token)
  const user = await one<{ id: string; manual: number; eligible: number }>(env.DB, `
    SELECT u.id, EXISTS(SELECT 1 FROM manual_login m WHERE m.user=u.id) manual,
      EXISTS(SELECT 1 FROM identities i WHERE i.user=u.id AND (i.sub LIKE 'email:%' OR i.sub NOT LIKE 'ms:%')) eligible
    FROM users u WHERE u.email=?`, link.email)
  if (user) {
    need(!user.manual && user.eligible && !(await isFounder(env, user.id)),
      'هذا الحساب يستعمل طريقة دخوله الأصلية. تابعوا بحسابكم المعتاد أو تواصلوا مع إدارة نسج.', 403)
    await emailLogin.consume(env, link.id)
    const cookie = await start(env, req, user.id)
    await track(env, 'login_success', { actor: user.id })
    await active(env, user.id)
    return { body: { ok: true }, cookie }
  }
  const identity = { sub: 'email:' + await digest(link.email), email: link.email, name: '' }
  if (!d.kind) return { body: { needsSignup: true, email: link.email, name: '' } }
  need(d.kind === 'student' || d.kind === 'company', 'نوع حساب غير متاح عبر رابط البريد', 422)
  return registerVerified(env, req, identity, d, () => emailLogin.consume(env, link.id))
}

async function registerVerified(env: Env, req: Request, id: Awaited<ReturnType<typeof verify>>, d: any,
  consume?: () => Promise<void>): Promise<{ body: object; cookie?: string }> {
  const kind = d.kind
  const ip = req.headers.get('cf-connecting-ip') ?? ''
  await limit(env, 'signup' + ip, 60)
  need(['student', 'founder', 'company'].includes(kind), 'نوع حساب غير معروف', 422)
  const name = tripleName(d.name)
  if (kind !== 'founder') { const c = await config.read(env); need(c.signup && !c.maintenance, 'التسجيل الجديد موقوف مؤقتًا', 503) }
  if (kind === 'company') {
    need(await companiesOpen(env.DB), 'تسجيل الشركات لم يُفتح بعد')
    need(!FREE_MAIL.has(id.email.split('@')[1]), 'سجلوا ببريد الشركة، لا ببريد شخصي', 422)
  }
  // الشركة التي يمثلها اختيارية: إن كتبها صارت طلب تفعيل ينتظر المنشئ
  const firm = kind === 'company' ? { company: txt(d.company ?? '', 120, false), title: txt(d.title ?? '', 100, false) } : null
  need(!(await one(env.DB, 'SELECT id FROM users WHERE email=?', id.email)), 'تعذر التسجيل بهذا البريد', 409)

  const mobile = phone(d.phone)
  const student = kind === 'company' ? '' : studentId(d.studentId)
  need(kind === 'company' || student, 'الرقم الجامعي مطلوب', 422)
  if (consume) await consume()
  const user = uid(), db = env.DB
  try {
  if (kind === 'founder') {
    const code = await digest(txt(d.invite, 100, false))
    const valid = 'SELECT 1 FROM founder_invites WHERE code=? AND person IS NULL AND email=? AND expires>?'
    await db.batch([
      db.prepare(`INSERT INTO users(id,email,name,student,phone) SELECT ?,?,?,?,? WHERE EXISTS(${valid})`).bind(user, id.email, name, student, mobile, code, id.email, now()),
      db.prepare('UPDATE founder_invites SET person=? WHERE code=? AND person IS NULL AND email=? AND expires>? AND EXISTS(SELECT 1 FROM users WHERE id=?)').bind(user, code, id.email, now(), user),
      db.prepare('INSERT INTO identities SELECT ?,id FROM users WHERE id=?').bind(id.sub, user),
    ])
    need(await one(db, 'SELECT id FROM users WHERE id=?', user), 'دعوة غير صالحة لهذا البريد أو منتهية')
    await run(db, 'INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)', user, 'تفعيل منشئ', user, 'دعوة خاصة', now())
  } else {
    await db.batch([
      db.prepare('INSERT INTO users(id,email,name,student,phone) VALUES(?,?,?,?,?)').bind(user, id.email, name, student, mobile),
      db.prepare('INSERT INTO identities VALUES(?,?)').bind(id.sub, user),
      ...(firm?.company ? [db.prepare("INSERT INTO company_applications VALUES(?,?,?,'pending','',?,0,NULL)").bind(uid(), user,
        JSON.stringify({ company: firm.company, sector: 'غير محدد', website: '', rep: name, title: firm.title, about: '', skills: [], domain: id.email.split('@')[1], email: id.email }), now())] : []),
    ])
  }
    await run(db, 'INSERT OR REPLACE INTO user_meta VALUES(?,?,?)', user, now(), now())
    await track(env, 'signup_completed', { actor: user, entity: kind, dedup: user }); await active(env, user)
    await claimPending(env, user, id.email)
  } catch (e) {
    // دخولان في اللحظة نفسها (ضغطتان أو جهازان): الأول ينشئ، والثاني يدخل بالحساب نفسه
    const made = String(e).includes('UNIQUE') ? await find(env, id.sub) : null
    if (made) return signIn(env, req, made.user, id.email)
    throw e
  }
  return { body: { ok: true, created: true }, cookie: await start(env, req, user) }
}

// ───── دخول يدوي للمنشئين وأصحاب الشركات ─────
// بريد وكلمة مرور. البريد هنا غير مؤكَّد، فلا نربط به شهادات ولا عضويات، والشركات تبقى بانتظار اعتماد المنشئ.
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map(x => x.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => new Uint8Array((s.match(/../g) ?? []).map(h => parseInt(h, 16)))
async function derive(pw: string, salt: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256))
}
const same = (a: string, b: string) => { let r = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return r === 0 }
const BAD_PW = new Set(['password', '1234567890', 'qwertyuiop', 'password123', 'iloveyou12', '0123456789', 'abcdefghij'])
function strong(pw: unknown, email: string) {
  need(typeof pw === 'string' && pw.length >= 10 && pw.length <= 128, 'كلمة المرور من 10 إلى 128 حرفًا', 422)
  const p = pw as string
  need(new Set(p).size >= 5 && !BAD_PW.has(p.toLowerCase()) && (email.split('@')[0].length < 4 || !p.toLowerCase().includes(email.split('@')[0])), 'كلمة المرور ضعيفة. استخدموا جملة أطول وغير متوقعة', 422)
  return p
}
const mail = (v: unknown) => { const e = txt(v, 160).toLowerCase(); need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e), 'اكتبوا بريدًا صحيحًا', 422); return e }

export async function manual(env: Env, req: Request, d: any): Promise<{ body: object; cookie?: string }> {
  await run(env.DB, 'CREATE TABLE IF NOT EXISTS manual_login(user TEXT PRIMARY KEY REFERENCES users,salt TEXT NOT NULL,hash TEXT NOT NULL,made INTEGER NOT NULL)')
  const ip = req.headers.get('cf-connecting-ip') ?? ''
  const email = mail(d.email)
  if (d.action === 'login') {
    await limit(env, 'pw' + ip, 60); await limit(env, 'pwe' + email, 8)
    const row = await one<{ user: string; salt: string; hash: string }>(env.DB, 'SELECT m.user,m.salt,m.hash FROM manual_login m JOIN users u ON u.id=m.user WHERE u.email=?', email)
    const pw = typeof d.password === 'string' ? d.password.slice(0, 128) : ''
    const got = await derive(pw, row ? unhex(row.salt) : new Uint8Array(16))
    if (!row || !same(got, row.hash)) {
      await run(env.DB, "INSERT INTO security_log(ts,kind,detail) VALUES(?,'login_failed','manual')", now())
      throw new Fail(401, 'البريد أو كلمة المرور غير صحيحة')
    }
    const cookie = await start(env, req, row.user)
    await env.DB.batch([
      env.DB.prepare('INSERT INTO user_meta(user,last_login) VALUES(?,?) ON CONFLICT(user) DO UPDATE SET last_login=excluded.last_login').bind(row.user, now()),
      env.DB.prepare("INSERT INTO security_log(ts,kind,user,detail) VALUES(?,'login',?,'manual')").bind(now(), row.user),
    ])
    await track(env, 'login_success', { actor: row.user }); await active(env, row.user)
    return { body: { ok: true }, cookie }
  }
  need(d.action === 'signup', 'طلب غير معروف', 422)
  await limit(env, 'pwsign' + ip, 20)
  const kind = d.kind
  need(['founder', 'company'].includes(kind), 'الدخول اليدوي للمنشئين وأصحاب الشركات فقط', 422)
  const pw = strong(d.password, email)
  const name = tripleName(d.name), mobile = phone(d.phone)
  if (kind === 'company') {
    const c = await config.read(env); need(c.signup && !c.maintenance, 'التسجيل الجديد موقوف مؤقتًا', 503)
    need(await companiesOpen(env.DB), 'تسجيل الشركات لم يُفتح بعد')
    need(!FREE_MAIL.has(email.split('@')[1]), 'سجلوا ببريد الشركة، لا ببريد شخصي', 422)
  }
  const student = kind === 'company' ? '' : studentId(d.studentId)
  need(kind === 'company' || student, 'الرقم الجامعي مطلوب', 422)
  need(!(await one(env.DB, 'SELECT id FROM users WHERE email=?', email)), 'تعذر التسجيل بهذا البريد', 409)
  const user = uid(), salt = crypto.getRandomValues(new Uint8Array(16)), h = await derive(pw, salt), db = env.DB
  if (kind === 'founder') {
    const code = await digest(txt(d.invite, 100, false))
    const valid = 'SELECT 1 FROM founder_invites WHERE code=? AND person IS NULL AND email=? AND expires>?'
    await db.batch([
      db.prepare(`INSERT INTO users(id,email,name,student,phone) SELECT ?,?,?,?,? WHERE EXISTS(${valid})`).bind(user, email, name, student, mobile, code, email, now()),
      db.prepare('UPDATE founder_invites SET person=? WHERE code=? AND person IS NULL AND email=? AND expires>? AND EXISTS(SELECT 1 FROM users WHERE id=?)').bind(user, code, email, now(), user),
      db.prepare('INSERT INTO manual_login SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=?)').bind(user, hex(salt), h, now(), user),
    ])
    need(await one(db, 'SELECT id FROM users WHERE id=?', user), 'دعوة غير صالحة لهذا البريد أو منتهية')
    await run(db, 'INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)', user, 'تفعيل منشئ', user, 'دعوة خاصة، دخول يدوي', now())
  } else {
    const company = txt(d.company ?? '', 120, false), title = txt(d.title ?? '', 100, false)
    await db.batch([
      db.prepare('INSERT INTO users(id,email,name,student,phone) VALUES(?,?,?,?,?)').bind(user, email, name, student, mobile),
      db.prepare('INSERT INTO manual_login VALUES(?,?,?,?)').bind(user, hex(salt), h, now()),
      ...(company ? [db.prepare("INSERT INTO company_applications VALUES(?,?,?,'pending','',?,0,NULL)").bind(uid(), user,
        JSON.stringify({ company, sector: 'غير محدد', website: '', rep: name, title, about: '', skills: [], domain: email.split('@')[1], email }), now())] : []),
    ])
  }
  await run(db, 'INSERT OR REPLACE INTO user_meta VALUES(?,?,?)', user, now(), now())
  await track(env, 'signup_completed', { actor: user, entity: kind, dedup: user }); await active(env, user)
  return { body: { ok: true, created: true }, cookie: await start(env, req, user) }
}
