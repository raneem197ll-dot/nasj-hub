// استعادة حساب مؤسسة فُقد حساب Google الخاص به (لا تُستعاد من الموقع).
//   node scripts/recover.mjs --env production old@gmail.com new@gmail.com
import { createHash, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const BIN = fileURLToPath(new URL('../node_modules/.bin/wrangler', import.meta.url))
const args = process.argv.slice(2), local = args.includes('--local'), env = args.includes('--env') ? args[args.indexOf('--env') + 1] : ''
const [old, next] = args.filter(a => a.includes('@')).map(a => a.toLowerCase())
const stop = m => { console.error(m); process.exit(1) }
const valid = /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/
if (!local && !['staging', 'production'].includes(env)) stop('حدّدوا ‎--local أو ‎--env staging أو ‎--env production')
if (!valid.test(old ?? '') || !valid.test(next ?? '')) stop('اكتبوا البريد القديم ثم الجديد')
const d1 = sql => JSON.parse(execFileSync(BIN, ['d1', 'execute', 'DB', ...(local ? ['--local', '--env', ''] : ['--remote', '--env', env]), '-y', '--json', '--command', sql],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))[0].results
const user = d1(`SELECT u.id FROM users u JOIN founder_invites f ON f.person=u.id WHERE u.email='${old}'`)[0]
if (!user) stop('لا يوجد حساب مؤسسة بهذا البريد')
if (d1(`SELECT id FROM users WHERE email='${next}' AND id<>'${user.id}'`).length) stop('البريد الجديد مرتبط بحساب آخر')
const code = randomBytes(16).toString('hex'), hash = createHash('sha256').update(code).digest('hex'), t = Math.floor(Date.now() / 1000)
d1(`INSERT INTO account_recovery VALUES('${hash}','${user.id}','${next}','cli',${t + 1800},NULL)`)
console.log(`رمز الاستعادة (لـ ${next}، صالح ٣٠ دقيقة، مرة واحدة):\n\n  ${code}\n\nادخلوا بحساب Google الجديد ثم «استعادة حساب سابق».`)
