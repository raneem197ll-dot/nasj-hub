export interface Env { DB: D1Database; NASJ_URL: string; GOOGLE_CLIENT_ID?: string; MICROSOFT_CLIENT_ID?: string; NASJ_FOUNDER_IDS?: string; COUNT_QUERIES?: string; FILES?: KVNamespace; ASSETS?: Fetcher; MFA_KEY?: string; RESEND_API_KEY?: string; NASJ_EMAIL_FROM?: string }
export class Fail extends Error { constructor(public status: number, message: string) { super(message) } }
export function need(ok: unknown, message = 'خارج نطاق صلاحياتك', status = 403): asserts ok { if (!ok) throw new Fail(status, message) }
export function txt(v: unknown, max = 180, required = true): string {
  need(typeof v === 'string' && v.trim().length <= max && (!required || v.trim()), 'راجعوا الحقول المطلوبة وأطوالها', 422)
  return (v as string).trim()
}
export const list = (v: unknown, max: number): string[] => Array.isArray(v) ? v.slice(0, max).map(x => txt(x, 60)) : []
export const now = () => Math.floor(Date.now() / 1000)
const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
export const uid = (bytes = 12) => hex(crypto.getRandomValues(new Uint8Array(bytes)))
export const digest = async (s: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
export const one = <T = Record<string, any>>(db: D1Database, q: string, ...p: unknown[]) => db.prepare(q).bind(...p).first<T>()
export const all = async <T = Record<string, any>>(db: D1Database, q: string, ...p: unknown[]) => (await db.prepare(q).bind(...p).all<T>()).results
export const run = (db: D1Database, q: string, ...p: unknown[]) => db.prepare(q).bind(...p).run()
export const today = (days = 0) => new Date(Date.now() + 3 * 3600_000 + days * 86400_000).toISOString().slice(0, 10)
export function date(v: unknown, required = true): string {
  const s = txt(v ?? '', 10, required)
  need(!s || (/^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s)), 'التاريخ غير صحيح', 422)
  return s
}
export function int(v: unknown, lo: number, hi: number, message = 'رقم خارج النطاق'): number {
  const n = Number(v === undefined || v === null || v === '' ? 0 : v)
  need(Number.isInteger(n) && n >= lo && n <= hi, message, 422)
  return n
}
export const csvCell = (v: unknown) => {
  let s = String(v ?? '')
  if (/^\s*[=+\-@\t\r\n＝＋－＠]/.test(s)) s = "'" + s
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
