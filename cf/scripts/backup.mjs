// نسخة كاملة (قاعدة البيانات + الملفات) في ملف واحد مشفّر AES-256-GCM.
//   NASJ_BACKUP_KEY='...' npm run backup -- --env production  [اسم الملف]
import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, openSync, writeSync, closeSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { MAGIC, fail, options, query, wrangler } from './common.mjs'

const o = options(process.argv.slice(2))
const out = o.file || `nasj-backup-${o.local ? 'local' : o.env}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.nasjbk`
const tmp = mkdtempSync(join(tmpdir(), 'nasj-'))
try {
  const dump = join(tmp, 'db.sql')
  wrangler(['d1', 'export', 'DB', ...o.where, '--output', dump])
  const hashes = query(o, 'SELECT DISTINCT hash FROM stored_files').map(r => r.hash)
  const salt = randomBytes(16), iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', o.key(salt), iv), fd = openSync(out, 'wx', 0o600)
  writeSync(fd, Buffer.concat([MAGIC, salt, iv]))
  // كل عنصر: طول الاسم، طول البيانات المضغوطة، الاسم، البيانات
  const add = (name, data) => {
    const n = Buffer.from(name), z = gzipSync(data), head = Buffer.alloc(8)
    head.writeUInt32BE(n.length, 0); head.writeUInt32BE(z.length, 4)
    writeSync(fd, cipher.update(Buffer.concat([head, n, z])))
  }
  add('db.sql', readFileSync(dump))
  let missing = 0
  for (const hash of hashes) {
    const bytes = wrangler(['kv', 'key', 'get', 'f/' + hash, '--binding', 'FILES', ...o.where], true)
    // اسم المفتاح هو بصمة المحتوى، فنتحقق أن ما قرأناه هو الملف نفسه
    if (createHash('sha256').update(bytes).digest('hex') !== hash) { missing++; continue }
    add('f/' + hash, bytes)
  }
  // ملفات مشاركات التحديات، مفتاحها معرّف الملف ونتحقق من حجمه
  const shared = query(o, 'SELECT id,size FROM entry_files')
  for (const f of shared) {
    const bytes = wrangler(['kv', 'key', 'get', 'e/' + f.id, '--binding', 'FILES', ...o.where], true)
    if (bytes.length !== f.size) { missing++; continue }
    add('e/' + f.id, bytes)
  }
  const evidence = query(o, 'SELECT id FROM evidence_files')
  for (const f of evidence) {
    const bytes = wrangler(['kv', 'key', 'get', 'ev/' + f.id, '--binding', 'FILES', ...o.where], true)
    if (!bytes.length) { missing++; continue }
    add('ev/' + f.id, bytes)
  }
  const photos = query(o, 'SELECT id,size FROM plus_photos')
  for (const f of photos) {
    const bytes = wrangler(['kv', 'key', 'get', 'ph/' + f.id, '--binding', 'FILES', ...o.where], true)
    if (bytes.length !== f.size) { missing++; continue }
    add('ph/' + f.id, bytes)
  }
  writeSync(fd, cipher.final()); writeSync(fd, cipher.getAuthTag()); closeSync(fd)
  if (missing) { console.error(`⚠ ${missing} ملف لم يُقرأ سليمًا: النسخة ناقصة ولن تُسجَّل كنسخة ناجحة`); process.exitCode = 2 }
  else {
    query(o, `INSERT OR REPLACE INTO platform_settings VALUES('last_backup','${Math.floor(Date.now() / 1000)}')`)
    console.log(`تمت: ${out} · ${hashes.length + shared.length + evidence.length + photos.length} ملف`)
  }
} catch (e) { fail('فشل النسخ: ' + String(e.stderr || e.message).slice(-600)) }
finally { rmSync(tmp, { recursive: true, force: true }) }
