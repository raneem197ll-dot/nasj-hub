import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const html = readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8')
const script = html.match(/<head><script>([\s\S]*?)<\/script>/)?.[1]
assert.ok(script?.includes('nj-oauth'))

function callback(hash, attempt, storageBlocked = false) {
  const result = { window: {}, redirects: [], removed: false }
  runInNewContext(script, {
    window: result.window,
    URLSearchParams,
    location: { hash },
    history: { replaceState: (_state, _title, path) => result.redirects.push(path) },
    sessionStorage: {
      getItem: () => {
        if (storageBlocked) throw Error('Storage unavailable')
        return attempt ? JSON.stringify(attempt) : null
      },
      removeItem: () => { result.removed = true },
    },
  })
  return result
}

const attempt = { state: 'state-1', nonce: 'nonce-1', provider: 'google', at: Date.now() }
const success = callback('#id_token=example&state=state-1', attempt)
assert.equal(success.window.nasjOAuthReturn.token, 'example')
assert.equal(success.window.nasjOAuthReturn.provider, 'google')
assert.equal(success.removed, true)
assert.deepEqual(success.redirects, ['/?view=overview'])
assert.equal(callback('#id_token=example&state=state-1', { ...attempt, provider: 'microsoft', link: true }).window.nasjOAuthReturn.link, true)
for (const [hash, saved, blocked] of [
  ['#id_token=example&state=other', attempt, false],
  ['#id_token=example&state=state-1', { ...attempt, at: Date.now() - 310000 }, false],
  ['#id_token=example&state=state-1', null, true],
  ['#error=access_denied&state=state-1', attempt, false],
]) {
  const value = callback(hash, saved, blocked)
  assert.ok(value.window.nasjOAuthReturn.error)
  assert.equal(value.window.nasjOAuthReturn.token, undefined)
  assert.deepEqual(value.redirects, ['/?view=overview'])
}
assert.equal(callback('#njClubs', null).window.nasjOAuthReturn, undefined)
console.log('OAuth callback tests passed')
