// مساحة الشركات: مخفية حتى يفعّلها المنشئ. نفس أدوار وقواعد v25.
import { Env, Fail, all, digest, list, need, now, one, run, txt, uid } from './http'
import type { Who } from './session'

import { releaseAndMove, trial } from './challenges'

export const ROLES: Record<string, [string, string[]]> = {
  admin: ['مدير الشركة', ['team', 'create', 'assign', 'review', 'approve', 'analytics', 'partners', 'reports']],
  manager: ['مدير تحديات', ['create', 'assign', 'review', 'analytics', 'partners', 'reports']],
  approver: ['معتمد نهائي', ['review', 'approve', 'analytics']],
  reviewer: ['مقيّم', ['review']],
  viewer: ['مطّلع', ['analytics', 'reports']],
}
export const FREE_MAIL = new Set(['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'live.com', 'proton.me', 'protonmail.com'])

export const companiesOpen = async (db: D1Database) =>
  (await one(db, "SELECT value FROM platform_settings WHERE key='companies_open'"))?.value !== '0'  // ظاهرة من أول دخول، وللمنشئ إغلاقها

export async function firmsOf(db: D1Database, user: string) {
  return all<{ firm: string; name: string; role: string }>(db,
    `SELECT f.user firm,f.name,'admin' role FROM firms f WHERE f.user=?1
     UNION ALL SELECT m.firm,f.name,m.role FROM company_members m JOIN firms f ON f.user=m.firm
       WHERE m.user=?1 AND m.active=1 AND m.firm<>?1`, user)
}
const visible = async (db: D1Database, u: Who) => u.founder || await companiesOpen(db) || (await firmsOf(db, u.id)).length > 0
const log = (db: D1Database, actor: string, action: string, target: string, detail = '') =>
  run(db, 'INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)', actor, action, target, detail, now())
const audit = (db: D1Database, firm: string, actor: string, action: string, target: string, detail = '') =>
  run(db, 'INSERT INTO company_audit(firm,actor,action,target,detail,stamp) VALUES(?,?,?,?,?,?)', firm, actor, action, target, detail, now())

export async function status(env: Env, u: Who) {
  const db = env.DB, open = await companiesOpen(db), firms = await firmsOf(db, u.id)
  const latest = await one(db, 'SELECT id,state,note,data FROM company_applications WHERE user=? ORDER BY created DESC LIMIT 1', u.id)
  const application = latest && { ...latest, data: JSON.parse(latest.data || '{}') }
  return {
    visible: u.founder || open || firms.length > 0, open, founder: u.founder,
    firms: firms.map(f => ({ ...f, sandbox: f.firm.startsWith('trial-'), roleName: ROLES[f.role][0], perms: ROLES[f.role][1] })), application,
    ...(u.founder ? { pending: await all(db, "SELECT a.id,a.data,a.created,u.name,u.email FROM company_applications a JOIN users u ON u.id=a.user WHERE a.state='pending' ORDER BY a.created LIMIT 50") } : {}),
  }
}

export async function admin(env: Env, u: Who) {
  need(u.founder, 'غير متاح', 404)
  const db = env.DB
  return {
    open: await companiesOpen(db), sandbox: !!(await one(db, 'SELECT user FROM firms WHERE user=?', 'trial-' + u.id)),
    applications: (await all(db, "SELECT a.id,a.data,a.state,a.note,a.created,u.name,u.email FROM company_applications a JOIN users u ON u.id=a.user ORDER BY (a.state='pending') DESC,a.created DESC LIMIT 100"))
      .map(a => ({ ...a, data: JSON.parse(a.data || '{}') })),
    firms: await all(db, 'SELECT f.user id,f.name,c.domain,(SELECT count(*) FROM challenges t WHERE t.issuer=f.user) challenges FROM firms f LEFT JOIN companies c ON c.firm=f.user WHERE COALESCE(c.sandbox,0)=0 ORDER BY f.name'),
  }
}

// قائمة فريق الشركة والدعوات المعلّقة: لمسؤول الشركة فقط
export async function team(env: Env, u: Who, firm: unknown) {
  const db = env.DB
  need(await visible(db, u), 'غير متاح', 404)
  const id = await teamLead(db, u, firm)
  return {
    members: await all(db, 'SELECT m.user,u.name,u.email,m.role,m.specialties,m.capacity,m.active FROM company_members m JOIN users u ON u.id=m.user WHERE m.firm=? ORDER BY u.name', id),
    invites: await all(db, 'SELECT email,role,expires FROM company_invites WHERE firm=? AND used IS NULL AND expires>? ORDER BY expires DESC', id, now()),
  }
}

export async function action(env: Env, u: Who, d: any) {
  const db = env.DB
  if (d.action === 'toggle') {
    need(u.founder, 'غير متاح', 404)
    const on = d.open === true
    await run(db, "INSERT OR REPLACE INTO platform_settings VALUES('companies_open',?)", on ? '1' : '0')
    await log(db, u.id, on ? 'companies-open' : 'companies-closed', 'platform')
    return { open: on }
  }
  if (d.action === 'decide') { need(u.founder, 'غير متاح', 404); return decide(db, u, d) }
  if (d.action === 'accept') return accept(db, u, d.code)
  if (d.action === 'sandbox') return trial(env, u, d.reset === true)
  need(await visible(db, u), 'غير متاح', 404)
  if (d.action === 'apply') return apply(db, u, d)
  if (d.action === 'invite') return invite(env, u, d)
  if (d.action === 'member') return member(env, u, d)
  throw new Fail(422, 'إجراء غير معروف')
}

async function apply(db: D1Database, u: Who, d: any) {
  need(await companiesOpen(db), 'غير متاح', 404)
  need(!(await firmsOf(db, u.id)).length, 'حسابك مرتبط بشركة', 409)
  need(!(await one(db, "SELECT id FROM company_applications WHERE user=? AND state='pending'", u.id)), 'طلبك قيد المراجعة', 409)
  need(!(await one(db, 'SELECT id FROM entries WHERE student=?', u.id)), 'لهذا الحساب مشاركات طالب. أنشئوا حسابًا مستقلًا ببريد الشركة', 409)
  const domain = u.email.split('@')[1]
  need(!FREE_MAIL.has(domain), 'سجلوا ببريد الشركة، لا ببريد شخصي', 422)
  const data = { company: txt(d.company, 120), sector: txt(d.sector, 60), website: txt(d.website ?? '', 200, false),
    rep: txt(d.rep, 100), title: txt(d.title, 100), about: txt(d.about ?? '', 1000, false), skills: list(d.skills, 12), domain, email: u.email }
  const id = uid()
  await run(db, "INSERT INTO company_applications VALUES(?,?,?,'pending','',?,0,NULL)", id, u.id, JSON.stringify(data), now())
  return { id }
}

async function decide(db: D1Database, admin: Who, d: any) {
  const a = await one(db, "SELECT * FROM company_applications WHERE id=? AND state='pending'", txt(d.id))
  need(a, 'الطلب غير موجود', 404)
  const data = JSON.parse(a!.data), ok = d.approve === true, why = txt(d.note ?? '', 300, !ok)
  const pending = "EXISTS(SELECT 1 FROM company_applications WHERE id=? AND state='pending')"
  const steps: D1PreparedStatement[] = []
  if (ok) {
    need(txt(d.confirm ?? '', 200, false).toLowerCase() === data.email, 'اكتبوا بريد ممثل الشركة بعد التحقق منه', 422)
    need(!(await one(db, 'SELECT user FROM firms WHERE user=?', a!.user)), 'الشركة مفعّلة', 409)
    need(!(await one(db, 'SELECT id FROM entries WHERE student=?', a!.user)), 'للحساب مشاركات طالب', 409)
    steps.push(
      db.prepare(`INSERT INTO firms SELECT ?,? WHERE ${pending}`).bind(a!.user, data.company, a!.id),
      db.prepare(`INSERT OR REPLACE INTO companies(firm,sector,about,website,domain,skills,sandbox,owner,created) SELECT ?,?,?,?,?,?,0,NULL,? WHERE ${pending}`)
        .bind(a!.user, data.sector, data.about, data.website, data.domain, JSON.stringify(data.skills), now(), a!.id),
      db.prepare(`INSERT OR IGNORE INTO company_members SELECT ?,?,'admin','[]',40,1,? WHERE ${pending}`).bind(a!.user, a!.user, now(), a!.id))
  }
  steps.push(db.prepare("UPDATE company_applications SET state=?,note=?,decided=?,decider=? WHERE id=? AND state='pending'")
    .bind(ok ? 'approved' : 'rejected', why, now(), admin.id, a!.id))
  await db.batch(steps)
  await log(db, admin.id, ok ? 'company-approve' : 'company-reject', a!.user, data.company)
  return { ok: true }
}

async function teamLead(db: D1Database, u: Who, firm: unknown) {
  const mine = (await firmsOf(db, u.id)).find(f => f.firm === txt(firm))
  need(mine, 'غير متاح', 404)
  need(ROLES[mine!.role][1].includes('team'), 'دورك لا يتيح هذا الإجراء')
  return mine!.firm
}
function role(v: unknown) { const r = txt(v, 20); need(Object.hasOwn(ROLES, r), 'دور غير معروف', 422); return r }
function capacity(v: unknown) { const n = Number(v ?? 40); need(Number.isInteger(n) && n >= 0 && n <= 500, 'السعة من ٠ إلى ٥٠٠', 422); return n }

async function invite(env: Env, u: Who, d: any) {
  const db = env.DB, firm = await teamLead(db, u, d.firm), email = txt(d.email, 200).toLowerCase(), r = role(d.role)
  need(/^[^ @]+@[^ @]+\.[^ @]+$/.test(email), 'بريد غير صالح', 422)
  const c = await one<{ domain: string }>(db, 'SELECT domain FROM companies WHERE firm=?', firm)
  need(!c?.domain || email.endsWith('@' + c.domain), 'استخدموا بريدًا على نطاق الشركة: ' + c?.domain, 422)
  const code = uid(24)
  await db.batch([
    db.prepare('DELETE FROM company_invites WHERE firm=? AND email=? AND used IS NULL').bind(firm, email),
    db.prepare('INSERT INTO company_invites VALUES(?,?,?,?,?,?,?,NULL)').bind(await digest(code), firm, email, r, JSON.stringify(list(d.specialties, 8)), capacity(d.capacity), now() + 7 * 86400),
  ])
  await audit(db, firm, u.id, 'دعوة', email, r)
  return { url: `${env.NASJ_URL}/?view=overview&tab=company&invite=${code}` }
}

async function accept(db: D1Database, u: Who, code: unknown) {
  const hash = await digest(txt(code, 100))
  const r = await one(db, 'SELECT * FROM company_invites WHERE code=? AND used IS NULL AND expires>?', hash, now())
  need(r, 'الدعوة غير صالحة أو منتهية', 404)
  need(u.email === r!.email, 'سجلوا الدخول بالبريد الذي وصلته الدعوة')
  need(!(await one(db, 'SELECT id FROM entries WHERE student=?', u.id)), 'لهذا الحساب مشاركات طالب. استخدموا حسابًا مستقلًا', 409)
  const [first] = await db.batch([
    db.prepare('INSERT OR REPLACE INTO company_members SELECT ?,?,?,?,?,1,? WHERE EXISTS(SELECT 1 FROM company_invites WHERE code=? AND used IS NULL)')
      .bind(r!.firm, u.id, r!.role, r!.specialties, r!.capacity, now(), hash),
    db.prepare('UPDATE company_invites SET used=? WHERE code=? AND used IS NULL').bind(now(), hash),
  ])
  need(first.meta.changes, 'الدعوة استُخدمت', 409)
  await audit(db, r!.firm, u.id, 'قبول دعوة', u.id, r!.role)
  return { firm: r!.firm }
}

async function member(env: Env, u: Who, d: any) {
  const db = env.DB
  const firm = await teamLead(db, u, d.firm), target = txt(d.user)
  need(target !== firm && target !== u.id, 'لا يمكن تعديل مالك الحساب أو نفسك', 409)
  need(await one(db, 'SELECT user FROM company_members WHERE firm=? AND user=?', firm, target), 'العضو غير موجود', 404)
  const r = role(d.role)
  await run(db, 'UPDATE company_members SET role=?,specialties=?,capacity=?,active=? WHERE firm=? AND user=?',
    r, JSON.stringify(list(d.specialties, 8)), capacity(d.capacity), d.active === false ? 0 : 1, firm, target)
  await audit(db, firm, u.id, 'تعديل عضو', target, r + (d.active === false ? ' موقوف' : ''))
  return { ok: true, ...await releaseAndMove(env, firm, target, d.active !== false, r, d.redistribute === true) }
}
