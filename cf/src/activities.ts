// الأنشطة (منقولة من activities.py): التسجيل والقبول وقائمة الانتظار والحضور والإشعارات.
// كل ما يخص السعة يتم في جملة SQL واحدة، لأن D1 بلا معاملات تفاعلية.
import { track } from './events'
import qrcode from 'qrcode-generator'
import { Club } from './access'
import { Env, Fail, all, csvCell, date, digest, int, need, now, one, run, today, txt, uid } from './http'
import type { Who } from './session'

export const TYPES: Record<string, string> = { meetup: 'لقاء', workshop: 'ورشة', course: 'دورة', hackathon: 'هاكاثون', conference: 'مؤتمر', volunteer: 'تطوع', contest: 'مسابقة', other: 'نشاط' }
export const TOPICS = ['التقنية', 'ريادة الأعمال', 'التصميم', 'الإعلام', 'الإدارة والقيادة', 'العلوم والبحث', 'الصحة', 'الثقافة', 'المسؤولية المجتمعية']
const LIVE = "('pending','accepted','waitlist')"
const IDS = 'IN (SELECT value FROM json_each(?))'
type Act = Record<string, any>

const clock = (v: unknown) => { const s = txt(v ?? '', 5, false); need(!s || /^([01]\d|2[0-3]):[0-5]\d$/.test(s), 'الوقت غير صحيح', 422); return s }
const when = (a: Act) => [TYPES[a.type], a.day, a.start, a.place].filter(Boolean).join(' · ')
const link = (a: Act) => '?view=overview&tab=activity&id=' + a.id
const audit = (env: Env, c: string, user: string, what: string, target: string, details = '') =>
  run(env.DB, 'INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)', c, user, what, target, details, now())

// إشعار جماعي بجملة واحدة. المفتاح الفريد لكل مستخدم يمنع التكرار.
const NOTE = 'INSERT OR IGNORE INTO notifications(id,user,key,title,body,link,created) SELECT lower(hex(randomblob(12))),x.user,?,?,?,?,? FROM '
const note = (env: Env, key: string, title: string, a: Act, source: string, ...p: unknown[]) =>
  env.DB.prepare(NOTE + source).bind(key, title, when(a), link(a), now(), ...p)
const MEMBERS = "(SELECT user FROM members WHERE c=? AND state='active' AND (until='' OR until>=?) UNION SELECT owner FROM clubs WHERE id=?) x WHERE x.user<>?"
const MATCHING = `(SELECT i.user FROM interests i WHERE i.reminders=1 AND (EXISTS(SELECT 1 FROM json_each(i.types) WHERE value=?)
  OR EXISTS(SELECT 1 FROM json_each(i.topics) t WHERE t.value IN (SELECT value FROM json_each(?))))) x WHERE x.user<>?`
const members = (a: Act) => [a.c, today(), a.c, a.author] as const
const notMine = ' AND x.user NOT IN (SELECT user FROM registrations WHERE activity=?)'

async function get(env: Env, id: unknown) {
  const a = await one(env.DB, 'SELECT a.*,c.name club,(SELECT count(*) FROM registrations r WHERE r.activity=a.id AND r.state=\'accepted\') taken FROM activities a JOIN clubs c ON c.id=a.c WHERE a.id=?', txt(id, 60))
  need(a, 'النشاط غير موجود', 404)
  return a!
}
const isMember = async (env: Env, c: string, user: string) =>
  !!(await one(env.DB, "SELECT 1 x FROM members WHERE c=? AND user=? AND state='active' AND (until='' OR until>=?) UNION SELECT 1 FROM clubs WHERE id=? AND owner=?", c, user, today(), c, user))
const powers = (club: Club | undefined, a: Act) => {
  if (!club) return { edit: false, review: false }
  return { edit: club.can('programs', a.scope) || club.can('add', a.scope), review: club.can('approve', a.scope) }
}

async function prefs(env: Env, user: string) {
  const r = await one(env.DB, 'SELECT types,topics,reminders FROM interests WHERE user=?', user)
  return r ? { types: JSON.parse(r.types) as string[], topics: JSON.parse(r.topics) as string[], reminders: !!r.reminders, chosen: true }
    : { types: [] as string[], topics: [] as string[], reminders: true, chosen: false }
}
function view(a: Act, p: Awaited<ReturnType<typeof prefs>>, pw: { edit: boolean; review: boolean }, mine: Act | null) {
  const { author, c_owner, pending, ...rest } = a
  const topics: string[] = JSON.parse(a.topics)
  return {
    ...rest, topics, typeName: TYPES[a.type], left: a.capacity ? Math.max(a.capacity - a.taken, 0) : null, mine,
    match: p.types.includes(a.type) || topics.some(t => p.topics.includes(t)),
    canEdit: pw.edit, canReview: pw.review, closed: a.state !== 'open' || a.deadline < today(),
    ...(pw.review && pending !== undefined && { pending }),
  }
}

export async function listing(env: Env, u: Who, compact = false) {
  const db = env.DB, since = today(-92)
  const p = await prefs(env, u.id)
  // The dashboard needs dates and status, not attachments, answers or seat counts.
  const fields = compact
    ? 'a.id,a.c,a.scope,a.title,a.day,a.start,a.type,a.topics,a.state,a.deadline,a.audience'
    : 'a.*'
  const items = await all(db, `SELECT ${fields},c.name club,
      ${compact ? 'NULL' : "(SELECT count(*) FROM registrations r WHERE r.activity=a.id AND r.state='accepted')"} taken,
      (SELECT count(*) FROM registrations r WHERE r.activity=a.id AND r.state='pending') pending,
      r.id mineId,r.state mineState,${compact ? 'NULL mineAttended,NULL mineAnswer' : 'r.attended mineAttended,r.answer mineAnswer'}
    FROM activities a JOIN clubs c ON c.id=a.c LEFT JOIN registrations r ON r.activity=a.id AND r.user=?
    WHERE a.day>=? ORDER BY a.day,a.start LIMIT 200`, u.id, since)
  const joined = new Set((await all(db, "SELECT c FROM members WHERE user=? AND state='active' AND (until='' OR until>=?) UNION SELECT id FROM clubs WHERE owner=?", u.id, today(), u.id)).map(r => r.c as string))
  // الأندية التي قد يملك فيها المستخدم صلاحية: ما يملكه أو فُوّض فيه (والمنشئ كلها)
  const managed = await all(db, u.founder ? 'SELECT id c FROM clubs' : 'SELECT id c FROM clubs WHERE owner=? UNION SELECT c FROM grants WHERE user=? AND revoked=0', ...(u.founder ? [] : [u.id, u.id]))
  const clubs = await Club.loadMany(env, managed.map(r => r.c as string), u)
  const out = []
  for (const row of items) {
    const { mineId, mineState, mineAttended, mineAnswer, ...a } = row
    const mine = mineId ? { id: mineId, state: mineState, attended: mineAttended, answer: mineAnswer } : null
    const pw = powers(clubs.get(a.c), a)
    if (!(a.audience === 'public' || joined.has(a.c) || mine || pw.edit || pw.review)) continue
    if (a.state !== 'open' && !(mine || pw.edit)) continue
    const item = view(a, p, pw, mine)
    if (compact) {
      const { typeName, closed, match, canEdit } = item
      out.push({ id:a.id, c:a.c, title:a.title, day:a.day, start:a.start, state:a.state,
        typeName, closed, match, canEdit, mine:mine ? {state:mine.state} : null,
        ...(pw.review && {pending:a.pending}) })
    } else out.push(item)
  }
  const events = compact || !clubs.size ? [] : await all(db, `SELECT e.id,e.title,e.day,p.title program,p.c FROM program_events e JOIN programs p ON p.id=e.p WHERE p.c ${IDS} AND e.day>=? ORDER BY e.day`, JSON.stringify([...clubs.keys()]), today())
  const publish = compact ? [] : [...clubs.values()].map(c => ({
    c: c.id, club: c.name,
    scopes: [{ id: c.id, name: 'على مستوى النادي' }, ...[...c.units.values()].filter(x => x.kind !== 'task').map(x => ({ id: x.id, name: x.name }))]
      .filter(s => c.can('programs', s.id) || c.can('add', s.id)),
    programs: events.filter(e => e.c === c.id),
  })).filter(c => c.scopes.length)
  const attended = await all(db, 'SELECT r.id,a.title,a.day,a.type,c.name club,a.c,r.attended FROM registrations r JOIN activities a ON a.id=r.activity JOIN clubs c ON c.id=a.c WHERE r.user=? AND r.attended>0 ORDER BY a.day DESC', u.id)
  const unread = await one(db, 'SELECT count(*) n FROM notifications WHERE user=? AND read=0', u.id)
  if (compact) return {items:out, interests:{chosen:p.chosen}, attended, unread:unread!.n}
  return { items: out, interests: p, types: TYPES, topics: TOPICS, publish, attended, today: today(), unread: unread!.n }
}

async function clubPowers(env: Env, u: Who, a: Act) { return powers(await Club.load(env, a.c, u), a) }

export async function detail(env: Env, u: Who, id: string) {
  const a = await get(env, id), pw = await clubPowers(env, u, a)
  const mine = await one(env.DB, 'SELECT id,state,attended,answer FROM registrations WHERE activity=? AND user=?', a.id, u.id)
  need(a.audience === 'public' || mine || pw.edit || pw.review || await isMember(env, a.c, u.id), 'هذا النشاط لأعضاء النادي')
  const out: Act = view(a, await prefs(env, u.id), pw, mine)
  if (pw.review) {
    out.registrants = await all(env.DB, "SELECT r.id,r.state,r.answer,r.attended,u.name,u.email FROM registrations r JOIN users u ON u.id=r.user WHERE r.activity=? AND r.state<>'cancelled' ORDER BY r.created", a.id)
    out.pending = out.registrants.filter((r: Act) => r.state === 'pending').length
  }
  return out
}

const confirmNote = (env: Env, a: Act, stamp: number, source: string, ...p: unknown[]) =>
  env.DB.prepare(`INSERT OR IGNORE INTO notifications(id,user,key,title,body,link,created) SELECT lower(hex(randomblob(12))),user,'in:'||id||':${stamp}',?,?,?,? FROM registrations WHERE ${source}`)
    .bind('تأكّد حضورك: ' + a.title, when(a) + '.' + (a.qr ? ' أظهر رمز QR عند الدخول.' : ''), link(a), now(), ...p)

/** يملأ المقاعد الشاغرة من قائمة الانتظار بالأقدمية، بجملة واحدة. */
async function promote(env: Env, a: Act) {
  if (a.approval !== 'auto') return
  const stamp = Date.now()
  await run(env.DB, `UPDATE registrations SET state='accepted',decided=?1 WHERE id IN (
      SELECT r.id FROM registrations r JOIN activities x ON x.id=r.activity
      WHERE r.activity=?2 AND r.state='waitlist' AND x.state='open' ORDER BY r.created,r.rowid
      LIMIT (SELECT CASE WHEN capacity=0 THEN -1 ELSE max(0,capacity-(SELECT count(*) FROM registrations WHERE activity=?2 AND state='accepted')) END FROM activities WHERE id=?2))`, stamp, a.id)
  await confirmNote(env, a, stamp, 'activity=? AND decided=? AND state=\'accepted\'', a.id, stamp).run()
}

async function register(env: Env, u: Who, a: Act, answer: unknown) {
  need(a.audience === 'public' || await isMember(env, a.c, u.id), 'التسجيل لأعضاء النادي')
  need(a.state === 'open' && a.deadline >= today(), 'انتهى التسجيل', 409)
  const text = txt(answer ?? '', 500, !!a.question)
  const old = await one(env.DB, 'SELECT state FROM registrations WHERE activity=? AND user=?', a.id, u.id)
  need(old?.state !== 'rejected', 'سبق الاعتذار عن طلبك', 409)
  need(!old || old.state === 'cancelled', 'أنت مسجل بالفعل', 409)
  // الحالة تُحسب داخل جملة الإدراج نفسها، فلا يتجاوز العدد السعة مع التزامن
  const row = await one(env.DB, `INSERT INTO registrations(id,activity,user,state,answer,code,created)
    SELECT ?1,a.id,?2,CASE WHEN a.approval='manual' THEN 'pending'
      WHEN a.capacity>0 AND (SELECT count(*) FROM registrations WHERE activity=a.id AND state='accepted')>=a.capacity THEN 'waitlist'
      ELSE 'accepted' END,?3,?4,?5 FROM activities a WHERE a.id=?6 AND a.state='open' AND a.deadline>=?7
    ON CONFLICT(activity,user) DO UPDATE SET state=excluded.state,answer=excluded.answer,code=excluded.code,created=excluded.created
      WHERE registrations.state='cancelled'
    RETURNING id,state`, uid(), u.id, text, uid(18), now(), a.id, today())
  need(row, 'تغيّرت حالة النشاط، حدّثوا الصفحة', 409)
  if (row!.state === 'accepted') await confirmNote(env, a, Date.now(), 'id=?', row!.id).run()
  return { id: row!.id, state: row!.state }
}

async function save(env: Env, u: Who, d: any) {
  const old = d.action === 'update' ? await get(env, d.id) : null
  const c: string = old ? old.c : txt(d.club)
  const club = await Club.load(env, c, u)
  const scope: string = old ? old.scope : txt(d.scope || c)
  club.path(scope)
  need(club.can('programs', scope) || club.can('add', scope), 'لا تملك صلاحية نشر نشاط هنا')
  need(typeof d.type === 'string' && d.type in TYPES, 'اختر نوع النشاط', 422)
  const topics = d.topics ?? []
  need(Array.isArray(topics) && topics.every((t: unknown) => TOPICS.includes(t as string)), 'اهتمام غير معروف', 422)
  const day = date(d.day); need(old || day >= today(), 'تاريخ النشاط في الماضي', 422)
  const deadline = date(d.deadline || day); need(deadline <= day, 'آخر موعد للتسجيل بعد النشاط', 422)
  const start = clock(d.start), finish = clock(d.finish); need(!(start && finish) || finish > start, 'وقت النهاية قبل البداية', 422)
  const cap = int(d.capacity, 0, 100000, 'العدد غير صحيح')
  const approval = d.approval ?? 'auto', audience = d.audience ?? 'public'
  need(['auto', 'manual'].includes(approval) && ['public', 'members'].includes(audience), 'اختيار غير صالح', 422)
  const program = txt(d.program ?? '', 60, false)
  need(!program || await one(env.DB, 'SELECT e.id FROM program_events e JOIN programs p ON p.id=e.p WHERE e.id=? AND p.c=?', program, c), 'الفعالية ليست من برامج النادي', 422)
  const values = [d.type, JSON.stringify(topics), txt(d.title, 100), txt(d.details ?? '', 3000, false), day, start, finish, txt(d.place ?? '', 150, false),
    cap, approval, audience, d.qr ? 1 : 0, txt(d.question ?? '', 200, false), deadline, txt(d.speakers ?? old?.speakers ?? '', 300, false)]
  let a: Act
  if (old) {
    need(old.state === 'open', 'النشاط ملغي', 409)
    const r = await run(env.DB, `UPDATE activities SET type=?,topics=?,title=?,details=?,day=?,start=?,finish=?,place=?,capacity=?,approval=?,audience=?,qr=?,question=?,deadline=?,speakers=?
      WHERE id=? AND state='open' AND (?=0 OR ?>=(SELECT count(*) FROM registrations WHERE activity=? AND state='accepted'))`, ...values, old.id, cap, cap, old.id)
    need(r.meta.changes, 'العدد أقل من المقبولين', 409)
    a = await get(env, old.id)
    if ([old.day, old.start, old.place].join() !== [a.day, a.start, a.place].join())
      await note(env, 'moved:' + a.id + ':' + (await digest(when(a))).slice(0, 8), 'تغيّر الموعد: ' + a.title, a, `(SELECT user FROM registrations WHERE activity=? AND state IN ${LIVE}) x`, a.id).run()
    await promote(env, a)
  } else {
    const id = uid()
    await run(env.DB, 'INSERT INTO activities(id,c,scope,author,type,topics,title,details,day,start,finish,place,capacity,approval,audience,qr,question,deadline,speakers,state,program,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id, c, scope, u.id, ...values, 'open', program, now())
    a = await get(env, id)
    const send = [note(env, 'new:' + id, 'نشاط جديد في ناديك: ' + a.title, a, MEMBERS, ...members(a))]
    if (a.audience === 'public') send.unshift(note(env, 'new:' + id, 'يطابق اهتمامك: ' + a.title, a, MATCHING, a.type, a.topics, a.author))
    await env.DB.batch(send)
  }
  await audit(env, c, u.id, 'activity.' + d.action, a.id)
  if (d.action === 'create') await track(env, 'event_created', { actor: u.id, club: c, entity: a.id, dedup: a.id })
  return { id: a.id }
}

async function attend(env: Env, u: Who, r: Act) {
  const a = await get(env, r.activity)
  need((await clubPowers(env, u, a)).review, 'تسجيل الحضور للمنظمين فقط')
  need(r.state === 'accepted', 'هذا الحساب غير مقبول في النشاط', 409)
  need(a.state === 'open' && a.day <= today(), 'الحضور يُسجّل يوم النشاط', 409)
  const person = await one(env.DB, 'SELECT name FROM users WHERE id=?', r.user)
  const done = await run(env.DB, 'UPDATE registrations SET attended=? WHERE id=? AND attended=0', now(), r.id)
  if (done.meta.changes) {
    await audit(env, a.c, u.id, 'activity.attend', a.id)
    await track(env, 'attendance_verified', { actor: r.user, club: a.c, entity: a.id, dedup: r.id })
  }
  return { name: person!.name, title: a.title, repeated: !done.meta.changes }
}

export async function action(env: Env, u: Who, d: any) {
  const db = env.DB, what = d.action
  if (what === 'interests') {
    const types = d.types ?? [], topics = d.topics ?? []
    need(Array.isArray(types) && Array.isArray(topics) && types.every((t: any) => t in TYPES) && topics.every((t: any) => TOPICS.includes(t)), 'اختيار غير معروف', 422)
    await run(db, 'INSERT OR REPLACE INTO interests VALUES(?,?,?,?,?)', u.id, JSON.stringify(types), JSON.stringify(topics), d.reminders === false ? 0 : 1, now())
    return { ok: true }
  }
  if (what === 'create' || what === 'update') return save(env, u, d)
  if (what === 'checkin' && d.code) {
    const r = await one(db, 'SELECT * FROM registrations WHERE code=?', txt(d.code, 60))
    need(r, 'الرمز غير صالح', 404)
    return attend(env, u, r!)
  }
  const a = await get(env, d.id)
  if (what === 'register') {
    const out = await register(env, u, a, d.answer)
    await track(env, 'event_registered', { actor: u.id, club: a.c, entity: a.id, dedup: u.id + a.id })
    return out
  }
  if (what === 'withdraw') {
    const r = await one(db, `UPDATE registrations SET state='cancelled',decided=? WHERE activity=? AND user=? AND state IN ${LIVE} AND attended=0 RETURNING id`, now(), a.id, u.id)
    need(r, 'لا يوجد تسجيل لإلغائه', 409)
    await promote(env, a)
    return { state: 'cancelled' }
  }
  const pw = await clubPowers(env, u, a)
  if (what === 'cancel') {
    need(pw.edit)
    const r = await run(db, "UPDATE activities SET state='cancelled' WHERE id=? AND state='open'", a.id)
    need(r.meta.changes, 'النشاط ملغي', 409)
    await note(env, 'off:' + a.id, 'أُلغي النشاط: ' + a.title, a, `(SELECT user FROM registrations WHERE activity=? AND state IN ${LIVE}) x`, a.id).run()
    await audit(env, a.c, u.id, 'activity.cancel', a.id)
    return { ok: true }
  }
  need(pw.review, 'مراجعة المسجلين تحتاج صلاحية الاعتماد')
  if (what === 'accept' || what === 'reject') {
    const ids = d.registrations
    need(Array.isArray(ids) && ids.length && ids.length <= 500 && ids.every((v: unknown) => typeof v === 'string'), 'اختر مسجلين', 422)
    const set = JSON.stringify([...new Set(ids)]), count = new Set(ids).size
    const found = await all(db, `SELECT user FROM registrations WHERE activity=? AND id ${IDS} AND state IN ${LIVE} AND attended=0`, a.id, set)
    need(found.length === count, 'تغيّرت القائمة، حدّث الصفحة', 409)
    need(found.every(r => r.user !== u.id), 'لا يمكنك مراجعة طلبك')
    const state = what === 'accept' ? 'accepted' : 'rejected', stamp = Date.now()
    let sql = `UPDATE registrations SET state=?1,decided=?2 WHERE activity=?3 AND id IN (SELECT value FROM json_each(?4)) AND state<>?1 AND state IN ${LIVE} AND attended=0`
    // المجموع (المقبولون + المختارون) لا يتغير أثناء التحديث، فالشرط ثابت لكل الصفوف
    if (state === 'accepted') sql += ` AND (SELECT state='open' AND (capacity=0 OR capacity>=(SELECT count(*) FROM registrations WHERE activity=?3 AND (state='accepted' OR id IN (SELECT value FROM json_each(?4))))) FROM activities WHERE id=?3)`
    const res = await run(db, sql, state, stamp, a.id, set)
    if (state === 'accepted' && !res.meta.changes) {
      const left = await one(db, `SELECT count(*) n FROM registrations WHERE activity=? AND id ${IDS} AND state<>'accepted'`, a.id, set)
      need(!left!.n, 'اكتمل العدد. ارفع السعة أولًا', 409)
    }
    if (state === 'accepted') await confirmNote(env, a, stamp, 'activity=? AND decided=? AND state=\'accepted\'', a.id, stamp).run()
    else await db.prepare("INSERT OR IGNORE INTO notifications(id,user,key,title,body,link,created) SELECT lower(hex(randomblob(12))),user,'no:'||id,?,?,?,? FROM registrations WHERE activity=? AND decided=? AND state='rejected'")
      .bind('اعتذار عن: ' + a.title, 'لم يُقبل تسجيلك هذه المرة.', link(a), now(), a.id, stamp).run()
    await audit(env, a.c, u.id, 'activity.' + what, a.id, String(res.meta.changes))
    return { done: res.meta.changes }
  }
  if (what === 'checkin') {
    const r = await one(db, 'SELECT * FROM registrations WHERE id=? AND activity=?', txt(d.registration), a.id)
    need(r, 'التسجيل غير موجود', 404)
    return attend(env, u, r!)
  }
  throw new Fail(422, 'إجراء غير متاح')
}

export async function ticket(env: Env, u: Who, id: string) {
  const r = await one(env.DB, "SELECT code FROM registrations WHERE id=? AND user=? AND state='accepted'", id, u.id)
  need(r, 'لا توجد تذكرة', 404)
  const q = qrcode(0, 'M')
  q.addData(env.NASJ_URL + '/?view=overview&tab=checkin&code=' + r!.code)
  q.make()
  return q.createSvgTag({ cellSize: 6, margin: 12, scalable: true })
}
export async function namesCsv(env: Env, u: Who, id: string) {
  const a = await get(env, id)
  need((await clubPowers(env, u, a)).review)
  const list = await all(env.DB, "SELECT u.name,u.email,r.answer,r.attended FROM registrations r JOIN users u ON u.id=r.user WHERE r.activity=? AND r.state='accepted' ORDER BY u.name", a.id)
  await audit(env, a.c, u.id, 'activity.export', a.id)
  return '﻿' + [['الاسم', 'البريد', 'الإجابة', 'حضر'], ...list.map(r => [r.name, r.email, r.answer, r.attended ? 'نعم' : ''])]
    .map(row => row.map(csvCell).join(',')).join('\r\n')
}
export async function notifications(env: Env, u: Who) {
  return { items: await all(env.DB, 'SELECT id,title,body,link,created,read FROM notifications WHERE user=? ORDER BY created DESC,rowid DESC LIMIT 60', u.id) }
}
export async function seen(env: Env, u: Who, d: any) {
  if (d.id) await run(env.DB, 'UPDATE notifications SET read=1 WHERE user=? AND id=?', u.id, txt(d.id))
  else await run(env.DB, 'UPDATE notifications SET read=1 WHERE user=?', u.id)
  return { ok: true }
}

/** تذكير اليوم السابق من Cron Trigger (مجاني): ثلاث جمل لكل الأنشطة القريبة، والمفتاح الفريد يمنع التكرار. */
export async function remind(env: Env) {
  const kind = 'CASE a.type ' + Object.entries(TYPES).map(([k, v]) => `WHEN '${k}' THEN '${v}'`).join(' ') + ' END'
  const body = `${kind}||' · '||a.day||CASE WHEN a.start<>'' THEN ' · '||a.start ELSE '' END||CASE WHEN a.place<>'' THEN ' · '||a.place ELSE '' END`
  const send = (title: string, from: string, where: string) => env.DB.prepare(`INSERT OR IGNORE INTO notifications(id,user,key,title,body,link,created)
    SELECT lower(hex(randomblob(12))),x.user,'soon:'||a.id,'${title}: '||a.title,${body},'?view=overview&tab=activity&id='||a.id,?1 FROM activities a JOIN ${from}
    WHERE a.state='open' AND a.day BETWEEN ?2 AND ?3 AND ${where}`).bind(now(), today(), today(1))
  const unregistered = 'x.user<>a.author AND NOT EXISTS(SELECT 1 FROM registrations r WHERE r.activity=a.id AND r.user=x.user)'
  await env.DB.batch([
    send('موعدك قريب', "registrations x ON x.activity=a.id", "x.state='accepted'"),
    send('نشاط ناديك قريب', "(SELECT c,user FROM members WHERE state='active' AND (until='' OR until>=date('now','+3 hours')) UNION SELECT id,owner FROM clubs) x ON x.c=a.c", unregistered),
    send('قريبًا وضمن اهتمامك', 'interests x ON x.reminders=1', `a.audience='public' AND a.deadline>=?2 AND ${unregistered}
      AND (EXISTS(SELECT 1 FROM json_each(x.types) WHERE value=a.type) OR EXISTS(SELECT 1 FROM json_each(x.topics) t WHERE t.value IN (SELECT value FROM json_each(a.topics))))`),
  ])
}
