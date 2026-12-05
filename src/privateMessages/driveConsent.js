export function requestDriveToken({ consentUrl, windowRef = window, signal }) {
  signal?.throwIfAborted()
  const url = new URL(consentUrl)
  if (url.protocol !== 'https:' || url.origin === windowRef.location.origin || url.username || url.password) {
    throw new Error('Configure a autorização do Drive numa origem HTTPS separada.')
  }
  const nonce = crypto.randomUUID()
  url.hash = nonce
  const popup = windowRef.open(url.href, '_blank', 'popup,width=560,height=720')
  if (!popup) throw new Error('Permita a janela de autorização do Google Drive.')
  return new Promise((resolve,reject) => {
    let acknowledged = false
    let settled = false
    const abort = () => finish('Autorização do Google cancelada.')
    function finish(error, token) {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', abort)
      windowRef.removeEventListener('message', handle)
      windowRef.clearInterval(poll)
      windowRef.clearTimeout(timeout)
      if (!popup.closed) popup.close()
      if (error) reject(new Error(error))
      else resolve(token)
    }
    function handle(event) {
      if (event.origin !== url.origin || event.source !== popup || event.data?.nonce !== nonce) return
      if (event.data.type === 'vision-x-drive-ready') {
        popup.postMessage({ type: 'vision-x-drive-init', nonce }, url.origin)
        acknowledged = true
        return
      }
      if (!acknowledged) return
      if (event.data.type === 'vision-x-drive-token' && typeof event.data.token === 'string' && !!event.data.token) {
        finish(null,event.data.token)
      } else if (event.data.type === 'vision-x-drive-error') finish(event.data.code === 'popup' ? 'O navegador não abriu a janela do Google. Tente no Safari ou Chrome.' : 'O Google não autorizou o backup.')
    }
    const poll = windowRef.setInterval(() => { if (popup.closed) finish('Autorização do Google cancelada.') }, 500)
    const timeout = windowRef.setTimeout(() => finish('Tempo limite da autorização do Google.'), 120_000)
    windowRef.addEventListener('message',handle)
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()
  })
}



