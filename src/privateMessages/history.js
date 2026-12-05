// Local store for verified, decrypted text DMs. This module does not fetch old server history.
const DB = 'vision-x-private-dms'
const STORE = 'messages'
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i
const decoder = new TextDecoder('utf-8', { fatal: true })
const encoder = new TextEncoder()

function identifier(value) {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error('Identificador de histórico inválido.')
  return value.toLowerCase()
}

function cleanMessage(account, row) {
  if (!row || typeof row !== 'object') throw new Error('Mensagem inválida.')
  const id = identifier(row.id)
  const sender = identifier(row.sender)
  const recipient = identifier(row.recipient)
  const kind = row.kind ?? 'dm'
  if (!['dm','channel'].includes(kind) || (kind === 'dm' && (sender === recipient || ![sender, recipient].includes(account)))) throw new Error('A mensagem não pertence a esta conta.')
  if (typeof row.text !== 'string' || !row.text.length || row.text.length > 4000) throw new Error('Texto de mensagem inválido.')
  if (!Number.isSafeInteger(row.sentAt) || row.sentAt < 0 || row.sentAt > 8_640_000_000_000_000) throw new Error('Data de mensagem inválida.')
  return { account, id, sender, recipient, ...(row.kind ? { kind } : {}), text: row.text, sentAt: row.sentAt }
}
function sameMessage(a, b) {
  return a.text === b.text && a.sender === b.sender && a.recipient === b.recipient && a.sentAt === b.sentAt && (a.kind || 'dm') === (b.kind || 'dm')
}
function openDB(indexedDB, databaseName) {
  if (!indexedDB) throw new Error('O armazenamento local não está disponível.')
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: ['account', 'id'] })
      store.createIndex('account', 'account')
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}
async function transact(indexedDB, databaseName, mode, action) {
  const db = await openDB(indexedDB, databaseName)
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      let value, reason
      tx.oncomplete = () => resolve(value)
      tx.onabort = () => reject(reason || tx.error || new Error('A operação local foi interrompida.'))
      const abort = error => { reason = error; tx.abort() }
      try { action(tx.objectStore(STORE), next => { value = next }, abort) }
      catch (error) { abort(error) }
    })
  } finally { db.close() }
}

export function createPrivateHistory({ accountId, indexedDB = globalThis.indexedDB, databaseName = DB }) {
  const account = identifier(accountId)
  async function insert(messages) {
    const rows = messages.map(row => cleanMessage(account, row))
    await transact(indexedDB, databaseName, 'readwrite', (store, _done, abort) => {
      function next(i) {
        if (i === rows.length) return
        const row = rows[i]
        const found = store.get([row.account, row.id])
        found.onsuccess = () => {
          if (found.result) {
            if (!sameMessage(found.result, row)) abort(new Error('O backup contém uma mensagem que conflita com o histórico local.'))
            else next(i + 1)
            return
          }
          const written = store.add(row)
          written.onsuccess = () => next(i + 1)
        }
      }
      next(0)
    })
  }
  async function list() {
    const result = await transact(indexedDB, databaseName, 'readonly', (store, done) => {
      const request = store.index('account').getAll(account)
      request.onsuccess = () => done(request.result)
    })
    return result.sort((a, b) => a.sentAt - b.sentAt || a.id.localeCompare(b.id))
      .map(({ account: _partition, ...row }) => row)
  }
  return {
    save: row => insert([row]),
    list,
    async exportSnapshot() {
      return encoder.encode(JSON.stringify({ version: 1, account, messages: await list() }))
    },
    async mergeSnapshot(bytes) {
      if (!(bytes instanceof Uint8Array) || bytes.byteLength > 4 * 1024 * 1024) throw new Error('Histórico de backup inválido.')
      let snapshot
      try { snapshot = JSON.parse(decoder.decode(bytes)) } catch { throw new Error('Histórico de backup inválido.') }
      if (snapshot?.version !== 1 || snapshot.account !== account || !Array.isArray(snapshot.messages) || snapshot.messages.length > 25_000) {
        throw new Error('O histórico não pertence a esta conta ou versão do Vision X.')
      }
      await insert(snapshot.messages)
    },
  }
}



