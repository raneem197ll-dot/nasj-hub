// استعادة نسخة مشفّرة إلى قاعدة ومخزن *فارغين* فقط.
//   NASJ_BACKUP_KEY='...' npm run restore -- --env staging nasj-backup-....nasjbk
import { createDecipheriv, createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { MAGIC, fail, options, query, wrangler } from './common.mjs'

const o = options(process.argv.slice(2))
if (!o.file) fail('اذكروا ملف النسخة')
const raw = readFileSync(o.file)
if (!raw.subarray(0, MAGIC.length).equals(MAGIC)) fail('ليس ملف نسخة نسج')
const salt = raw.subarray(8, 24), iv = raw.subarray(24, 36)
let data
try {
  const d = createDecipheriv('aes-256-gcm', o.key(salt), iv)
  d.setAuthTag(raw.subarray(raw.length - 16))
  data = Buffer.concat([d.update(raw.subarray(36, raw.length - 16)), d.final()])
} catch { fail('كلمة السر خاطئة أو الملف تالف أو معدَّل. لم يتغير شيء.') }

// لا نكتب فوق بيانات موجودة أبدًا
if (query(o, "SELECT name FROM sqlite_master WHERE type='table' AND name='users'").length) fail('القاعدة ليست فارغة. أنشئوا قاعدة جديدة للاستعادة (BACKUP_AND_RECOVERY.md).')

const tmp = mkdtempSync(join(tmpdir(), 'nasj-'))
try {
  const items = []
  for (let i = 0; i < data.length;) {
    const n = data.readUInt32BE(i), z = data.readUInt32BE(i + 4)
    items.push([data.subarray(i + 8, i + 8 + n).toString(), gunzipSync(data.subarray(i + 8 + n, i + 8 + n + z))])
    i += 8 + n + z
  }
  const path = join(tmp, 'db.sql')
  writeFileSync(path, items.find(x => x[0] === 'db.sql')[1])
  wrangler(['d1', 'execute', 'DB', ...o.where, '--file', path, '-y'])
  let files = 0
  for (const [name, bytes] of items.filter(x => /^(f|e|ev|ph)\//.test(x[0]))) {
    if (name.startsWith('f/') && createHash('sha256').update(bytes).digest('hex') !== name.slice(2)) fail('ملف لا يطابق بصمته: ' + name)
    const f = join(tmp, 'blob'); writeFileSync(f, bytes)
    wrangler(['kv', 'key', 'put', name, '--binding', 'FILES', '--path', f, ...o.where]); files++
  }
  console.log(`تمت الاستعادة · ${files} ملف`)
} catch (e) { fail('فشلت الاستعادة: ' + String(e.stderr || e.message).slice(-600)) }
finally { rmSync(tmp, { recursive: true, force: true }) }
