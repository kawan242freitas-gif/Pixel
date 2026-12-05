import { ID, newIdentity } from './envelopes.js'

function withStore(indexedDB, op) {
  return new Promise((resolve, reject) => {
    const conn = indexedDB.open('vision-x-pilot-devices', 1)
    conn.onupgradeneeded = () => conn.result.createObjectStore('accounts')
    conn.onerror = () => reject(conn.error)
    conn.onsuccess = () => {
      const db = conn.result
      const tx = db.transaction('accounts', 'readwrite')
      let result
      tx.onabort = () => { db.close(); reject(tx.error || new Error('Não foi possível salvar a identidade.')) }
      tx.oncomplete = () => { db.close(); resolve(result) }
      op(tx.objectStore('accounts'), value => { result = value })
    }
  })
}
export async function openDeviceStore(accountId, indexedDB = globalThis.indexedDB) {
  if (!ID.test(accountId)) throw new Error('Conta inválida.')
  const fresh = await newIdentity(accountId)
  const identity = await withStore(indexedDB, (store, done) => {
    const r = store.get(accountId)
    r.onsuccess = () => {
      if (!r.result) store.add({ identity: fresh, pins: {} }, accountId)
      done(r.result?.identity || fresh)
    }
  })
  return {
    identity,
    pins: () => withStore(indexedDB, (store, done) => {
      const r = store.get(accountId)
      r.onsuccess = () => done(r.result?.pins || {})
    }),
    pin: (id, code) => withStore(indexedDB, (store) => {
      const r = store.get(accountId)
      r.onsuccess = () => { const v=r.result; v.pins[id]=code; store.put(v,accountId) }
    }),
  }
}
