import test from 'node:test'
import assert from 'node:assert/strict'
import { restoreDummyBackup, saveDummyBackup, dummyMessages } from './driveQaRoundtrip.js'
const accessToken = 'simulated-token'

test('QA restores a distinct fictional file through the same encrypted Drive flow', async () => {
  let uploaded
  const fetchFn = async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer ' + accessToken)
    if (options.method === 'POST') {
      const bytes = new Uint8Array(await options.body.arrayBuffer())
      const raw = Buffer.from(bytes)
      const start = raw.indexOf('VXBACKUP')
      const end = raw.lastIndexOf('\r\n--vision-x-')
      assert.match(raw.toString(), /vision-x-qa-ficticio\.vxb/)
      assert.ok(!raw.toString().includes(dummyMessages[0].text))
      uploaded = bytes.slice(start,end)
      return Response.json({id:'qa-file'})
    }
    if (url.includes('fields=name,trashed')) return Response.json({name:'vision-x-qa-ficticio.vxb',trashed:false})
    if (url.endsWith('?alt=media')) return new Response(uploaded)
    assert.fail('Unexpected Drive URL')
  }
  const receipt = await saveDummyBackup({ accessToken, fetchFn })
  assert.match(receipt,/^VXQA1\.qa-file\./)
  assert.deepEqual(await restoreDummyBackup({ receipt, accessToken, fetchFn }), dummyMessages)
})

test('QA rejects a production-format file before downloading any bytes', async () => {
  const receipt = 'VXQA1.qa-file.' + 'deadbeef-'.repeat(7) + 'deadbeef'
  await assert.rejects(restoreDummyBackup({ receipt, accessToken, fetchFn: async url => {
    assert.ok(url.includes('fields=name,trashed'))
    return Response.json({name:'vision-x-private-history.vxb',trashed:false})
  }}), /backup fictício/)
})
