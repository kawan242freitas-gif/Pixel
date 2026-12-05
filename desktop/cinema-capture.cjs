// Native Cinema browser; capture only its separate top-level WebContents.
const CHANNEL = 'vision:cinema-capture'
const PARTITION = 'vision-cinema'

function parsed(url) {
  try { return new URL(url) } catch { return null }
}
function https(url) {
  const p = parsed(url)
  return !!p && p.protocol === 'https:' && !p.username && !p.password
}
function installCinemaCapture({ win, BrowserWindow, ipcMain, guestSession, appOrigin, fallback }) {
  const host = win.webContents
  const origin = new URL(appOrigin).origin
  if (new URL(origin).protocol !== 'https:' && !['http://localhost:5173', 'http://127.0.0.1:5173'].includes(origin)) throw new Error('Use a trusted Vision X origin.')
  const lobby = origin + '/cinema-pronto.html'
  let guest = null
  let starting = null
  let ticket = null
  let granted = false

  function trusted(frame) {
    return !!frame && !frame.detached && !host.isDestroyed() && frame === host.mainFrame && parsed(frame.url)?.origin === origin
  }
  function active() { return guest && !guest.isDestroyed() && !guest.webContents.isDestroyed() }
  function stop() {
    ticket = null
    granted = false
    if (active()) guest.destroy()
    guest = null
  }
  guestSession.setPermissionRequestHandler((_contents, _permission, cb) => cb(false))
  guestSession.setPermissionCheckHandler(() => false)
  guestSession.on('will-download', event => event.preventDefault())

  function prepare() {
    if (active()) return starting || Promise.resolve(guest.webContents.getURL() === lobby)
    const window = new BrowserWindow({
      show: false, width: 1100, height: 720, parent: win, title: 'Vision X · Cinema',
      backgroundColor: '#101018', autoHideMenuBar: true,
      webPreferences: { session: guestSession, contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, backgroundThrottling: false },
    })
    guest = window
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    const guard = (event, details) => {
      const url = typeof details === 'string' ? details : details?.url || event.url
      if (!https(url)) event.preventDefault()
    }
    window.webContents.on('will-navigate', guard)
    window.webContents.on('will-redirect', guard)
    window.webContents.on('page-title-updated', event => event.preventDefault())
    window.once('closed', () => {
      if (guest !== window) return
      guest = null
      ticket = null
      granted = false
      if (trusted(host.mainFrame)) host.send(CHANNEL + ':closed')
    })
    starting = window.loadURL(lobby).then(() => guest === window && active(), () => false)
      .finally(() => { if (guest === window) starting = null })
    return starting
  }

  const command = async (event, action, parameter) => {
    if (event.sender !== host || !trusted(event.senderFrame)) return false
    if (action === 'prepare') return prepare()
    if (action === 'stop') { stop(); return true }
    if (!granted || !active()) return false
    if (action === 'show') { guest.show(); return true }
    if (action === 'navigate' && https(parameter)) {
      await guest.loadURL(parameter)
      return true
    }
    if (action === 'back') { guest.webContents.navigationHistory.goBack(); return true }
    if (action === 'forward') { guest.webContents.navigationHistory.goForward(); return true }
    if (action === 'reload') { guest.webContents.reload(); return true }
    return false
  }
  const arm = event => {
    if (event.sender !== host) return
    event.returnValue = false
    if (!trusted(event.senderFrame) || !active() || granted || guest.webContents.getURL() !== lobby) return
    ticket = { guest, frame: event.senderFrame, expiresAt: Date.now() + 3000 }
    event.returnValue = true
  }
  ipcMain.handle(CHANNEL, command)
  ipcMain.on(CHANNEL + ':arm', arm)
  host.session.setDisplayMediaRequestHandler((request, callback) => {
    if (!trusted(request.frame) || parsed(request.securityOrigin)?.origin !== origin) return callback(null)
    const candidate = ticket
    ticket = null
    if (!candidate) return fallback ? fallback(request, callback) : callback(null)
    if (candidate.frame !== request.frame || !request.userGesture || !request.videoRequested || Date.now() >= candidate.expiresAt || candidate.guest !== guest || !active() || guest.webContents.getURL() !== lobby) return callback(null)
    const frame = guest.webContents.mainFrame
    if (!frame || frame.detached || frame === request.frame || frame.top !== frame) return callback(null)
    try {
      callback({ video: frame, ...(request.audioRequested ? { audio: frame, enableLocalEcho: true } : {}) })
      granted = true
    } catch { callback(null) }
  })
  host.on('did-start-navigation', (_event, _url, sameDocument, mainFrame) => {
    if ((mainFrame ?? _event.isMainFrame) && !(sameDocument ?? _event.isSameDocument)) stop()
  })
  host.once('destroyed', () => {
    stop()
    ipcMain.removeHandler(CHANNEL)
    ipcMain.removeListener(CHANNEL + ':arm', arm)
  })
}
module.exports = { installCinemaCapture, PARTITION, CHANNEL }
