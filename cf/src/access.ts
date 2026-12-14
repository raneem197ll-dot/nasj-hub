// صلاحيات الأندية: هيكل حر لكل نادٍ، وتفويض لا يتجاوز صلاحية المفوِّض أو مدته.
import { track } from './events'
import { Env, Fail, all, need, now, one, run, txt, uid } from './http'
import type { Who } from './session'

export const RIGHTS = ['view', 'add', 'edit', 'delete', 'export', 'approve', 'reject', 'score', 'issue', 'members', 'finance', 'files', 'reports', 'programs', 'roles', 'audit']
export interface Grant { id: string; user: string; scope: string; issuer: string; expires: number; rights: string; name: string }

export class Club {
  private valid: Grant[] = []
  name = ''; open = true; info = '{}'; suspended = false
  private constructor(public id: string, public owner: string, public me: Who,
    public units: Map<string, { id: string; parent: string; kind: string; name: string; info: string }>,
    public members: { user: string; unit: string; position: string; state: string; name: string; email: string }[],
    private founders: Set<string>) {}

  static async load(env: Env, clubId: unknown, me: Who) {
    const id = txt(clubId), found = await Club.loadMany(env, [id], me)
    need(found.has(id), 'النادي غير موجود', 404)
    return found.get(id)!
  }
  // خمسة استعلامات مهما كان عدد الأندية: D1 المجاني يسمح بـ50 استعلامًا للطلب
  // light: للوحة والملخص نحمّل من الأعضاء صاحب الطلب وحاملي التفويضات فقط، فلا تُقرأ عضوية الأندية كلها مع كل فتحة
  static async loadMany(env: Env, ids: string[], me: Who, light = false) {
    if (!ids.length) return new Map<string, Club>()
    const db = env.DB, set = JSON.stringify([...new Set(ids)]), within = 'IN (SELECT value FROM json_each(?))'
    const clubs = await all(db, `SELECT id,owner,name,open,info,coalesce((SELECT suspended FROM club_flags f WHERE f.c=clubs.id),0) suspended FROM clubs WHERE id ${within}`, set)
    const units = await all(db, `SELECT c,id,parent,kind,name,info FROM units WHERE c ${within}`, set)
    const some = light ? ' AND m.user IN (SELECT ? UNION SELECT user FROM grants WHERE c IN (SELECT value FROM json_each(?)) AND revoked=0)' : ''
    const members = await all(db, `SELECT m.c,m.user,m.unit,m.position,m.state,m.until,u.name,u.email FROM members m JOIN users u ON u.id=m.user WHERE m.c ${within}${some}`, set, ...(light ? [me.id, set] : []))
    const grants = await all<Grant & { c: string }>(db, `SELECT g.c,g.id,g.user,g.scope,g.issuer,g.expires,r.rights,r.name FROM grants g JOIN roles r ON r.id=g.role AND g.c=r.c WHERE g.c ${within} AND g.revoked=0`, set)
    const founders = new Set((await all(db, 'SELECT person FROM founder_invites WHERE person IS NOT NULL')).map(r => r.person as string))
    ;(env.NASJ_FOUNDER_IDS ?? '').split(',').filter(Boolean).forEach(f => founders.add(f.trim()))
    return new Map(clubs.map(club => {
      const mine = <T extends { c?: unknown }>(rows: T[]) => rows.filter(r => r.c === club.id)
      const c = new Club(club.id, club.owner, me, new Map(mine(units).map(x => [x.id, x as any])), mine(members) as any, founders)
      c.name = club.name; c.open = !!club.open; c.info = club.info; c.suspended = !!club.suspended
      c.resolve(mine(grants))
      return [c.id, c] as const
    }))
  }
  // التفويض صالح فقط إذا كانت سلسلته حيّة من المالك.
  private resolve(grants: Grant[]) {
    const active = new Set([this.owner, ...this.members.filter(m => m.state === 'active').map(m => m.user)])
    for (let changed = true; changed;) {
      changed = false
      for (const g of grants) {
        if (this.valid.includes(g) || !active.has(g.user) || (g.expires && g.expires <= now()) || !this.exists(g.scope)) continue
        if (['roles', ...JSON.parse(g.rights)].every(r => this.can(r, g.scope, g.issuer, g.expires))) { this.valid.push(g); changed = true }
      }
    }
  }
  private exists(scope: string) { return scope === this.id || this.units.has(scope) }
  path(scope: string): string[] {
    const chain: string[] = []
    for (let s = scope; s !== this.id; s = this.units.get(s)!.parent) {
      need(this.units.has(s) && !chain.includes(s), 'النطاق غير موجود في هذا النادي')
      chain.push(s)
    }
    return [this.id, ...chain.reverse()]
  }
  /** التفويضات الحيّة لهذا المستخدم */
  myGrants(user = this.me.id) { return this.valid.filter(g => g.user === user) }
  liveGrants() { return this.valid }
  /** الوحدات الإدارية (فروع وأقسام ولجان)، دون البرامج والمهام */
  org() { return [...this.units.values()].filter(u => !['program', 'event', 'plan', 'task'].includes(u.kind) && !JSON.parse(u.info || '{}').retired) }
  directory(): Record<string, string> {
    return Object.fromEntries(this.org().map(u => [u.id, this.path(u.id).slice(1).map(k => this.units.get(k)!.name).join(' / ')]))
  }
  activeUsers() { return new Set([this.owner, ...this.members.filter(m => m.state === 'active').map(m => m.user)]) }
  can(right: string, scope: string, user = this.me.id, until: number | null = null): boolean {
    const chain = this.path(scope)
    if (this.suspended && right !== 'view' && !(user === this.me.id && this.me.founder)) return false  // النادي الموقوف للقراءة فقط
    if (user === this.owner || (user === this.me.id && this.me.founder) || (until !== null && this.founders.has(user))) return true
    return this.valid.some(g => g.user === user && chain.includes(g.scope) && JSON.parse(g.rights).includes(right) &&
      (until === null || !g.expires || (until > 0 && until <= g.expires)))
  }
  require(right: string, scope: string) { need(this.can(right, scope)) }
  active(user: string) { return user === this.owner || this.members.some(m => m.user === user && m.state === 'active') }
  within(scope: string) { return this.me.id === this.owner || this.members.some(m => m.user === this.me.id && m.state === 'active' && this.path(scope).includes(m.unit)) }
  belongs() { return this.me.founder || this.me.id === this.owner || this.members.some(m => m.user === this.me.id && m.state === 'active') }
}

export async function read(env: Env, u: Who, clubId: unknown) {
  const c = await Club.load(env, clubId, u)
  need(c.belongs(), 'غير متاح', 404)
  const scopes = [c.id, ...c.units.keys()]
  const manage = (unit: string) => ['members', 'roles', 'add', 'score'].some(r => c.can(r, unit))
  return {
    units: [...c.units.values()],
    access: Object.fromEntries(scopes.map(s => [s, RIGHTS.filter(r => c.can(r, s))])),
    members: c.members.filter(m => m.user === u.id || manage(m.unit)).map(m =>
      m.user === u.id || c.can('members', m.unit) ? m : { user: m.user, unit: m.unit, position: m.position, state: m.state, name: m.name }),
  }
}

export async function action(env: Env, u: Who, d: any) {
  const db = env.DB
  if (d.action === 'club') {
    need(u.founder, 'غير متاح', 404)
    const owner = await one(db, 'SELECT id FROM users WHERE email=?', txt(d.owner, 200).toLowerCase())
    need(owner, 'لا يوجد حساب بهذا البريد', 404)
    const id = uid()
    await run(db, 'INSERT INTO clubs(id,name,owner) VALUES(?,?,?)', id, txt(d.name, 90), owner!.id)
    await track(env, 'club_created', { actor: owner!.id, club: id, dedup: id })
    return { id }
  }
  const c = await Club.load(env, d.club, u)
  need(c.belongs(), 'غير متاح', 404)
  const audit = (what: string, target: string) => run(db, 'INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)', c.id, u.id, what, target, '', now())
  const scope = (v: unknown) => { const s = txt(v); c.path(s); return s }

  if (d.action === 'unit') {
    const parent = scope(d.parent ?? c.id)
    c.require('programs', parent)
    need(c.units.get(parent)?.kind !== 'task', 'لا توجد وحدات تحت مهمة', 422)
    need(d.kind !== 'task', 'المهام تُنشأ من صفحة المهام', 422)
    const id = uid()
    await run(db, 'INSERT INTO units(id,c,parent,kind,name) VALUES(?,?,?,?,?)', id, c.id, parent, txt(d.kind, 40), txt(d.name, 90))
    await audit('إضافة وحدة', id)
    return { id }
  }
  if (d.action === 'role') {
    c.require('roles', c.id)
    const rights = checkRights(d.rights)
    need(rights.every(r => c.can(r, c.id)), 'لا يمكن إنشاء دور يتجاوز صلاحياتك')
    const id = uid()
    await run(db, 'INSERT INTO roles VALUES(?,?,?,?)', id, c.id, txt(d.name, 60), JSON.stringify(rights))
    await audit('إضافة دور', id)
    return { id }
  }
  if (d.action === 'member') {
    const unit = scope(d.unit ?? c.id)
    c.require('members', unit)
    const person = await one(db, 'SELECT id FROM users WHERE email=?', txt(d.email, 200).toLowerCase())
    need(person, 'لا يوجد حساب بهذا البريد', 404)
    await run(db, "INSERT INTO members(c,user,unit,position,since,state) VALUES(?,?,?,?,date('now','+3 hours'),?) ON CONFLICT(c,user,unit) DO UPDATE SET position=excluded.position,state=excluded.state",
      c.id, person!.id, unit, txt(d.position ?? '', 60, false), d.active === false ? 'ended' : 'active')
    await audit(d.active === false ? 'إنهاء عضوية' : 'عضوية', person!.id)
    if (d.active !== false) await track(env, 'club_joined', { actor: person!.id, club: c.id, dedup: c.id + person!.id })
    return { id: person!.id }
  }
  if (d.action === 'grant') {
    const s = scope(d.scope), expires = Number(d.expires ?? 0)
    need(Number.isInteger(expires) && (expires === 0 || expires > now()), 'مدة غير صالحة', 422)
    c.require('roles', s)
    const r = await one(db, 'SELECT id,rights FROM roles WHERE id=? AND c=?', txt(d.role), c.id)
    need(r, 'الدور غير موجود', 404)
    const rights = checkRights(JSON.parse(r!.rights))
    need(['roles', ...rights].every(p => c.can(p, s, u.id, expires)), 'لا يمكن تفويض صلاحية أو مدة تتجاوز تفويضك')
    const target = txt(d.user)
    need(c.members.some(m => m.user === target && m.state === 'active'), 'الشخص ليس عضوًا في النادي', 422)
    const id = uid()
    await run(db, 'INSERT INTO grants(id,c,user,scope,role,issuer,expires) VALUES(?,?,?,?,?,?,?)', id, c.id, target, s, r!.id, u.id, expires)
    await audit('تفويض', id)
    return { id }
  }
  if (d.action === 'revoke') {
    const g = await one(db, 'SELECT g.id,g.scope,r.rights FROM grants g JOIN roles r ON r.id=g.role WHERE g.id=? AND g.c=?', txt(d.id), c.id)
    need(g, 'التفويض غير موجود', 404)
    need(['roles', ...JSON.parse(g!.rights)].every(p => c.can(p, g!.scope)), 'لا يمكن سحب تفويض أعلى من صلاحيتك')
    await run(db, 'UPDATE grants SET revoked=1 WHERE id=?', g!.id)
    await audit('سحب تفويض', g!.id)
    return { ok: true }
  }
  throw new Fail(422, 'إجراء غير معروف')
}
function checkRights(v: unknown): string[] {
  need(Array.isArray(v) && v.length && v.every(r => RIGHTS.includes(r)), 'صلاحيات غير صالحة', 422)
  return [...new Set(v as string[])]
}
