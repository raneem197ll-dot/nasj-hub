// تقارير العمادة. الأرقام تُحسب من سجلات النادي، وملف Word يُملأ داخل المتصفح.
import { Club } from './access'
import { Env, all, date, need, now, one, run, today, txt, uid } from './http'
import type { Who } from './session'
import { track } from './events'
import { TYPES } from './activities'

const MAX_ACTIVITIES = 100, MAX_PEOPLE = 1500
type Filters = { activities: string[]; from: string; to: string; people: boolean }
type Row = Record<string, any>

async function open(env: Env, u: Who, clubId: unknown) {
  const c = await Club.load(env, clubId, u)
  need(c.belongs(), 'غير متاح', 404)
  return c
}
const scopesOf = (c: Club) => [c.id, ...c.units.keys()].filter(s => c.units.get(s)?.kind !== 'task' && c.can('reports', s))

function filtersOf(v: any): Filters {
  const activities = v?.activities ?? []
  need(Array.isArray(activities) && activities.length <= MAX_ACTIVITIES, `حتى ${MAX_ACTIVITIES} برنامج في التقرير`, 422)
  const from = date(v?.from ?? '', false), to = date(v?.to ?? '', false)
  need(!from || !to || to >= from, 'تاريخ النهاية قبل البداية', 422)
  return { activities: activities.map((a: unknown) => txt(a, 40)), from, to, people: v?.people === true }
}
const cell = (v: unknown, max: number) => txt(v ?? '', max, false).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
function fieldsOf(v: any) {
  const custom = v?.custom ?? []
  need(Array.isArray(custom) && custom.length <= 20, 'حتى ٢٠ حقلًا إضافيًا', 422)
  return { goals: cell(v?.goals, 3000), results: cell(v?.results, 3000), kpis: cell(v?.kpis, 2000), notes: cell(v?.notes, 2000),
    custom: custom.map((x: any) => [cell(x?.[0], 60), cell(x?.[1], 1000)]).filter((x: string[]) => x[0]) }
}

async function compute(env: Env, c: Club, scope: string, f: Filters) {
  const found = (await all(env.DB, `SELECT a.id,a.scope,a.title,a.day,a.type,a.place,a.details,
      (SELECT count(*) FROM registrations r WHERE r.activity=a.id AND r.state<>'cancelled') registered,
      (SELECT count(*) FROM registrations r WHERE r.activity=a.id AND r.attended>0) attended,
      (SELECT count(*) FROM certificate_batches b JOIN certificates t ON t.batch=b.id WHERE b.activity=a.id AND t.revoked=0) certificates
    FROM activities a WHERE a.c=?1 AND a.state<>'cancelled' AND (?2='' OR a.day>=?2) AND (?3='' OR a.day<=?3)
      AND (?4='[]' OR a.id IN (SELECT value FROM json_each(?4))) ORDER BY a.day LIMIT ${MAX_ACTIVITIES + 1}`, c.id, f.from, f.to, JSON.stringify(f.activities)))
    .filter(a => scope === c.id || c.path(a.scope).includes(scope))
  const activities = found.slice(0, MAX_ACTIVITIES)
  const info = JSON.parse(c.info || '{}')
  const sum = (k: string) => activities.reduce((s, a) => s + a[k], 0)
  const registered = sum('registered'), attended = sum('attended')
  const people = f.people && activities.length ? await all(env.DB, `SELECT DISTINCT u.name,a.title,a.day FROM registrations r JOIN users u ON u.id=r.user JOIN activities a ON a.id=r.activity
    WHERE r.attended>0 AND a.c=? AND a.id IN (SELECT value FROM json_each(?)) ORDER BY a.day,u.name LIMIT ${MAX_PEOPLE}`, c.id, JSON.stringify(activities.map(a => a.id))) : []
  const members = (await one<{ n: number }>(env.DB, "SELECT count(DISTINCT user) n FROM members WHERE c=? AND state='active'", c.id))!.n
  return {
    club: c.name, university: info.university ?? '', term: info.term ?? '', scope: scope === c.id ? '' : c.units.get(scope)!.name,
    committees: [...c.units.values()].filter(x => x.kind === 'committee').map(x => x.name),
    members, registered, attended, rate: registered ? Math.round(attended / registered * 100) : null, certificates: sum('certificates'),
    activities: activities.map(a => ({ title: a.title, day: a.day, type: TYPES[a.type as keyof typeof TYPES] ?? a.type, place: a.place, details: a.details, registered: a.registered, attended: a.attended })),
    people: people.map(p => [p.name, p.title, p.day]), truncated: found.length > MAX_ACTIVITIES, computed: today(),
  }
}

export async function list(env: Env, u: Who, clubId: unknown) {
  const c = await open(env, u, clubId), scopes = scopesOf(c)
  need(scopes.length, 'لا تملكون صلاحية التقارير في هذا النادي')
  const rows = (await all(env.DB, 'SELECT r.id,r.scope,r.title,r.status,r.updated,r.filters,u.name author FROM reports r LEFT JOIN users u ON u.id=r.author WHERE r.c=? ORDER BY r.updated DESC LIMIT 100', c.id))
    .filter(r => scopes.includes(r.scope))
  const activities = (await all(env.DB, "SELECT id,scope,title,day FROM activities WHERE c=? AND state<>'cancelled' ORDER BY day DESC LIMIT 200", c.id))
    .filter(a => scopes.includes(c.id) || c.path(a.scope).some(s => scopes.includes(s)))
  const files = await all(env.DB, "SELECT id,name,purpose,mime FROM stored_files WHERE c=? AND deleted=0 AND purpose IN ('report','photo') ORDER BY created DESC LIMIT 100", c.id)
  return { rows: rows.map(({ filters, ...r }) => ({ ...r, activities: JSON.parse(filters).activities.length })), activities,
    scopes: scopes.map(s => [s, s === c.id ? 'كل النادي' : c.units.get(s)!.name]),
    templates: files.filter(f => f.purpose === 'report' && f.mime.includes('wordprocessingml')), photos: files.filter(f => f.purpose === 'photo') }
}

async function get(env: Env, u: Who, id: unknown) {
  const r = await one(env.DB, 'SELECT * FROM reports WHERE id=?', txt(id, 40))
  need(r, 'التقرير غير موجود', 404)
  const c = await open(env, u, r!.c)
  need(c.can('reports', r!.scope), 'التقرير غير موجود', 404)
  return { r: r!, c }
}
const canApprove = (c: Club, u: Who, r: Row) => c.owner === u.id || u.founder || (c.can('approve', r.scope) && r.author !== u.id)

export async function read(env: Env, u: Who, id: string) {
  const { r, c } = await get(env, u, id)
  const filters = JSON.parse(r.filters) as Filters
  return { id: r.id, club: r.c, scope: r.scope, title: r.title, state: r.status, rev: r.rev, template: r.template, filters, fields: JSON.parse(r.fields), photos: JSON.parse(r.photos),
    data: r.snapshot ? JSON.parse(r.snapshot) : await compute(env, c, r.scope, filters),
    canApprove: r.status === 'draft' && canApprove(c, u, r), canReopen: r.status === 'approved' && (c.owner === u.id || u.founder) }
}

const log = (env: Env, c: string, u: string, what: string, target: string) => env.DB.prepare('INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)').bind(c, u, what, target, '', now())

export async function action(env: Env, u: Who, d: any) {
  if (d.action === 'save') {
    const old = d.id ? await get(env, u, d.id) : null
    const c = old ? old.c : await open(env, u, d.club)
    const scope = old ? old.r.scope : txt(d.scope || c.id, 40)
    c.path(scope); c.require('reports', scope)
    const filters = filtersOf(d.filters), fields = fieldsOf(d.fields)
    const photos = d.photos ?? []
    need(Array.isArray(photos) && photos.length <= 12, 'حتى ١٢ صورة', 422)
    const template = txt(d.template ?? '', 40, false)
    const wanted = [...(template ? [[template, 'report']] : []), ...photos.map((p: unknown) => [txt(p, 40), 'photo'])]
    if (wanted.length) {
      const have = new Set((await all(env.DB, 'SELECT id,purpose FROM stored_files WHERE c=? AND deleted=0 AND id IN (SELECT value FROM json_each(?))', c.id, JSON.stringify(wanted.map(w => w[0])))).map(f => f.id + f.purpose))
      need(wanted.every(w => have.has(w[0] + w[1])), 'قالب أو صورة غير متاحة', 422)
    }
    const values = [txt(d.title, 120), template, JSON.stringify(filters), JSON.stringify(fields), JSON.stringify(photos)]
    if (old) {
      need(old.r.status === 'draft', 'التقرير المعتمد لا يُعدَّل. أعيدوا فتحه أولًا', 409)
      const r = await run(env.DB, "UPDATE reports SET title=?,template=?,filters=?,fields=?,photos=?,updated=?,rev=rev+1 WHERE id=? AND rev=? AND status='draft'", ...values, now(), old.r.id, d.rev)
      need(r.meta.changes, 'عدّل شخص آخر هذا التقرير. افتحوه من جديد', 409)
      return { id: old.r.id, rev: old.r.rev + 1 }
    }
    const id = uid()
    await env.DB.batch([env.DB.prepare('INSERT INTO reports(id,c,scope,title,template,filters,fields,photos,author,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id, c.id, scope, ...values, u.id, now(), now()), log(env, c.id, u.id, 'report.create', id)])
    return { id, rev: 1 }
  }
  const { r, c } = await get(env, u, d.id)
  if (d.action === 'approve') {
    need(r.status === 'draft', 'معتمد بالفعل', 409)
    need(canApprove(c, u, r), 'الاعتماد لقائد النادي أو لمعتمد غير معد التقرير')
    need(r.rev === d.rev, 'تغيّر التقرير. راجعوه من جديد', 409)
    const snapshot = await compute(env, c, r.scope, JSON.parse(r.filters))
    const done = await run(env.DB, "UPDATE reports SET status='approved',snapshot=?,approver=?,updated=?,rev=rev+1 WHERE id=? AND rev=? AND status='draft'", JSON.stringify(snapshot), u.id, now(), r.id, d.rev)
    need(done.meta.changes, 'تغيّر التقرير. راجعوه من جديد', 409)
    await log(env, c.id, u.id, 'report.approve', r.id).run()
    await track(env, 'report_generated', { actor: u.id, club: c.id, entity: r.id, dedup: r.id })
    return { ok: true }
  }
  if (d.action === 'reopen') {
    need(c.owner === u.id || u.founder, 'إعادة الفتح لقائد النادي')
    await env.DB.batch([env.DB.prepare("UPDATE reports SET status='draft',snapshot=NULL,approver=NULL,updated=?,rev=rev+1 WHERE id=? AND status='approved'").bind(now(), r.id), log(env, c.id, u.id, 'report.reopen', r.id)])
    return { ok: true }
  }
  if (d.action === 'delete') {
    need(r.status === 'draft', 'التقرير المعتمد لا يُحذف', 409)
    need(r.author === u.id || c.owner === u.id || u.founder, 'يحذفه معدّه أو قائد النادي')
    await env.DB.batch([env.DB.prepare("DELETE FROM reports WHERE id=? AND status='draft'").bind(r.id), log(env, c.id, u.id, 'report.delete', r.id)])
    return { ok: true }
  }
  need(false, 'إجراء غير معروف', 422)
}
