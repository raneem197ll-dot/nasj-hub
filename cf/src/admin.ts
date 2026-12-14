// مركز المؤسسة. المالك (Owner) هو حساب الدعوة من الطرفية فقط، ولا يمكن لأحد ترقية نفسه إليه.
import { Env, Fail, all, digest, int, need, now, one, run, today, txt, uid } from './http'
import { tripleName } from './auth'
import { limit, type Who } from './session'
import * as config from './config'
import { REGISTRY, track } from './events'

export const PERMS: Record<string, string> = {
  analytics: 'المؤشرات', 'users.read': 'عرض المستخدمين', 'users.signout': 'إنهاء الجلسات', 'users.manage': 'إيقاف الحسابات',
  'clubs.read': 'عرض الأندية', 'clubs.manage': 'إيقاف الأندية', tickets: 'البلاغات والاقتراحات', settings: 'الإعدادات', emergency: 'الطوارئ', 'security.read': 'السجل الأمني',
}
export const LEVELS: Record<string, { label: string; perms: string[] }> = {
  founder: { label: 'مؤسس', perms: Object.keys(PERMS) },
  super: { label: 'مسؤول إداري', perms: ['analytics', 'users.read', 'users.signout', 'users.manage', 'clubs.read', 'clubs.manage', 'tickets', 'settings'] },
  technical: { label: 'مسؤول تقني', perms: ['settings', 'emergency', 'security.read', 'users.signout', 'users.read'] },
  support: { label: 'مسؤول دعم', perms: ['users.read', 'users.signout', 'tickets', 'clubs.read'] },
  analyst: { label: 'محلل', perms: ['analytics'] },
  custom: { label: 'دور مخصص', perms: [] },
}
export interface Admin { owner: boolean; level: string; perms: string[] }

export async function who(env: Env, u: Who): Promise<Admin | null> {
  if (u.founder) return { owner: true, level: 'owner', perms: [...Object.keys(PERMS), 'team'] }
  const a = await one(env.DB, 'SELECT a.level,r.perms FROM admins a LEFT JOIN admin_roles r ON r.id=a.role WHERE a.user=?', u.id)
  if (!a) return null
  return { owner: false, level: a.level, perms: a.level === 'custom' ? JSON.parse(a.perms ?? '[]') : LEVELS[a.level]?.perms ?? [] }
}
const security = (env: Env, kind: string, user: string, actor: string, detail = '') =>
  env.DB.prepare('INSERT INTO security_log(ts,kind,user,actor,detail) VALUES(?,?,?,?,?)').bind(now(), kind, user, actor, detail.slice(0, 200))

// ---------- التحقق بخطوتين (TOTP) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export const base32 = (b: Uint8Array) => { let bits = 0, v = 0, out = ''; for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits -= 5)) & 31] } } return bits ? out + B32[(v << (5 - bits)) & 31] : out }
const hmac = async (hash: string, key: BufferSource, data: BufferSource) =>
  new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash }, false, ['sign']), data))
// السر لا يُخزَّن: يُشتق من MFA_KEY السري، فتسرب القاعدة وحدها لا يكشفه
async function secretOf(env: Env, user: string, nonce: string) {
  need(env.MFA_KEY && env.MFA_KEY.length >= 16, 'أضيفوا السر MFA_KEY في Cloudflare أولًا (دليل النشر)', 503)
  return (await hmac('SHA-256', new TextEncoder().encode(env.MFA_KEY), new TextEncoder().encode(user + ':' + nonce))).slice(0, 20)
}
export async function totp(secret: BufferSource, step: number) {
  const msg = new Uint8Array(8); new DataView(msg.buffer).setUint32(4, step)
  const h = await hmac('SHA-1', secret, msg), o = h[19] & 15
  return String(((h[o] & 127) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1_000_000).padStart(6, '0')
}
const westernDigits = (s: string) => s.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776)).replace(/\s/g, '')

async function check(env: Env, u: Who, raw: unknown) {
  await limit(env, 'mfa' + u.id, 8)
  const m = await one(env.DB, 'SELECT * FROM mfa WHERE user=?', u.id)
  need(m, 'ابدؤوا تفعيل التحقق بخطوتين أولًا', 409)
  const code = westernDigits(txt(raw, 40))
  if (m!.enabled && code.length > 6) {  // رمز احتياطي لمرة واحدة
    const left: string[] = JSON.parse(m!.recovery), h = await digest(code)
    need(left.includes(h), 'الرمز غير صحيح', 422)
    await env.DB.batch([env.DB.prepare('UPDATE mfa SET recovery=? WHERE user=?').bind(JSON.stringify(left.filter(x => x !== h)), u.id), security(env, 'mfa_recovery_used', u.id, u.id)])
    return
  }
  const secret = await secretOf(env, u.id, m!.nonce), step = Math.floor(now() / 30)
  for (const s of [step - 1, step, step + 1]) if (s > m!.last_step && await totp(secret, s) === code) {
    const r = await run(env.DB, 'UPDATE mfa SET last_step=? WHERE user=? AND last_step<?', s, u.id, s)
    need(r.meta.changes, 'استُخدم هذا الرمز. انتظروا الرمز التالي', 422)
    return
  }
  await security(env, 'mfa_failed', u.id, u.id).run()
  throw new Fail(422, 'الرمز غير صحيح')
}
const grantStep = (env: Env, u: Who) => run(env.DB, 'INSERT OR REPLACE INTO mfa_sessions VALUES(?,?)', u.token, now() + 600)
/** العمليات الحساسة: تحقق بخطوتين مفعّل وأُكّد خلال آخر ١٠ دقائق. */
export async function stepUp(env: Env, u: Who) {
  const m = await one(env.DB, 'SELECT m.enabled,s.until FROM mfa m LEFT JOIN mfa_sessions s ON s.session=?1 WHERE m.user=?2', u.token, u.id)
  need(m?.enabled, 'فعّلوا التحقق بخطوتين من «مركز المؤسسة» أولًا')
  need(m!.until > now(), 'أكّدوا هويتكم برمز التحقق من «مركز المؤسسة» ثم أعيدوا العملية', 428)
}
/** للإجراءات القديمة: إن كان الحساب مفعّلًا للتحقق فلا تمر دونه. */
export async function stepUpIfEnabled(env: Env, u: Who) {
  if (await one(env.DB, 'SELECT user FROM mfa WHERE user=? AND enabled=1', u.id)) await stepUp(env, u)
}

// ---------- القراءة ----------
const PAGE = 50
const like = (q: string) => '%' + q.replace(/[\\%_]/g, '\\$&') + '%'

async function users(env: Env, q: URLSearchParams) {
  const text = (q.get('q') ?? '').trim().slice(0, 80), state = q.get('state') ?? '', from = Math.max(0, Number(q.get('from')) || 0)
  const where = [`(?1='' OR u.name LIKE ?2 ESCAPE '\\' OR u.email LIKE ?2 ESCAPE '\\')`,
    state === 'held' ? 'h.person IS NOT NULL' : state === 'new' ? `m.created>=${now() - 7 * 86400}` : state === 'admin' ? '(a.user IS NOT NULL OR f.person IS NOT NULL)' : '1=1'].join(' AND ')
  const base = `FROM users u LEFT JOIN user_meta m ON m.user=u.id LEFT JOIN account_hold h ON h.person=u.id LEFT JOIN admins a ON a.user=u.id LEFT JOIN founder_invites f ON f.person=u.id WHERE ${where}`
  const rows = await all(env.DB, `SELECT u.id,u.name,u.email,m.created,m.last_login,h.person IS NOT NULL held,
    CASE WHEN f.person IS NOT NULL THEN 'owner' WHEN a.user IS NOT NULL THEN a.level WHEN EXISTS(SELECT 1 FROM firms x WHERE x.user=u.id) THEN 'company' ELSE 'student' END kind,
    EXISTS(SELECT 1 FROM identities i WHERE i.user=u.id) verified,
    EXISTS(SELECT 1 FROM sessions s WHERE s.user=u.id AND s.expires>${now()}) live
    ${base} ORDER BY coalesce(m.created,0) DESC,u.name LIMIT ${PAGE} OFFSET ?3`, text, like(text), from)
  const total = await one(env.DB, `SELECT count(*) n ${base}`, text, like(text))
  return { rows, total: total!.n, from, page: PAGE }
}
async function userDetail(env: Env, u: Who, id: string) {
  const p = await one(env.DB, 'SELECT u.id,u.name,u.email,u.student,u.phone,m.created,m.last_login FROM users u LEFT JOIN user_meta m ON m.user=u.id WHERE u.id=?', id)
  need(p, 'الحساب غير موجود', 404)
  await security(env, 'view_user', id, u.id).run()  // الوصول لبيانات شخصية يُسجَّل
  return {
    ...p,
    held: await one(env.DB, 'SELECT reason,stamp FROM account_hold WHERE person=?', id),
    memberships: await all(env.DB, 'SELECT c.name club,m.position,m.state,m.since FROM members m JOIN clubs c ON c.id=m.c WHERE m.user=? LIMIT 50', id),
    sessions: (await one(env.DB, 'SELECT count(*) n FROM sessions WHERE user=? AND expires>?', id, now()))!.n,
    certificates: (await one(env.DB, 'SELECT count(*) n FROM certificates WHERE person=? AND revoked=0', id))!.n,
    security: await all(env.DB, 'SELECT ts,kind,detail FROM security_log WHERE user=? ORDER BY ts DESC LIMIT 30', id),
    tickets: await all(env.DB, 'SELECT id,kind,state,created FROM tickets WHERE user=? ORDER BY created DESC LIMIT 20', id),
  }
}
const clubs = (env: Env) => all(env.DB, `SELECT c.id,c.name,u.name owner,u.email ownerEmail,coalesce(f.suspended,0) suspended,f.reason,
  (SELECT count(DISTINCT user) FROM members m WHERE m.c=c.id AND m.state='active') members,
  (SELECT count(*) FROM activities a WHERE a.c=c.id) activities,
  (SELECT count(*) FROM certificates t JOIN certificate_batches b ON b.id=t.batch WHERE b.c=c.id AND t.revoked=0) certificates,
  (SELECT max(ts) FROM audit x WHERE x.c=c.id) last
  FROM clubs c LEFT JOIN users u ON u.id=c.owner LEFT JOIN club_flags f ON f.c=c.id ORDER BY c.name LIMIT 300`)

export async function read(env: Env, u: Who, q: URLSearchParams) {
  const me = await who(env, u)
  need(me, 'غير متاح', 404)
  const view = q.get('view') ?? 'me'
  const m = await one(env.DB, 'SELECT m.enabled,s.until FROM (SELECT 1) LEFT JOIN mfa m ON m.user=?1 LEFT JOIN mfa_sessions s ON s.session=?2', u.id, u.token)
  const mfa = { enabled: !!m?.enabled, verified: (m?.until ?? 0) > now(), ready: !!env.MFA_KEY }
  if (view === 'me') return { name: u.name, ...me!, mfa, levels: LEVELS, permNames: PERMS }
  // غير المالك لا يرى شيئًا قبل تفعيل التحقق بخطوتين
  if (!me!.owner) need(mfa.enabled && mfa.verified, mfa.enabled ? 'أكّدوا هويتكم برمز التحقق' : 'فعّلوا التحقق بخطوتين أولًا', mfa.enabled ? 428 : 403)
  const can = (p: string) => need(me!.perms.includes(p), 'ليست من صلاحياتكم')
  if (view === 'overview') {
    const alerts: { level: string; text: string; go: string }[] = [], n = async (q: string, ...v: unknown[]) => (await one<{ n: number }>(env.DB, q, ...v))!.n ?? 0
    const add = (when: number | boolean, level: string, text: string, go: string) => when && alerts.push({ level, text, go })
    const has = (p: string) => me!.perms.includes(p)
    if (has('tickets')) { const x = await n("SELECT count(*) n FROM tickets WHERE state='new'"); add(x, 'info', `${x} رسالة جديدة من المستخدمين`, 'tickets') }
    if (has('analytics')) {
      const errors = await n("SELECT coalesce(sum(n),0) n FROM event_daily WHERE name='operation_failed' AND day=?", today())
      add(errors, errors > 20 ? 'high' : 'warn', `${errors} عطل في الخادم اليوم`, 'analytics')
      const failed = await n("SELECT coalesce(sum(n),0) n FROM event_daily WHERE name='login_failed' AND day=?", today())
      add(failed > 20, 'warn', `${failed} محاولة دخول فاشلة اليوم`, 'security')
      const idle = await n('SELECT count(*) n FROM clubs c WHERE coalesce((SELECT max(ts) FROM audit a WHERE a.c=c.id),0)<?', now() - 30 * 86400)
      add(idle, 'info', `${idle} نادٍ بلا نشاط منذ ٣٠ يومًا`, 'clubs')
    }
    if (me!.owner) {
      const pending = await n("SELECT count(*) n FROM company_applications WHERE state='pending'")
      add(pending, 'info', `${pending} طلب شركة ينتظر القرار`, 'companies')
      const weak = await n('SELECT count(*) n FROM admins a LEFT JOIN mfa m ON m.user=a.user AND m.enabled=1 WHERE m.user IS NULL')
      add(weak, 'warn', `${weak} حساب إداري لم يفعّل التحقق بخطوتين`, 'team')
      const backup = await one<{ value: string }>(env.DB, "SELECT value FROM platform_settings WHERE key='last_backup'")
      add(!backup || Number(backup.value) < now() - 7 * 86400, 'warn', backup ? 'آخر نسخة احتياطية أقدم من أسبوع' : 'لم تُسجَّل أي نسخة احتياطية', 'system')
    }
    const c = await config.read(env)
    add(c.maintenance, 'high', 'وضع الصيانة مفعّل', 'settings')
    add(!c.signup, 'warn', 'التسجيل الجديد موقوف', 'settings')
    for (const [k, f] of Object.entries(c.features)) add(!f.on, 'warn', `«${config.FEATURES[k]}» موقوف`, 'settings')
    return { alerts }
  }
  if (view === 'users') { can('users.read'); return users(env, q) }
  // كل ما يحدث في الموقع بالأسماء: للمالك وحده
  if (view === 'pulse') {
    need(me!.owner, 'غير متاح', 404)
    const db = env.DB
    return {
      clubs: await clubs(env),
      students: await all(db, `SELECT u.name,u.email FROM users u WHERE NOT EXISTS(SELECT 1 FROM founder_invites f WHERE f.person=u.id) AND NOT EXISTS(SELECT 1 FROM firms x WHERE x.user=u.id)
        AND NOT EXISTS(SELECT 1 FROM company_applications a WHERE a.user=u.id) ORDER BY u.rowid DESC LIMIT 500`),
      companies: [
        ...await all(db, "SELECT f.name,u.name rep,u.email,'active' state FROM firms f LEFT JOIN users u ON u.id=f.user LEFT JOIN companies c ON c.firm=f.user WHERE COALESCE(c.sandbox,0)=0 ORDER BY f.name LIMIT 200"),
        ...(await all(db, "SELECT a.data,u.name rep,u.email FROM company_applications a JOIN users u ON u.id=a.user WHERE a.state='pending' ORDER BY a.created DESC LIMIT 100"))
          .map(a => ({ name: String(JSON.parse(String(a.data || '{}')).company ?? ''), rep: a.rep, email: a.email, state: 'pending' })),
      ],
      submissions: await all(db, `SELECT o.state,json_extract(o.spec,'$.title') title,json_extract(o.body,'$.author') person,p.title program,c.name club
        FROM outputs o JOIN programs p ON p.id=o.p JOIN clubs c ON c.id=p.c WHERE o.state IN ('submitted','approved','returned') ORDER BY o.rowid DESC LIMIT 200`),
      challenges: await all(db, `SELECT u.name person,t.title,f.name company FROM entries e JOIN challenges t ON t.id=e.challenge JOIN firms f ON f.user=t.issuer JOIN users u ON u.id=e.student
        LEFT JOIN companies co ON co.firm=f.user WHERE COALESCE(co.sandbox,0)=0 ORDER BY e.created DESC LIMIT 200`),
      activities: await all(db, "SELECT a.title,a.day,c.name club,(SELECT count(*) FROM registrations r WHERE r.activity=a.id AND r.state='accepted') taken FROM activities a JOIN clubs c ON c.id=a.c WHERE a.state='open' AND a.day>=? ORDER BY a.day LIMIT 100", today()),
      community: await all(db, "SELECT p.kind,u.name person,json_extract(p.data,'$.title') title,json_extract(p.data,'$.text') text FROM plus p JOIN users u ON u.id=p.owner WHERE p.kind IN ('post','comment') AND json_extract(p.data,'$.mod')='pending' ORDER BY p.created DESC LIMIT 100"),
    }
  }
  if (view === 'user') { can('users.read'); return userDetail(env, u, q.get('id') ?? '') }
  if (view === 'clubs') { can('clubs.read'); return { rows: await clubs(env) } }
  if (view === 'team') {
    can('team')
    return { admins: await all(env.DB, 'SELECT a.user id,u.name,u.email,a.level,r.name role,a.created,coalesce(x.enabled,0) mfa FROM admins a JOIN users u ON u.id=a.user LEFT JOIN admin_roles r ON r.id=a.role LEFT JOIN mfa x ON x.user=a.user ORDER BY a.created'),
      owners: await all(env.DB, 'SELECT u.name,u.email FROM founder_invites f JOIN users u ON u.id=f.person'),
      roles: (await all(env.DB, 'SELECT id,name,perms FROM admin_roles ORDER BY name')).map(r => ({ ...r, perms: JSON.parse(r.perms) })) }
  }
  if (view === 'settings') {
    need(me!.perms.includes('settings') || me!.perms.includes('emergency'), 'ليست من صلاحياتكم')
    return { config: await config.read(env), features: config.FEATURES, clubs: await all(env.DB, 'SELECT id,name FROM clubs ORDER BY name LIMIT 300'),
      versions: await all(env.DB, 'SELECT s.seq,s.reason,s.ts,s.value,u.name FROM settings_versions s LEFT JOIN users u ON u.id=s.actor ORDER BY s.seq DESC LIMIT 15') }
  }
  if (view === 'tickets') {
    can('tickets')
    const state = q.get('state') ?? ''
    return { rows: await all(env.DB, `SELECT t.*,u.name,u.email FROM tickets t JOIN users u ON u.id=t.user WHERE ?1='' OR t.state=?1 ORDER BY t.created DESC LIMIT 200`, state),
      byFeature: await all(env.DB, "SELECT feature,kind,count(*) n FROM tickets WHERE state<>'closed' GROUP BY feature,kind ORDER BY n DESC LIMIT 15") }
  }
  if (view === 'security') {
    can('security.read')
    return { rows: await all(env.DB, 'SELECT s.ts,s.kind,s.detail,u.name user,a.name actor FROM security_log s LEFT JOIN users u ON u.id=s.user LEFT JOIN users a ON a.id=s.actor ORDER BY s.seq DESC LIMIT 100'),
      admin: await all(env.DB, 'SELECT p.stamp ts,p.action kind,p.detail,a.name actor,p.target FROM platform_log p LEFT JOIN users a ON a.id=p.actor ORDER BY p.seq DESC LIMIT 100') }
  }
  if (view === 'registry') { can('analytics'); return { events: Object.entries(REGISTRY).map(([name, d]) => ({ name, ...d })) } }
  throw new Fail(404, 'غير متاح')
}

// ---------- الإجراءات ----------
export async function action(env: Env, u: Who, d: any) {
  const me = await who(env, u)
  need(me, 'غير متاح', 404)
  const db = env.DB, a = String(d.action ?? '')
  const log = (what: string, target: string, detail = '') => db.prepare('INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)').bind(u.id, what, target, detail, now())
  const can = (p: string) => need(me!.perms.includes(p), 'ليست من صلاحياتكم')

  if (a === 'mfa_start') {
    const old = await one(db, 'SELECT enabled FROM mfa WHERE user=?', u.id)
    need(!old?.enabled, 'التحقق مفعّل. لتغييره راجعوا دليل الاستعادة', 409)
    const nonce = uid(16), secret = base32(await secretOf(env, u.id, nonce))
    await run(db, 'INSERT OR REPLACE INTO mfa(user,nonce,enabled,last_step,recovery) VALUES(?,?,0,0,\'[]\')', u.id, nonce)
    return { secret, url: `otpauth://totp/NASJ:${encodeURIComponent(u.email)}?secret=${secret}&issuer=NASJ` }
  }
  if (a === 'mfa_confirm') {
    await check(env, u, d.code)
    const codes = Array.from({ length: 8 }, () => uid(5))
    const r = await run(db, 'UPDATE mfa SET enabled=1,recovery=? WHERE user=? AND enabled=0', JSON.stringify(await Promise.all(codes.map(digest))), u.id)
    need(r.meta.changes, 'مفعّل بالفعل', 409)
    await grantStep(env, u); await security(env, 'mfa_enabled', u.id, u.id).run()
    return { codes }
  }
  if (a === 'mfa_verify') { await check(env, u, d.code); await grantStep(env, u); return { ok: true } }

  await stepUp(env, u)  // كل ما يلي يغيّر شيئًا
  const reason = (required = false) => txt(d.reason ?? '', 200, required)

  if (a === 'role_save') {
    can('team')
    need(Array.isArray(d.perms) && d.perms.length && d.perms.every((p: any) => p in PERMS), 'صلاحيات غير صالحة', 422)
    const name = txt(d.name, 40)
    await db.batch([db.prepare('INSERT INTO admin_roles VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET perms=excluded.perms').bind(uid(), name, JSON.stringify([...new Set(d.perms)]), now()), log('role_save', name)])
    return { ok: true }
  }
  if (a === 'admin_set') {
    can('team')
    const person = await one(db, 'SELECT u.id,f.person owner FROM users u LEFT JOIN founder_invites f ON f.person=u.id WHERE u.email=?', txt(d.email, 200).toLowerCase())
    need(person, 'لا يوجد حساب بهذا البريد. يسجّل صاحبه أولًا', 404)
    need(!person!.owner && person!.id !== u.id, 'لا يُعدَّل حساب المالك', 409)
    const level = String(d.level); need(level in LEVELS, 'مستوى غير معروف', 422)
    let role = null
    if (level === 'custom') { role = txt(d.role, 40); need(await one(db, 'SELECT id FROM admin_roles WHERE id=?', role), 'اختاروا دورًا', 422) }
    await db.batch([db.prepare('INSERT OR REPLACE INTO admins VALUES(?,?,?,?,?)').bind(person!.id, level, role, u.id, now()), db.prepare('DELETE FROM sessions WHERE user=?').bind(person!.id),
      log('admin_set', person!.id, level), security(env, 'role_change', person!.id, u.id, level)])
    return { ok: true }
  }
  if (a === 'admin_remove') {
    can('team')
    const id = txt(d.id, 40)
    await db.batch([db.prepare('DELETE FROM admins WHERE user=?').bind(id), db.prepare('DELETE FROM sessions WHERE user=? AND user<>?').bind(id, u.id), log('admin_remove', id), security(env, 'role_change', id, u.id, 'removed')])
    return { ok: true }
  }
  if (a === 'hold' || a === 'release' || a === 'signout') {
    can(a === 'signout' ? 'users.signout' : 'users.manage')
    const id = txt(d.id, 40), why = reason(a === 'hold')
    const target = await one(db, 'SELECT u.id,f.person owner,x.user admin FROM users u LEFT JOIN founder_invites f ON f.person=u.id LEFT JOIN admins x ON x.user=u.id WHERE u.id=?', id)
    need(target && id !== u.id && !target.owner && !(env.NASJ_FOUNDER_IDS ?? '').split(',').includes(id) && (me!.owner || !target.admin), 'الحساب غير متاح')
    const steps = a === 'release' ? [db.prepare('DELETE FROM account_hold WHERE person=?').bind(id)]
      : a === 'hold' ? [db.prepare('INSERT OR REPLACE INTO account_hold VALUES(?,?,?,?)').bind(id, u.id, why, now()), db.prepare('DELETE FROM sessions WHERE user=?').bind(id)]
      : [db.prepare('DELETE FROM sessions WHERE user=?').bind(id)]
    await db.batch([...steps, log(a, id, why), security(env, a, id, u.id, why)])
    return { ok: true }
  }
  if (a === 'export_users') {
    can('users.manage'); can('users.read')
    const rows = await all(db, 'SELECT u.name,u.email,u.student,u.phone,m.created,m.last_login FROM users u LEFT JOIN user_meta m ON m.user=u.id ORDER BY u.name LIMIT 5000')
    await db.batch([log('export_users', 'users', String(rows.length)), security(env, 'export_users', '', u.id, String(rows.length))])
    return { rows }
  }
  if (a === 'rename') {
    can('users.manage')
    const id = txt(d.id, 40), name = tripleName(d.name), why = reason(true)
    const target = await one(db, 'SELECT u.name,f.person owner,x.user admin FROM users u LEFT JOIN founder_invites f ON f.person=u.id LEFT JOIN admins x ON x.user=u.id WHERE u.id=?', id)
    need(target && !target.owner && (me!.owner || !target.admin), 'الحساب غير متاح')
    await db.batch([db.prepare('UPDATE users SET name=? WHERE id=?').bind(name, id), log('rename', id, target!.name + ' ← ' + name + ' · ' + why), security(env, 'data_corrected', id, u.id, why)])
    return { ok: true }
  }
  if (a === 'suspend' || a === 'resume') {
    can('clubs.manage')
    const club = await one(db, 'SELECT id,name FROM clubs WHERE id=?', txt(d.club, 40))
    need(club, 'النادي غير موجود', 404)
    const why = reason(a === 'suspend')
    await db.batch([db.prepare('INSERT OR REPLACE INTO club_flags VALUES(?,?,?,?,?)').bind(club!.id, a === 'suspend' ? 1 : 0, why, u.id, now()), log('club_' + a, club!.id, why)])
    return { ok: true }
  }
  if (a === 'config' || a === 'rollback') {
    const old = await config.read(env)
    let next: config.Config
    if (a === 'rollback') {
      const v = await one(db, 'SELECT value FROM settings_versions WHERE seq=?', Number(d.version) || 0)
      need(v, 'الإصدار غير موجود', 404)
      next = config.clean(JSON.parse(v!.value))
    } else next = config.clean(d.config)
    // مفاتيح الطوارئ لصلاحية الطوارئ، والنص العام للإعدادات
    if (old.maintenance !== next.maintenance || old.signup !== next.signup || JSON.stringify(old.features) !== JSON.stringify(next.features)) can('emergency')
    if (old.notice !== next.notice) need(me!.perms.includes('settings') || me!.perms.includes('emergency'), 'ليست من صلاحياتكم')
    const why = reason(), value = JSON.stringify(next)
    const first = await one(db, 'SELECT count(*) n FROM settings_versions')
    await db.batch([
      ...(first!.n ? [] : [db.prepare('INSERT INTO settings_versions(value,actor,reason,ts) VALUES(?,?,?,?)').bind(JSON.stringify(old), u.id, 'قبل أول تعديل', now())]),
      db.prepare("INSERT OR REPLACE INTO platform_settings VALUES('config',?)").bind(value),
      db.prepare('INSERT INTO settings_versions(value,actor,reason,ts) VALUES(?,?,?,?)').bind(value, u.id, why, now()),
      log(a, 'config', why),
    ])
    return { ok: true, config: next }
  }
  if (a === 'ticket') {
    can('tickets')
    const t = await one(db, 'SELECT id,user,state,reply,severity,priority FROM tickets WHERE id=?', txt(d.id, 40))
    need(t, 'غير موجود', 404)
    const pick = (v: unknown, allowed: string[], old: string) => v === undefined ? old : (need(allowed.includes(String(v)), 'قيمة غير معروفة', 422), String(v))
    const reply = d.reply === undefined ? t!.reply : txt(d.reply, 800, false)
    await db.batch([
      db.prepare('UPDATE tickets SET state=?,severity=?,priority=?,reply=?,updated=? WHERE id=?').bind(pick(d.state, STATES, t!.state), pick(d.severity, SEVERITY, t!.severity), pick(d.priority, PRIORITY, t!.priority), reply, now(), t!.id),
      ...(reply && reply !== t!.reply ? [db.prepare('INSERT OR REPLACE INTO notifications(id,user,key,title,body,link,created) VALUES(?,?,?,?,?,?,?)').bind(uid(), t!.user, 'ticket:' + t!.id, 'رد على رسالتكم', reply.slice(0, 200), '/support', now())] : []),
      log('ticket', t!.id, String(d.state ?? '')),
    ])
    return { ok: true }
  }
  throw new Fail(422, 'إجراء غير معروف')
}

// ---------- البلاغات والاقتراحات (لكل مستخدم) ----------
export const KINDS: Record<string, string> = { bug: 'مشكلة تقنية', idea: 'اقتراح', complaint: 'شكوى', report: 'بلاغ عن إساءة', correction: 'تصحيح بياناتي', deletion: 'طلب حذف بياناتي' }
const STATE_NAMES: Record<string, string> = { new: 'جديدة', open: 'قيد المتابعة', planned: 'مجدولة', done: 'تمت', closed: 'مغلقة' }
const STATES = Object.keys(STATE_NAMES), SEVERITY = ['', 'low', 'medium', 'high', 'critical'], PRIORITY = ['', 'P0', 'P1', 'P2', 'P3']
// شكل الرد هو ما تتوقعه صفحة «الدعم» الموجودة في الواجهة
export const myTickets = async (env: Env, u: Who) => ({ kinds: KINDS, states: STATE_NAMES, clubs: [],
  mine: await all(env.DB, 'SELECT id,kind,feature,message,state,reply,created FROM tickets WHERE user=? ORDER BY created DESC LIMIT 50', u.id) })
export async function submit(env: Env, u: Who, d: any) {
  await limit(env, 'ticket' + u.id, 5)
  need(Object.hasOwn(KINDS, d.kind), 'اختاروا نوع الرسالة', 422)
  const id = uid(), t = now()
  await run(env.DB, 'INSERT INTO tickets(id,user,kind,feature,message,rating,created,updated) VALUES(?,?,?,?,?,?,?,?)', id, u.id, d.kind, txt(d.feature ?? '', 40, false), txt(d.message, 2000), int(d.rating, 0, 5), t, t)
  await track(env, 'feedback_submitted', { actor: u.id, entity: d.kind, dedup: id })
  return { id }
}
