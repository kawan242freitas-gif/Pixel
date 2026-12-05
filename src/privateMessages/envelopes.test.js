import test from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory } from 'fake-indexeddb'
import { chatContext, fingerprint, newIdentity, openMessage, sealMessage } from './envelopes.js'
import { openDeviceStore } from './deviceStore.js'

const a='00000000-0000-0000-0000-000000000001'
const b='00000000-0000-0000-0000-000000000002'
const c='00000000-0000-0000-0000-000000000003'
const channel='00000000-0000-0000-0000-000000000010'
const id='00000000-0000-0000-0000-000000000020'
const sample='Esta mensagem não vai para o relay em texto.'

test('recipient-only decryption for DMs; repudiates wrong room, sender or message identifier', async () => {
  const [sender,recipient,outsider] = await Promise.all([a,b,c].map(newIdentity))
  const envelope = await sealMessage(sender,recipient,{id,text:sample,chat:chatContext('dm',a,b),sentAt:40})
  assert.ok(!envelope.includes(sample))
  assert.equal(envelope.split('.').length,5)
  const row={message_id:id,kind:'dm',scope_id:b,envelope}
  assert.equal((await openMessage(recipient,sender,row)).text,sample)
  await assert.rejects(openMessage(outsider,sender,row))
  await assert.rejects(openMessage(recipient,outsider,row))
  await assert.rejects(openMessage(recipient,sender,{...row,kind:'channel',scope_id:channel}))
  await assert.rejects(openMessage(recipient,sender,{...row,message_id:crypto.randomUUID()}))
})

test('channel mode encrypts a separate envelope for every verified target', async () => {
  const [sender,bob,cara] = await Promise.all([a,b,c].map(newIdentity))
  const payload={id,text:sample,chat:chatContext('channel',a,channel),sentAt:50}
  const [env1,env2]=await Promise.all([bob,cara].map(peer=>sealMessage(sender,peer,payload)))
  assert.notEqual(env1,env2)
  const row={message_id:id,kind:'channel',scope_id:channel}
  assert.equal((await openMessage(bob,sender,{...row,envelope:env1})).text,sample)
  assert.equal((await openMessage(cara,sender,{...row,envelope:env2})).text,sample)
  await assert.rejects(openMessage(bob,sender,{...row,envelope:env2}))
})

test('device private keys stay non-extractable; persisted device and verified pins survive reload', async () => {
  const indexedDB=new IDBFactory()
  const first=await openDeviceStore(a,indexedDB)
  const second=await openDeviceStore(a,indexedDB)
  const other=await openDeviceStore(b,indexedDB)
  assert.equal(first.identity.id,second.identity.id)
  assert.equal(first.identity.decryption.extractable,false)
  assert.equal(first.identity.signing.extractable,false)
  const code=await fingerprint(other.identity)
  assert.notEqual(code,await fingerprint(first.identity))
  await first.pin(other.identity.id,code)
  assert.equal((await second.pins())[other.identity.id],code)
  assert.deepEqual(await other.pins(),{})
})
