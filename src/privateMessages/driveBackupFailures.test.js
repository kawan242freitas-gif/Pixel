import test from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory } from 'fake-indexeddb'
import { generateBackupRecoveryKey } from './backup.js'
import { createPrivateHistory } from './history.js'
import { listDriveBackups, restoreDriveBackup, uploadDriveBackup } from './driveBackup.js'

const a = '00000000-0000-4000-8000-000000000001'
const b = '00000000-0000-4000-8000-000000000002'
const m1 = { id:'00000000-0000-4000-8000-000000000011', sender:a, recipient:b, text:'Mensagem fictícia antiga', sentAt:1 }
const m2 = { ...m1,id:'00000000-0000-4000-8000-000000000012',text:'Mensagem fictícia do backup',sentAt:2 }
const accessToken='qa-token'
function driveFixture() {
  const files = new Map()
  let next=1, failure=''
  const fetchFn = async (url, options) => {
    if (options.method==='POST') {
      if (failure==='offline') throw new TypeError('Failed to fetch')
      if (failure==='denied') return new Response(null,{status:403})
      if (failure==='timeout') throw new DOMException('Timed out','TimeoutError')
      const raw=Buffer.from(await options.body.arrayBuffer())
      const id='id-'+next++
      files.set(id,{bytes:raw.subarray(raw.indexOf('VXBACKUP'),raw.lastIndexOf('\r\n--vision-x-')),appProperties:{vxOwner:/"vxOwner":"([a-f0-9]+)"/.exec(raw.toString())?.[1]}})
      return Response.json({id})
    }
    if (url.includes('?alt=media')) return new Response(files.get(url.split('/').at(-1).split('?')[0])?.bytes)
    return Response.json({files:[...files].map(([id,file])=>({id,appProperties:file.appProperties}))})
  }
  return { fetchFn, fail:value => {failure=value} }
}
async function setup() {
  const older=createPrivateHistory({accountId:a,indexedDB:new IDBFactory()})
  const newer=createPrivateHistory({accountId:a,indexedDB:new IDBFactory()})
  await older.save(m1); await newer.save(m2)
  const recoveryKey=generateBackupRecoveryKey()
  const drive=driveFixture()
  const req={fetchFn:drive.fetchFn,accessToken,accountId:a,recoveryKey}
  const {id:fileId}=await uploadDriveBackup({...req,payload:await newer.exportSnapshot()})
  return {older,newer,req:{...req,fileId},drive}
}
test('wrong key and wrong Vision account leave all current local messages untouched', async () => {
  const {older,req}=await setup()
  for (const change of [{recoveryKey:generateBackupRecoveryKey()},{accountId:b}]) {
    await assert.rejects(async()=>older.mergeSnapshot(await restoreDriveBackup({...req,...change})),/chave, a conta/)
    assert.deepEqual(await older.list(),[m1])
  }
  await older.mergeSnapshot(await restoreDriveBackup(req))
  assert.deepEqual(await older.list(),[m1,m2])
})
test('offline, revoked or timed-out upload does not replace the last good Drive copy', async () => {
  const {older,newer,req,drive}=await setup()
  for (const [mode,message] of [['offline',/Confira sua internet/],['denied',/autorização/],['timeout',/foi interrompida/]]) {
    drive.fail(mode)
    await assert.rejects(uploadDriveBackup({...req,payload:await newer.exportSnapshot()}),message)
    assert.deepEqual((await listDriveBackups(req)).files,[{id:req.fileId}])
  }
  await older.mergeSnapshot(await restoreDriveBackup(req))
  assert.deepEqual(await older.list(),[m1,m2])
})


test('new Drive entries are filtered by Vision account; older backups remain available', async () => {
  const { req, newer } = await setup()
  let ownerTag
  await uploadDriveBackup({...req,payload:await newer.exportSnapshot(),fetchFn:async (_url,options)=>{
    const body=await options.body.text()
    ownerTag = /"vxOwner":"([a-f0-9]{64})"/.exec(body)?.[1]
    assert.ok(ownerTag)
    assert.ok(!body.includes(a))
    return Response.json({id:'owner-only'})
  }})
  const fetchFn=async()=>Response.json({nextPageToken:'p2',files:[
    {id:'owner-only',appProperties:{vxOwner:ownerTag}},
    {id:'someone-else',appProperties:{vxOwner:'another-account'}},
    {id:'older-format'},
  ]})
  const own=await listDriveBackups({...req,fetchFn})
  assert.deepEqual(own.files,[{id:'owner-only'},{id:'older-format',legacy:true}])
  assert.equal(own.nextPageToken,'p2')
  assert.deepEqual((await listDriveBackups({...req,accountId:b,fetchFn})).files,[{id:'older-format',legacy:true}])
})
