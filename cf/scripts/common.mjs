// أدوات مشتركة للنسخ والاستعادة. كل عمل على Cloudflare يمر بأداة wrangler وبحساب من يشغّلها.
import { execFileSync } from 'node:child_process'
import { scryptSync } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const BIN = fileURLToPath(new URL('../node_modules/.bin/wrangler', import.meta.url))

export const MAGIC = Buffer.from('NASJBK1\n')
export function options(argv) {
  const o = { local: argv.includes('--local'), env: '', file: '' }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--env') o.env = argv[++i]
    else if (!argv[i].startsWith('--')) o.file = argv[i]
  }
  if (!o.local && !['staging', 'production'].includes(o.env)) fail('حدّدوا المكان: ‎--local أو ‎--env staging أو ‎--env production')
  const key = process.env.NASJ_BACKUP_KEY ?? ''
  if (key.length < 16) fail('ضعوا كلمة سر النسخ في NASJ_BACKUP_KEY (١٦ حرفًا على الأقل)، واحفظوها خارج المشروع. بدونها لا تُفتح النسخة.')
  o.key = salt => scryptSync(key, salt, 32, { N: 2 ** 15, maxmem: 128 * 1024 * 1024 })
  o.where = o.local ? ['--local', '--env', ''] : ['--remote', '--env', o.env]
  return o
}
export function fail(message) { console.error(message); process.exit(1) }
export const wrangler = (args, binary = false) => execFileSync(BIN, args,
  { encoding: binary ? 'buffer' : 'utf8', maxBuffer: 1024 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' } })
export const query = (o, sql) => JSON.parse(wrangler(['d1', 'execute', 'DB', ...o.where, '--json', '--command', sql]))[0].results
