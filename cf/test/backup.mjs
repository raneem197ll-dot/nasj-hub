// اختبار حقيقي بأداة wrangler محليًا: بيانات → نسخة مشفرة → استعادة في مكان فارغ → مقارنة.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const dir = mkdtempSync(join(tmpdir(), 'nasj-bk-')), A = join(dir, 'a'), B = join(dir, 'b'), file = join(dir, 'x.nasjbk')
const env = { ...process.env, NASJ_BACKUP_KEY: 'test-only-passphrase-123', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' }
// كل «مكان» مجلد منفصل بإعداداته وحالته المحلية
for (const p of [A, B]) { mkdirSync(join(p, 'src'), { recursive: true }); mkdirSync(join(p, 'public')); cpSync('wrangler.jsonc', join(p, 'wrangler.jsonc')); cpSync('migrations', join(p, 'migrations'), { recursive: true }); writeFileSync(join(p, 'src/index.ts'), 'export default {}') }
const BIN = resolve('node_modules/.bin/wrangler')
const w = (p, args, binary) => execFileSync(BIN, args, { env, cwd: p, encoding: binary ? 'buffer' : 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const at = () => ['--local', '--env', '']
const q = (p, sql) => JSON.parse(w(p, ['d1', 'execute', 'DB', ...at(), '--json', '--command', sql]))[0].results
const run = (p, script, file, extra = {}) => spawnSync('node', [resolve('scripts', script), '--local', file], { env: { ...env, ...extra }, cwd: p, encoding: 'utf8' })
try {
  w(A, ['d1', 'migrations', 'apply', 'DB', ...at()])
  const bytes = Buffer.from([...Array(70_000).keys()].map(i => i * 7 % 256)), hash = createHash('sha256').update(bytes).digest('hex')
  writeFileSync(join(dir, 'blob'), bytes)
  w(A, ['kv', 'key', 'put', 'f/' + hash, '--binding', 'FILES', '--path', join(dir, 'blob'), ...at()])
  const seed = join(dir, 'seed.sql')
  writeFileSync(seed, `INSERT INTO users(id,email,name,student) VALUES('u1','a@gmail.com','نورة ''العتيبي''','');
INSERT INTO clubs(id,name,owner) VALUES('c1','نادي; التجربة','u1');
INSERT INTO identities VALUES('google-sub-1','u1');
INSERT INTO members(c,user,unit,position,since) VALUES('c1','u1','c1','عضو','2026-01-01');
INSERT INTO stored_files VALUES('f1','c1','c1','u1','attachment','ملف.pdf','application/pdf',70000,'${hash}',1,0);
INSERT INTO event_daily VALUES('2026-01-01','page_view','',5);
INSERT INTO reports(id,c,scope,title,filters,fields,author,created,updated) VALUES('r1','c1','c1','تقرير; ''أول''','{}','{}','u1',1,1);
INSERT INTO admins(user,level,role,added_by,created) VALUES('u1','founder',NULL,'u1',1);
INSERT INTO firms VALUES('u1','شركة');
INSERT INTO challenges VALUES('t1','u1','تحدٍ','تفاصيل','[]','2027-01-01','');
INSERT INTO entry_files VALUES('ef1',NULL,'t1','u1','حل.pdf','pdf',70000,x'',1);
INSERT INTO programs VALUES('p1','c1','c1','برنامج','ورشة','1448','الأول','2027-01-01','planned','pending','{}');
INSERT INTO outputs VALUES('o1','p1',NULL,'{}','submitted','{}',1);
INSERT INTO evidence_files VALUES('ev1','o1','u1','pdf',x'');
INSERT INTO plus_photos VALUES('ph1','u1',70000,1);`)
  w(A, ['kv', 'key', 'put', 'ev/ev1', '--binding', 'FILES', '--path', join(dir, 'blob'), ...at()])
  w(A, ['kv', 'key', 'put', 'ph/ph1', '--binding', 'FILES', '--path', join(dir, 'blob'), ...at()])
  w(A, ['kv', 'key', 'put', 'e/ef1', '--binding', 'FILES', '--path', join(dir, 'blob'), ...at()])
  w(A, ['d1', 'execute', 'DB', ...at(), '--file', seed, '-y'])
  const cols = q(A, 'SELECT * FROM stored_files')
  const accounts = p => ['users', 'identities', 'members', 'd1_migrations', 'event_daily', 'reports', 'admins', 'challenges', 'entry_files', 'programs', 'outputs', 'plus_photos'].map(t => q(p, 'SELECT * FROM ' + t))
  const before = accounts(A)
  let r = run(A, 'backup.mjs', file)
  assert.equal(r.status, 0, (r.stderr + r.stdout).slice(-1500))
  console.log('✓ النسخ:', r.stdout.trim().split('\n').pop())
  assert.ok(!readFileSync(file).includes('a@gmail.com'))
  console.log('✓ الملف مشفر')
  assert.ok(Number(q(A, "SELECT value FROM platform_settings WHERE key='last_backup'")[0].value) > 0)
  r = run(B, 'restore.mjs', file, { NASJ_BACKUP_KEY: 'wrong-passphrase-000000' })
  assert.equal(r.status, 1); assert.match(r.stderr, /كلمة السر/)
  console.log('✓ كلمة سر خاطئة تُرفض')
  const bad = readFileSync(file); bad[60] ^= 1; writeFileSync(join(dir, 'bad'), bad)
  r = run(B, 'restore.mjs', join(dir, 'bad'))
  assert.equal(r.status, 1)
  console.log('✓ ملف معدَّل يُرفض')
  r = run(B, 'restore.mjs', file)
  assert.equal(r.status, 0, (r.stderr + r.stdout).slice(-1500))
  assert.deepEqual(q(B, 'SELECT * FROM stored_files'), cols)
  assert.deepEqual(accounts(B), before)
  // الترقيات بعد الاستعادة لا تعيد إنشاء شيء ولا تفشل
  w(B, ['d1', 'migrations', 'apply', 'DB', ...at()])
  assert.deepEqual(accounts(B), before)
  assert.equal(q(B, 'SELECT name FROM users')[0].name, "نورة 'العتيبي'")
  assert.equal(q(B, 'SELECT name FROM clubs')[0].name, 'نادي; التجربة')
  assert.ok(w(B, ['kv', 'key', 'get', 'f/' + hash, '--binding', 'FILES', ...at()], true).equals(bytes))
  assert.ok(w(B, ['kv', 'key', 'get', 'e/ef1', '--binding', 'FILES', ...at()], true).equals(bytes))
  assert.ok(w(B, ['kv', 'key', 'get', 'ev/ev1', '--binding', 'FILES', ...at()], true).equals(bytes))
  assert.ok(w(B, ['kv', 'key', 'get', 'ph/ph1', '--binding', 'FILES', ...at()], true).equals(bytes))
  console.log('✓ الاستعادة: الحسابات والعضويات والبيانات والملف مطابقة، والترقيات بعدها سليمة')
  r = run(B, 'restore.mjs', file)
  assert.equal(r.status, 1); assert.match(r.stderr, /ليست فارغة/)
  console.log('✓ لا استعادة فوق بيانات موجودة')
} finally { if (process.env.KEEP) console.log(dir); else rmSync(dir, { recursive: true, force: true }) }
