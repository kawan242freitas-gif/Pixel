import test from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory } from 'fake-indexeddb'
import { BACKUP_MAX_SIZE, generateBackupRecoveryKey, openBackup, sealBackup } from './backup.js'
import { listDriveBackups, restoreDriveBackup, uploadDriveBackup } from './driveBackup.js'
import { createPrivateHistory } from './history.js'

const accountId = '00000000-0000-0000-0000-000000000001'
const other = '00000000-0000-0000-0000-000000000002'
const stranger = '00000000-0000-0000-0000-000000000003'
const payload = new TextEncoder().encode('Uma conversa privada com 🐈')
const text = bytes => new TextDecoder().decode(bytes)
const message = { id: '00000000-0000-0000-0000-000000000010', sender: accountId, recipient: other, text: 'Olá', sentAt: 42 }
const nextMessage = { ...message, id: '00000000-0000-0000-0000-000000000011', sentAt: 51 }

test('backup round trip with unique nonce, no key, account ID or plaintext in file', async () => {
  const recoveryKey = generateBackupRecoveryKey()
  const a = await sealBackup({ recoveryKey, accountId, payload })
  const b = await sealBackup({ recoveryKey, accountId, payload })
  assert.notDeepEqual(a, b)
  for (const secret of [recoveryKey, accountId, text(payload)]) assert.ok(!text(a).includes(secret))
  assert.deepEqual(await openBackup({ recoveryKey, accountId, encrypted: a }), payload)
})

test('rejects corrupted backup, foreign account, bad key, malformed header and oversized input', async () => {
  const recoveryKey = generateBackupRecoveryKey()
  const encrypted = await sealBackup({ recoveryKey, accountId, payload })
  await assert.rejects(openBackup({ recoveryKey, accountId: other, encrypted }))
  await assert.rejects(openBackup({ recoveryKey: generateBackupRecoveryKey(), accountId, encrypted }))
  await assert.rejects(openBackup({ recoveryKey: '1234', accountId, encrypted }), /Chave/)
  await assert.rejects(openBackup({ recoveryKey, accountId, encrypted: payload }), /versão/)
  const tampered = encrypted.slice()
  tampered[tampered.length - 1] ^= 1
  await assert.rejects(openBackup({ recoveryKey, accountId, encrypted: tampered }), /integridade/)
  await assert.rejects(sealBackup({ recoveryKey, accountId, payload: new Uint8Array(BACKUP_MAX_SIZE) }), /4 MB/)
})

test('two Vision histories in a browser stay separate; duplicates do not overwrite', async () => {
  const indexedDB = new IDBFactory()
  const a = createPrivateHistory({ indexedDB, accountId }), b = createPrivateHistory({ indexedDB, accountId: other })
  await Promise.all([a.save(message), a.save(message)])
  assert.deepEqual(await a.list(), [message])
  assert.deepEqual(await b.list(), [])
  await assert.rejects(b.mergeSnapshot(await a.exportSnapshot()), /conta/)
  await assert.rejects(a.save({ ...message, recipient: stranger, sender: other }), /pertence/)
  await assert.rejects(a.save({ ...message, text: 'alteração' }), /conflita/)
  assert.deepEqual(await a.list(), [message])
})

test('restoring a snapshot merges local history atomically without duplicating', async () => {
  const a = createPrivateHistory({ indexedDB: new IDBFactory(), accountId })
  const b = createPrivateHistory({ indexedDB: new IDBFactory(), accountId })
  await a.save(message)
  await a.save(nextMessage)
  await b.save(message)
  await b.mergeSnapshot(await a.exportSnapshot())
  assert.deepEqual(await b.list(), [message, nextMessage])
  const c = createPrivateHistory({ indexedDB: new IDBFactory(), accountId })
  await c.save({ ...nextMessage, text: 'Conflito' })
  await assert.rejects(c.mergeSnapshot(await a.exportSnapshot()), /conflita/)
  assert.deepEqual(await c.list(), [{ ...nextMessage, text: 'Conflito' }])
})

test('Drive adapter only uploads a cipher, with minimal file metadata; restore in a new device', async () => {
  const original = createPrivateHistory({ indexedDB: new IDBFactory(), accountId })
  const restored = createPrivateHistory({ indexedDB: new IDBFactory(), accountId })
  await original.save(message)
  const accessToken = 'mock-oauth-token'
  const recoveryKey = generateBackupRecoveryKey()
  let file
  const fetchFn = async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer ' + accessToken)
    assert.equal(init.redirect, 'error')
    if (init.method === 'POST') {
      assert.ok(url.startsWith('https://www.googleapis.com/upload/drive/v3/files'))
      const serialized = await init.body.text()
      assert.match(serialized, /appDataFolder/)
      for (const secret of ['Olá', accountId, recoveryKey, accessToken]) assert.ok(!serialized.includes(secret))
      const bytes = new Uint8Array(await init.body.arrayBuffer())
      const start = Buffer.from(bytes).indexOf('VXBACKUP')
      const footer = Buffer.from(bytes).lastIndexOf('\r\n--vision-x-')
      file = bytes.slice(start, footer)
      return Response.json({ id: 'drive-id' })
    }
    if (url.includes('alt=media')) return new Response(file)
    assert.equal(new URL(url).searchParams.get('spaces'), 'appDataFolder')
    return Response.json({ files: [{ id: 'drive-id' }] })
  }
  await uploadDriveBackup({ accountId, payload: await original.exportSnapshot(), recoveryKey, accessToken, fetchFn })
  const list = await listDriveBackups({ accessToken, fetchFn })
  const snapshot = await restoreDriveBackup({ accountId, recoveryKey, accessToken, fileId: list.files[0].id, fetchFn })
  await restored.mergeSnapshot(snapshot)
  assert.deepEqual(await restored.list(), [message])
})

test('Drive restore refuses an unauthorized token, unexpected file IDs and over-limit content', async () => {
  const base = { accessToken: 'mock-token', accountId, recoveryKey: generateBackupRecoveryKey(), fileId: 'backup' }
  await assert.rejects(restoreDriveBackup({ ...base, fetchFn: async () => new Response(null, { status: 401 }) }), /autorização/)
  await assert.rejects(restoreDriveBackup({ ...base, fileId: '../elsewhere', fetchFn: () => assert.fail('no request') }), /Identificador/)
  await assert.rejects(restoreDriveBackup({ ...base, fetchFn: async () => new Response(new Uint8Array(BACKUP_MAX_SIZE + 1)) }), /tamanho/)
})
