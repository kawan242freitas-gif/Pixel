import { test } from 'node:test'
import assert from 'node:assert/strict'
import QRCode from 'qrcode'
import { matchesPhoneSignal, openPhoneCamera, pairFromHash, phoneCameraLink, phoneCameraTopic } from './phoneCamera.js'

const owner = '00000000-0000-4000-8000-000000000001'
const other = '00000000-0000-4000-8000-000000000002'
const pair = '00000000-0000-4000-8000-000000000003'
const pcId = '00000000-0000-4000-8000-000000000004'
const phoneId = '00000000-0000-4000-8000-000000000005'

test('QR link uses an opaque fragment and scopes signaling to the account', async () => {
  const url = new URL(phoneCameraLink('https://vision.example/', pair))
  assert.equal(url.pathname, '/camera-celular')
  assert.equal(url.search, '')
  assert.equal(pairFromHash(url.hash), pair)
  assert.equal(url.href.includes(owner), false)
  assert.notEqual(phoneCameraTopic(owner, pair), phoneCameraTopic(other, pair))
  assert.equal(pairFromHash('#bad'), null)
  assert.match(await QRCode.toDataURL(url.href), /^data:image\/png;base64,/)
})

test('media signaling ignores stale, untargeted or competing senders', () => {
  const ctx = { role: 'desktop', endpoint: pcId, remote: phoneId }
  const answer = { kind: 'answer', from: phoneId, to: pcId, role: 'phone' }
  assert.equal(matchesPhoneSignal(answer, ctx), true)
  assert.equal(matchesPhoneSignal({ ...answer, from: other }, ctx), false)
  assert.equal(matchesPhoneSignal({ ...answer, to: other }, ctx), false)
  assert.equal(matchesPhoneSignal({ ...answer, role: 'desktop' }, ctx), false)
  assert.equal(matchesPhoneSignal({ kind: 'hello', from: phoneId, role: 'phone' }, { ...ctx, remote: null }), true)
  assert.equal(matchesPhoneSignal({ kind: 'hello', from: phoneId, role: 'phone' }, ctx), false)
})

test('desktop approval precedes the offer; the phone contributes video only', async t => {
  const rtc = globalThis.RTCPeerConnection
  const stream = globalThis.MediaStream
  t.after(() => { globalThis.RTCPeerConnection = rtc; globalThis.MediaStream = stream })
  const peers = []
  globalThis.MediaStream = class { constructor(tracks) { this.tracks = tracks } }
  globalThis.RTCPeerConnection = class {
    constructor(config) { this.config = config; this.tracks = []; peers.push(this) }
    addTransceiver(kind, options) { this.transceiver = { kind, ...options } }
    addTrack(track) { this.tracks.push(track) }
    createDataChannel(label) { return { label, readyState: 'connecting' } }
    async createOffer() { return { type: 'offer', sdp: 'offer' } }
    async createAnswer() { return { type: 'answer', sdp: 'answer' } }
    async setLocalDescription(d) { this.localDescription = { toJSON: () => d } }
    async setRemoteDescription(d) { this.remoteDescription = d }
    close() { this.closed = true }
  }
  const rows = []
  const sent = []
  const client = {
    channel(topic, options) {
      assert.equal(options.config.private, true)
      const row = {
        topic,
        on(_type, _filter, fn) { this.recv = fn; return this },
        subscribe(fn) { queueMicrotask(() => fn('SUBSCRIBED')); return this },
        async send(event) {
          sent.push(event.payload.kind)
          for (const other of rows.filter(r => r.topic === topic && r !== this)) other.recv(event)
          return 'ok'
        },
      }
      rows.push(row)
      return row
    },
    async removeChannel(row) { rows.splice(rows.indexOf(row), 1) },
  }
  let found = false
  const d = openPhoneCamera({ client, userId: owner, pairId: pair, role: 'desktop', onPhone: () => { found = true } })
  const p = openPhoneCamera({ client, userId: owner, pairId: pair, role: 'phone', videoTrack: { kind: 'video' } })
  t.after(() => { d.close(); p.close() })
  const tick = () => new Promise(resolve => setImmediate(resolve))
  await Promise.all([d.ready, p.ready]); await tick()
  assert.equal(found, true)
  assert.deepEqual(sent, ['hello'])
  await d.accept(); await tick()
  assert.deepEqual(sent, ['hello', 'offer', 'answer'])
  assert.deepEqual(peers[0].transceiver, { kind: 'video', direction: 'recvonly' })
  assert.deepEqual(peers[1].tracks.map(track => track.kind), ['video'])
  d.close(); await tick()
  assert.ok(peers.every(peer => peer.closed))
})
