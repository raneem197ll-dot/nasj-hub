// لوحة النادي: خمسة أرقام بتفاصيلها، والأيام القادمة، والمعرض الإعلامي. كل شخص يرى ما تسمح به صلاحيته.
import { Env, all, need, today } from './http'
import type { Who } from './session'
import { Club } from './access'
import { canRead } from './records'

type Row = Record<string, any>
const json = (s: unknown): Row => { try { return JSON.parse(String(s ?? '{}')) } catch { return {} } }
const IMAGE = ['png', 'jpg', 'jpeg']

async function load(env: Env, u: Who, club: unknown) {
  const c = await Club.load(env, club, u)
  need(c.belongs(), 'غير متاح', 404)
  const can = (...rights: string[]) => [c.id, ...c.units.keys()].some(s => rights.some(r => c.can(r, s)))
  return { c, can, manager: can('view', 'approve', 'members', 'programs') }
}

export async function dashboard(env: Env, u: Who, club: unknown) {
  const { c, can, manager } = await load(env, u, club)
  const db = env.DB, day = today(), soon = today(30)
  const activities = await all(db, `SELECT a.id,a.title,a.day,a.start,a.place,a.speakers,a.audience,a.scope,
      (SELECT count(*) FROM registrations r WHERE r.activity=a.id AND r.state='accepted') taken,
      (SELECT count(*) FROM registrations r WHERE r.activity=a.id AND r.attended IS NOT NULL) attended,
      (SELECT count(*) FROM registrations r WHERE r.activity=a.id AND r.state='pending') pending
    FROM activities a WHERE a.c=? AND a.state='open' ORDER BY a.day,a.start LIMIT 300`, c.id)
  const records = (await all(db, `SELECT r.*,p.name person FROM records r LEFT JOIN users p ON p.id=r.target
    WHERE r.c=? AND r.deleted=0 AND r.kind IN ('meeting','task','application','partner') ORDER BY r.updated DESC LIMIT 500`, c.id))
    .filter(r => canRead(c, u, r as Row))

  const upcoming = [
    ...activities.filter(a => a.day >= day && a.day <= soon).map(a => ({ day: a.day, start: a.start, kind: 'نشاط', title: a.title, open: 'activity', id: a.id })),
    ...records.filter(r => r.kind === 'meeting' || (r.kind === 'task' && r.state !== 'approved'))
      .map(r => ({ day: String(json(r.body).due ?? ''), start: String(json(r.body).start ?? ''), kind: r.kind === 'meeting' ? 'اجتماع' : 'تسليم', title: r.title, open: r.kind, id: r.id }))
      .filter(x => x.day >= day && x.day <= soon),
  ].sort((a, b) => (a.day + a.start).localeCompare(b.day + b.start)).slice(0, 40)
  if (!manager) return { manager: false, today: day, upcoming }

  const done = activities.filter(a => a.day < day)
  // أسماء المسجلين لمن يدير القبول أو الأعضاء أو البرامج فقط (بلا بريد ولا أرقام)
  const people = can('approve', 'members', 'programs') ? await all(db, `SELECT r.activity,u.name,r.attended IS NOT NULL attended FROM registrations r
    JOIN users u ON u.id=r.user JOIN activities a ON a.id=r.activity WHERE a.c=? AND a.state='open' AND (r.state='accepted' OR r.attended IS NOT NULL) ORDER BY u.name LIMIT 2000`, c.id) : []
  const applications = records.filter(r => r.kind === 'application' && ['requested', 'waiting'].includes(r.state))
  return {
    manager: true, today: day, upcoming,
    events: done.reverse().map(a => ({ id: a.id, title: a.title, day: a.day, people: a.attended || a.taken })),
    participants: {
      total: activities.reduce((n, a) => n + a.taken, 0),
      attended: activities.reduce((n, a) => n + a.attended, 0),
      rows: activities.filter(a => a.taken).reverse().map(a => ({ id: a.id, title: a.title, day: a.day, registered: a.taken, attended: a.attended,
        names: people.filter(p => p.activity === a.id).map(p => ({ name: p.name, attended: !!p.attended })) })),
    },
    requests: {
      join: applications.map(r => ({ id: r.id, name: r.person ?? r.title, state: r.state })),
      registrations: can('approve') ? activities.filter(a => a.pending).map(a => ({ id: a.id, title: a.title, count: a.pending })) : [],
    },
    speakers: activities.flatMap(a => String(a.speakers ?? '').split(/[،,]/).map(s => s.trim()).filter(Boolean).map(name => ({ name, title: a.title, day: a.day, id: a.id }))).reverse(),
    partners: records.filter(r => r.kind === 'partner').map(r => ({ id: r.id, title: r.title, state: r.state, details: json(r.body).details ?? '' })),
  }
}

// الصور المرفوعة فعلًا: أدلة مخرجات البرامج ومرفقات سجلات النادي
export async function gallery(env: Env, u: Who, club: unknown) {
  const { c } = await load(env, u, club)
  const db = env.DB
  const evidence = await all(db, `SELECT f.id,f.ext,o.body,o.spec,p.org,p.title,p.day FROM evidence_files f
    JOIN outputs o ON o.id=f.o JOIN programs p ON p.id=o.p WHERE p.c=? AND lower(f.ext) IN ('png','jpg','jpeg') ORDER BY f.rowid DESC LIMIT 60`, c.id)
  const attached = await all(db, `SELECT r.*,s.name file,s.mime FROM records r JOIN stored_files s ON s.id=json_extract(r.body,'$.file') AND s.c=r.c AND s.deleted=0
    WHERE r.c=? AND r.deleted=0 AND s.mime IN ('image/png','image/jpeg') ORDER BY r.updated DESC LIMIT 60`, c.id)
  return {
    items: [
      ...evidence.filter(f => {
        const b = json(f.body), s = json(f.spec)
        return (b.files ?? []).includes(f.id) && IMAGE.includes(String(f.ext).toLowerCase()) && (c.can('programs', f.org) || c.can('reports', f.org) || [b.by, s.reviewer].includes(u.id))
      }).map(f => ({ id: f.id, title: f.title, day: f.day, from: 'تسليم لجنة', url: `/api/nasj/core/download/${f.id}?club=${c.id}` })),
      ...attached.filter(r => canRead(c, u, r as Row)).map(r => ({ id: r.id, title: r.title, day: '', from: 'أرشيف النادي', url: `/api/nasj/file/${r.id}?club=${c.id}` })),
    ],
  }
}
