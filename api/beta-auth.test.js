import test from 'node:test'
import assert from 'node:assert/strict'
import handler, { parseBetaAuthBody } from './beta-auth.js'

function responseMock() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name] = value },
    status(code) { this.statusCode = code; return this },
    json(value) { this.body = value; return this },
  }
}

test('parses beta auth request bodies without throwing', () => {
  assert.deepEqual(parseBetaAuthBody('{"username":"Beta Tester","create":true}'), { username: 'Beta Tester', create: true })
  assert.deepEqual(parseBetaAuthBody('invalid'), {})
})

test('rejects an invalid beta username before contacting Supabase', async () => {
  const previousFetch = globalThis.fetch
  let called = false
  globalThis.fetch = async () => { called = true; throw new Error('should not be called') }
  try {
    const result = responseMock()
    await handler({ method: 'POST', body: { username: 'A', create: true } }, result)
    assert.equal(result.statusCode, 400)
    assert.equal(called, false)
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('creates a confirmed beta user and returns its session', async () => {
  const previousFetch = globalThis.fetch
  const previousEnv = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
  }
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-test-key'
  process.env.SUPABASE_ANON_KEY = 'anon-test-key'
  const calls = []
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, options })
    if (url.includes('/admin/users')) return { ok: true, status: 200, json: async () => ({ user: { id: 'beta-user' } }) }
    return { ok: true, status: 200, json: async () => ({ access_token: 'access', refresh_token: 'refresh', expires_in: 3600, user: { id: 'beta-user' } }) }
  }
  try {
    const result = responseMock()
    await handler({ method: 'POST', body: { username: 'Beta Tester', create: true } }, result)
    assert.equal(result.statusCode, 200)
    assert.equal(result.body.created, true)
    assert.equal(result.body.session.access_token, 'access')
    assert.equal(calls.length, 2)
    assert.match(calls[0].options.body, /"email_confirm":true/)
    assert.match(calls[1].url, /grant_type=password/)
  } finally {
    globalThis.fetch = previousFetch
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})
