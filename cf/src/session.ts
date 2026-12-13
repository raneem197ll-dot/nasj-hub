import { Env, digest, need, now, one, run, uid } from './http'
export interface Who { id: string; name: string; email: string; founder: boolean; token: string }
const HOURS8 = 28800

const cookie = (req: Request) => /(?:^|;\s*)hub=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1] ?? ''
export const setCookie = (env: Env, value: string, age = HOURS8) =>
  `hub=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${env.NASJ_URL.startsWith('https:') ? '; Secure' : ''}`

export async function isFounder(env: Env, user: string) {
  if ((env.NASJ_FOUNDER_IDS ?? '').split(',').map(s => s.trim()).includes(user)) return true
  return !!(await one(env.DB, 'SELECT person FROM founder_invites WHERE person=?', user))
}
export async function maybe(env: Env, req: Request): Promise<Who | null> {
  const raw = cookie(req)
  if (!raw) return null
  const token = await digest(raw)
  const u = await one<{ id: string; name: string; email: string }>(env.DB,
    `SELECT u.id,u.name,u.email FROM users u JOIN sessions s ON s.user=u.id
     WHERE s.id=? AND s.expires>? AND NOT EXISTS(SELECT 1 FROM account_hold h WHERE h.person=u.id)`, token, now())
  return u ? { ...u, founder: await isFounder(env, u.id), token } : null
}
export async function who(env: Env, req: Request): Promise<Who> {
  const u = await maybe(env, req)
  need(u, 'سجلوا الدخول أولاً', 401)
  need((req.headers.get('x-account') ?? u.id) === u.id, 'تغيّر الحساب. أعيدوا فتح اللوحة', 409)
  return u
}
export async function start(env: Env, req: Request, user: string) {
  need(!(await one(env.DB, 'SELECT person FROM account_hold WHERE person=?', user)), 'الحساب موقوف. راجعوا إدارة نسج')
  const raw = uid(32)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE id=? OR expires<=?').bind(await digest(cookie(req)), now()),
    env.DB.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await digest(raw), user, now() + HOURS8),
  ])
  return setCookie(env, raw)
}
export async function limit(env: Env, key: string, most: number) {
  const k = await digest(key)
  await run(env.DB, 'DELETE FROM attempts WHERE ts<?', now() - 600)
  const r = await one<{ n: number }>(env.DB, 'SELECT count(*) n FROM attempts WHERE ip=?', k)
  need(r!.n < most, 'محاولات كثيرة. انتظروا عشر دقائق', 429)
  await run(env.DB, 'INSERT INTO attempts VALUES(?,?)', k, now())
}
