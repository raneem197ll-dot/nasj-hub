// دعوة حساب مؤسسة: تُطبع مرة واحدة وتنتهي بعد ٣٠ دقيقة.
//   node scripts/invite.mjs --env production name@gmail.com
import { createHash, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const BIN = fileURLToPath(new URL('../node_modules/.bin/wrangler', import.meta.url))
const args = process.argv.slice(2), local = args.includes('--local'), env = args.includes('--env') ? args[args.indexOf('--env') + 1] : ''
const email = (args.find(a => a.includes('@')) ?? '').toLowerCase()
const stop = m => { console.error(m); process.exit(1) }
if (!local && !['staging', 'production'].includes(env)) stop('حدّدوا ‎--local أو ‎--env staging أو ‎--env production')
if (!/^[a-z0-9._+-]+@gmail\.com$/.test(email)) stop('اكتبوا بريد المؤسسة، وينتهي بـ ‎@gmail.com')
const code = randomBytes(18).toString('base64url'), hash = createHash('sha256').update(code).digest('hex')
execFileSync(BIN, ['d1', 'execute', 'DB', ...(local ? ['--local', '--env', ''] : ['--remote', '--env', env]), '-y', '--command',
  `INSERT INTO founder_invites VALUES('${hash}','${email}',${Math.floor(Date.now() / 1000) + 1800},NULL)`], { stdio: 'ignore' })
console.log(`رمز الدعوة (لـ ${email}، صالح ٣٠ دقيقة، مرة واحدة):\n\n  ${code}\n`)
