// سجلات البرامج ومخرجاتها وهيكل النادي، بقواعد v25.
// استعلامات مجمّعة: عدد الاستعلامات لا يكبر مع عدد البرامج أو المستلمين.
import { Env, Fail, all, date, need, now, one, run, today, txt, uid } from './http'
import type { Who } from './session'
import { Club } from './access'
import { sniff } from './files'
import { bump } from './system'

const OPS = ['program', 'event', 'plan', 'task']
// ألوان يختارها منظم البرنامج (من لوحة نَسْج، لا ألوان حرة)
const COLORS = ['#f7e8b2', '#ff7d6b', '#5fd08a', '#4fd8cb', '#c79bff', '#ff8fc4', '#ffb257', '#e0435c']
const color = (v: unknown) => COLORS.includes(String(v)) ? String(v) : COLORS[0]
const METRICS = ['attendance', 'unique', 'hours', 'budget', 'spend', 'media', 'survey', 'goals']
const TYPES = ['text', 'number', 'ids', 'ratio', 'files', 'photo']
const RESERVED = ['title', 'day', 'year', 'term', 'type', 'org', 'club', 'events', 'outputs', 'photos', 'index', 'summary', 'members', 'author']
const EXTS = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'docx', 'xlsx', 'csv', 'mp4', 'mov', 'pptx', 'zip']
export const MAX_EVIDENCE = 5 * 1024 * 1024
const PLATFORM_EVIDENCE = 2000
const NOT_MOVED = 'إصدارات التقارير القديمة لم تُنقل. استخدموا «تقارير العمادة»'

type Row = Record<string, any>
const js = (v: unknown) => JSON.stringify(v)
const j = <T>(s: unknown, d: T): T => { try { return s ? JSON.parse(s as string) : d } catch { return d } }
const IN = 'IN (SELECT value FROM json_each(?))'
const kv = (env: Env) => { need(env.FILES, 'تخزين الملفات غير مفعّل بعد', 503); return env.FILES! }
const num = (v: unknown, lo = 0, hi = 1e10) => {
  const n = Number(String(v ?? '').trim() === '' ? NaN : v)
  need(Number.isFinite(n) && n >= lo && n <= hi, 'راجعوا القيمة الرقمية', 422)
  return n
}
const integer = (v: unknown, lo = 1, hi = 500) => { const n = num(v, lo, hi); need(Number.isInteger(n), 'أدخلوا عددًا صحيحًا', 422); return n }

type Ctx = { env: Env; db: D1Database; u: Who; c: Club; names: Map<string, string> }
const label = (x: Ctx, k: string) => k === x.c.id ? (x.c as any).name as string : x.c.units.get(k)!.name
const active = (x: Ctx, k: string) => k === x.c.id || (x.c.units.has(k) && !OPS.includes(x.c.units.get(k)!.kind) && !j<Row>(x.c.units.get(k)!.info, {}).retired)
const under = (x: Ctx, unit: string, key: string) => unit === x.c.id ? key === x.c.id : x.c.units.has(unit) && x.c.path(unit).includes(key)
function assignees(x: Ctx, spec: Row): Set<string> {
  const [tag, key] = String(spec.assignee).split(':'), live = x.c.activeUsers()
  if (tag === 'person') return new Set(live.has(key) ? [key] : [])
  return new Set(x.c.members.filter(m => live.has(m.user) && under(x, m.unit, key)).map(m => m.user))
}
const nameOf = (x: Ctx, u: string) => x.names.get(u) ?? ''

async function context(env: Env, u: Who, club: unknown): Promise<Ctx> {
  const c = await Club.load(env, club, u)
  need(c.belongs(), 'غير متاح', 404)
  const ids = new Set([c.owner, u.id, ...c.members.map(m => m.user)])
  const names = new Map((await all(env.DB, `SELECT id,name FROM users WHERE id ${IN}`, js([...ids]))).map(r => [r.id as string, r.name as string]))
  return { env, db: env.DB, u, c, names }
}
const log = (x: Ctx, action: string, target: string) => run(x.db, 'INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)', x.c.id, x.u.id, action, target, '', now())

/** البرامج مع فعالياتها ومخرجاتها وإنجاز المهام القديمة، بأربعة استعلامات. */
async function snapshots(x: Ctx, programs: Row[]) {
  if (!programs.length) return [] as Row[]
  const ids = js(programs.map(p => p.id))
  const events = await all(x.db, `SELECT * FROM program_events WHERE p ${IN} ORDER BY day,rowid`, ids)
  const outputs = await all(x.db, `SELECT * FROM outputs WHERE p ${IN} ORDER BY rowid`, ids)
  const legacy = programs.some(p => j<Row>(p.meta, {}).legacy)
    ? await all(x.db, "SELECT id,scope,target,title,body FROM records WHERE c=? AND kind='task' AND state='approved' AND deleted=0", x.c.id) : []
  return programs.map(row => {
    const p: Row = { ...row, meta: j<Row>(row.meta, {}) }
    p.unitName = x.c.units.has(p.org) || p.org === x.c.id ? label(x, p.org) : ''
    p.club = label(x, x.c.id); p.path = p.org === x.c.id || x.c.units.has(p.org) ? x.c.path(p.org) : [x.c.id]
    p.events = events.filter(e => e.p === p.id)
    p.outputs = outputs.filter(o => o.p === p.id).map(o => {
      const s = j<Row>(o.spec, {}), b = j<Row>(o.body, {}), [tag, key] = String(s.assignee).split(':')
      return { ...o, spec: s, body: b,
        assigned: b.org || (tag === 'person' ? nameOf(x, key) : x.c.units.has(key) || key === x.c.id ? label(x, key) : ''),
        reviewer: b.reviewer || nameOf(x, s.reviewer),
        canSubmit: assignees(x, s).has(x.u.id) && x.u.id !== s.reviewer, canReview: x.u.id === s.reviewer && x.u.id !== b.by }
    })
    const required = p.outputs.filter((o: Row) => o.spec.required)
    p.missing = required.filter((o: Row) => o.state !== 'approved').map((o: Row) => o.id)
    p.needed = required.length || 1
    p.ready = p.outputs.length > 0 && !p.missing.length
    p.percent = p.outputs.length ? Math.round(100 * (1 - p.missing.length / p.needed)) : 0
    p.legacyTasks = p.meta.legacy ? legacy.filter(t => x.c.units.has(t.scope) && x.c.path(t.scope).includes(p.id))
      .map(t => ({ id: t.id, person: t.target, name: nameOf(x, t.target), title: t.title, skill: j<Row>(t.body, {}).skill ?? '' })) : []
    p.manager = x.c.can('programs', p.path.at(-1)!)
    p.report = x.c.can('reports', p.path.at(-1)!) && x.c.can('export', p.path.at(-1)!)
    return p
  })
}
async function program(x: Ctx, id: unknown) {
  const row = await one(x.db, 'SELECT * FROM programs WHERE c=? AND id=?', x.c.id, txt(id, 60))
  need(row, 'البرنامج غير موجود', 404)
  return { ...row!, meta: j<Row>(row!.meta, {}) } as Row
}

/** برامج أُنشئت كوحدات في الهيكل القديم تُسجل مرة واحدة. */
async function bridge(x: Ctx, known: Set<string>) {
  const fresh = [...x.c.units.values()].filter(n => n.kind === 'program' && !known.has(n.id))
  if (!fresh.length) return false
  const steps: D1PreparedStatement[] = []
  for (const node of fresh.slice(0, 20)) {
    const info = j<Row>(node.info, {}), parent = [...x.c.path(node.id)].reverse().find(k => active(x, k)) ?? x.c.id
    steps.push(x.db.prepare('INSERT OR IGNORE INTO programs VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(node.id, x.c.id, parent, node.name, 'برنامج سابق', 'غير محددة', 'غير محدد', info.due ?? '', 'planned', 'pending', js({ original: label(x, parent), goal: info.goal ?? '', legacy: true })))
    for (const child of x.c.units.values()) if (child.kind === 'event' && x.c.path(child.id).includes(node.id))
      steps.push(x.db.prepare('INSERT OR IGNORE INTO program_events VALUES(?,?,?,?)').bind(child.id, node.id, child.name, j<Row>(child.info, {}).due ?? ''))
  }
  await x.db.batch(steps)
  return true
}

export async function state(env: Env, u: Who, club: unknown) {
  const x = await context(env, u, club), db = x.db
  const list = () => all(db, 'SELECT * FROM programs WHERE c=? ORDER BY day DESC,rowid DESC LIMIT 500', x.c.id)
  let rows = await list()
  if (await bridge(x, new Set(rows.map(r => r.id)))) rows = await list()
  let ismanager = false
  const programs = (await snapshots(x, rows)).flatMap(p => {
    if (p.manager || p.report) { ismanager = true; return [p] }
    p.legacyTasks = p.legacyTasks.filter((t: Row) => t.person === u.id)
    p.outputs = p.outputs.filter((o: Row) => o.canSubmit || o.canReview || o.body.by === u.id)
    return p.outputs.length || p.legacyTasks.length ? [p] : []
  })
  const scopes = [x.c.id, ...x.c.units.keys()]
  const manager = scopes.some(k => x.c.can('programs', k))
  const people = manager ? Object.fromEntries([...x.c.activeUsers()].sort().map(k => [k, nameOf(x, k)])) : {}
  const templates = manager ? (await all(db, "SELECT id,kind,title,config FROM hub_templates WHERE c=? AND kind IN ('org','distribution') ORDER BY created DESC", x.c.id))
    .map(t => ({ ...t, config: {} })) : []
  const inbox = await all(db, `SELECT i.* FROM inbox i JOIN outputs o ON i.o=o.id WHERE i.c=? AND i.person=? AND o.state!='approved' ORDER BY i.created DESC LIMIT 40`, x.c.id, u.id)
  return { programs, org: x.c.org(), manager: manager || ismanager, people, templates, releases: [], inbox }
}

// ───── المخرجات ─────
function validate(x: Ctx, s: Row) {
  const [tag, key = ''] = txt(s.assignee, 80).split(':'), live = x.c.activeUsers()
  need((tag === 'unit' && active(x, key)) || (tag === 'person' && live.has(key)), 'اختاروا جهة نشطة', 422)
  need(live.has(s.reviewer) && TYPES.includes(s.type), 'اختاروا مراجعًا نشطًا ونوع بيانات', 422)
  need(tag !== 'person' || key !== s.reviewer, 'المراجع يجب أن يكون شخصًا آخر', 422)
  const field = txt(s.field, 80)
  need(/^[\p{L}\p{N}_.-]+$/u.test(field) && !RESERVED.includes(field), 'اختاروا مفتاح حقل غير محجوز', 422)
  if (METRICS.includes(field)) need(s.type === (['goals', 'survey'].includes(field) ? 'ratio' : field === 'unique' ? 'ids' : 'number'), 'نوع البيانات لا يطابق المؤشر', 422)
  let exts = String(s.ext ?? '').split(',').map(e => e.trim().replace(/^\./, '').toLowerCase()).filter(Boolean)
  need(exts.every(e => EXTS.includes(e)), 'امتداد غير مدعوم', 422)
  if (s.type === 'number' || s.type === 'ratio') need(integer(s.count || 1) === 1, 'المؤشر العددي يتطلب قيمة واحدة', 422)
  if (s.type === 'photo') exts = ['png', 'jpg', 'jpeg', 'webp']
  return { title: txt(s.title, 120), type: s.type as string, field, due: date(s.due), assignee: `${tag}:${key}`, reviewer: s.reviewer as string,
    count: integer(s.count || 1, 1, 50), required: !!s.required, ext: exts.join(',') }
}
const insertOutput = (x: Ctx, id: string, p: string, event: string | null, s: Row) =>
  x.db.prepare("INSERT INTO outputs VALUES(?,?,?,?,'open','{}',1)").bind(id, p, event, js(s))

async function addOutput(x: Ctx, p: string, d: Row, event: string | null) {
  const s = validate(x, d)
  if (event) need(await one(x.db, 'SELECT id FROM program_events WHERE p=? AND id=?', p, event), 'الفعالية غير موجودة', 404)
  const same = await all(x.db, "SELECT event FROM outputs WHERE p=? AND json_extract(spec,'$.field')=?", p, s.field)
  need(!same.some(o => (o.event ?? null) === event), 'هذا الحقل مرتبط مسبقًا بنفس المستوى', 409)
  need(!same.length || (event && same.every(o => o.event)), 'لا تجمعوا قيمة البرنامج وإجمالي فعالياته لنفس الحقل', 409)
  const id = uid()
  await insertOutput(x, id, p, event, s).run()
  return id
}

async function value(x: Ctx, o: Row, d: Row) {
  const s = o.spec as Row, k = s.type as string
  let v: unknown = d.value, files: string[] = []
  if (k === 'files' || k === 'photo') {
    need(Array.isArray(d.files) && d.files.length <= 50 && new Set(d.files).size === d.files.length && d.files.length >= s.count, 'عدد المرفقات غير كافٍ أو مكرر', 422)
    files = d.files.map((f: unknown) => txt(f, 40))
    need((await one<{ n: number }>(x.db, `SELECT count(*) n FROM evidence_files WHERE o=? AND author=? AND id ${IN}`, o.id, x.u.id, js(files)))!.n === files.length, 'مرفق غير متاح', 409)
    v = files.length
  } else if (k === 'number') v = String(['attendance', 'media'].includes(s.field) ? integer(v, 0, 1e10) : num(v))
  else if (k === 'ratio') { const total = integer(d.base, 1, 1e9); v = [integer(v, 0, total), total] }
  else if (k === 'ids') {
    v = [...new Set(txt(v, 12000).split(/[\s،,;]+/).filter(Boolean))]
    need((v as string[]).length >= s.count, 'المعرّفات ناقصة', 422)
  } else {
    v = txt(v, 8000)
    need((v as string).split('\n').filter(l => l.trim()).length >= s.count, 'أدخلوا كل عنصر في سطر', 422)
  }
  const [tag, key] = String(s.assignee).split(':')
  return { value: v, files, by: x.u.id, author: nameOf(x, x.u.id), stamp: now(), org: tag === 'unit' ? label(x, key) : nameOf(x, key),
    positions: x.c.members.filter(m => m.user === x.u.id).map(m => m.position) }
}

/** تذكير أو مهمة لعدة مخرجات بعدد ثابت من الاستعلامات. */
async function followup(x: Ctx, items: { p: Row; o: Row }[], kind: 'task' | 'remind') {
  const ids = js(items.map(i => i.o.id))
  const sent = new Map((await all(x.db, `SELECT o,person,version,stamp FROM followups WHERE kind=? AND o ${IN}`, kind, ids)).map(r => [`${r.o}|${r.person}|${r.version}`, r.stamp as number]))
  const tasks = new Set(kind === 'task' ? (await all(x.db, `SELECT target,json_extract(body,'$.output') o FROM records WHERE c=? AND deleted=0 AND json_extract(body,'$.output') ${IN}`, x.c.id, ids)).map(r => `${r.o}|${r.target}`) : [])
  const marks: unknown[][] = [], notes: unknown[][] = [], records: unknown[][] = []
  for (const { p, o } of items) {
    need(x.c.can('programs', p.org) && o.state !== 'approved', 'لا يمكن متابعة هذا المخرج')
    const s = o.spec as Row, review = o.state === 'submitted'
    const users = review ? (x.c.activeUsers().has(s.reviewer) ? [s.reviewer] : []) : [...assignees(x, s)].filter(k => k !== s.reviewer)
    need(users.length, 'راجعوا التوزيع، لا يوجد مستلم نشط مستقل عن المراجع', 422)
    for (const u of users) {
      const last = sent.get(`${o.id}|${u}|${o.version}`)
      if (last && now() - last < 86400) continue
      if (kind === 'task' && tasks.has(`${o.id}|${u}`)) continue
      const msg = (review ? 'مراجعة ' : 'استكمال ') + s.title + ' · ' + p.title
      marks.push([o.id, o.version, u]); notes.push([uid(), u, o.id, msg])
      if (kind === 'task') records.push([uid(), p.org, msg, u, js({ output: o.id, program: p.id, due: s.due, skill: s.title, points: 0 })])
    }
  }
  if (marks.length) {
    const at = (i: number) => `json_extract(value,'$[${i}]')`, t = now()
    await x.db.batch([
      x.db.prepare(`INSERT OR REPLACE INTO followups SELECT ${at(0)},${at(1)},${at(2)},?,? FROM json_each(?)`).bind(kind, t, js(marks)),
      x.db.prepare(`INSERT INTO inbox SELECT ${at(0)},?,${at(1)},${at(2)},${at(3)},? FROM json_each(?)`).bind(x.c.id, t, js(notes)),
      x.db.prepare(`INSERT INTO records SELECT ${at(0)},?,${at(1)},'task',${at(2)},${at(3)},?,'open',${at(4)},?,?,1,0 FROM json_each(?)`).bind(x.c.id, x.u.id, t, t, js(records)),
    ])
  }
  return marks.length
}

async function batch(x: Ctx, d: Row) {
  const items = d.items as Row, kind = d.kind
  need((kind === 'task' || kind === 'remind') && items && typeof items === 'object', 'إجراء غير معروف', 422)
  const keys = Object.keys(items)
  need(keys.length >= 1 && keys.length <= 500, 'اختاروا من ١ إلى ٥٠٠ مخرج', 422)
  const rows = await all(x.db, `SELECT o.*,p.title ptitle,p.org porg,p.id pid FROM outputs o JOIN programs p ON p.id=o.p WHERE p.c=? AND o.id ${IN}`, x.c.id, js(keys))
  need(rows.length === keys.length, 'مخرج غير موجود', 404)
  const list = rows.map(r => {
    need(r.version === Number(items[r.id]), 'تغيّر أحد المخرجات، حدّثوا القائمة', 409)
    return { p: { id: r.pid, title: r.ptitle, org: r.porg }, o: { ...r, spec: j<Row>(r.spec, {}) } }
  })
  const count = await followup(x, list, kind)
  await log(x, kind + ' batch', String(count))
  return { count }
}

async function output(x: Ctx, d: Row) {
  const a = d.a as string, db = x.db
  const o = (await one(db, 'SELECT o.* FROM outputs o JOIN programs p ON p.id=o.p WHERE p.c=? AND o.id=?', x.c.id, txt(d.id, 60))) as Row
  need(o, 'المخرج غير موجود', 404)
  const p = await program(x, o.p)
  o.spec = j<Row>(o.spec, {}); o.body = j<Row>(o.body, {})
  const before = JSON.parse(js(o))
  let s = o.spec as Row, b = o.body as Row, st = o.state as string
  const manager = x.c.can('programs', p.org)
  need(o.version === Number(d.version), 'تم تعديل المخرج، حدّثوا البيانات', 409)
  if (a === 'remind' || a === 'task') {
    need(await followup(x, [{ p, o }], a), 'سبق تنفيذ الإجراء لهذا الإصدار', 409)
    return o.id
  }
  if (a === 'changeReviewer') {
    need(manager && st !== 'approved' && x.c.activeUsers().has(d.reviewer) && d.reviewer !== b.by, 'لا يمكن تعيين هذا المراجع')
    s = { ...s, reviewer: d.reviewer }
  } else if (a === 'editOutput') {
    need(manager && (st === 'open' || st === 'returned'), 'لا يمكن تعديل هذا المخرج')
    s = validate(x, d)
    need(s.field === o.spec.field, 'لا تغيّروا مفتاح مخرج موجود', 422)
  } else if (a === 'submit') {
    need((st === 'open' || st === 'returned') && assignees(x, s).has(x.u.id) && x.u.id !== s.reviewer, 'هذا المخرج ليس مسندًا إليكم')
    b = await value(x, o, d); st = 'submitted'
  } else if (a === 'accept' || a === 'return') {
    need(st === 'submitted' && s.reviewer === x.u.id && x.c.activeUsers().has(x.u.id) && x.u.id !== b.by, 'يجب أن يراجع التسليم المراجع المحدد، وهو غير المسلِّم')
    if (a === 'return') { b = { ...b, feedback: txt(d.reason, 800) }; st = 'returned' }
    else { b = { ...b, reviewer: nameOf(x, x.u.id), approved: now() }; st = 'approved' }
  } else throw new Fail(422, 'إجراء غير معروف')
  // يُكتب فقط إن لم يغيّر أحد المخرج منذ قراءته
  const r = await run(db, 'UPDATE outputs SET spec=?,body=?,state=?,version=version+1 WHERE id=? AND version=?', js(s), js(b), st, o.id, o.version)
  need(r.meta.changes, 'تم تعديل المخرج، حدّثوا البيانات', 409)
  const linked = "c=? AND json_extract(body,'$.output')=?"
  const steps: D1PreparedStatement[] = [
    db.prepare('DELETE FROM inbox WHERE c=? AND o=?').bind(x.c.id, o.id),
    db.prepare('INSERT INTO output_history VALUES(?,?,?,?,?)').bind(uid(), o.id, x.u.id, now(), js(before)),
    db.prepare("UPDATE programs SET approval='pending' WHERE id=?").bind(p.id),
  ]
  if (a === 'accept') steps.push(
    db.prepare(`UPDATE records SET state='approved',rev=rev+1,body=json_set(body,'$.earned',0,'$.approvedAt',?,'$.approvedBy',?) WHERE ${linked} AND target=?`).bind(today(), b.reviewer, x.c.id, o.id, b.by),
    db.prepare(`UPDATE records SET deleted=1 WHERE ${linked} AND target!=?`).bind(x.c.id, o.id, b.by))
  if (a === 'changeReviewer' || a === 'editOutput') steps.push(db.prepare(`UPDATE records SET deleted=1 WHERE ${linked} AND state!='approved'`).bind(x.c.id, o.id))
  if (a === 'submit') steps.push(
    db.prepare(`UPDATE records SET deleted=1 WHERE ${linked} AND target!=?`).bind(x.c.id, o.id, b.by),
    db.prepare(`UPDATE records SET state='submitted',rev=rev+1 WHERE ${linked} AND target=? AND deleted=0`).bind(x.c.id, o.id, b.by))
  if (a === 'return') steps.push(db.prepare(`UPDATE records SET state='returned',rev=rev+1 WHERE ${linked} AND target=? AND deleted=0`).bind(x.c.id, o.id, b.by))
  if (st === 'submitted' || a === 'return')
    steps.push(db.prepare('INSERT INTO inbox VALUES(?,?,?,?,?,?)').bind(uid(), x.c.id, st === 'submitted' ? s.reviewer : b.by, o.id, (st === 'submitted' ? 'طلب مراجعة' : 'مطلوب تعديل') + ' · ' + s.title + ' · ' + p.title, now()))
  await db.batch(steps)
  return o.id
}

// ───── البرامج ─────
async function template(x: Ctx, id: unknown, kind: string) {
  const t = await one(x.db, 'SELECT config FROM hub_templates WHERE c=? AND id=? AND kind=?', x.c.id, txt(id, 60), kind)
  need(t, 'القالب غير متاح')
  return JSON.parse(t!.config)
}
const saveTemplate = async (x: Ctx, kind: string, title: unknown, config: unknown) => {
  const id = uid()
  await run(x.db, 'INSERT INTO hub_templates VALUES(?,?,?,?,?,?,?)', id, x.c.id, kind, txt(title, 90), js(config), null, now())
  return id
}
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)

async function modify(x: Ctx, d: Row, also?: (id: string) => D1PreparedStatement): Promise<string> {
  const db = x.db, a = d.a as string
  if (a.startsWith('org')) return restructure(x, d)
  if (a === 'program') {
    const parent = txt(d.org, 60)
    need(active(x, parent), 'اختاروا جهة نشطة', 422)
    x.c.require('programs', parent)
    const id = uid(), day = date(d.day)
    const steps = [db.prepare('INSERT INTO programs VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id, x.c.id, parent, txt(d.title, 120), txt(d.ptype, 60), txt(d.year, 30), txt(d.term, 30), day, 'planned', 'pending',
      js({ goal: txt(d.goal ?? '', 1500, false), original: label(x, parent), creator: x.u.id, color: color(d.color) }))]
    if (d.distribution) for (const s of (await template(x, d.distribution, 'distribution')).slice(0, 30)) {
      const { offset, ...spec } = s
      steps.push(insertOutput(x, uid(), id, null, validate(x, { ...spec, due: addDays(day, offset) })))
    }
    if (also) steps.push(also(id))
    await db.batch(steps)
    return id
  }
  if (['event', 'output', 'distribution', 'stage', 'approveProgram', 'editProgram'].includes(a)) {
    const p = await program(x, d.id)
    x.c.require('programs', p.org)
    if (a === 'approveProgram') {
      need(p.year !== 'غير محددة' && p.term !== 'غير محدد' && p.day, 'حددوا تاريخ البرنامج والسنة والفصل أولًا', 409)
      x.c.require('approve', p.org)
      need((await snapshots(x, [{ ...p, meta: js(p.meta) }]))[0].ready, 'استكملوا المخرجات الإلزامية أولًا', 409)
      await run(db, "UPDATE programs SET approval='approved' WHERE id=?", p.id)
      return p.id
    }
    if (a === 'distribution') {
      const specs = (await all(db, 'SELECT spec FROM outputs WHERE p=? AND event IS NULL LIMIT 30', p.id)).map(r => {
        const s = j<Row>(r.spec, {})
        return { ...s, offset: Math.round((Date.parse(s.due) - Date.parse(p.day)) / 86400000) }
      })
      need(specs.length, 'لا توجد مخرجات على مستوى البرنامج', 422)
      return saveTemplate(x, 'distribution', d.title, specs)
    }
    let id = p.id as string
    if (a === 'event') {
      id = uid()
      await run(db, 'INSERT INTO program_events VALUES(?,?,?,?)', id, p.id, txt(d.title, 120), date(d.day))
    } else if (a === 'stage') {
      need(['planned', 'live', 'done', 'cancelled'].includes(d.stage), 'حالة غير معروفة', 422)
      await run(db, 'UPDATE programs SET stage=? WHERE id=?', d.stage, p.id)
    } else if (a === 'editProgram') {
      const meta = { ...p.meta, color: color(d.color ?? p.meta.color), ...(d.goal === undefined ? {} : { goal: txt(d.goal, 1500, false) }) }
      await run(db, 'UPDATE programs SET title=?,ptype=?,day=?,year=?,term=?,meta=? WHERE id=?', txt(d.title, 120), txt(d.ptype, 60), date(d.day), txt(d.year, 30), txt(d.term, 30), js(meta), p.id)
    } else id = await addOutput(x, p.id, d, d.event ? txt(d.event, 60) : null)
    await run(db, "UPDATE programs SET approval='pending' WHERE id=?", p.id)
    return id
  }
  return output(x, d)
}

// ───── الهيكل ─────
async function restructure(x: Ctx, d: Row): Promise<string> {
  need(x.u.founder || x.u.id === x.c.owner, 'تعديل الهيكل لقائد النادي فقط')
  const db = x.db, c = x.c.id, a = d.a as string, k = d.id ? txt(d.id, 60) : ''
  let dest = d.parent ? txt(d.parent, 60) : c
  need(active(x, dest), 'اختاروا جهة نشطة', 422)
  const nodes = x.c.org()
  if (a === 'orgSave') return saveTemplate(x, 'org', d.title, { root: c, nodes })
  const history = db.prepare('INSERT INTO org_history VALUES(?,?,?,?,?)').bind(uid(), c, x.u.id, now(), js({ nodes, members: x.c.members.map(m => ({ user: m.user, unit: m.unit, position: m.position })) }))
  const unit = (id: string, parent: string, kind: string, name: string, info: string) => db.prepare('INSERT INTO units(id,c,parent,kind,name,info) VALUES(?,?,?,?,?,?)').bind(id, c, parent, kind, name, info)
  if (a === 'orgApply') {
    const config = await template(x, k, 'org'), mapping: Record<string, string> = { [config.root]: dest }, steps = [history]
    need(config.nodes.length <= 40, 'القالب كبير', 422)
    let todo = [...config.nodes] as Row[]
    while (todo.length) {
      const ready = todo.filter(n => mapping[n.parent])
      need(ready.length, 'قالب غير صالح', 422)
      for (const n of ready) { mapping[n.id] = uid(); steps.push(unit(mapping[n.id], mapping[n.parent], n.kind, n.name, n.info)) }
      todo = todo.filter(n => !ready.includes(n))
    }
    await db.batch(steps)
    return dest
  }
  if (k) need(k !== c && active(x, k) && !x.c.path(dest).includes(k), 'لا يمكن إنشاء حلقة في الهيكل', 422)
  if (a === 'orgEdit') {
    const info = js({ level: txt(d.level, 40), rank: integer(d.rank || 1, 1, 100000) }), kind = d.branch ? 'branch' : 'unit', id = k || uid()
    await db.batch([history, k ? db.prepare('UPDATE units SET kind=?,parent=?,name=?,info=? WHERE id=? AND c=?').bind(kind, dest, txt(d.title, 90), info, k, c)
      : unit(id, dest, kind, txt(d.title, 90), info)])
    return id
  }
  need((a === 'orgDelete' || a === 'orgMerge') && k, 'إجراء غير معروف', 422)
  if (a === 'orgDelete') dest = x.c.units.get(k)!.parent
  need(active(x, dest) && !x.c.path(dest).includes(k), 'اختاروا جهة أخرى', 422)
  const taken = new Set([...x.c.units.values()].filter(n => n.parent === dest && n.id !== k).map(n => n.kind + '|' + n.name))
  const clash = [...x.c.units.values()].find(n => n.parent === k && taken.has(n.kind + '|' + n.name))
  need(!clash, `في الجهة المستقبلة وحدة بنفس الاسم «${clash?.name}». غيّروا اسم إحداهما أولًا`, 409)
  // الأرشفة أولًا حتى لا يتعارض اسمها مع وحدة فرعية تحمل الاسم نفسه
  await db.batch([history,
    db.prepare('UPDATE units SET info=?,name=? WHERE id=?').bind(js({ retired: true, previous: label(x, k) }), label(x, k) + ' · مؤرشفة ' + k.slice(0, 5), k),
    db.prepare('UPDATE units SET parent=? WHERE c=? AND parent=?').bind(dest, c, k),
    db.prepare('INSERT OR IGNORE INTO members(c,user,unit,position,since,until,state) SELECT c,user,?,position,since,until,state FROM members WHERE c=? AND unit=?').bind(dest, c, k),
    db.prepare('DELETE FROM members WHERE unit=? AND c=?').bind(k, c),
    db.prepare('UPDATE grants SET revoked=1 WHERE scope=? AND c=?').bind(k, c),
    db.prepare('UPDATE programs SET org=? WHERE org=? AND c=?').bind(dest, k, c),
    db.prepare("UPDATE outputs SET spec=json_set(spec,'$.assignee',?),version=version+1 WHERE state!='approved' AND json_extract(spec,'$.assignee')=? AND p IN (SELECT id FROM programs WHERE c=?)").bind('unit:' + dest, 'unit:' + k, c),
    db.prepare("UPDATE records SET scope=? WHERE c=? AND scope=? AND state NOT IN ('approved','issued')").bind(dest, c, k),
  ])
  return k
}

/** مسودة الاستوديو تصير سجل تنفيذ مرة واحدة: ينتقل الاسم والموعد فقط. */
async function launch(x: Ctx, d: Row) {
  const plan = await one(x.db, 'SELECT * FROM studio WHERE c=? AND id=?', x.c.id, txt(d.id, 60))
  need(plan && (x.u.founder || x.u.id === plan.creator || x.u.id === x.c.owner), 'المسودة غير متاحة', 404)
  need(plan!.revision === Number(d.revision), 'تغيّرت المسودة، افتحوها مجددًا', 409)
  need(!await one(x.db, 'SELECT program FROM studio_program WHERE studio=?', plan!.id), 'للبرنامج سجل تنفيذ موجود', 409)
  return modify(x, { ...d, a: 'program', title: plan!.title, day: plan!.due },
    id => x.db.prepare('INSERT INTO studio_program VALUES(?,?,?,?,?)').bind(plan!.id, id, plan!.revision, x.u.id, now()))
}

export async function act(env: Env, u: Who, d: Row) {
  const x = await context(env, u, d.club), a = txt(d.a, 30)
  if (a === 'batch') return batch(x, d)
  need(!['release', 'summary', 'estimate', 'map'].includes(a), NOT_MOVED, 501)
  const id = a === 'launch' ? await launch(x, d) : await modify(x, d)
  await log(x, a, id)
  return { id }
}

// ───── مرفقات المخرجات ─────
export async function upload(env: Env, u: Who, form: FormData) {
  const x = await context(env, u, form.get('club'))
  need(form.get('kind') === 'evidence', NOT_MOVED, 501)
  const meta = j<Row>(String(form.get('meta') ?? ''), {})
  const o = await one(x.db, 'SELECT o.* FROM outputs o JOIN programs p ON p.id=o.p WHERE p.c=? AND o.id=?', x.c.id, txt(meta.id, 60))
  need(o, 'المخرج غير موجود', 404)
  const s = j<Row>(o!.spec, {})
  need(assignees(x, s).has(u.id) && (o!.state === 'open' || o!.state === 'returned'), 'هذا المخرج ليس مسندًا إليكم')
  const file = form.get('file') as unknown as File | null
  need(file && typeof file !== 'string', 'اختاروا ملفًا', 422)
  need(file!.size > 0 && file!.size <= MAX_EVIDENCE, 'الحد ٥ ميجابايت للملف', 413)
  const ext = file!.name.split('.').pop()!.toLowerCase()
  need((s.type === 'photo' || s.type === 'files') && (s.ext || 'pdf,png,jpg,jpeg,docx,xlsx,mp4,csv').split(',').includes(ext), 'نوع الملف غير مقبول', 422)
  const bytes = new Uint8Array(await file!.arrayBuffer())
  if (['pdf', 'png', 'jpg', 'jpeg'].includes(ext)) need(sniff(bytes, ext) === (ext === 'jpeg' ? 'jpg' : ext), 'محتوى الملف لا يطابق امتداده', 422)
  need((await one<{ n: number }>(x.db, 'SELECT count(*) n FROM evidence_files'))!.n < PLATFORM_EVIDENCE, 'امتلأت مساحة المرفقات في المنصة', 409)
  need((await one<{ n: number }>(x.db, 'SELECT count(*) n FROM evidence_files WHERE o=? AND author=?', o!.id, u.id))!.n < 50, 'بلغتم حد المرفقات', 409)
  const store = kv(env), id = uid()
  await store.put('ev/' + id, bytes)
  await bump(env, 'kvWrites')
  await run(x.db, "INSERT INTO evidence_files VALUES(?,?,?,?,x'')", id, o!.id, u.id, ext)
  return { id }
}

export async function download(env: Env, u: Who, club: unknown, id: string) {
  const x = await context(env, u, club)
  const f = await one(x.db, 'SELECT f.id,f.ext,o.body,o.spec,p.org FROM evidence_files f JOIN outputs o ON o.id=f.o JOIN programs p ON p.id=o.p WHERE f.id=? AND p.c=?', id, x.c.id)
  need(f, 'الملف غير موجود', 404)
  const b = j<Row>(f!.body, {}), s = j<Row>(f!.spec, {})
  need((b.files ?? []).includes(id) && (x.c.can('programs', f!.org) || x.c.can('reports', f!.org) || [b.by, s.reviewer].includes(u.id)), 'الملف غير متاح', 404)
  await bump(env, 'kvReads')
  const body = await kv(env).get('ev/' + id, 'stream')
  need(body, 'الملف يُجهَّز. أعيدوا المحاولة بعد دقيقة', 503)
  return new Response(body, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `attachment; filename="evidence.${f!.ext}"` } })
}
