// سجلات النادي (منقولة من /do في app.py): المهام والاجتماعات والإعلانات والانضمام والمالية والأرشيف والتقارير والشراكات.
// طلبات الوثائق لم تُنقل (حلّت الشهادات محلها)، وتُرفض هنا صراحةً.
import { track } from './events'
import { Club } from './access'
import { Env, Fail, all, date, int, need, now, one, run, today, txt, uid } from './http'
import { limit, type Who } from './session'
import * as files from './files'

// رمز قصير يُكتب باليد: ثمانية أحرف بلا المتشابهة (0/O و1/I)
const meetingCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map(n => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('')
const KINDS = ['task', 'meeting', 'announcement', 'application', 'finance', 'file', 'report', 'partner']
const LATER = ['document']
const SPECIAL: Record<string, string> = { finance: 'finance', file: 'files', report: 'reports' }
type Rec = Record<string, any>

export function canRead(c: Club, u: Who, r: Rec) {
  const s = r.scope
  if (r.deleted && !c.can('delete', s)) return false
  if (r.kind === 'finance') return c.can('finance', s)
  if (r.kind === 'file') return c.can('files', s)
  if (r.kind === 'report') return c.can('reports', s)
  if (r.kind === 'document') return r.target === u.id || c.can('issue', s)
  if (r.kind === 'application') return r.target === u.id || c.can('members', s)
  if ((r.kind === 'announcement' || r.kind === 'meeting') && c.within(s)) return true
  return r.target === u.id || ['view', 'approve', 'reject', 'score'].some(k => c.can(k, s))
}

export async function list(env: Env, u: Who, clubId: unknown, page: unknown) {
  const c = await Club.load(env, clubId, u)
  const skip = int(page, 0, 10000) * 100
  // غير العضو يرى طلبه فقط
  const rows = await all(env.DB, `SELECT r.*,p.name person FROM records r LEFT JOIN users p ON p.id=r.target
    WHERE r.c=? AND r.kind IN (${KINDS.map(k => `'${k}'`).join(',')}) ${c.belongs() ? '' : 'AND r.target=?'}
    ORDER BY r.updated DESC,r.rowid DESC LIMIT 100 OFFSET ?`, ...(c.belongs() ? [c.id, skip] : [c.id, u.id, skip]))
  const records = rows.filter(r => canRead(c, u, r)).map(r => {
    const body = JSON.parse(r.body)
    if (r.kind === 'meeting' && !c.can('members', r.scope)) { body.attendance = (body.attendance ?? []).filter((v: string) => v === u.id); delete body.code }
    return { ...r, body }
  })
  return { records, more: rows.length === 100 }
}
/** مهام المستخدم في كل أنديته، لخطه الزمني. */
export async function mine(env: Env, u: Who) {
  const rows = await all(env.DB, "SELECT r.id,r.c,c.name club,r.title,r.state,r.body,r.rev FROM records r JOIN clubs c ON c.id=r.c WHERE r.target=? AND r.kind='task' AND r.deleted=0 ORDER BY r.created DESC LIMIT 200", u.id)
  return { records: rows.map(r => ({ ...r, body: JSON.parse(r.body) })) }
}

const addAudit = (env: Env, c: string, u: string, what: string, target: string, details: string) =>
  env.DB.prepare('INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)').bind(c, u, what, target, details, now())

async function folderOf(env: Env, club: string, id: unknown) {
  const folder = txt(id ?? club, 60)
  need(folder === club || await one(env.DB, 'SELECT id FROM folders WHERE id=? AND c=?', folder, club), 'المجلد غير موجود', 404)
  return folder
}

async function create(env: Env, u: Who, c: Club, d: any) {
  const kind = txt(d.kind, 20)
  need(!LATER.includes(kind), 'هذا النوع لم يُنقل بعد إلى النسخة الجديدة', 501)
  need(KINDS.includes(kind), 'نوع غير معروف', 422)
  let scope = txt(d.scope ?? c.id)
  c.path(scope)
  const body: Rec = { details: txt(d.details ?? '', 5000, false), file: d.file ? await files.own(env, u, c.id, d.file) : '' }
  const title = txt(d.title)
  let target: string | null = null, state = 'open'
  const before: D1PreparedStatement[] = []
  if (kind === 'application') {
    const club = await one(env.DB, 'SELECT open FROM clubs WHERE id=?', c.id)
    need(club!.open && !c.active(u.id), 'التقديم غير متاح')
    need(!(await one(env.DB, "SELECT id FROM records WHERE c=? AND kind='application' AND target=? AND state IN ('requested','waiting') AND deleted=0", c.id, u.id)), 'طلبكم السابق قيد المراجعة', 409)
    target = u.id; state = 'requested'; scope = c.id
  } else {
    need(c.belongs(), 'غير متاح', 404)
    c.require('add', scope)
    if (SPECIAL[kind]) c.require(SPECIAL[kind], scope)
    if (kind === 'finance') Object.assign(body, { amount: int(d.amount, 1, 100000000), category: txt(d.category) })
    if (kind === 'file') { need(body.file, 'أرفقوا ملفًا', 422); body.folder = await folderOf(env, c.id, d.folder) }
    if (kind === 'task') {
      target = txt(d.target)
      need(c.active(target), 'المكلّف ليس عضوًا في النادي', 422)
      need(c.units.get(scope)?.kind !== 'task', 'لا توجد مهمة داخل مهمة', 422)
      Object.assign(body, { due: date(d.due), skill: txt(d.skill), points: int(d.points ?? 5, 0, 100), priority: txt(d.priority ?? '', 30, false) })
      const unit = uid()
      before.push(env.DB.prepare('INSERT INTO units(id,c,parent,kind,name) VALUES(?,?,?,?,?)').bind(unit, c.id, scope, 'task', title + ' · ' + unit.slice(0, 4)))
      scope = unit
    }
    if (kind === 'meeting') Object.assign(body, { due: date(d.due), start: txt(d.start ?? '', 5, false), code: meetingCode(), attendance: [] })
  }
  const id = uid()
  await env.DB.batch([...before,
    env.DB.prepare('INSERT INTO records VALUES(?,?,?,?,?,?,?,?,?,?,?,1,0)').bind(id, c.id, scope, kind, title, target, u.id, state, JSON.stringify(body), now(), now()),
    addAudit(env, c.id, u.id, 'إضافة ' + kind, id, title),
  ])
  if (kind === 'task') await track(env, 'task_assigned', { actor: u.id, club: c.id, entity: id, dedup: id })
  return { id }
}

export async function action(env: Env, u: Who, d: any) {
  const c = await Club.load(env, d.club, u), a = txt(d.action, 20)
  if (a === 'new') return create(env, u, c, d)
  const r = await one(env.DB, 'SELECT * FROM records WHERE c=? AND id=?', c.id, txt(d.id))
  need(r && canRead(c, u, r), 'غير متاح', 404)
  need(KINDS.includes(r!.kind), 'هذا النوع لم يُنقل بعد إلى النسخة الجديدة', 501)
  const s: string = r!.scope, kind: string = r!.kind, body: Rec = JSON.parse(r!.body)
  let state: string = r!.state, target: string | null = r!.target, title: string = r!.title, deleted: number = r!.deleted
  const extra: D1PreparedStatement[] = []
  if (SPECIAL[kind]) c.require(SPECIAL[kind], s)
  need(!body.output, 'تُدار هذه المهمة من مخرجات البرنامج', 409)
  need(r!.rev === d.rev, 'تغيّر السجل، حدّثوا الصفحة', 409)
  if (kind === 'application') c.require('members', s)
  need(!deleted || a === 'restore', 'السجل محذوف', 409)

  if (a === 'delete' || a === 'restore') {
    c.require('delete', s)
    deleted = a === 'delete' ? 1 : 0
  } else if (a === 'move') {
    c.require('edit', s)
    need(kind === 'file', 'غير متاح', 409)
    body.folder = await folderOf(env, c.id, d.folder)
  } else if (a === 'edit') {
    c.require('edit', s)
    need(['open', 'active', 'returned'].includes(state) && kind !== 'application', 'لا يمكن تعديله الآن', 409)
    body.details = txt(d.details ?? '', 5000, false)
    if (d.file) body.file = await files.own(env, u, c.id, d.file)
    title = txt(d.title)
    if (kind === 'task') {
      target = txt(d.target)
      need(c.active(target), 'المكلّف ليس عضوًا في النادي', 422)
      body.due = date(d.due); body.skill = txt(d.skill)
    }
  } else if (a === 'attend') {
    need(kind === 'meeting' && state === 'open', 'غير متاح', 409)
    let who = u.id
    if (c.can('members', s)) who = txt(d.target)
    else {
      await limit(env, 'attend' + u.id, 10)
      need(c.within(s) && String(d.code ?? '').trim().toUpperCase() === String(body.code).toUpperCase() && body.due === today(), 'رمز الحضور غير صالح اليوم')
    }
    need(c.active(who), 'ليس عضوًا في النادي', 422)
    body.attendance = [...new Set([...body.attendance, who])]
  } else if (a === 'submit') {
    need(kind === 'task' && target === u.id && c.active(u.id) && ['open', 'returned', 'active'].includes(state), 'لا يمكن التسليم', 403)
    Object.assign(body, { evidence: txt(d.evidence, 5000), submitted: today() })
    if (d.file) body.file = await files.own(env, u, c.id, d.file)
    state = 'submitted'
  } else if (a === 'reject') {
    c.require('reject', s)
    need(['requested', 'submitted', 'waiting'].includes(state), 'لا يوجد ما يُعاد', 409)
    body.feedback = txt(d.reason, 1000)
    state = kind === 'task' ? 'returned' : 'rejected'
  } else if (a === 'approve') {
    c.require('approve', s)
    need(target !== u.id, 'لا يمكنك اعتماد عملك')
    if (kind === 'task') {
      need(state === 'submitted', 'لا يوجد تسليم للاعتماد', 409)
      const quality = int(d.quality, 0, 5)
      if (quality) c.require('score', s)
      const delta = body.submitted < body.due ? 3 : body.submitted > body.due ? -3 : 0
      Object.assign(body, { approvedAt: today(), approvedBy: u.name, earned: body.points + quality + delta,
        reason: `التنفيذ ${body.points}، الجودة ${quality}، الموعد ${delta >= 0 ? '+' : ''}${delta}` })
    } else {
      need(kind === 'application' && ['requested', 'waiting'].includes(state), 'غير متاح', 422)
      extra.push(env.DB.prepare(`INSERT INTO members(c,user,unit,position,since,state) SELECT ?,?,?,'عضو',?,'active' WHERE EXISTS(SELECT 1 FROM records WHERE id=? AND rev=?)
        ON CONFLICT(c,user,unit) DO UPDATE SET state='active',until=''`).bind(c.id, target, s, today(), r!.id, r!.rev))
    }
    state = 'approved'
  } else if (a === 'wait') {
    c.require('members', s)
    need(kind === 'application' && state === 'requested', 'غير متاح', 409)
    state = 'waiting'
  } else throw new Fail(422, 'إجراء غير معروف')

  // رقم النسخة يحمي من الكتابة المتزامنة: كل جمل الدفعة مشروطة به، وتُنفذ معًا
  const done = await env.DB.batch([...extra,
    env.DB.prepare('INSERT INTO history(record,actor,action,body,ts) SELECT id,?,?,?,? FROM records WHERE id=? AND rev=?').bind(u.id, a, JSON.stringify(r), now(), r!.id, r!.rev),
    env.DB.prepare('UPDATE records SET title=?,target=?,state=?,body=?,deleted=?,updated=?,rev=rev+1 WHERE id=? AND rev=?').bind(title, target, state, JSON.stringify(body), deleted, now(), r!.id, r!.rev),
  ])
  need(done.at(-1)!.meta.changes, 'تغيّر السجل، حدّثوا الصفحة', 409)
  await addAudit(env, c.id, u.id, a, r!.id, JSON.stringify([s, target])).run()
  // المفتاح بمعرّف السجل: إعادة التسليم بعد الإرجاع لا تُحتسب مهمة جديدة
  if (kind === 'task' && (a === 'submit' || a === 'approve')) await track(env, a === 'submit' ? 'task_completed' : 'task_approved', { actor: target!, club: c.id, entity: r!.id, dedup: r!.id })
  if (kind === 'application' && a === 'approve') await track(env, 'club_joined', { actor: target!, club: c.id, dedup: c.id + target })
  return { id: r!.id, state, rev: r!.rev + 1 }
}

export async function download(env: Env, u: Who, clubId: unknown, recordId: string) {
  const c = await Club.load(env, clubId, u)
  const r = await one(env.DB, 'SELECT * FROM records WHERE c=? AND id=? AND deleted=0', c.id, recordId)
  need(r && canRead(c, u, r), 'غير متاح', 404)
  const file = JSON.parse(r!.body).file
  need(file, 'لا يوجد مرفق', 404)
  return files.attachment(env, file)
}
