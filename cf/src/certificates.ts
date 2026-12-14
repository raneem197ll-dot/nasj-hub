// الشهادات: مسودة ← مطابقة ← اعتماد. البيانات المعتمدة تُحفظ على الخادم ولكل شهادة رقم تحقق.
// ملف PDF لا يُخزن: يُرسم في المتصفح من هذه البيانات والقالب المعتمد، فيُسترجع بنفسه دائمًا.
import { bump, heavyAllowed } from './system'
import { track } from './events'
import { Club } from './access'
import { Env, all, date, need, now, one, run, today, txt, uid } from './http'
import type { Who } from './session'

export const MOST = 1000, CHUNK = 250
const FIELDS = ['title', 'program', 'date', 'club']
const clean = (v: unknown) => { const s = txt(v, 90).replace(/\s+/g, ' '); need(!/[<>\u0000-\u001F‪-‮⁦-⁩]/.test(s), 'اسم يحوي رموزًا غير مسموحة', 422); return s }
const mail = (v: unknown) => { const s = txt(v ?? '', 200, false).toLowerCase(); need(!s || /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/.test(s), 'بريد غير صحيح: ' + s.slice(0, 60), 422); return s }
/** للمقارنة فقط: يوحّد الهمزات والتاء المربوطة والألف المقصورة ويحذف التشكيل. لا تُمنح شهادة بناءً عليه. */
const SAME: Record<string, string> = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ة': 'ه', 'ى': 'ي' }
// حد المعالج ضيق: NFKC فقط لأشكال العرض، ومرور واحد على الحروف
export const fold = (s: string) => (/[\uFB00-\uFEFF]/.test(s) ? s.normalize('NFKC') : s).replace(/[ً-ٰٟـ]/g, '').replace(/[أإآٱةى]/g, ch => SAME[ch]).replace(/\s+/g, ' ').trim().toLowerCase()
/** الاسم الأول والأخير من نص مطوي. */
const tail = (folded: string) => { const w = folded.split(' '); return w.length > 1 ? w[0] + ' ' + w[w.length - 1] : w[0] }
const ends = (s: string) => tail(fold(s))
const masked = (e: string) => e.replace(/^(.{2})[^@]*/, '$1•••')
const num = (v: unknown, lo: number, hi: number, d: number) => { const n = v === undefined || v === '' ? d : Number(v); need(Number.isFinite(n) && n >= lo && n <= hi, 'موضع أو حجم غير صالح', 422); return n }
function place(l: any, y: number, size: number) {
  return { x: num(l?.x, 0, 100, 50), y: num(l?.y, 0, 100, y), size: num(l?.size, 8, 96, size) }
}
function checkLayout(l: any = {}) {
  const color = typeof l.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(l.color) ? l.color : '#120d10'
  const fields = Array.isArray(l.fields) ? l.fields.slice(0, FIELDS.length).map((f: any) => { need(FIELDS.includes(f?.key), 'حقل غير معروف', 422); return { key: f.key, ...place(f, 70, 18) } }) : []
  return JSON.stringify({ ...place(l, 50, 34), color, fields })
}
const audit = (env: Env, c: string, user: string, what: string, target: string, details: string) =>
  env.DB.prepare('INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)').bind(c, user, what, target, details, now())
const reviewed = async (env: Env, c: string) => (await one(env.DB, "SELECT value FROM club_settings WHERE c=? AND key='cert_review'", c))?.value === '1'
const NOTE = `INSERT OR IGNORE INTO notifications(id,user,key,title,body,link,created)
  SELECT lower(hex(randomblob(12))),t.person,'cert:'||t.token,'صدرت لك شهادة: '||b.title,c.name,'/api/nasj/core/mine/'||t.token,?1
  FROM certificates t JOIN certificate_batches b ON b.id=t.batch JOIN clubs c ON c.id=b.c WHERE t.person IS NOT NULL AND t.revoked=0 AND `

/** الشهادات الصادرة لبريده قبل تسجيله تصبح في حسابه. البريد هنا مؤكد من Google. */
export async function claim(env: Env, user: string, email: string) {
  const r = await run(env.DB, 'UPDATE certificates SET person=? WHERE person IS NULL AND email=?', user, email)
  if (!r.meta.changes) return
  await run(env.DB, NOTE + 't.person=?2 AND t.email=?3', now(), user, email)
  await track(env, 'certificate_claimed', { actor: user, n: r.meta.changes })
}

async function load(env: Env, u: Who, id: unknown) {
  const b = await one(env.DB, 'SELECT b.*,c.name club FROM certificate_batches b JOIN clubs c ON c.id=b.c WHERE b.id=?', txt(id, 40))
  need(b, 'الدفعة غير موجودة', 404)
  const c = await Club.load(env, b!.c, u)
  need(c.can('issue', b!.scope) || c.can('approve', b!.scope), 'الدفعة غير موجودة', 404)
  return { b: b!, c }
}
const draftOf = async (env: Env, u: Who, id: unknown) => {
  const x = await load(env, u, id)
  need(x.b.status === 'draft', 'اعتُمدت هذه الدفعة ولا تقبل التعديل', 409)
  x.c.require('issue', x.b.scope)
  return x
}

async function draft(env: Env, u: Who, d: any) {
  const c = await Club.load(env, d.club, u)
  const scope = txt(d.scope || c.id); c.path(scope)
  c.require('issue', scope)
  await heavyAllowed(env)
  const request = txt(d.request, 40)  // إعادة المحاولة بالرمز نفسه تعيد المسودة نفسها
  const done = await one(env.DB, 'SELECT id,status FROM certificate_batches WHERE c=? AND request=?', c.id, request)
  if (done) return { id: done.id as string, repeated: true, state: done.status as string }
  let activity = '', program = txt(d.program ?? '', 120, false), held = date(d.date ?? '', false)
  if (d.activity) {
    const a = await one(env.DB, 'SELECT id,title,day FROM activities WHERE id=? AND c=?', txt(d.activity, 60), c.id)
    need(a, 'النشاط ليس من أنشطة هذا النادي', 422)
    activity = a!.id; program ||= a!.title; held ||= a!.day
  }
  let template: string | null = null
  if (d.template) {
    const f = await one(env.DB, "SELECT id FROM stored_files WHERE id=? AND c=? AND purpose='template' AND deleted=0 AND mime LIKE 'image/%'", txt(d.template), c.id)
    need(f, 'القالب غير متاح. يلزم صورة PNG أو JPG', 422); template = f!.id
  }
  const skills = d.skills ?? []
  need(Array.isArray(skills) && skills.length <= 8, 'حتى ٨ مهارات', 422)
  const id = uid()
  await run(env.DB, `INSERT INTO certificate_batches(id,c,scope,title,layout,template,issuer,request,created,status,activity,program,held,skills)
    VALUES(?,?,?,?,?,?,?,?,?,'draft',?,?,?,?)`, id, c.id, scope, txt(d.title, 120), checkLayout(d.layout), template, u.id, request, now(), activity, program, held,
    JSON.stringify([...new Set(skills.map((s: unknown) => txt(s, 40)))]))
  return { id, repeated: false, state: 'draft' }
}

const put = (env: Env, batch: string, rows: { i: number; n: string; e: string }[]) => run(env.DB,
  `INSERT OR REPLACE INTO certificate_drafts(batch,position,name,email) SELECT ?1,json_extract(value,'$.i'),json_extract(value,'$.n'),json_extract(value,'$.e') FROM json_each(?2)`, batch, JSON.stringify(rows))

/** دفعة من الأسماء. إعادة إرسالها بالمواضع نفسها تستبدلها، فيُستكمل الرفع بعد أي انقطاع. */
async function add(env: Env, u: Who, d: any) {
  const { b } = await draftOf(env, u, d.id)
  need(Array.isArray(d.rows) && d.rows.length >= 1 && d.rows.length <= CHUNK, `من اسم إلى ${CHUNK} في الدفعة الواحدة`, 422)
  const rows = d.rows.map((p: any) => ({ i: num(p?.position, 0, MOST - 1, -1), n: clean(p?.name), e: mail(p?.email) }))
  need(rows.every((r: any) => Number.isInteger(r.i) && r.i >= 0), 'ترتيب غير صالح', 422)
  await put(env, b.id, rows)
  return { saved: rows.length }
}

/** من سجلات المنصة: الهوية تأتي من الحساب نفسه لا من الاسم. */
async function fill(env: Env, u: Who, d: any) {
  const { b, c } = await draftOf(env, u, d.id)
  let from: string, params: unknown[]
  if (d.source === 'attendance') {
    const a = await one(env.DB, 'SELECT id,scope FROM activities WHERE id=? AND c=?', txt(d.activity || b.activity, 60), c.id)
    need(a, 'اختاروا نشاطًا من أنشطة النادي', 422)
    c.require('approve', a!.scope)
    from = 'registrations r JOIN users u ON u.id=r.user WHERE r.activity=?2 AND r.attended>0'; params = [a!.id]
  } else {
    need(d.source === 'members', 'مصدر غير معروف', 422)
    c.require('members', b.scope)
    const units = [...c.units.keys(), c.id].filter(s => c.path(s).includes(b.scope))
    from = "users u WHERE u.id IN (SELECT user FROM members WHERE c=?2 AND state='active' AND unit IN (SELECT value FROM json_each(?3)))"; params = [c.id, JSON.stringify(units)]
  }
  const r = await run(env.DB, `INSERT INTO certificate_drafts(batch,position,name,email,person)
    SELECT ?1,(SELECT coalesce(max(position)+1,0) FROM certificate_drafts WHERE batch=?1)+row_number() OVER (ORDER BY u.name,u.id)-1,u.name,u.email,u.id
    FROM ${from} AND u.id NOT IN (SELECT person FROM certificate_drafts WHERE batch=?1 AND person IS NOT NULL) LIMIT ${MOST}`, b.id, ...params)
  const total = await one(env.DB, 'SELECT count(*) n FROM certificate_drafts WHERE batch=?', b.id)
  if (total!.n > MOST) { await run(env.DB, 'DELETE FROM certificate_drafts WHERE batch=? AND position>=?', b.id, MOST) }
  return { added: r.meta.changes, truncated: total!.n > MOST }
}

const programKey = (b: Record<string, any>) => b.c + ':' + (b.activity || fold(b.program || b.title))

/** نتيجة المطابقة قبل الاعتماد: لكل سطر حالة، دون ربط أي حساب بالاسم. */
export async function check(env: Env, u: Who, id: string) {
  const { b, c } = await load(env, u, id)
  need(b.status === 'draft', 'اعتُمدت هذه الدفعة', 409)
  const rows = await all(env.DB, `SELECT d.position,d.name,d.email,u.id person,u.name account FROM certificate_drafts d
    LEFT JOIN users u ON u.id=coalesce(d.person,(SELECT id FROM users WHERE email=d.email AND d.email<>'')) WHERE d.batch=? ORDER BY d.position`, b.id)
  const had = await all(env.DB, "SELECT email,name,person FROM certificates WHERE program<>'' AND program=? AND revoked=0", programKey(b))
  const hadMail = new Set(had.map(r => r.email).filter(Boolean)), hadPerson = new Set(had.map(r => r.person).filter(Boolean)), hadName = new Set(had.filter(r => !r.email).map(r => r.name))
  // للتنبيه فقط: أعضاء النادي والمسجلون في أنشطته، لا كل مستخدمي المنصة
  const near = await all(env.DB, `SELECT name,email FROM users WHERE id IN (SELECT user FROM members WHERE c=?1 UNION SELECT r.user FROM registrations r JOIN activities a ON a.id=r.activity WHERE a.c=?1) LIMIT 3000`, c.id)
  const byName = new Map<string, string>()
  if (rows.some(r => !r.person)) for (const n of near) byName.set(ends(n.name), n.email)  // لا حاجة إن طابق الجميع
  const folded = rows.map(r => fold(r.name))
  const firstMail = new Map<string, number>(), names = new Map<string, number>()
  rows.forEach((r, i) => {
    if (r.email && !firstMail.has(r.email)) firstMail.set(r.email, r.position)
    names.set(folded[i], (names.get(folded[i]) ?? 0) + 1)
  })
  return {
    state: b.status, review: await reviewed(env, c.id),
    canApprove: c.can('issue', b.scope) && (!(await reviewed(env, c.id)) || c.owner === u.id || u.founder || (c.can('approve', b.scope) && b.issuer !== u.id)),
    rows: rows.map((r, i) => {
      const flags: string[] = []
      if (r.email && firstMail.get(r.email) !== r.position) flags.push('repeated')
      if ((r.email && hadMail.has(r.email)) || (r.person && hadPerson.has(r.person)) || (!r.email && hadName.has(r.name))) flags.push('issued')
      if (names.get(folded[i])! > 1) flags.push('samename')
      if (r.account && r.account !== r.name && fold(r.account) !== folded[i]) flags.push('differs')
      if (r.email && !r.person && !r.email.endsWith('@gmail.com')) flags.push('domain')
      const hint = !r.person ? byName.get(tail(folded[i])) : undefined
      return { position: r.position, name: r.name, email: r.email, state: r.person ? 'account' : r.email ? 'pending' : 'noemail', account: r.account ?? '', flags, hint: hint && hint !== r.email ? masked(hint) : '' }
    }),
  }
}

/** الاعتماد ذرّي: إما تصدر الدفعة كلها أو لا يصدر منها شيء، ولا تصدر مرتين. */
async function approve(env: Env, u: Who, d: any) {
  const { b, c } = await load(env, u, d.id)
  if (b.status === 'issued') return { id: b.id, repeated: true, count: (await one(env.DB, 'SELECT count(*) n FROM certificates WHERE batch=?', b.id))!.n }
  c.require('issue', b.scope)
  if (await reviewed(env, c.id) && c.owner !== u.id && !u.founder)
    need(c.can('approve', b.scope) && b.issuer !== u.id, 'هذا النادي يشترط اعتماد الدفعة من شخص آخر يملك صلاحية الاعتماد')
  await heavyAllowed(env)
  const list = (v: unknown) => { const a = v ?? []; need(Array.isArray(a) && a.length <= MOST && a.every(Number.isInteger), 'اختيار غير صالح', 422); return JSON.stringify(a) }
  const skip = list(d.skip), again = list(d.again), key = programKey(b), stamp = now(), db = env.DB
  const open = "EXISTS(SELECT 1 FROM certificate_batches WHERE id=?1 AND status='draft')"
  const res = await db.batch([
    db.prepare(`INSERT INTO certificates(token,batch,position,name,person,issued,email,program)
      SELECT lower(hex(randomblob(16))),d.batch,d.position,d.name,coalesce(d.person,(SELECT id FROM users WHERE email=d.email AND d.email<>'')),?2,d.email,?3
      FROM (SELECT *,min(position) OVER (PARTITION BY email) first FROM certificate_drafts
        WHERE batch=?1 AND position NOT IN (SELECT value FROM json_each(?4))) d
      WHERE ${open} AND (d.position IN (SELECT value FROM json_each(?5)) OR (
        (d.email='' OR d.position=d.first)
        AND NOT (d.email<>'' AND EXISTS(SELECT 1 FROM certificates x WHERE x.program<>'' AND x.program=?3 AND x.email=d.email AND x.revoked=0 AND x.batch<>d.batch))
        AND NOT (d.email='' AND EXISTS(SELECT 1 FROM certificates x WHERE x.program<>'' AND x.program=?3 AND x.email='' AND x.name=d.name AND x.revoked=0 AND x.batch<>d.batch))))
      ORDER BY d.position`).bind(b.id, stamp, key, skip, again),
    db.prepare(NOTE + 't.batch=?2').bind(stamp, b.id),
    db.prepare(`INSERT INTO audit(c,actor,action,target,details,ts) SELECT ?2,?3,'certificate.issue',?1,(SELECT count(*) FROM certificates WHERE batch=?1),?4 WHERE ${open}`).bind(b.id, c.id, u.id, stamp),
    db.prepare(`DELETE FROM certificate_drafts WHERE batch=?1 AND ${open}`).bind(b.id),
    db.prepare("UPDATE certificate_batches SET status='issued',approver=?2,created=?3 WHERE id=?1 AND status='draft'").bind(b.id, u.id, stamp),
  ])
  const count = (await one(db, 'SELECT count(*) n FROM certificates WHERE batch=?', b.id))!.n
  if (res[4].meta.changes) await track(env, 'certificate_issued', { actor: u.id, club: c.id, entity: b.id, n: count, dedup: b.id })
  return { id: b.id, count, repeated: !res[4].meta.changes }
}

/** الطلب الواحد (حتى ٥٠٠ اسم): يتحقق من الأسماء كلها، ثم مسودة فأسماء فاعتماد. */
async function issue(env: Env, u: Who, d: any) {
  // الصلاحية قبل فحص المدخلات
  const c = await Club.load(env, d.club, u), scope = txt(d.scope || c.id); c.path(scope); c.require('issue', scope)
  need(Array.isArray(d.people) && d.people.length >= 1 && d.people.length <= 500, 'من اسم إلى ٥٠٠ اسم', 422)
  const rows = d.people.map((p: any, i: number) => ({ position: i, name: clean(typeof p === 'string' ? p : p?.name), email: mail(typeof p === 'string' ? '' : p?.email) }))
  const made = await draft(env, u, d)
  if (made.state === 'issued') return { id: made.id, repeated: true }
  await put(env, made.id, rows.map((r: any) => ({ i: r.position, n: r.name, e: r.email })))
  return approve(env, u, { id: made.id })
}

async function change(env: Env, u: Who, d: any) {
  const t = await one(env.DB, 'SELECT token,batch,position,person,email,revoked FROM certificates WHERE token=?', txt(d.token, 40))
  need(t, 'الشهادة غير موجودة', 404)
  const { b, c } = await load(env, u, t!.batch)
  c.require('issue', b.scope)
  const reason = txt(d.reason, 200)
  const note = audit(env, c.id, u.id, 'certificate.' + d.action, t!.token, reason)
  const revoke = env.DB.prepare('UPDATE certificates SET revoked=1,reason=? WHERE token=? AND revoked=0').bind(reason, t!.token)
  if (d.action === 'revoke') {
    need(!t!.revoked, 'ملغاة بالفعل', 409)
    await env.DB.batch([revoke, note])
    return { ok: true }
  }
  need(!t!.revoked, 'الشهادة ملغاة', 409)
  // البريد لا يتغير إلا لشهادة لم يطالب بها أحد، فلا تنتقل ملكية شهادة من حساب إلى آخر
  const email = d.email === undefined ? t!.email : mail(d.email)
  need(email === t!.email || !t!.person, 'استلمها صاحبها. ألغوها وأصدروا غيرها', 409)
  const token = uid(16)
  const res = await env.DB.batch([
    env.DB.prepare(`INSERT INTO certificates(token,batch,position,name,person,replaces,issued,email,program,shown)
      SELECT ?1,batch,position,?2,coalesce(person,(SELECT id FROM users WHERE email=?3 AND ?3<>'')),token,?4,?3,program,shown FROM certificates WHERE token=?5 AND NOT EXISTS(SELECT 1 FROM certificates WHERE replaces=?5)`)
      .bind(token, clean(d.name), email, now(), t!.token),
    revoke, note, env.DB.prepare(NOTE + 't.token=?2').bind(now(), token)])
  need(res[0].meta.changes, 'أُعيد إصدارها بالفعل', 409)
  return { token }
}

export async function action(env: Env, u: Who, d: any): Promise<object> {
  if (d.action === 'draft') return draft(env, u, d)
  if (d.action === 'add') return add(env, u, d)
  if (d.action === 'fill') return fill(env, u, d)
  if (d.action === 'approve') return approve(env, u, d)
  if (d.action === 'issue') return issue(env, u, d)
  if (d.action === 'discard') {
    const { b, c } = await draftOf(env, u, d.id)
    await env.DB.batch([env.DB.prepare('DELETE FROM certificate_drafts WHERE batch=?').bind(b.id),
      env.DB.prepare("DELETE FROM certificate_batches WHERE id=? AND status='draft'").bind(b.id), audit(env, c.id, u.id, 'certificate.discard', b.id, '')])
    return { ok: true }
  }
  if (d.action === 'review') {
    const c = await Club.load(env, d.club, u)
    need(c.owner === u.id || u.founder, 'هذا الإعداد لقائد النادي')
    await env.DB.batch([env.DB.prepare("INSERT OR REPLACE INTO club_settings VALUES(?,'cert_review',?)").bind(c.id, d.on === true ? '1' : '0'), audit(env, c.id, u.id, 'certificate.review', c.id, String(d.on === true))])
    return { ok: true }
  }
  need(['revoke', 'reissue'].includes(d.action), 'إجراء غير معروف', 422)
  return change(env, u, d)
}

export async function batch(env: Env, u: Who, id: string) {
  const { b } = await load(env, u, id)
  const items = await all(env.DB, "SELECT token,position,name,email,revoked,reason,replaces,person IS NOT NULL claimed FROM certificates WHERE batch=? ORDER BY position,issued", b.id)
  return { id: b.id, state: b.status, title: b.title, club: b.club, program: b.program, date: b.held || today(), created: b.created,
    template: b.template ? `/api/nasj/certificates/${b.id}/template` : null, templateId: b.template, layout: JSON.parse(b.layout), verifyBase: env.NASJ_URL + '/verify/', items }
}

export async function batchTemplate(env: Env, u: Who, id: string) {
  const { b } = await load(env, u, id)
  return templateBody(env, b.template)
}
/** القالب المعتمد يبقى حتى لو حذفه النادي من ملفاته أو رفع غيره. */
async function templateBody(env: Env, id: string | null) {
  const f = id ? await one(env.DB, 'SELECT hash,mime FROM stored_files WHERE id=?', id) : null
  need(f && env.FILES, 'القالب غير متاح', 404)
  await bump(env, 'kvReads')
  const body = await env.FILES!.get('f/' + f!.hash, 'stream')
  need(body, 'الملف يُجهَّز. أعيدوا المحاولة بعد دقيقة', 503)
  return new Response(body, { headers: { 'Content-Type': f!.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" } })
}

export async function list(env: Env, u: Who, clubId: unknown) {
  const c = await Club.load(env, clubId, u)
  const rows = await all(env.DB, `SELECT b.id,b.title,b.program,b.scope,b.status,b.created,
      (SELECT count(*) FROM certificate_drafts d WHERE d.batch=b.id) queued,
      count(t.token) total,coalesce(sum(t.revoked=0),0) valid,coalesce(sum(t.revoked=0 AND t.person IS NOT NULL),0) claimed,
      coalesce(sum(t.revoked=0 AND t.person IS NULL AND t.email<>''),0) pending,coalesce(sum(t.revoked),0) revoked
    FROM certificate_batches b LEFT JOIN certificates t ON t.batch=b.id WHERE b.c=? GROUP BY b.id ORDER BY b.created DESC LIMIT 100`, c.id)
  const batches = rows.filter(b => c.can('issue', b.scope) || c.can('approve', b.scope))
  need(batches.length || Object.values([c.id, ...c.units.keys()]).some(s => c.can('issue', s)), 'غير متاح', 404)
  const ids = JSON.stringify(batches.map(b => b.id))
  const log = await all(env.DB, `SELECT u.name,a.action,a.details,a.ts FROM audit a JOIN users u ON u.id=a.actor WHERE a.c=?1 AND a.action LIKE 'certificate.%'
    AND (a.target IN (SELECT value FROM json_each(?2)) OR a.target IN (SELECT token FROM certificates WHERE batch IN (SELECT value FROM json_each(?2)))) ORDER BY a.seq DESC LIMIT 30`, c.id, ids)
  const activities = await all(env.DB, "SELECT id,title,day,scope FROM activities WHERE c=? AND state='open' ORDER BY day DESC LIMIT 100", c.id)
  const templates = await all(env.DB, "SELECT id,name FROM stored_files WHERE c=? AND purpose='template' AND deleted=0 AND mime LIKE 'image/%' ORDER BY created DESC LIMIT 30", c.id)
  return { batches, log, activities, templates, review: await reviewed(env, c.id), canReview: c.owner === u.id || u.founder, today: today() }
}

// ---------- صاحب الشهادة ----------
const OWN = `SELECT t.token,t.name,t.shown,b.title,b.program,b.held,b.skills,b.layout,b.template,b.created,c.id c,c.name club
  FROM certificates t JOIN certificate_batches b ON b.id=t.batch JOIN clubs c ON c.id=b.c WHERE t.revoked=0 AND t.person=?`
const day = (stamp: number) => new Date((stamp + 10800) * 1000).toISOString().slice(0, 10)
const card = (r: Record<string, any>) => ({ id: r.token, title: r.title, program: r.program, club: r.club, c: r.c, date: r.held || day(r.created), skills: JSON.parse(r.skills), shown: !!r.shown })

export async function mine(env: Env, u: Who) {
  const rows = await all(env.DB, OWN + ' ORDER BY b.created DESC LIMIT 500', u.id)
  const share = await one(env.DB, "SELECT token FROM shares WHERE user=? AND kind='profile' AND revoked=0", u.id)
  return { items: rows.map(card), profile: share ? env.NASJ_URL + '/p/' + share.token : null, verifyBase: env.NASJ_URL + '/verify/' }
}
export async function mineChange(env: Env, u: Who, d: any) {
  if (d.action === 'show') {
    const r = await run(env.DB, 'UPDATE certificates SET shown=? WHERE token=? AND person=? AND revoked=0', d.shown === true ? 1 : 0, txt(d.id, 40), u.id)
    need(r.meta.changes, 'الشهادة غير متاحة', 404)
    return { ok: true }
  }
  need(d.action === 'profile', 'إجراء غير معروف', 422)
  // الرابط رمز عشوائي. إيقافه يبطله، وتفعيله من جديد يعطي رابطًا آخر
  await run(env.DB, "DELETE FROM shares WHERE user=? AND kind='profile'", u.id)
  if (d.on !== true) return { profile: null }
  const token = uid(16)
  await run(env.DB, "INSERT INTO shares(token,user,kind,ref,created) VALUES(?,?,'profile','',?)", token, u.id, now())
  return { profile: env.NASJ_URL + '/p/' + token }
}
/** الشهادة التي يملكها صاحبها: بياناتها المعتمدة ليعاينها ويطبعها. */
export async function own(env: Env, u: Who, token: string) {
  const r = await one(env.DB, OWN + ' AND t.token=?', u.id, token)
  need(r, 'الشهادة غير متاحة', 404)
  return { ...card(r!), template: r!.template ? `/api/nasj/my-certificate/${r!.token}/template` : null, layout: JSON.parse(r!.layout),
    verifyBase: env.NASJ_URL + '/verify/', items: [{ token: r!.token, name: r!.name, position: 0, revoked: 0 }] }
}
export async function ownTemplate(env: Env, u: Who, token: string) {
  const r = await one(env.DB, OWN + ' AND t.token=?', u.id, token)
  need(r, 'القالب غير متاح', 404)
  return templateBody(env, r!.template)
}

// ---------- صفحات عامة ----------
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, x => `&#${x.charCodeAt(0)};`)
const page = (title: string, body: string, status: number) => new Response(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} · نَسْج</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#120d10;color:#f3ecee;font:16px system-ui;padding:16px 0}main{background:#1c1418;border:1px solid #35262c;border-radius:18px;padding:24px;width:min(460px,90vw)}h1{font-size:20px}dt{opacity:.6;font-size:13px}dd{margin:0 0 10px}a{color:#f7e8b2}li{margin:0 0 14px;list-style:none}ul{padding:0}small{opacity:.65;display:block}</style><main>${body}</main>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Referrer-Policy': 'no-referrer' } })
/** صفحة التحقق العامة: تعرض الحقيقة المحفوظة على الخادم، دون بريد أو أي بيانات زائدة. */
export async function verify(env: Env, token: string) {
  const r = await one(env.DB, `SELECT t.name,t.revoked,t.issued,b.title,b.program,c.name club FROM certificates t JOIN certificate_batches b ON b.id=t.batch JOIN clubs c ON c.id=b.c WHERE t.token=?`, token)
  const state = !r ? ['رقم غير معروف', '#ff8a8a'] : r.revoked ? ['شهادة ملغاة', '#ff8a8a'] : ['شهادة سارية', '#8fd6b4']
  const body = r ? `<dl><dt>الاسم</dt><dd>${esc(r.name)}</dd><dt>الشهادة</dt><dd>${esc(r.title)}</dd>${r.program ? `<dt>البرنامج</dt><dd>${esc(r.program)}</dd>` : ''}<dt>الجهة</dt><dd>${esc(r.club)}</dd><dt>تاريخ الإصدار</dt><dd>${day(r.issued)}</dd><dt>رقم الشهادة</dt><dd dir="ltr">${esc(token)}</dd></dl><p>قارنوا الاسم والعنوان بما في النسخة التي معكم.</p>` : '<p>تأكدوا من الرابط أو الرمز.</p>'
  return page('التحقق من الشهادة', `<p>نَسْج · التحقق من الشهادات</p><h1 style="color:${state[1]}">${state[0]}</h1>${body}`, r ? 200 : 404)
}
/** الملف المهني: يظهر فقط ما اختاره صاحبه، وبرابط يستطيع إيقافه. */
export async function profile(env: Env, token: string) {
  const owner = await one(env.DB, "SELECT s.user,u.name FROM shares s JOIN users u ON u.id=s.user WHERE s.token=? AND s.kind='profile' AND s.revoked=0 AND NOT EXISTS(SELECT 1 FROM account_hold h WHERE h.person=s.user)", token)
  if (!owner) return page('ملف غير متاح', '<h1>هذا الملف غير متاح</h1>', 404)
  const rows = await all(env.DB, OWN + ' AND t.shown=1 ORDER BY b.created DESC LIMIT 100', owner.user)
  const skills = [...new Set(rows.flatMap(r => JSON.parse(r.skills) as string[]))]
  return page(owner.name, `<p>نَسْج · الملف المهني</p><h1>${esc(owner.name)}</h1>${skills.length ? `<p>${skills.map(esc).join(' · ')}</p>` : ''}<ul>${rows.map(r => `<li><a href="/verify/${esc(r.token)}">${esc(r.title)}</a><small>${esc(r.club)} · ${esc(r.held || day(r.created))}</small></li>`).join('') || '<li>لا توجد شهادات معروضة.</li>'}</ul>`, 200)
}

