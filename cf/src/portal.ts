// المسارات التي تطلبها الواجهة الحالية: الأدوار وطلبات القيادة، ملخص اللوحة، مسارات القيادة، وبيانات النادي.
// منقولة من access.py وme.py و/state و/do، بعدد استعلامات ثابت مهما كثرت الأندية.
import { track } from './events'
import { Club, RIGHTS } from './access'
import * as records from './records'
import * as studio from './studio'
import { companiesOpen } from './company'
import { Env, Fail, all, date, digest, int, need, now, one, run, today, txt, uid } from './http'
import { isFounder, type Who } from './session'

export const LABELS: Record<string, string> = { view: 'عرض بيانات النطاق', add: 'الإضافة', edit: 'التعديل وإعادة التوزيع', delete: 'الحذف والاستعادة', export: 'التصدير', approve: 'الاعتماد', reject: 'الرفض والإرجاع', score: 'التقييم', issue: 'إصدار الوثائق وإلغاؤها', members: 'إدارة الأعضاء', finance: 'إدارة المالية', files: 'الملفات', reports: 'التقارير', programs: 'الخطط والبرامج', roles: 'إدارة الأدوار والتفويض', audit: 'سجل العمليات' }
const IDS = 'IN (SELECT value FROM json_each(?))'
const stmt = (env: Env, q: string, ...p: unknown[]) => env.DB.prepare(q).bind(...p)
export const auditStmt = (env: Env, c: string, u: string, what: string, target: string, details = '') =>
  stmt(env, 'INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)', c, u, what, target, details, now())
const dayOf = (ts: number) => ts ? new Date((ts + 3 * 3600) * 1000).toISOString().slice(0, 10) : ''
/** نهاية يوم التكليف بتوقيت الرياض؛ فارغ يعني بلا نهاية. */
function endOf(day: unknown) {
  const d = date(day ?? '', false)
  if (!d) return 0
  need(d >= today(), 'تاريخ النهاية في الماضي', 422)
  return Math.floor(Date.parse(d + 'T23:59:59+03:00') / 1000)
}
const allClubs = async (env: Env, u: Who) => {
  const ids = (await all(env.DB, 'SELECT id FROM clubs ORDER BY name')).map(r => r.id as string)
  const map = await Club.loadMany(env, ids, u, true)
  return ids.map(i => map.get(i)!)
}

// ───── الأدوار وطلبات القيادة ─────
export async function overview(env: Env, u: Who, clubs?: Club[]) {
  clubs ??= await allClubs(env, u)
  const waiting = await all(env.DB, "SELECT id,c,title,scope,kind,state FROM records WHERE deleted=0 AND state IN ('requested','submitted','waiting') ORDER BY updated DESC LIMIT 200")
  const requests = await all(env.DB, "SELECT l.*,a.name,a.email,a.student,b.name holder FROM leadership l JOIN users a ON a.id=l.user JOIN users b ON b.id=l.previous WHERE l.state='pending' ORDER BY l.created LIMIT 200")
  const owners = u.founder ? new Map((await all(env.DB, `SELECT id,name FROM users WHERE id ${IDS}`, JSON.stringify(clubs.map(c => c.owner)))).map(r => [r.id, r.name])) : new Map()
  const out = { pending: [] as any[], admin: u.founder, clubs: [] as any[], live: [] as any[], inbox: [] as any[], owners: [] as string[], mine: [] as any[], rights: LABELS, platform: u.founder ? await platform(env) : null }
  const sizes = u.founder ? new Map((await all(env.DB, "SELECT m.c,count(DISTINCT m.user)+1-max(m.user=k.owner) n FROM members m JOIN clubs k ON k.id=m.c WHERE m.state='active' GROUP BY m.c")).map(r => [r.c, r.n])) : new Map()
  for (const c of clubs) {
    const units = c.directory()
    out.clubs.push({ id: c.id, name: c.name, units, ...(u.founder && { owner: owners.get(c.owner), members: sizes.get(c.id) ?? 1, open: c.open ? 1 : 0 }) })
    if (u.founder || c.active(u.id)) for (const item of waiting.filter(r => r.c === c.id))
      if (c.can('approve', item.scope) && records.canRead(c, u, { ...item, deleted: 0, target: null })) out.pending.push({ ...item, club: c.name })
    if (c.owner === u.id) { out.owners.push(c.id); out.live.push({ id: c.id, name: c.name, title: 'قيادة النادي', scope: c.id }) }
    for (const g of c.myGrants()) if (g.scope === c.id || units[g.scope]) out.live.push({ id: c.id, name: c.name, title: g.name.split(' · ')[0], scope: g.scope, unit: units[g.scope] ?? '' })
    if (u.founder || c.owner === u.id) for (const t of requests.filter(r => r.c === c.id))
      if ((u.founder || (t.kind !== 'owner' && c.owner === u.id)) && t.user !== u.id) out.inbox.push({ ...t, club: c.name, stale: c.owner !== t.previous || t.label !== (units[t.scope] ?? '') })
  }
  out.mine = await all(env.DB, 'SELECT l.id,l.kind,l.label,l.state,l.created,l.note,c.name club FROM leadership l JOIN clubs c ON l.c=c.id WHERE l.user=? ORDER BY l.created DESC,l.rowid DESC', u.id)
  return out
}

export async function decide(env: Env, u: Who, d: any) {
  const a = txt(d.action, 20)
  if (a === 'apply') {
    const c = await Club.load(env, d.club, u), k = txt(d.kind, 10), s = k === 'owner' ? c.id : txt(d.scope), units = c.directory()
    need(['owner', 'deputy', 'leader'].includes(k) && (units[s] !== undefined || (k === 'deputy' && s === c.id) || k === 'owner'), 'اختاروا نطاقًا متاحًا', 422)
    need(u.id !== c.owner, 'لديكم قيادة النادي بالفعل')
    const id = uid()
    const r = await stmt(env, "INSERT OR IGNORE INTO leadership(id,c,user,kind,scope,label,reference,previous,state,created) VALUES(?,?,?,?,?,?,?,?,'pending',?)",
      id, c.id, u.id, k, s, units[s] ?? '', txt(d.reference, 500), c.owner, now()).run()
    need(r.meta.changes, 'لديكم طلب قيد المراجعة لهذا الدور', 409)
    await auditStmt(env, c.id, u.id, 'leadership.apply', id).run()
    return { id }
  }
  const r = await one(env.DB, "SELECT * FROM leadership WHERE id=? AND state='pending'", txt(d.id))
  need(r, 'الطلب غير متاح أو تمت مراجعته', 409)
  const c = await Club.load(env, r!.c, u), v: string = r!.user, s: string = r!.scope, principal = r!.kind === 'owner'
  let note = '', grant: string | null = null
  // كل جملة في الدفعة مشروطة ببقاء الطلب معلّقًا، فلا يُعتمد مرتين
  const still = "EXISTS(SELECT 1 FROM leadership WHERE id=? AND state='pending')"
  const batch: D1PreparedStatement[] = []
  if (a === 'cancel') need(v === u.id)
  else {
    need(v !== u.id && (u.founder || (!principal && c.owner === u.id)))
    if (a === 'reject') note = txt(d.note, 500)
    else {
      need(a === 'approve' && d.checked === true, 'تحققوا من التكليف أولًا', 422)
      need(c.owner === r!.previous && v !== c.owner && (s === c.id || c.directory()[s] === r!.label), 'تغيّر المسؤول أو النطاق. يلزم طلب جديد', 409)
      if (principal) {
        need(d.confirm === c.name, 'اكتبوا اسم النادي كما يظهر للتأكيد', 422)
        batch.push(
          stmt(env, `UPDATE clubs SET owner=? WHERE id=? AND ${still}`, v, c.id, r!.id),
          stmt(env, `UPDATE grants SET revoked=1 WHERE c=? AND ${still}`, c.id, r!.id),
          stmt(env, `UPDATE members SET position='قيادة سابقة' WHERE c=? AND user=? AND unit=? AND ${still}`, c.id, c.owner, c.id, r!.id),
          stmt(env, `INSERT INTO members(c,user,unit,position,since,state) SELECT ?,?,?,'قيادة النادي',?,'active' WHERE ${still} ON CONFLICT(c,user,unit) DO UPDATE SET state='active',position=excluded.position,since=excluded.since,until=''`, c.id, v, c.id, today(), r!.id))
      } else {
        const rights = checkRights(d.rights), expires = endOf(d.until)
        c.require('roles', s)
        need(['roles', ...rights].every(p => c.can(p, s, u.id, expires)), 'لا يمكن تفويض صلاحية أو مدة تتجاوز تفويضكم')
        const role = uid(); grant = uid()
        batch.push(
          stmt(env, `INSERT INTO members(c,user,unit,position,since,state) SELECT ?,?,?,'عضو',?,'active' WHERE ${still} ON CONFLICT(c,user,unit) DO UPDATE SET state='active',until=''`, c.id, v, s, today(), r!.id),
          stmt(env, `INSERT INTO roles SELECT ?,?,?,? WHERE ${still}`, role, c.id, txt(d.title, 80) + ' · ' + role.slice(0, 6), JSON.stringify(rights), r!.id),
          stmt(env, `INSERT INTO grants(id,c,user,scope,role,issuer,expires) SELECT ?,?,?,?,?,?,? WHERE ${still}`, grant, c.id, v, s, role, u.id, expires, r!.id),
          stmt(env, `INSERT INTO teams SELECT ?,? WHERE ${still}`, grant, r!.kind, r!.id))
      }
    }
  }
  batch.push(stmt(env, "UPDATE leadership SET state=?,decider=?,decided=?,note=?,delegation=? WHERE id=? AND state='pending'", a, u.id, now(), note, grant, r!.id))
  const res = await env.DB.batch(batch)
  need(res.at(-1)!.meta.changes, 'تمت مراجعة الطلب', 409)
  await auditStmt(env, c.id, u.id, 'leadership.' + a, r!.id).run()
  return { id: r!.id }
}
function checkRights(v: unknown): string[] {
  need(Array.isArray(v) && v.length && v.every(r => RIGHTS.includes(r)), 'صلاحيات غير صالحة', 422)
  return [...new Set(v as string[])]
}

// ───── ملخص اللوحة ─────
// Share the permission graph only within this authenticated request.
export async function dashboard(env: Env, u: Who) {
  const clubs = await allClubs(env, u)
  const data = await summary(env, u, clubs)
  return { data, paths: await paths(env, u, clubs) }
}

export async function summary(env: Env, u: Who, shared?: Club[]) {
  const day = today(), clubs = shared ?? await allClubs(env, u), roles = await overview(env, u, clubs)
  const tasks = (await all(env.DB, "SELECT r.id,r.c,c.name club,r.scope,r.title,r.state,r.body FROM records r JOIN clubs c ON c.id=r.c WHERE r.target=? AND r.kind='task' AND r.deleted=0 LIMIT 300", u.id))
    .map(({ body, ...r }) => { const b = JSON.parse(body), done = r.state === 'approved'; return { ...r, due: b.due ?? '', skill: b.skill ?? '', earned: done ? b.earned ?? 0 : 0, approved: done ? b.approvedAt ?? '' : '' } })
  const attendance = (await all(env.DB, "SELECT r.c,r.body FROM records r WHERE r.kind='meeting' AND r.deleted=0 AND EXISTS(SELECT 1 FROM json_each(r.body,'$.attendance') WHERE value=?) LIMIT 300", u.id))
    .map(r => ({ c: r.c, day: JSON.parse(r.body).due ?? '' }))
  const members = await all(env.DB, "SELECT c,position,unit,since FROM members WHERE user=? AND state='active' AND (until='' OR until>=?)", u.id, day)
  const meetingRows = await all(env.DB, "SELECT id,c,scope,title,body FROM records WHERE kind='meeting' AND deleted=0 AND json_extract(body,'$.due')>=? LIMIT 300", day)
  const mine = new Set([...members.map(m => m.c), ...roles.live.map(r => r.id)])
  const cards: any[] = [], meetings: any[] = []
  for (const c of clubs.filter(c => mine.has(c.id))) {
    const units = c.directory(), where = (s: string) => units[s] ?? (s === c.id ? 'على مستوى النادي' : '')
    const held = [...(c.owner === u.id ? [{ title: 'قيادة النادي', unit: 'على مستوى النادي', scope: c.id, until: '' }] : []),
      ...c.myGrants().map(g => ({ title: g.name.split(' · ')[0], unit: where(g.scope), scope: g.scope, until: dayOf(g.expires) }))]
    cards.push({ c: c.id, club: c.name, roles: held, leading: held.length > 0, positions: members.filter(m => m.c === c.id && m.position !== 'قيادة النادي').map(m => ({ title: m.position, unit: where(m.unit), scope: m.unit })) })
    for (const r of meetingRows.filter(r => r.c === c.id)) {
      const b = JSON.parse(r.body)
      if (c.within(r.scope)) meetings.push({ id: r.id, c: c.id, club: c.name, title: r.title, due: b.due, start: b.start ?? '', scope: r.scope })
    }
  }
  const waiting = roles.pending.map(r => ({ ...r, unit: clubs.find(c => c.id === r.c)?.directory()[r.scope] ?? 'على مستوى النادي' }))
  const ended = (await all(env.DB, 'SELECT g.expires,g.revoked,r.name,c.name club FROM grants g JOIN roles r ON r.id=g.role JOIN clubs c ON c.id=g.c WHERE g.user=? AND (g.revoked=1 OR (g.expires>0 AND g.expires<=?)) LIMIT 100', u.id, now()))
    .map(g => ({ club: g.club, title: g.name.split(' · ')[0], until: dayOf(g.expires), revoked: !!g.revoked }))
  const manual = await one(env.DB, 'SELECT coalesce(sum(delta),0) n FROM points WHERE person=?', u.id)
  const certificates = await all(env.DB, 'SELECT t.token id,t.name caption,b.title,b.created stamp,c.name club,b.c FROM certificates t JOIN certificate_batches b ON b.id=t.batch JOIN clubs c ON c.id=b.c WHERE t.person=? AND t.revoked=0 ORDER BY b.created DESC LIMIT 100', u.id)
  return { name: u.name, today: day, admin: u.founder, tasks, attendance, clubs: cards, meetings, waiting,
    inbox: roles.inbox.map(r => ({ id: r.id, c: r.c, club: r.club, name: r.name, kind: r.kind, unit: r.label })),
    points: { manual: manual!.n, tasks: tasks.reduce((n, t) => n + (t.earned || 0), 0) }, requests: roles.mine, ended, certificates, documents: [] }
}

// ───── مسارات القيادة: فرصة شاغرة، إثبات منصب، دعوة مباشرة ─────
export async function paths(env: Env, u: Who, shared?: Club[]) {
  const clubs = shared ?? await allClubs(env, u), by = new Map(clubs.map(c => [c.id, c])), day = today()
  const openings = await all(env.DB, `SELECT o.*,(SELECT count(*) FROM leadership l WHERE l.c=o.c AND l.kind=o.kind AND l.scope=o.scope AND l.state='approve' AND l.reference LIKE 'فرصة '||o.id||'%') taken FROM openings o WHERE o.closed=0 ORDER BY o.deadline LIMIT 200`)
  const applied = await all(env.DB, "SELECT c,kind,scope FROM leadership WHERE user=? AND state='pending'", u.id)
  const invites = await all(env.DB, "SELECT l.id,l.c,l.kind,l.label,l.reference,l.created,a.name inviter FROM leadership l JOIN users a ON a.id=l.decider WHERE l.user=? AND l.state='invited'", u.id)
  const invited = await all(env.DB, "SELECT l.id,l.c,a.name,l.label FROM leadership l JOIN users a ON a.id=l.user WHERE l.state='invited' LIMIT 300")
  return {
    openings: openings.filter(o => o.deadline >= day && o.taken < o.seats && by.has(o.c)).map(o => ({
      id: o.id, c: o.c, club: by.get(o.c)!.name, title: o.title, details: o.details, deadline: o.deadline, seats: o.seats, term_end: o.term_end,
      unit: by.get(o.c)!.directory()[o.scope] ?? 'على مستوى النادي', mine: by.get(o.c)!.owner === u.id,
      applied: applied.some(a => a.c === o.c && a.kind === o.kind && a.scope === o.scope),
    })),
    invitations: invites.map(({ reference, ...r }) => { const info = JSON.parse(reference); return { ...r, club: by.get(r.c)?.name, title: info.title, until: info.until } }),
    manage: clubs.filter(c => u.founder || c.owner === u.id).map(c => ({
      c: c.id, club: c.name, units: [{ id: c.id, name: 'على مستوى النادي' }, ...Object.entries(c.directory()).map(([id, name]) => ({ id, name }))],
      openings: openings.filter(o => o.c === c.id).map(o => ({ id: o.id, title: o.title, deadline: o.deadline, seats: o.seats })),
      invited: invited.filter(i => i.c === c.id).map(({ id, name, label }) => ({ id, name, label })),
    })),
  }
}
const managed = async (env: Env, u: Who, clubId: unknown) => {
  const c = await Club.load(env, clubId, u)
  need(u.founder || c.owner === u.id, 'إدارة القيادات لقائد النادي')
  return c
}
function scopeOf(c: Club, d: any) {
  const kind = txt(d.kind, 10), s = txt(d.scope), units = c.directory()
  need(['deputy', 'leader'].includes(kind) && (units[s] !== undefined || (kind === 'deputy' && s === c.id)), 'اختر نطاقًا يناسب المنصب', 422)
  return { kind, s, label: units[s] ?? '' }
}
export async function path(env: Env, u: Who, d: any) {
  const a = txt(d.action, 20)
  if (a === 'open') {
    const c = await managed(env, u, d.club), { kind, s } = scopeOf(c, d), deadline = date(d.deadline), term = date(d.until ?? '', false)
    endOf(deadline); endOf(term)
    const id = uid()
    await run(env.DB, 'INSERT INTO openings VALUES(?,?,?,?,?,?,?,?,?,?,0,?)', id, c.id, kind, s, txt(d.title, 80), txt(d.details, 2000), deadline, int(d.seats ?? 1, 1, 50, 'عدد المقاعد من ١ إلى ٥٠'), term, u.id, now())
    await auditStmt(env, c.id, u.id, 'leadership.open', id).run()
    return { id }
  }
  if (a === 'close' || a === 'apply') {
    const o = await one(env.DB, 'SELECT * FROM openings WHERE id=?', txt(d.id))
    need(o, 'الفرصة غير متاحة', 404)
    if (a === 'close') {
      await managed(env, u, o!.c)
      await env.DB.batch([stmt(env, 'UPDATE openings SET closed=1 WHERE id=?', o!.id), auditStmt(env, o!.c, u.id, 'leadership.close', o!.id)])
      return { id: o!.id }
    }
    const taken = await one(env.DB, "SELECT count(*) n FROM leadership WHERE c=? AND kind=? AND scope=? AND state='approve' AND reference LIKE ?", o!.c, o!.kind, o!.scope, 'فرصة ' + o!.id + '%')
    need(!o!.closed && o!.deadline >= today() && taken!.n < o!.seats, 'انتهى التقديم على هذه الفرصة', 409)
    return decide(env, u, { action: 'apply', club: o!.c, kind: o!.kind, scope: o!.scope, reference: 'فرصة ' + o!.id + ' · ' + o!.title + ' · ' + txt(d.note ?? '', 300, false) })
  }
  if (a === 'invite') {
    const c = await managed(env, u, d.club), { kind, s, label } = scopeOf(c, d)
    const rights = checkRights(d.rights?.length ? d.rights : ['view']), until = date(d.until ?? '', false), expires = endOf(until)
    c.require('roles', s)
    need(['roles', ...rights].every(p => c.can(p, s, u.id, expires)), 'لا يمكن تفويض صلاحية أو مدة تتجاوز تفويضكم')
    const v = await one(env.DB, 'SELECT id FROM users WHERE email=?', txt(d.email, 200).toLowerCase())
    need(!v || (v.id !== u.id && v.id !== c.owner), 'لا يمكنكم دعوة أنفسكم أو قائد النادي')
    // لا نكشف إن كان البريد مسجلًا: الرد واحد في الحالتين
    if (v && !(await one(env.DB, "SELECT id FROM leadership WHERE c=? AND user=? AND kind=? AND scope=? AND state IN ('pending','invited')", c.id, v.id, kind, s))) {
      const id = uid()
      await env.DB.batch([
        stmt(env, "INSERT INTO leadership(id,c,user,kind,scope,label,reference,previous,state,created,decider) VALUES(?,?,?,?,?,?,?,?,'invited',?,?)", id, c.id, v.id, kind, s, label, JSON.stringify({ title: txt(d.title, 80), rights, until }), c.owner, now(), u.id),
        auditStmt(env, c.id, u.id, 'leadership.invite', id)])
    }
    return { sent: true }
  }
  const r = await one(env.DB, "SELECT * FROM leadership WHERE id=? AND state='invited'", txt(d.id))
  need(r, 'الدعوة غير متاحة', 409)
  let state = 'declined', grant: string | null = null
  const still = "EXISTS(SELECT 1 FROM leadership WHERE id=? AND state='invited')", batch: D1PreparedStatement[] = []
  if (a === 'withdraw') { await managed(env, u, r!.c); state = 'cancel' }
  else {
    need(['accept', 'decline'].includes(a) && r!.user === u.id, 'الدعوة ليست لكم')
    if (a === 'accept') {
      const founder = await isFounder(env, r!.decider)
      const c = await Club.load(env, r!.c, { ...u, id: r!.decider, founder }), info = JSON.parse(r!.reference), s: string = r!.scope
      need(c.owner === r!.previous && (r!.decider === c.owner || founder), 'تغيّر قائد النادي. اطلبوا دعوة جديدة', 409)
      need(s === c.id || c.directory()[s] === r!.label, 'تغيّر النطاق. اطلبوا دعوة جديدة', 409)
      const expires = endOf(info.until), role = uid(); grant = uid(); state = 'approve'
      batch.push(
        stmt(env, `INSERT INTO members(c,user,unit,position,since,state) SELECT ?,?,?,'عضو',?,'active' WHERE ${still} ON CONFLICT(c,user,unit) DO UPDATE SET state='active',until=''`, c.id, u.id, s, today(), r!.id),
        stmt(env, `INSERT INTO roles SELECT ?,?,?,? WHERE ${still}`, role, c.id, info.title + ' · ' + role.slice(0, 6), JSON.stringify(info.rights), r!.id),
        stmt(env, `INSERT INTO grants(id,c,user,scope,role,issuer,expires) SELECT ?,?,?,?,?,?,? WHERE ${still}`, grant, c.id, u.id, s, role, r!.decider, expires, r!.id),
        stmt(env, `INSERT INTO teams SELECT ?,? WHERE ${still}`, grant, r!.kind, r!.id))
    }
  }
  batch.push(stmt(env, "UPDATE leadership SET state=?,decided=?,delegation=? WHERE id=? AND state='invited'", state, now(), grant, r!.id))
  const res = await env.DB.batch(batch)
  need(res.at(-1)!.meta.changes, 'الدعوة غير متاحة', 409)
  await auditStmt(env, r!.c, u.id, 'leadership.' + state, r!.id).run()
  return { id: r!.id }
}

// ───── بيانات النادي للوحة ─────
export async function state(env: Env, u: Who, clubId: unknown) {
  const c = await Club.load(env, clubId, u)
  const scopes = [c.id, ...c.units.keys()]
  const access = Object.fromEntries(scopes.map(s => [s, RIGHTS.filter(r => c.can(r, s))]))
  const rows = await all(env.DB, 'SELECT r.*,p.name person FROM records r LEFT JOIN users p ON p.id=r.target WHERE r.c=? ORDER BY r.updated DESC,r.rowid DESC LIMIT 500', c.id)
  const visible: any[] = rows.filter(r => records.canRead(c, u, r)).map(r => {
    const body = JSON.parse(r.body)
    if (r.kind === 'meeting' && !c.can('members', r.scope)) { body.attendance = (body.attendance ?? []).filter((v: string) => v === u.id); delete body.code }
    return { ...r, body, person: r.person ?? '' }
  })
  const people = await all(env.DB, 'SELECT m.c,m.user,m.unit,m.position,m.since,m.until,m.state,u.name,u.email,u.student FROM members m JOIN users u ON u.id=m.user WHERE m.c=? LIMIT 2000', c.id)
  const members = people.filter(m => m.user === u.id || ['members', 'roles', 'add', 'score'].some(r => c.can(r, m.unit)))
    .map(m => m.user === u.id || c.can('members', m.unit) ? m : (({ student, email, ...rest }) => rest)(m))
  const allowed = new Set([...c.units.keys()].filter(s => c.units.get(s)!.kind !== 'task' || access[s].length || visible.some(r => c.path(r.scope).includes(s))).flatMap(s => c.path(s)))
  const units = [...c.units.values()].filter(t => allowed.has(t.id)).map(t => ({ ...t, c: c.id, info: access[t.id].length || c.within(t.id) ? t.info : '{}' }))
  const timeline = await all(env.DB, "SELECT r.id,r.c,c.name,r.title,r.state,r.body FROM records r JOIN clubs c ON c.id=r.c WHERE r.target=? AND r.kind='task' AND r.deleted=0 LIMIT 300", u.id)
  const clubs = await all(env.DB, 'SELECT id,name FROM clubs')
  const points = await all(env.DB, 'SELECT p.*,u.name FROM points p JOIN users u ON u.id=p.person WHERE p.c=? ORDER BY p.created DESC LIMIT 300', c.id)
  const folders = scopes.some(s => c.can('files', s)) ? await all(env.DB, 'SELECT * FROM folders WHERE c=? ORDER BY rank,rowid', c.id) : []
  const audit = c.can('audit', c.id) ? await all(env.DB, 'SELECT a.*,u.name FROM audit a JOIN users u ON u.id=a.actor WHERE a.c=? ORDER BY a.seq DESC LIMIT 200', c.id) : []
  const club = await one(env.DB, 'SELECT * FROM clubs WHERE id=?', c.id)
  return { ...await studio.workspace(env, u, c), points: points.filter(p => p.person === u.id || c.can('score', p.scope)), folders,
    mine: [], myDocs: [], clubs, club, units, scope: access, rights: LABELS, members, records: visible, timeline,
    grants: c.liveGrants().filter(g => g.user === u.id || c.can('roles', g.scope)), audit }
}
// ───── مجلدات الأرشيف ونقاط النشاط (من operations.py) ─────
async function folders(env: Env, u: Who, c: Club, d: any) {
  c.require('files', c.id)
  const a = d.action as string
  if (a === 'folder') {
    const id = uid(), parent = txt(d.parent, 60)
    need(parent === c.id || await one(env.DB, 'SELECT id FROM folders WHERE c=? AND id=?', c.id, parent), 'المجلد غير موجود', 404)
    await env.DB.batch([
      stmt(env, 'INSERT INTO folders SELECT ?1,?2,?3,?4,coalesce(max(rank),0)+1 FROM folders WHERE c=?2 AND parent=?3', id, c.id, parent, txt(d.title, 90)),
      auditStmt(env, c.id, u.id, a, id)])
    return { id }
  }
  const folder = await one(env.DB, 'SELECT id,parent FROM folders WHERE c=? AND id=?', c.id, txt(d.id, 60))
  need(folder, 'المجلد غير موجود', 404)
  if (a === 'rename') await env.DB.batch([stmt(env, 'UPDATE folders SET name=? WHERE id=?', txt(d.title, 90), folder!.id), auditStmt(env, c.id, u.id, a, folder!.id)])
  else {
    const rank = Number(d.rank)
    need(Number.isInteger(rank) && rank >= 1 && rank <= 10000, 'ترتيب غير صالح', 422)
    const items = (await all(env.DB, 'SELECT id FROM folders WHERE c=? AND parent=? ORDER BY rank,rowid', c.id, folder!.parent)).map(t => t.id).filter(k => k !== folder!.id)
    items.splice(Math.min(items.length, rank - 1), 0, folder!.id)
    await env.DB.batch([
      stmt(env, "UPDATE folders SET rank=(SELECT key FROM json_each(?1) WHERE value=folders.id) WHERE id IN (SELECT value FROM json_each(?1))", JSON.stringify(items)),
      auditStmt(env, c.id, u.id, a, folder!.id)])
  }
  return { id: folder!.id }
}

async function points(env: Env, u: Who, c: Club, d: any, scope: string) {
  let target: string, delta: number, cancels: string | null = null, s = scope
  if (d.action === 'undo') {
    const r = await one(env.DB, 'SELECT * FROM points WHERE id=? AND c=? AND cancels IS NULL', txt(d.id, 60), c.id)
    need(r, 'الحركة غير موجودة', 404)
    s = r!.scope; target = r!.person; delta = -r!.delta; cancels = r!.id
  } else {
    target = txt(d.target, 60)
    need(target !== u.id && c.members.some(m => m.user === target && m.state === 'active' && c.path(m.unit).includes(s)), 'اختاروا عضوًا في هذا النطاق')
    delta = Number(d.delta)
    need(Number.isInteger(delta) && delta >= -50 && delta <= 100 && delta !== 0, 'النقاط من −٥٠ إلى +١٠٠ عدا الصفر', 422)
  }
  c.require('score', s)
  const id = uid()
  await env.DB.batch([
    stmt(env, 'INSERT INTO points VALUES(?,?,?,?,?,?,?,?,?)', id, c.id, s, target, u.id, delta, txt(d.reason, 400), now(), cancels),
    auditStmt(env, c.id, u.id, d.action, id)])
  return { id }
}

export async function act(env: Env, u: Who, d: any) {
  const a = txt(d.action, 20), id = () => uid()
  if (a === 'club') {
    need(u.founder, 'غير متاح', 404)
    const c = id()
    await env.DB.batch([
      stmt(env, 'INSERT INTO clubs VALUES(?,?,?,?,1)', c, txt(d.title, 90), u.id, JSON.stringify({ university: txt(d.university ?? '', 120, false), term: txt(d.term ?? '', 60, false) })),
      stmt(env, "INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,'قيادة النادي',?)", c, u.id, c, today()),
      auditStmt(env, c, u.id, a, c)])
    await track(env, 'club_created', { actor: u.id, club: c, dedup: c })
    return { id: c }
  }
  if (a === 'new' || ['delete', 'restore', 'edit', 'attend', 'submit', 'reject', 'approve', 'wait', 'move'].includes(a)) return records.action(env, u, d)
  if (['draft', 'publish', 'withdraw', 'seen'].includes(a)) return studio.act(env, u, d)
  if (['issue', 'cancel', 'resubmit'].includes(a))
    throw new Fail(501, 'هذه الخاصية لم تُنقل بعد إلى النسخة الجديدة')
  const c = await Club.load(env, d.club, u)
  need(c.belongs(), 'غير متاح', 404)
  const s = txt(d.scope ?? c.id); c.path(s)
  if (['folder', 'rename', 'arrange'].includes(a)) return folders(env, u, c, d)
  if (a === 'points' || a === 'undo') return points(env, u, c, d, s)
  if (a === 'unit') {
    c.require('programs', s)
    need(c.units.get(s)?.kind !== 'task', 'لا توجد وحدات تحت مهمة', 422)
    const kind = txt(d.kind, 40)
    need(kind !== 'task', 'المهام تُنشأ من صفحة المهام', 422)
    const uidn = id()
    await env.DB.batch([
      stmt(env, 'INSERT INTO units(id,c,parent,kind,name,info) VALUES(?,?,?,?,?,?)', uidn, c.id, s, kind, txt(d.title, 90), JSON.stringify({ goal: txt(d.details ?? '', 2000, false), due: date(d.due ?? '', false), location: txt(d.location ?? '', 150, false) })),
      auditStmt(env, c.id, u.id, a, uidn)])
    return { id: uidn }
  }
  if (a === 'settings') {
    need(c.owner === u.id || u.founder)
    const before = await one(env.DB, 'SELECT name,info,open FROM clubs WHERE id=?', c.id)
    const info = JSON.stringify({ ...JSON.parse(before!.info), university: txt(d.university ?? '', 120, false), term: txt(d.term ?? '', 60, false), description: txt(d.details ?? '', 2000, false) })
    const after = { name: txt(d.title, 90), info, open: d.open ? 1 : 0 }
    await env.DB.batch([
      stmt(env, 'UPDATE clubs SET name=?,info=?,open=? WHERE id=?', after.name, info, after.open, c.id),
      stmt(env, 'INSERT OR REPLACE INTO club_restore VALUES(?,?,?)', c.id, JSON.stringify(before), JSON.stringify(after)),
      auditStmt(env, c.id, u.id, a, c.id)])
    return { id: c.id }
  }
  if (a === 'member') {
    c.require('members', s)
    const p = await one(env.DB, 'SELECT id FROM users WHERE email=?', txt(d.email, 200).toLowerCase())
    need(p, 'لا يوجد حساب بهذا البريد', 404)
    need((p!.id !== c.owner && p!.id !== u.id) || u.id === c.owner || u.founder)
    await env.DB.batch([
      stmt(env, "INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,?,?) ON CONFLICT(c,user,unit) DO UPDATE SET position=excluded.position,state='active'", c.id, p!.id, s, txt(d.position, 60), date(d.since ?? '', false) || today()),
      auditStmt(env, c.id, u.id, a, p!.id)])
    return { id: p!.id }
  }
  if (a === 'transfer') {
    const target = txt(d.target)
    need((u.id === c.owner || u.founder) && c.active(target) && target !== u.id && target !== c.owner && d.confirm === c.name)
    await env.DB.batch([
      stmt(env, 'UPDATE clubs SET owner=? WHERE id=?', target, c.id),
      stmt(env, 'UPDATE grants SET revoked=1 WHERE c=?', c.id),
      stmt(env, "UPDATE members SET position='قيادة سابقة' WHERE user=? AND c=? AND unit=?", c.owner, c.id, c.id),
      stmt(env, "INSERT INTO members(c,user,unit,position,since) VALUES(?,?,?,'قيادة النادي',?) ON CONFLICT(c,user,unit) DO UPDATE SET position=excluded.position,state='active'", c.id, target, c.id, today()),
      auditStmt(env, c.id, u.id, a, target)])
    return { id: target }
  }
  if (a === 'grant') {
    const rights = checkRights(d.rights), expires = int(d.expires, 0, 9999999999), target = txt(d.target)
    need(!expires || expires > now(), 'مدة منتهية', 422)
    c.require('roles', s)
    need(['roles', ...rights].every(p => c.can(p, s, u.id, expires)), 'لا يمكن تفويض صلاحية أو مدة تتجاوز تفويضكم')
    need(c.active(target) && target !== u.id && target !== c.owner)
    const role = id(), g = id()
    const batch = [stmt(env, 'INSERT INTO roles VALUES(?,?,?,?)', role, c.id, txt(d.title, 80) + ' · ' + role.slice(0, 5), JSON.stringify(rights)),
      stmt(env, 'INSERT INTO grants(id,c,user,scope,role,issuer,expires) VALUES(?,?,?,?,?,?,?)', g, c.id, target, s, role, u.id, expires),
      auditStmt(env, c.id, u.id, a, g)]
    if (['deputy', 'leader'].includes(d.category)) batch.push(stmt(env, 'INSERT INTO teams VALUES(?,?)', g, d.category))
    await env.DB.batch(batch)
    return { id: g }
  }
  if (a === 'revoke') {
    const g = await one(env.DB, 'SELECT id,issuer FROM grants WHERE c=? AND id=?', c.id, txt(d.id))
    need(g && (u.founder || u.id === c.owner || u.id === g.issuer))
    await env.DB.batch([stmt(env, 'UPDATE grants SET revoked=1 WHERE id=?', g!.id), auditStmt(env, c.id, u.id, a, g!.id)])
    return { id: g!.id }
  }
  throw new Fail(422, 'إجراء غير معروف')
}

// ───── لوحة المؤسسة: الحسابات والسجل ─────
async function platform(env: Env) {
  const founders = new Set((await all(env.DB, 'SELECT person FROM founder_invites WHERE person IS NOT NULL')).map(r => r.person))
  ;(env.NASJ_FOUNDER_IDS ?? '').split(',').forEach(f => founders.add(f.trim()))
  const accounts = (await all(env.DB, `SELECT u.id,u.name,u.email,EXISTS(SELECT 1 FROM work_access w WHERE w.user=u.id) access,EXISTS(SELECT 1 FROM firms f WHERE f.user=u.id) firm,
    EXISTS(SELECT 1 FROM account_hold h WHERE h.person=u.id) held FROM users u WHERE u.id NOT LIKE 'trial-%' ORDER BY u.name LIMIT 500`)).map(a => ({ ...a, held: !!a.held, protected: founders.has(a.id) }))
  const history = await all(env.DB, `SELECT * FROM (SELECT u.name actor,a.action,a.target,a.detail,a.stamp FROM platform_log a JOIN users u ON u.id=a.actor
    UNION ALL SELECT u.name,a.action,c.name,a.details,a.ts FROM audit a JOIN clubs c ON c.id=a.c JOIN users u ON u.id=a.actor) ORDER BY stamp DESC LIMIT 60`)
  const restore = (await all(env.DB, 'SELECT c FROM club_restore')).map(r => r.c)
  return { decisions: [], firms: [], accounts, history, restore }
}
export async function correct(env: Env, u: Who, d: any) {
  need(u.founder, 'غير متاح', 404)
  const a = txt(d.action, 20), id = txt(d.id), reason = txt(d.reason, 300)
  const protectedUser = id === u.id || await isFounder(env, id)
  const batch: D1PreparedStatement[] = []
  if (a === 'hold' || a === 'release') {
    need(!protectedUser && await one(env.DB, 'SELECT id FROM users WHERE id=?', id), 'الحساب غير متاح')
    if (a === 'hold') batch.push(stmt(env, 'INSERT OR REPLACE INTO account_hold VALUES(?,?,?,?)', id, u.id, reason, now()), stmt(env, 'DELETE FROM sessions WHERE user=?', id))
    else batch.push(stmt(env, 'DELETE FROM account_hold WHERE person=?', id))
  } else if (a === 'signout') {
    need(!protectedUser, 'الحساب غير متاح')
    batch.push(stmt(env, 'DELETE FROM sessions WHERE user=?', id))
  } else if (a === 'recover') {
    // استعادة وصول: رمز لمرة واحدة، لبريد محدد، ٢٤ ساعة. حسابات المؤسسة تُستعاد من الطرفية فقط.
    const email = txt(d.email, 200).toLowerCase()
    need(!protectedUser && await one(env.DB, 'SELECT id FROM users WHERE id=?', id), 'الحساب غير متاح')
    need(/^[^ @]+@[^ @]+\.[^ @]+$/.test(email), 'بريد غير صالح', 422)
    need(!(await one(env.DB, 'SELECT id FROM users WHERE email=? AND id<>?', email, id)), 'هذا البريد مرتبط بحساب آخر', 409)
    const code = uid(16)
    await env.DB.batch([
      stmt(env, 'UPDATE account_recovery SET used=0 WHERE user=? AND used IS NULL', id),
      stmt(env, 'INSERT INTO account_recovery VALUES(?,?,?,?,?,NULL)', await digest(code), id, email, u.id, now() + 86400),
      stmt(env, 'INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)', u.id, a, id, reason, now()),
    ])
    return { ok: true, code }
  } else if (a === 'restore') {
    const old = await one(env.DB, 'SELECT * FROM club_restore WHERE c=?', id)
    const current = await one(env.DB, 'SELECT name,info,open FROM clubs WHERE id=?', id)
    need(old && JSON.stringify(current) === old.after, 'تغيّرت البيانات. حدّثوا الصفحة', 409)
    const b = JSON.parse(old!.before)
    batch.push(stmt(env, 'UPDATE clubs SET name=?,info=?,open=? WHERE id=?', b.name, b.info, b.open, id), stmt(env, 'DELETE FROM club_restore WHERE c=?', id))
  } else throw new Fail(501, 'هذا الإجراء لم يُنقل بعد')
  batch.push(stmt(env, 'INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)', u.id, a, id, reason, now()))
  await env.DB.batch(batch)
  return { ok: true }
}

export async function session(env: Env, u: Who | null) {
  const work = u ? !!(await one(env.DB, 'SELECT user FROM firms WHERE user=?1 UNION SELECT user FROM work_access WHERE user=?1', u.id)) : false
  return { user: u && { id: u.id, name: u.name, founder: u.founder }, companies: await companiesOpen(env.DB), work, demo: [], googleClientId: env.GOOGLE_CLIENT_ID ?? '', microsoftClientId: env.MICROSOFT_CLIENT_ID ?? '' }
}
