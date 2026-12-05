import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceSpotifyProgress, clampSpotifyProgress } from './spotifyPlayback.js'

test('avança o progresso do Spotify em um segundo e respeita a duração', () => {
  assert.equal(advanceSpotifyProgress(41, 120, true), 42)
  assert.equal(advanceSpotifyProgress(120, 120, true), 120)
})

test('mantém a posição quando a música está pausada e aceita saltos externos', () => {
  assert.equal(advanceSpotifyProgress(41, 120, false), 41)
  assert.equal(clampSpotifyProgress(86, 120), 86)
  assert.equal(clampSpotifyProgress(-4, 120), 0)
})
