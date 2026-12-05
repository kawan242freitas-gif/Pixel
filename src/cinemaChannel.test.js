import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeCinemaUrl } from './cinemaChannel.js'

test('accepts only web links for cinema sessions', () => {
  assert.equal(normalizeCinemaUrl('youtube.com/watch?v=abc'), 'https://youtube.com/watch?v=abc')
  assert.equal(normalizeCinemaUrl('', 'https://www.netflix.com'), 'https://www.netflix.com/')
  assert.equal(normalizeCinemaUrl('javascript:alert(1)'), null)
})

import { cinemaAudienceStream } from './cinemaChannel.js'

test('shows only the reserved host screen to the audience', () => {
  const stream = { getVideoTracks: () => [{ readyState: 'live', muted: false }] }
  const args = { joined: true, hosting: false, owner: 'host',
    remote: [{ id: 'other', videoReady: true, stream }, { id: 'host', videoReady: true, stream }],
    remoteVideo: { other: { screen: true }, host: { screen: true } } }
  assert.equal(cinemaAudienceStream(args), stream)
  assert.equal(cinemaAudienceStream({ ...args, hosting: true }), null)
  assert.equal(cinemaAudienceStream({ ...args, joined: false }), null)
  assert.equal(cinemaAudienceStream({ ...args, owner: null }), null)
  assert.equal(cinemaAudienceStream({ ...args, remote: args.remote.slice(0, 1) }), null)
  assert.equal(cinemaAudienceStream({ ...args, remoteVideo: { host: { camera: true } } }), null)
  assert.equal(cinemaAudienceStream({ ...args, remote: [{ id: 'host', videoReady: true, stream: { getVideoTracks: () => [{ readyState: 'live', muted: true }] } }] }), null)
})
