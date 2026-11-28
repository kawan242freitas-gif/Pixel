import assert from 'node:assert/strict'
import test from 'node:test'
import { matchingGame } from './game-artwork.js'

test('matches the exact game instead of similarly named extras', () => {
  const result = matchingGame([
    { id: 3859930, name: 'PRAGMATA: Shelter Variety Pack' },
    { id: 3357650, name: 'PRAGMATA' },
  ], 'PRAGMATA')
  assert.equal(result.id, 3357650)
})

test('accepts the official enhanced edition for a base game name', () => {
  const result = matchingGame([{ id: 3240220, name: 'Grand Theft Auto V Enhanced' }], 'Grand Theft Auto V')
  assert.equal(result.id, 3240220)
})

test('rejects an unrelated image result', () => {
  const result = matchingGame([{ id: 1, name: 'Different Game' }], 'PRAGMATA')
  assert.equal(result, null)
})
