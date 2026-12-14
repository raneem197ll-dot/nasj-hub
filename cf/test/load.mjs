// اختبار حمل محلي (workerd عبر wrangler dev). يقيس صحة السلوك تحت التزامن وصفوف D1 المقروءة،
// ولا يمثل أداء Cloudflare الحقيقي ولا حد المعالج ١٠ مللي ثانية.
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, cpSync, writeFileSync, rmSync, symlinkSync, openSync } from 'node:fs'
import { tmpdir, cpus } from 'node:os'
import { join, resolve } from 'node:path'

const PORT = 8799, B = `http://127.0.0.1:${PORT}`, USERS = 1000, CLUBS = 10
const dir = mkdtempSync(join(tmpdir(), 'nasj-load-')), BIN = resolve('node_modules/.bin/wrangler')
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' }
for (const x of ['src', 'public', 'migrations']) cpSync(x, join(dir, x), { recursive: true })
cpSync('wrangler.jsonc', join(dir, 'wrangler.jsonc'))
symlinkSync(resolve('node_modules'), join(dir, 'node_modules'))
writeFileSync(join(dir, '.dev.vars'), 'COUNT_QUERIES=1\n')
const w = args => execFileSync(BIN, args, { env, cwd: dir, stdio: 'pipe' })
w(['d1', 'migrations', 'apply', 'DB', '--local', '--env', ''])

const sha = s => createHash('sha256').update(s).digest('hex'), t = Math.floor(Date.now() / 1000), sql = []
const rows = (table, list) => { for (let i = 0; i < list.length; i += 200) sql.push(`INSERT INTO ${table} VALUES ${list.slice(i, i + 200).map(r => '(' + r.map(v => typeof v === 'number' ? v : `'${v}'`).join(',') + ')').join(',')};`) }
const n = (k, f) => Array.from({ length: k }, (_, i) => f(i))
rows('users(id,email,name,student)', n(USERS, i => ['u' + i, `u${i}@gmail.com`, 'طالب تجربة ' + i, '']))
rows('sessions', n(USERS, i => [sha('tok' + i), 'u' + i, t + 28800]))
rows('clubs(id,name,owner)', n(CLUBS, i => ['c' + i, 'نادي ' + i, 'u' + i]))
rows('members(c,user,unit,position,since)', n(USERS - CLUBS, i => ['c' + i % CLUBS, 'u' + (i + CLUBS), 'c' + i % CLUBS, 'عضو', '2026-09-01']))
const day = new Date(Date.now() + 86400_000 * 7).toISOString().slice(0, 10)
rows('activities', n(100, i => ['a' + i, 'c' + i % CLUBS, 'c' + i % CLUBS, 'u' + i % CLUBS, 'ورشة', '[]', 'نشاط ' + i, 'تفاصيل', day, '10:00', '11:00', 'القاعة', 100, 'auto', 'all', 1, '', day, 'published', '', t]))
rows('records(id,c,scope,kind,title,target,author,state,body,created,updated)', n(2000, i => ['r' + i, 'c' + i % CLUBS, 'c' + i % CLUBS, 'task', 'مهمة ' + i, 'u' + (10 + i % (USERS - 10)), 'u' + i % CLUBS, 'assigned', '{}', t, t]))
writeFileSync(join(dir, 'seed.sql'), sql.join('\n'))
w(['d1', 'execute', 'DB', '--local', '--env', '', '--file', 'seed.sql', '-y'])

const server = spawn(BIN, ['dev', '--port', String(PORT), '--ip', '127.0.0.1', '--env', '', '--log-level', 'error'], { env, cwd: dir, stdio: ['ignore', openSync('/tmp/nasj-load-server.log', 'w'), openSync('/tmp/nasj-load-server.err', 'w')], detached: true })
for (let i = 0; ; i++) { try { if ((await fetch(B + '/api/health', { signal: AbortSignal.timeout(2000) })).ok) break } catch {} if (i > 60) throw new Error('لم يبدأ الخادم'); await new Promise(r => setTimeout(r, 500)) }

// رحلة طالب: ما تطلبه الواجهة عند فتح اللوحة
const JOURNEY = ['/api/nasj/session', '/api/nasj/me/summary', '/api/nasj/activities', '/api/nasj/notifications', '/api/nasj/access']
const RAMP = 20_000, stats = {}
async function visit(i) {
  await new Promise(r => setTimeout(r, Math.random() * RAMP))
  for (const path of JOURNEY) {
    const s = stats[path] ??= { ms: [], bad: {}, rows: 0, q: 0 }, start = performance.now()
    try {
      const r = await fetch(B + path, { headers: { cookie: 'hub=tok' + (i % USERS) }, signal: AbortSignal.timeout(60_000) })
      await r.arrayBuffer()
      if (r.status !== 200) s.bad[r.status] = (s.bad[r.status] ?? 0) + 1
      s.rows = Math.max(s.rows, Number(r.headers.get('x-rows'))); s.q = Math.max(s.q, Number(r.headers.get('x-queries')))
    } catch { s.bad.timeout = (s.bad.timeout ?? 0) + 1 }
    s.ms.push(performance.now() - start)
  }
}
const pct = (a, p) => Math.round(a[Math.min(a.length - 1, Math.floor(a.length * p))])
console.log(`الجهاز: ${cpus().length} أنوية · البيانات: ${USERS} حساب، ${CLUBS} أندية، 100 نشاط، 2000 مهمة · الانطلاق موزع على ${RAMP / 1000} ثانية`)
try {
  for (const users of (process.argv[2] ?? '100,500,1000').split(',').map(Number)) {
    for (const k in stats) delete stats[k]
    const start = performance.now()
    await Promise.all(Array.from({ length: users }, (_, i) => visit(i)))
    const secs = (performance.now() - start) / 1000, all = Object.values(stats).flatMap(s => s.ms).sort((a, b) => a - b)
    const bad = Object.values(stats).reduce((x, s) => x + Object.values(s.bad).reduce((a, b) => a + b, 0), 0)
    console.log(`\n${users} مستخدم متزامن: ${all.length} طلب في ${secs.toFixed(0)}ث (${(all.length / secs).toFixed(0)} طلب/ث) · أخطاء ${bad} · p50 ${pct(all, .5)}ms · p95 ${pct(all, .95)}ms · p99 ${pct(all, .99)}ms`)
    for (const [path, s] of Object.entries(stats)) console.log(`  ${path.padEnd(28)} p95 ${String(pct(s.ms.sort((a, b) => a - b), .95)).padStart(6)}ms · استعلامات ${s.q} · صفوف مقروءة ${s.rows}${Object.keys(s.bad).length ? ' · ' + JSON.stringify(s.bad) : ''}`)
  }
} finally { process.kill(-server.pid); rmSync(dir, { recursive: true, force: true }) }
