import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../public/spotify-client.js', import.meta.url), 'utf8')

function browserFixture(customFetch) {
  const storage = new Map()
  const localStorage = {
    get length() { return storage.size },
    key(i) { return [...storage.keys()][i] },
    getItem(k) { return storage.get(k) ?? null },
    setItem(k, v) { storage.set(k, String(v)) },
    removeItem(k) { storage.delete(k) },
  }
  const origin = 'https://qa.example'
  let navigation
  let requests = 0
  const location = { origin, href: origin + '/server/qa', search: '', assign: url => { navigation = new URL(url) } }
  const window = { __POLCORD_SPOTIFY_CLIENT_ID: 'test-client', dispatchEvent() {} }
  window.parent = window
  const mockFetch = async (url, options) => {
    requests += 1
    if (customFetch) return customFetch(url, options)
    if (url.includes('/api/token')) return { ok: true, json: async () => ({ access_token: 'fake-access-token', refresh_token: 'fake-refresh-token' }) }
    return { ok: true, status: 200, json: async () => ({ item: { id: 'track', name: 'Faixa QA' } }) }
  }
  runInNewContext(source, { window, location, localStorage, crypto, fetch: mockFetch, URL, URLSearchParams, TextEncoder, btoa, CustomEvent })
  const spotify = window.PolcordSpotify
  const begin = async owner => {
    spotify.setActiveAccount(owner)
    await spotify.startAuth(owner)
    location.search = '?code=sintetico&state=' + navigation.searchParams.get('state')
  }
  return { spotify, localStorage, begin, requests: () => requests }
}

test('a global legacy token and a second account cannot authorize playback', async () => {
  const f = browserFixture()
  f.localStorage.setItem('polcord.spotify.token', JSON.stringify({ accessToken: 'legacy' }))
  f.spotify.setActiveAccount('A')
  assert.equal(f.spotify.isConnected(), false)
  assert.equal(f.localStorage.getItem('polcord.spotify.token'), null)
  await f.begin('A')
  assert.equal(await f.spotify.completeAuth('A'), '/server/qa')
  assert.equal((await f.spotify.currentPlayback()).spotifyId, 'track')
  f.spotify.setActiveAccount('B')
  assert.equal(f.spotify.isConnected(), false)
  const before = f.requests()
  await assert.rejects(f.spotify.currentPlayback(), /Conecte sua conta/)
  assert.equal(f.requests(), before)
  f.spotify.setActiveAccount('A')
  assert.equal(f.spotify.isConnected(), true)
})

test('callback rejects the wrong account before contacting Spotify and works only once', async () => {
  const f = browserFixture()
  await f.begin('A')
  f.spotify.setActiveAccount('B')
  await assert.rejects(f.spotify.completeAuth('B'), /conta do Vision X mudou/)
  assert.equal(f.requests(), 0)
  f.spotify.setActiveAccount('A')
  await f.spotify.completeAuth('A')
  await assert.rejects(f.spotify.completeAuth('A'), /validar/)
  assert.equal(f.requests(), 1)
})

test('disconnect clears only the active account and cancels its pending authorization', async () => {
  const f = browserFixture()
  await f.begin('A')
  await f.spotify.completeAuth('A')
  await f.begin('B')
  f.spotify.disconnect()
  await assert.rejects(f.spotify.completeAuth('B'), /validar/)
  f.spotify.setActiveAccount('A')
  assert.equal(f.spotify.isConnected(), true)
})

test('a refresh that completes after disconnect does not restore the link', async () => {
  let finishRefresh
  const f = browserFixture((_url, options) => {
    if (options.body?.get('grant_type') === 'refresh_token') return new Promise(resolve => { finishRefresh = resolve })
    return { ok: true, json: async () => ({ access_token: 'expira', refresh_token: 'renova', expires_in: 1 }) }
  })
  await f.begin('A')
  await f.spotify.completeAuth('A')
  const playback = assert.rejects(f.spotify.currentPlayback(), /sessão do Spotify expirou/)
  f.spotify.disconnect()
  finishRefresh({ ok: true, json: async () => ({ access_token: 'nao-salvar' }) })
  await playback
  assert.equal(f.spotify.isConnected(), false)
})
