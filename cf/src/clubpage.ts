// ملف النادي التعريفي (من community.py): يقرؤه أي مسجل، ويعدّله قائد النادي أو المنشئ.
import { Env, all, need, now, one, run, today, txt } from './http'
import type { Who } from './session'
import { Club } from './access'
import { TYPES } from './activities'
import official from './clubs.json'

const FIELDS = [['goals', 2000], ['vision', 600], ['structure', 1500], ['joining', 1000], ['email', 120], ['phone', 20]] as const
type Official = { name: string; [k: string]: unknown }

export async function read(env: Env, u: Who, id: string) {
  const db = env.DB
  const club = await one(db, 'SELECT * FROM clubs WHERE id=?', txt(id, 60))
  need(club, 'النادي غير موجود', 404)
  const c = await Club.load(env, id, u)
  const profile = await one(db, 'SELECT goals,vision,structure,joining,email,phone FROM club_profiles WHERE c=?', id)
    ?? Object.fromEntries(FIELDS.map(([k]) => [k, '']))
  const member = c.active(u.id)
  const upcoming = await all(db, `SELECT id,title,day,type FROM activities WHERE c=? AND state='open' AND day>=? AND (audience='public' OR ?) ORDER BY day LIMIT 6`, id, today(), member || u.founder ? 1 : 0)
  const done = await all(db, `SELECT id,title,day FROM activities WHERE c=? AND state='open' AND day<? AND (audience='public' OR ?) ORDER BY day DESC LIMIT 20`, id, today(), member || u.founder ? 1 : 0)
  const asked = await one(db, "SELECT id FROM records WHERE c=? AND target=? AND kind='application' AND state IN ('requested','waiting') AND deleted=0", id, u.id)
  const info = JSON.parse(club!.info || '{}')
  const known = official as unknown as Record<string, Official>
  return {
    official: known[id] ?? Object.values(known).find(v => v.name === club!.name) ?? null,
    c: id, name: club!.name, about: info.description ?? '', university: info.university ?? '', open: !!club!.open, profile,
    units: c.org().filter(x => ['branch', 'department', 'committee'].includes(x.kind)).map(x => c.path(x.id).slice(1).map(k => c.units.get(k)!.name).join(' / ')),
    leader: (await one(db, 'SELECT name FROM users WHERE id=?', club!.owner))?.name ?? '',
    upcoming: upcoming.map(a => ({ id: a.id, title: a.title, day: a.day, typeName: TYPES[a.type] })),
    done, member, asked: !!asked, canEdit: u.founder || club!.owner === u.id,
  }
}

export async function save(env: Env, u: Who, id: string, d: any) {
  const club = await one(env.DB, 'SELECT owner FROM clubs WHERE id=?', txt(id, 60))
  need(club && (u.founder || club.owner === u.id), 'تعديل ملف النادي لقائده')
  const v = Object.fromEntries(FIELDS.map(([k, max]) => [k, txt(d[k] ?? '', max, false)])) as Record<string, string>
  need(!v.email || /^[^ @]+@[^ @]+\.[^ @]+$/.test(v.email), 'بريد التواصل غير صحيح', 422)
  need(!v.phone || /^\+?[0-9 ]{8,18}$/.test(v.phone), 'رقم التواصل غير صحيح', 422)
  await run(env.DB, 'INSERT OR REPLACE INTO club_profiles VALUES(?,?,?,?,?,?,?,?)', id, v.goals, v.vision, v.structure, v.joining, v.email, v.phone, now())
  await run(env.DB, 'INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)', id, u.id, 'club.profile', id, '', now())
  return { ok: true }
}
