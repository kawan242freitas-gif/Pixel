import test from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory } from 'fake-indexeddb'
import { createBetaArchive, eligibleForBetaBackup } from './betaArchive.js'
import { generateBackupRecoveryKey, openBackup, sealBackup } from './backup.js'

const id = n => `11111111-2222-4333-8444-${String(n).padStart(12, '0')}`
const account = { id:id(1), email:'test@example.com', email_confirmed_at:'2026-11-30', app_metadata:{vision_backup:{plan:'plus', until:'2099-01-01T00:00:00Z'}} }
const startAt = '2026-12-05T00:00:00Z'
const created_at = '2026-12-06T01:02:03Z'
function client(user = account, failure, rows = {}) {
  const calls = []
  return {
    calls, auth:{getUser:async () => ({data:{user}})},
    from(table) {
      const q = {}
      for (const method of ['select','or','gte','order','limit','eq','is','abortSignal']) {
        q[method] = (...args) => { calls.push([table,method,...args]); return q }
      }
      q.then = resolve => {
        const data = rows[table] || (table === 'direct_messages'
          ? [{id:id(9),sender_id:id(2),recipient_id:id(1),content:'mensagem privada',created_at}]
          : [{id:id(10),author_id:id(2),channel_id:id(4),content:'mensagem do canal',created_at}])
        resolve({data,error:table === failure ? {message:'erro'} : null})
      }
      return q
    },
  }
}

test('backup beta exige e-mail confirmado e exclui identidades com login só por nome', async () => {
  assert.equal(eligibleForBetaBackup(account,account.id),true)
  for (const bad of [
    {...account, email:'beta+abc@BETA.VISIONX.TEST'},
    {...account, email_confirmed_at:null},
    {...account, user_metadata:{is_beta:true}},
    {...account, id:id(8)},
    {...account, app_metadata:{},user_metadata:account.app_metadata},
    {...account, app_metadata:{vision_backup:{plan:'pro', until:'2020-01-01T00:00:00Z'}}},
  ]) {
    const c=client(bad)
    assert.equal(eligibleForBetaBackup(bad,account.id),false)
    await assert.rejects(createBetaArchive({client:c,accountId:account.id,startAt}).exportSnapshot(),/e-mail confirmado/)
    assert.equal(c.calls.length,0)
  }
})

test('backup lê fontes delimitadas, cifra e restaura sem recriar mensagens no servidor', async () => {
  assert.equal(eligibleForBetaBackup(undefined,undefined),false)
  const c=client()
  const original=createBetaArchive({client:c,accountId:account.id,startAt,indexedDB:new IDBFactory()})
  const payload=await original.exportSnapshot(new AbortController().signal)
  assert.ok(c.calls.some(call=>call[0]==='direct_messages' && call[1]==='or' && call[2].includes(account.id)))
  assert.ok(c.calls.some(call=>call[0]==='messages' && call[1]==='is' && call[2]==='attachment_path'))
  assert.equal(c.calls.filter(call=>call[1]==='gte' && call[2]==='created_at').length,2)
  const recoveryKey=generateBackupRecoveryKey()
  const encrypted=await sealBackup({accountId:account.id,payload,recoveryKey})
  await assert.rejects(openBackup({accountId:id(4),encrypted,recoveryKey}))
  const dest=createBetaArchive({client:c,accountId:account.id,startAt,indexedDB:new IDBFactory()})
  const restored=await openBackup({accountId:account.id,encrypted,recoveryKey})
  const queryCount=c.calls.length
  await dest.mergeSnapshot(restored)
  await dest.mergeSnapshot(restored)
  assert.equal(c.calls.length,queryCount)
  assert.deepEqual((await dest.list()).map(r=>r.text),['mensagem privada','mensagem do canal'])
  await assert.rejects(dest.mergeSnapshot(new TextEncoder().encode(JSON.stringify({version:1,account:account.id,messages:[]}))),/não foi criada no beta/)
})

test('erro no carregamento impede uma cópia parcial silenciosa', async () => {
  await assert.rejects(createBetaArchive({client:client(account,'messages'),accountId:account.id,startAt}).exportSnapshot(),/Nenhuma cópia/)
})

test('aceita concessão Pro ativa e rejeita plano ausente, expirado ou e-mail não confirmado', () => {
  assert.equal(eligibleForBetaBackup({...account, app_metadata:{vision_backup:{plan:'pro', until:'2099-01-01T00:00:00Z'}}}, account.id), true)
  assert.equal(eligibleForBetaBackup({...account, app_metadata:{}}, account.id), false)
  assert.equal(eligibleForBetaBackup({...account, app_metadata:{vision_backup:{plan:'plus', until:'2020-01-01T00:00:00Z'}}}, account.id), false)
  assert.equal(eligibleForBetaBackup({...account, email_confirmed_at:null}, account.id), false)
})

test('recusa histórico acima do limite sem gerar cópia parcial', async () => {
  const rows = Array.from({length:251}, (_, index) => ({
    id:id(index + 100), sender_id:id(2), recipient_id:id(1), content:'mensagem', created_at,
  }))
  await assert.rejects(
    createBetaArchive({client:client(account, null, {direct_messages:rows}), accountId:account.id, startAt}).exportSnapshot(),
    /excede o limite/
  )
})

test('vincula a restauração à conta e não aceita arquivo adulterado', async () => {
  const payload = new TextEncoder().encode(JSON.stringify({version:1, account:account.id, source:'beta-text-v1', messages:[]}))
  const key = generateBackupRecoveryKey()
  const encrypted = await sealBackup({accountId:account.id, payload, recoveryKey:key})
  const tampered = encrypted.slice()
  tampered[tampered.length - 1] ^= 1
  await assert.rejects(openBackup({accountId:account.id, encrypted:tampered, recoveryKey:key}), /Não foi possível restaurar/)
  const other = {...account, id:id(8)}
  const isolated = createBetaArchive({client:client(other), accountId:other.id, startAt, indexedDB:new IDBFactory()})
  await assert.rejects(isolated.mergeSnapshot(payload), /não pertence/)
})



