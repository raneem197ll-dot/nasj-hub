// الملفات: أنواع مسموحة تُتحقق من محتواها لا من اسمها، حدود لكل نادٍ ومستخدم، منع التكرار، وحذف قابل للاسترجاع.
import { bump } from './system'
import { Club } from './access'
import { Env, Fail, all, need, now, one, run, txt, uid } from './http'
import type { Who } from './session'

const MB = 1024 * 1024
// KV المجاني: 1GB كلها و1000 كتابة يوميًا، لذلك الحدود صغيرة وقابلة للضبط
export const LIMITS = { file: 5 * MB, club: 50 * MB, user: 25 * MB, platform: 900 * MB }
export const PURPOSES: Record<string, { right: string | null; types: string[] }> = {
  template: { right: 'issue', types: ['pdf', 'png', 'jpg'] },
  photo: { right: 'reports', types: ['png', 'jpg', 'webp'] },
  report: { right: 'reports', types: ['pdf', 'docx', 'xlsx'] },
  attachment: { right: null, types: ['pdf', 'png', 'jpg', 'webp', 'docx', 'xlsx', 'csv'] },
}
const MIME: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8' }

/** النوع من البايتات الأولى. ملفات Office تُقبل فقط إن حوت المجلد المتوقع ولا تحوي ماكرو. */
export function sniff(b: Uint8Array, name: string): string | null {
  const head = (...v: number[]) => v.every((x, i) => b[i] === x)
  if (head(0x25, 0x50, 0x44, 0x46, 0x2d)) return 'pdf'
  if (head(0x89, 0x50, 0x4e, 0x47)) return 'png'
  if (head(0xff, 0xd8, 0xff)) return 'jpg'
  if (head(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'webp'
  if (head(0x50, 0x4b, 0x03, 0x04)) {
    // أسماء الملفات الداخلية في فهرس آخر الملف، فيكفي فحص ذيله (أخف على المعالج)
    const text = new TextDecoder('latin1').decode(b.subarray(Math.max(0, b.length - 262144)))
    if (text.includes('vbaProject.bin')) return null
    return text.includes('word/document.xml') ? 'docx' : text.includes('xl/workbook.xml') ? 'xlsx' : null
  }
  if (/\.csv$/i.test(name)) {
    try { const t = new TextDecoder('utf-8', { fatal: true }).decode(b); return t.includes('\0') || /^\s*</.test(t) ? null : 'csv' } catch { return null }
  }
  return null
}
export const kv = (env: Env) => { need(env.FILES, 'تخزين الملفات غير مفعّل بعد', 503); return env.FILES! }

export async function upload(env: Env, u: Who, form: FormData) {
  const c = await Club.load(env, form.get('club'), u)
  need(c.belongs(), 'غير متاح', 404)
  const purpose = txt(form.get('purpose'), 20), rule = PURPOSES[purpose]
  need(rule, 'غرض غير معروف', 422)
  const scope = txt(form.get('scope') ?? c.id); c.path(scope)
  if (rule.right) c.require(rule.right, scope)
  else need(c.within(scope) || c.can('files', scope))
  const file = form.get('file') as unknown as File | null
  need(file && typeof file !== 'string', 'اختاروا ملفًا', 422)
  need(file!.size > 0 && file!.size <= LIMITS.file, 'الحد ٥ ميجابايت للملف', 413)
  const bytes = new Uint8Array(await file!.arrayBuffer()), type = sniff(bytes, file!.name)
  need(type && rule.types.includes(type), 'نوع الملف غير مدعوم لهذا الغرض', 422)
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), x => x.toString(16).padStart(2, '0')).join('')
  const same = await one(env.DB, 'SELECT id FROM stored_files WHERE c=? AND author=? AND hash=? AND purpose=? AND deleted=0', c.id, u.id, hash, purpose)
  if (same) return { id: same.id, duplicate: true }
  const store = kv(env), id = uid(), name = txt(file!.name.replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(-120))
  // الحجز في D1 أولًا بشرط الحدود في جملة واحدة، فلا يتجاوزها رفعان متزامنان
  const r = await run(env.DB, `INSERT OR IGNORE INTO stored_files(id,c,scope,author,purpose,name,mime,size,hash,created)
    SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10 WHERE
      (SELECT coalesce(sum(size),0) FROM stored_files WHERE c=?2 AND deleted=0)+?8<=?11 AND
      (SELECT coalesce(sum(size),0) FROM stored_files WHERE author=?4 AND deleted=0)+?8<=?12 AND
      (SELECT coalesce(sum(size),0) FROM stored_files WHERE deleted=0)+?8<=?13`,
    id, c.id, scope, u.id, purpose, name, MIME[type!], bytes.length, hash, now(), LIMITS.club, LIMITS.user, LIMITS.platform)
  need(r.meta.changes, 'بلغتم حد التخزين. احذفوا ملفات قديمة', 413)
  try {
    // نكتب دائمًا: قراءة مفتاح غير موجود تُخزَّن مؤقتًا في KV فتؤخر ظهوره
    await store.put('f/' + hash, bytes)
    await bump(env, 'kvWrites')
  } catch (e) {
    await run(env.DB, 'DELETE FROM stored_files WHERE id=?', id)
    console.error(e)
    throw new Fail(503, 'تعذر حفظ الملف الآن (قد تكون حصة اليوم انتهت). ملفكم لم يُفقد، أعيدوا المحاولة لاحقًا')
  }
  await run(env.DB, 'INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)', c.id, u.id, 'file.upload', id, purpose, now())
  return { id, duplicate: false }
}

async function find(env: Env, u: Who, id: string, deleted = 0) {
  const f = await one(env.DB, 'SELECT * FROM stored_files WHERE id=? AND (deleted>0)=?', id, deleted)
  need(f, 'الملف غير موجود', 404)
  const c = await Club.load(env, f!.c, u)
  const rule = PURPOSES[f!.purpose]
  need(c.belongs() && (f!.author === u.id || c.can('files', f!.scope) || (rule.right && c.can(rule.right, f!.scope))), 'الملف غير موجود', 404)
  return { f: f!, c }
}
export async function download(env: Env, u: Who, id: string) {
  const { f } = await find(env, u, id)
  await bump(env, 'kvReads')
  const body = await kv(env).get('f/' + f.hash, 'stream')
  need(body, 'الملف يُجهَّز. أعيدوا المحاولة بعد دقيقة', 503)
  return new Response(body, { headers: { 'Content-Type': f.mime, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" } })
}
/** مرفق المهمة: لا يُربط بسجل إلا ملف رفعه صاحب الطلب نفسه في النادي نفسه. */
export async function own(env: Env, u: Who, club: string, id: unknown) {
  const f = await one(env.DB, "SELECT id FROM stored_files WHERE id=? AND c=? AND author=? AND purpose='attachment' AND deleted=0", txt(id), club, u.id)
  need(f, 'المرفق غير متاح، أعيدوا رفعه', 422)
  return f!.id as string
}
/** من يحق له قراءة المهمة يحق له تنزيل مرفقها. */
export async function attachment(env: Env, fileId: string) {
  const f = await one(env.DB, 'SELECT * FROM stored_files WHERE id=? AND deleted=0', fileId)
  need(f, 'الملف غير موجود', 404)
  await bump(env, 'kvReads')
  const body = await kv(env).get('f/' + f!.hash, 'stream')
  need(body, 'الملف يُجهَّز. أعيدوا المحاولة بعد دقيقة', 503)
  return new Response(body, { headers: { 'Content-Type': f!.mime, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f!.name)}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" } })
}
export async function list(env: Env, u: Who, clubId: unknown) {
  const c = await Club.load(env, clubId, u)
  need(c.belongs(), 'غير متاح', 404)
  const rows = await all(env.DB, 'SELECT id,scope,author,purpose,name,mime,size,created,deleted FROM stored_files WHERE c=? ORDER BY created DESC LIMIT 200', c.id)
  const see = rows.filter(f => f.author === u.id || c.can('files', f.scope) || (PURPOSES[f.purpose].right && c.can(PURPOSES[f.purpose].right!, f.scope)))
  return { files: see.filter(f => !f.deleted), trash: see.filter(f => f.deleted), used: rows.reduce((n, f) => n + (f.deleted ? 0 : f.size), 0), limit: LIMITS.club }
}
export async function change(env: Env, u: Who, d: any) {
  const restore = d.action === 'restore'
  need(restore || d.action === 'delete', 'إجراء غير معروف', 422)
  const { f, c } = await find(env, u, txt(d.id), restore ? 1 : 0)
  need(f.author === u.id || c.can('delete', f.scope))
  const r = await run(env.DB, 'UPDATE OR IGNORE stored_files SET deleted=? WHERE id=?', restore ? 0 : now(), f.id)
  need(r.meta.changes, 'توجد نسخة مطابقة مفعّلة', 409)
  await run(env.DB, 'INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)', c.id, u.id, 'file.' + d.action, f.id, '', now())
  return { ok: true }
}
/** المحذوف يبقى 30 يومًا للاسترجاع ثم يُزال، والمحتوى يُمسح إن لم يشر إليه سجل آخر. */
export async function purge(env: Env) {
  if (!env.FILES) return
  const old = await all(env.DB, `SELECT id,hash FROM stored_files f WHERE deleted>0 AND deleted<? AND NOT EXISTS(SELECT 1 FROM certificate_batches b WHERE b.template=f.id)
    AND NOT EXISTS(SELECT 1 FROM reports r WHERE r.template=f.id OR instr(r.photos,f.id)>0) LIMIT 10`, now() - 30 * 86400)
  for (const f of old) {
    await run(env.DB, 'DELETE FROM stored_files WHERE id=?', f.id)
    if (!(await one(env.DB, 'SELECT id FROM stored_files WHERE hash=?', f.hash))) await env.FILES.delete('f/' + f.hash)
  }
}
