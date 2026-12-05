const DATABASE = 'vision-x-post-media'
const STORE = 'media'

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB indisponível')); return }
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function mediaRequest(method, key, value) {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, method === 'get' ? 'readonly' : 'readwrite')
      const request = method === 'put' ? transaction.objectStore(STORE).put(value, key)
        : method === 'delete' ? transaction.objectStore(STORE).delete(key)
          : transaction.objectStore(STORE).get(key)
      let result
      request.onsuccess = () => { result = request.result }
      request.onerror = () => reject(request.error)
      transaction.oncomplete = () => resolve(result)
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally { database.close() }
}

export const savePostMedia = (key, blob) => mediaRequest('put', key, blob)
export const loadPostMedia = (key) => mediaRequest('get', key)
export const deletePostMedia = (key) => mediaRequest('delete', key)

export function serializePosts(posts) {
  return JSON.stringify(posts.map((post) => ({
    ...post,
    attachment: post.attachment ? {
      ...post.attachment,
      file: undefined,
      url: post.attachment.mediaKey ? undefined : post.attachment.url,
    } : null,
  })))
}
