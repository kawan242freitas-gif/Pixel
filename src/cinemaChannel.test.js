import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeCinemaUrl } from './cinemaChannel.js'

test('accepts only web links for cinema sessions', () => {
  assert.equal(normalizeCinemaUrl('youtube.com/watch?v=abc'), 'https://youtube.com/watch?v=abc')
  assert.equal(normalizeCinemaUrl('', 'https://www.netflix.com'), 'https://www.netflix.com/')
  assert.equal(normalizeCinemaUrl('javascript:alert(1)'), null)
})
