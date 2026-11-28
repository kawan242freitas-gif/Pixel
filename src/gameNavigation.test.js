import assert from 'node:assert/strict'
import test from 'node:test'
import { carouselDirectionForKey, carouselRepeatReady } from './gameNavigation.js'

test('navigates the carousel with arrows and A/D', () => {
  assert.equal(carouselDirectionForKey({ code: 'ArrowLeft' }), -1)
  assert.equal(carouselDirectionForKey({ code: 'KeyA' }), -1)
  assert.equal(carouselDirectionForKey({ code: 'ArrowRight' }), 1)
  assert.equal(carouselDirectionForKey({ code: 'KeyD' }), 1)
})

test('does not hijack modified shortcuts or unrelated keys', () => {
  assert.equal(carouselDirectionForKey({ code: 'KeyA', ctrlKey: true }), 0)
  assert.equal(carouselDirectionForKey({ code: 'KeyD', altKey: true }), 0)
  assert.equal(carouselDirectionForKey({ code: 'Space' }), 0)
})

test('limits held-key navigation without disabling it', () => {
  assert.equal(carouselRepeatReady({ repeat: false }, 100, 101), true)
  assert.equal(carouselRepeatReady({ repeat: true }, 100, 219), false)
  assert.equal(carouselRepeatReady({ repeat: true }, 100, 220), true)
})
