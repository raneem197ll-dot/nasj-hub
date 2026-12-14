// المجتمع والمهارات والمشاريع ومهام النادي (من plus_api.py). كل قاعدة وصول هنا.
// لا يظهر في المجتمع منشور ولا تعليق إلا بعد موافقة المنشئ.
import { Env, Fail, all, need, now, one, run, today, txt, uid } from './http'
import { limit, type Who } from './session'
import { Club } from './access'
import { kv } from './files'
import { bump } from './system'
import { companiesOpen } from './company'

type Row = Record<string, any>
type Me = { id: string; name: string; founder: boolean; leads: string[]; member: string[]; companyApply: boolean; company: boolean }
const FIELDS: Record<string, [string, number, boolean][]> = {
  news: [['title', 120, true], ['body', 600, true], ['link', 300, false], ['go', 40, false]],
  post: [['title', 160, true], ['body', 800, false], ['link', 300, false], ['type', 20, true]],
  comment: [['body', 400, true], ['parent', 40, true]],
  skill: [['title', 120, true], ['what', 600, true], ['where', 80, false], ['link', 300, false], ['learned', 600, false]],
  project: [['title', 160, true], ['source', 120, true], ['link', 300, false]],
  clubtask: [['title', 160, true], ['to', 40, true], ['due', 10, false], ['body', 600, false]],
  submission: [['title', 160, true], ['committee', 80, true], ['body', 1500, true], ['link', 300, false]],
  companytask: [['title', 160, true], ['to', 80, false], ['due', 10, false]],
  mytask: [['title', 160, true], ['due', 10, true], ['time', 5, false]],
}
const POST_TYPES = ['إعلان', 'إنجاز', 'رسالة', 'مهارة']
const MODERATED = ['post', 'comment']
const PHOTO_MAX = 450_000, PHOTOS_EACH = 40, PHOTOS_ALL = 1500
const IN = 'IN (SELECT value FROM json_each(?))'
const js = JSON.stringify
const json = (s: unknown): Row => { try { return JSON.parse(String(s ?? '{}')) } catch { return {} } }

async function viewer(env: Env, u: Who) {
  const db = env.DB
  const [clubs, joined] = await Promise.all([
    all(db, 'SELECT id,name,owner FROM clubs ORDER BY rowid'),
    all(db, "SELECT c FROM members WHERE user=? AND state='active' AND (until='' OR until>=?) UNION SELECT id FROM clubs WHERE owner=?", u.id, today(), u.id),
  ])
  const managed = u.founder ? clubs.map(c => c.id as string)
    : (await all(db, 'SELECT id c FROM clubs WHERE owner=? UNION SELECT c FROM grants WHERE user=? AND revoked=0', u.id, u.id)).map(r => r.c as string)
  const loaded = u.founder ? null : await Club.loadMany(env, managed, u)
  const leads = u.founder ? managed : managed.filter(id => { const c = loaded!.get(id); return c && (c.can('approve', id) || c.can('add', id)) })
  const firm = !!await one(db, 'SELECT 1 x FROM firms WHERE user=?1 UNION SELECT 1 FROM company_members WHERE user=?1 AND active=1', u.id)
  const domain = String(u.email ?? '').split('@')[1]?.toLowerCase() ?? ''
  const apply = !u.founder && !firm && !!domain && !['gmail.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'yahoo.com', 'live.com'].includes(domain) && await companiesOpen(db)
  const me: Me = { id: u.id, name: u.name, founder: u.founder, leads, member: joined.map(r => r.c as string), companyApply: apply, company: firm }
  return { me, clubs }
}

// أعضاء الأندية التي أقودها: لرؤية مهاراتهم
const myPeople = async (env: Env, me: Me) => new Set((await all(env.DB, `SELECT user FROM members WHERE state='active' AND c ${IN}`, js(me.leads))).map(r => r.user as string))

function canSee(me: Me, people: Set<string>, r: Row, d: Row): boolean {
  const k = r.kind, mine = r.owner === me.id
  if (k === 'news') return true
  if (MODERATED.includes(k)) return d.mod === 'approved' || mine || me.founder
  if (['project', 'prefs', 'mytask'].includes(k)) return mine
  if (k === 'skill') return mine || me.founder || people.has(r.owner)
  if (k === 'clubtask') return mine || d.to === me.id || me.leads.includes(r.club)
  if (k === 'submission') return mine || me.leads.includes(r.club)
  if (k === 'companytask') return me.founder || me.company
  return false
}

/** برامج أنديتي وتسجيلاتي ومهامي. قيادة النادي ترى سجلات ناديها فقط. */
async function records(env: Env, me: Me) {
  const db = env.DB, day = today(), u = me.id
  const mine = [...new Set([...me.member, ...me.leads])], set = js(mine)
  const [activities, programs, tasks, members, regs] = await Promise.all([
    all(db, `SELECT id,c,title,day,start,place,state FROM activities WHERE c ${IN} ORDER BY day DESC LIMIT 500`, set),
    all(db, `SELECT id,c,title,day FROM programs WHERE day!='' AND c ${IN} ORDER BY day DESC LIMIT 500`, set),
    all(db, `SELECT id,c,title,target,state,body FROM records WHERE kind='task' AND deleted=0 AND c ${IN} AND (target=? OR c ${IN}) ORDER BY updated DESC LIMIT 800`, set, u, js(me.leads)),
    all(db, `SELECT DISTINCT c,user FROM members WHERE state='active' AND c ${IN} LIMIT 2000`, js(me.leads)),
    all(db, `SELECT g.id,g.user,g.state,g.attended,g.activity,a.c FROM registrations g JOIN activities a ON a.id=g.activity WHERE g.user=? OR a.c ${IN} ORDER BY g.created DESC LIMIT 1000`, u, js(me.leads)),
  ])
  const out: Row[] = []
  for (const a of activities) out.push({ kind: 'program', id: a.id, club: a.c, state: a.state === 'cancelled' ? 'cancelled' : a.day < day ? 'completed' : 'published', data: { title: a.title, date: a.day, time: a.start, location: a.place } })
  for (const p of programs) out.push({ kind: 'program', id: p.id, club: p.c, state: p.day < day ? 'completed' : 'published', data: { title: p.title, date: p.day } })
  for (const t of tasks) out.push({ kind: 'task', id: t.id, club: t.c, owner: t.target, state: t.state, data: { title: t.title, date: json(t.body).due ?? '' } })
  for (const m of members) out.push({ kind: 'member', id: m.c + m.user, club: m.c, owner: m.user, state: 'active', data: {} })
  for (const g of regs) out.push({ kind: 'registration', id: g.id, club: g.c, owner: g.user, state: g.attended ? 'present' : g.state, data: { program: g.activity } })
  for (const c of me.member) if (!me.leads.includes(c)) out.push({ kind: 'member', id: c + u, club: c, owner: u, state: 'active', data: {} })
  return out
}

export async function listing(env: Env, u: Who) {
  const db = env.DB
  const { me, clubs } = await viewer(env, u)
  const people = await myPeople(env, me)
  const rows = (await all(db, 'SELECT * FROM plus ORDER BY created DESC,rowid DESC LIMIT 800')).map(r => ({ r, d: json(r.data) })).filter(x => canSee(me, people, x.r, x.d))
  const recs = await records(env, me)
  const ids = js([...new Set([...rows.map(x => x.r.owner), ...rows.map(x => x.d.to).filter(Boolean), ...recs.map(r => r.owner).filter(Boolean)])])
  const [users, likes, liked, mates] = await Promise.all([
    all(db, `SELECT id,name FROM users WHERE id ${IN}`, ids),
    all(db, 'SELECT item,count(*) n FROM plus_likes GROUP BY item'),
    all(db, 'SELECT item FROM plus_likes WHERE user=?', u.id),
    all(db, `SELECT DISTINCT m.c,u.id,u.name FROM members m JOIN users u ON u.id=m.user WHERE m.state='active' AND m.c ${IN} LIMIT 2000`, js(me.leads)),
  ])
  const names = Object.fromEntries(users.map(r => [r.id, r.name]))
  const count = new Map(likes.map(r => [r.item, r.n])), my = new Set(liked.map(r => r.item))
  const items = rows.map(({ r, d }) => ({
    id: r.id, kind: r.kind, club: r.club, owner: r.owner, by: names[r.owner] ?? '', mine: r.owner === u.id, data: d, at: r.created,
    ...(r.kind === 'post' && { likes: count.get(r.id) ?? 0, liked: my.has(r.id) }),
    ...(r.kind === 'clubtask' && { toName: names[d.to] ?? '' }),
  }))
  const members: Record<string, Row[]> = Object.fromEntries(me.leads.map(c => [c, mates.filter(m => m.c === c).map(m => ({ id: m.id, name: m.name }))]))
  return { me, items, records: recs, names, clubs: clubs.map(c => ({ id: c.id, name: c.name })), members, moderated: true }
}

async function clean(env: Env, u: Who, kind: string, d: unknown) {
  need(d && typeof d === 'object' && !Array.isArray(d), 'بيانات غير صالحة', 422)
  const src = d as Row
  const out: Row = Object.fromEntries(FIELDS[kind].map(([k, max, required]) => [k, txt(src[k] ?? '', max, required)]))
  if (out.link) need(/^https?:\/\/\S+$/.test(out.link), 'الرابط يبدأ بـ https://', 422)
  if (out.due) need(/^\d{4}-\d\d-\d\d$/.test(out.due), 'التاريخ غير صحيح', 422)
  if (kind === 'post') need(POST_TYPES.includes(out.type), 'نوع غير معروف', 422)
  if (['skill', 'post'].includes(kind) && src.photos) {
    need(Array.isArray(src.photos) && src.photos.length <= 4, 'أربع صور كحد أقصى', 422)
    const found = await all(env.DB, `SELECT id FROM plus_photos WHERE owner=? AND id ${IN}`, u.id, js(src.photos.map(String)))
    need(found.length === new Set(src.photos).size, 'إحدى الصور غير متاحة', 422)
    out.photos = found.map(f => f.id)
  }
  return out
}

export async function change(env: Env, u: Who, d: Row) {
  const db = env.DB
  await limit(env, 'plus' + u.id, 120)
  const { me, clubs } = await viewer(env, u)
  const op = txt(d.op, 20)
  if (op === 'add') {
    const kind = txt(d.kind, 20)
    need(kind === 'prefs' || kind in FIELDS, 'نوع غير معروف', 422)
    let club = txt(d.club ?? '', 40, false)
    if (club) need(clubs.some(c => c.id === club), 'النادي غير موجود', 404)
    let data: Row
    if (kind === 'prefs') {
      need(d.data && typeof d.data === 'object' && js(d.data).length <= 4000, 'بيانات غير صالحة', 422)
      await run(db, "DELETE FROM plus WHERE kind='prefs' AND owner=? AND club=?", u.id, club)
      data = d.data as Row
    } else data = await clean(env, u, kind, d.data)
    if (kind === 'news') need(me.founder, 'نشر جديد نَسْج للمنشئ فقط')
    if (kind === 'post' && data.type === 'إعلان') need(me.founder || (club ? me.leads.includes(club) : me.leads.length > 0), 'الإعلان لقادة الأندية والمنشئ')
    if (kind === 'comment') {
      const parent = await one(db, "SELECT data FROM plus WHERE id=? AND kind='post'", data.parent)
      need(parent && (me.founder || json(parent.data).mod === 'approved'), 'المنشور غير موجود', 404)
    }
    if (kind === 'clubtask') {
      need(me.leads.includes(club), 'إعطاء المهام لقيادة النادي فقط')
      need(await one(db, "SELECT 1 x FROM members WHERE c=? AND user=? AND state='active'", club, data.to), 'يلزم اختيار عضو من هذا النادي', 422)
      data.done = false
    }
    if (kind === 'submission') {
      need(club && (me.leads.includes(club) || me.member.includes(club)), 'التسليم لأعضاء النادي')
      data.state = 'بانتظار الجودة'
    }
    if (kind === 'skill') data.state = 'بانتظار الاعتماد'
    if (kind === 'mytask') { data.done = false; club = '' }
    if (kind === 'companytask') { need(me.founder || me.company, 'مهام الشركة لموظفيها فقط'); data.done = false }
    if (MODERATED.includes(kind)) data.mod = me.founder ? 'approved' : 'pending'
    const id = uid()
    await run(db, 'INSERT INTO plus VALUES(?,?,?,?,?,?,?)', id, kind, club, u.id, js(data), now(), now())
    if (data.mod === 'pending') await db.prepare(`INSERT OR IGNORE INTO notifications(id,user,key,title,body,link,created)
      SELECT lower(hex(randomblob(12))),f.id,?,'منشور ينتظر موافقتكم',?,'/?view=overview',? FROM users f WHERE f.id ${IN}`)
      .bind('mod:' + id, String(data.title ?? data.body).slice(0, 120), now(), js(await founders(env))).run()
    return { id, pending: data.mod === 'pending' }
  }
  const r = await one(db, 'SELECT * FROM plus WHERE id=?', txt(d.id, 40))
  need(r, 'غير موجود', 404)
  const data = json(r!.data), id = r!.id as string
  need(canSee(me, await myPeople(env, me), r!, data), 'غير موجود', 404)
  const mine = r!.owner === u.id, lead = me.leads.includes(r!.club as string), k = r!.kind as string
  if (op === 'like') {
    need(k === 'post' && data.mod === 'approved', 'لا ينطبق', 422)
    const gone = await run(db, 'DELETE FROM plus_likes WHERE item=? AND user=?', id, u.id)
    if (!gone.meta.changes) await run(db, 'INSERT INTO plus_likes VALUES(?,?)', id, u.id)
    return { ok: true }
  }
  if (op === 'moderate') {
    need(me.founder, 'الموافقة للمنشئ فقط')
    need(MODERATED.includes(k), 'لا ينطبق', 422)
    data.mod = d.approve === true ? 'approved' : 'rejected'
    await run(db, 'UPDATE plus SET data=?,updated=? WHERE id=?', js(data), now(), id)
    return { ok: true }
  }
  if (op === 'remove') {
    const allowed: Record<string, boolean> = { news: me.founder, post: mine || me.founder, comment: mine || me.founder, skill: mine, project: mine, mytask: mine, clubtask: lead, submission: mine || lead, companytask: mine || me.founder, prefs: mine }
    need(allowed[k], 'غير مصرح')
    await db.batch([
      ...(k === 'post' ? [db.prepare("DELETE FROM plus_likes WHERE item=?").bind(id), db.prepare("DELETE FROM plus WHERE kind='comment' AND json_extract(data,'$.parent')=?").bind(id)] : []),
      db.prepare('DELETE FROM plus WHERE id=?').bind(id),
    ])
    return { ok: true }
  }
  need(op === 'update', 'عملية غير معروفة', 422)
  const patch = d.data as Row
  need(patch && typeof patch === 'object', 'بيانات غير صالحة', 422)
  if (k === 'clubtask') { need(lead || data.to === u.id, 'غير مصرح'); data.done = !!patch.done }
  else if (k === 'mytask') { need(mine, 'غير مصرح'); data.done = !!patch.done }
  else if (k === 'companytask') { need(me.founder || me.company, 'غير مصرح'); data.done = !!patch.done }
  else if (k === 'submission') { need(lead, 'الاستلام لقيادة النادي'); data.state = 'استلمته الجودة' }
  else if (k === 'skill') {
    need(!mine && (me.founder || (await myPeople(env, me)).has(r!.owner as string)), 'الاعتماد لقيادة نادي العضو')
    const state = txt(patch.state, 30)
    need(['موثّقة', 'تحتاج تعديل'].includes(state), 'حالة غير معروفة', 422)
    data.state = state
  } else throw new Fail(422, 'لا يمكن تعديل هذا العنصر')
  await run(db, 'UPDATE plus SET data=?,updated=? WHERE id=?', js(data), now(), id)
  return { ok: true }
}

const founders = async (env: Env) => (await all(env.DB, `SELECT id FROM users WHERE id IN (SELECT person FROM founder_invites) OR id ${IN}`,
  js((env.NASJ_FOUNDER_IDS ?? '').split(',').map(s => s.trim()).filter(Boolean)))).map(r => r.id as string)

/* ───── صور الأعمال ───── */
export async function addPhoto(env: Env, u: Who, form: FormData) {
  await limit(env, 'photo' + u.id, 30)
  const file = form.get('file') as unknown as File | null
  need(file && typeof file.arrayBuffer === 'function', 'اختاروا صورة', 422)
  need(file!.size > 0 && file!.size <= PHOTO_MAX, 'الصورة أكبر من المسموح', 413)
  const bytes = new Uint8Array(await file!.arrayBuffer())
  need(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff, 'الملف ليس صورة صالحة', 422)
  const db = env.DB
  need((await one<{ n: number }>(db, 'SELECT count(*) n FROM plus_photos WHERE owner=?', u.id))!.n < PHOTOS_EACH, 'بلغتم حد الصور', 409)
  need((await one<{ n: number }>(db, 'SELECT count(*) n FROM plus_photos'))!.n < PHOTOS_ALL, 'امتلأت مساحة الصور في المنصة', 409)
  const id = uid()
  await bump(env, 'kvWrites')
  await kv(env).put('ph/' + id, bytes)
  await run(db, 'INSERT INTO plus_photos VALUES(?,?,?,?)', id, u.id, bytes.length, now())
  return { id }
}

export async function photo(env: Env, u: Who, id: string) {
  const db = env.DB
  const p = await one(db, 'SELECT id,owner FROM plus_photos WHERE id=?', id)
  need(p, 'الصورة غير موجودة', 404)
  if (p!.owner !== u.id && !u.founder) {
    const { me } = await viewer(env, u), people = await myPeople(env, me)
    const holders = await all(db, "SELECT * FROM plus WHERE kind IN ('skill','post') AND instr(data,?)>0", id)
    need(holders.some(r => canSee(me, people, r, json(r.data))), 'الصورة غير موجودة', 404)
  }
  await bump(env, 'kvReads')
  const body = await kv(env).get('ph/' + id, 'stream')
  need(body, 'الصورة تُجهَّز. أعيدوا المحاولة بعد دقيقة', 503)
  return new Response(body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=600', 'X-Content-Type-Options': 'nosniff' } })
}
