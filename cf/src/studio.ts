// استوديو الإعلانات: مسودة خاصة، محررون محددون، نشر لجمهور مختار، وتأكيد اطلاع (من operations.py).
import { Env, Fail, all, date, need, now, one, run, txt, uid } from './http'
import type { Who } from './session'
import { Club } from './access'

type Row = Record<string, any>
const js = (v: unknown) => JSON.stringify(v)
const j = <T>(s: unknown, d: T): T => { try { return s ? JSON.parse(s as string) : d } catch { return d } }
const IN = 'IN (SELECT value FROM json_each(?))'
const scopes = (c: Club) => [c.id, ...c.units.keys()]
const manage = (c: Club, u: Who) => u.id === c.owner || scopes(c).some(s => c.can('programs', s))

async function groups(env: Env, c: Club) {
  const teams: Record<string, Set<string>> = { leader: new Set([c.owner]), deputy: new Set(), members: c.activeUsers() }
  const grants = c.liveGrants()
  if (grants.length) for (const t of await all(env.DB, `SELECT grant_id,category FROM teams WHERE grant_id ${IN}`, js(grants.map(g => g.id)))) {
    const g = grants.find(x => x.id === t.grant_id)!, cat = t.category as string
    teams[cat]?.add(g.user)
    for (const n of c.path(g.scope).slice(1)) if (c.units.get(n)!.kind === 'branch') (teams[`${cat}-${n}`] ??= new Set()).add(g.user)
  }
  return teams
}

/** ما يخص المستخدم من المسودات والإعلانات. عدد الاستعلامات ثابت مهما كثرت المسودات. */
export async function workspace(env: Env, u: Who, c: Club) {
  const db = env.DB, editor = manage(c, u)
  const teams = await groups(env, c)
  const found = await all(db, `SELECT st.*,cl.name club FROM studio st JOIN clubs cl ON cl.id=st.c
    WHERE (st.c=?1 AND ?2) OR (EXISTS(SELECT 1 FROM editors e WHERE e.project=st.id AND e.person=?3) AND (st.c=?1 OR st.creator!=?3)) ORDER BY st.changed DESC LIMIT 100`, c.id, u.founder ? 1 : 0, u.id)
  const others = [...new Set(found.map(r => r.c as string).filter(k => k !== c.id))]
  const hosts = others.length ? await Club.loadMany(env, others, u) : new Map<string, Club>()
  const plans = found.filter(r => manage(r.c === c.id ? c : hosts.get(r.c)!, u) || (r.c !== c.id && u.id === c.owner))
  if (plans.length) {
    const ids = js(plans.map(p => p.id))
    const editors = await all(db, `SELECT project,person FROM editors WHERE project ${IN}`, ids)
    const versions = await all(db, `SELECT v.project,v.rev,v.ts,p.name FROM versions v JOIN users p ON p.id=v.actor WHERE v.project ${IN} ORDER BY v.rev DESC LIMIT 400`, ids)
    const reads = await all(db, `SELECT project,count(*) sent,sum(seen>0) seen FROM readers WHERE project ${IN} GROUP BY project`, ids)
    const linked = await all(db, `SELECT studio,program,revision FROM studio_program WHERE studio ${IN}`, ids)
    for (const p of plans) {
      p.editors = editors.filter(e => e.project === p.id).map(e => e.person)
      p.versions = versions.filter(v => v.project === p.id)
      const r = reads.find(x => x.project === p.id), l = linked.find(x => x.studio === p.id)
      p.seen = r?.seen ?? 0; p.sent = r?.sent ?? 0
      p.linked = p.c === c.id && l ? { program: l.program, revision: l.revision } : null
    }
  }
  const mine = new Set(Object.entries(teams).filter(([, s]) => s.has(u.id)).map(([k]) => k))
  const feed = !c.activeUsers().has(u.id) ? [] : (await all(db, `SELECT p.snapshot,r.seen FROM posts p JOIN readers r ON p.project=r.project JOIN studio st ON st.id=p.project
    WHERE r.person=? AND st.c=? ORDER BY st.changed DESC LIMIT 100`, u.id, c.id))
    .map(z => ({ ...j<Row>(z.snapshot, {}), seen: z.seen }) as Row).filter(p => (p.audience as string[]).some(k => mine.has(k)))
  const roster: Record<string, string> = {}
  if (editor) {
    const able = c.members.filter(m => scopes(c).some(s => c.can('programs', s, m.user)))
    for (const m of able) roster[m.user] = (m as Row).name
    for (const z of await all(db, 'SELECT c.owner,p.name,c.name club FROM clubs c JOIN users p ON p.id=c.owner WHERE c.id!=? LIMIT 100', c.id)) roster[z.owner] = `${z.name} · ${z.club}`
  }
  return { plans, feed, groups: editor ? Object.fromEntries(Object.entries(teams).map(([k, v]) => [k, v.size])) : {}, editors: roster }
}

const log = (env: Env, c: string, u: string, action: string, target: string) =>
  run(env.DB, 'INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)', c, u, action, target, '', now())

export async function act(env: Env, u: Who, d: Row) {
  const db = env.DB, a = d.action as string
  let c = await Club.load(env, d.club, u)
  need(c.belongs(), 'غير متاح', 404)
  if (a === 'seen') {
    const id = txt(d.id, 60)
    need((await workspace(env, u, c)).feed.some(p => p.id === id), 'الإعلان غير موجود', 404)
    await run(db, 'UPDATE readers SET seen=? WHERE project=? AND person=?', now(), id, u.id)
    return { id }
  }
  const id = d.id ? txt(d.id, 60) : uid()
  const old = await one(db, 'SELECT * FROM studio WHERE id=?', id)
  if (old) {
    const host = c.id
    if (old.c !== host) c = await Club.load(env, old.c, u)
    const invited = await one(db, 'SELECT person FROM editors WHERE project=? AND person=?', id, u.id)
    need(u.founder || (invited && (manage(c, u) || (host !== c.id && await one(db, 'SELECT id FROM clubs WHERE owner=? AND id=?', u.id, host)))), 'المسودة غير متاحة', 404)
    if (a !== 'draft') need(u.founder || ((u.id === old.creator || u.id === c.owner) && manage(c, u)), 'النشر لصاحب المسودة أو قائد النادي')
    need(old.revision === d.revision, 'عُدلت النسخة، أعيدوا تحميل الصفحة قبل الحفظ', 409)
  } else need(manage(c, u) && a === 'draft' && !d.id, 'المسودة غير متاحة', 404)
  const version = old ? db.prepare('INSERT INTO versions VALUES(?,?,?,?,?)').bind(id, old.revision, u.id, js(old), now()) : null

  if (a === 'draft') {
    const title = txt(d.title, 180), content = txt(d.content, 8000), due = date(d.due)
    const steps = old
      ? [version!, db.prepare("UPDATE studio SET title=?,content=?,due=?,revision=revision+1,changed=?,stage='draft' WHERE id=?").bind(title, content, due, now(), id)]
      : [db.prepare("INSERT INTO studio VALUES(?,?,?,?,?,?,'draft',1,?,'[]')").bind(id, c.id, u.id, title, content, due, now())]
    if (!old || u.founder || u.id === old.creator || u.id === c.owner) {
      need(Array.isArray(d.editors) && d.editors.length <= 100, 'قائمة المحررين غير صالحة', 422)
      const allowed = (await workspace(env, u, c)).editors
      need(d.editors.every((k: unknown) => typeof k === 'string' && k in allowed), 'أحد المحررين غير متاح', 422)
      const editors = [...new Set([...d.editors, old ? old.creator : u.id, c.owner])]
      steps.push(db.prepare('DELETE FROM editors WHERE project=?').bind(id), db.prepare('INSERT INTO editors SELECT ?,value FROM json_each(?)').bind(id, js(editors)))
    }
    await db.batch(steps)
  } else if (a === 'publish' || a === 'withdraw') {
    const steps = [version!, db.prepare('DELETE FROM readers WHERE project=?').bind(id), db.prepare('DELETE FROM posts WHERE project=?').bind(id)]
    let audience: string[] = []
    if (a === 'publish') {
      const teams = await groups(env, c)
      need(Array.isArray(d.audience) && d.audience.length && d.audience.every((k: unknown) => typeof k === 'string' && Object.hasOwn(teams, k)), 'اختاروا جمهورًا صالحًا', 422)
      audience = d.audience
      const people = [...new Set(audience.flatMap(k => [...teams[k]]))]
      need(people.length, 'لا مستلمين في هذا النطاق', 422)
      steps.push(db.prepare('INSERT INTO posts VALUES(?,?)').bind(id, js({ id, title: old!.title, content: old!.content, due: old!.due, audience })),
        db.prepare('INSERT INTO readers SELECT ?,value,0 FROM json_each(?)').bind(id, js(people)))
    }
    steps.push(db.prepare('UPDATE studio SET stage=?,audience=?,revision=revision+1,changed=? WHERE id=?').bind(audience.length ? 'published' : 'draft', js(audience), now(), id))
    await db.batch(steps)
  } else throw new Fail(422, 'إجراء غير معروف')
  await log(env, c.id, u.id, a, id)
  return { id }
}
