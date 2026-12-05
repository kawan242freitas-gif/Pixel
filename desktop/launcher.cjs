// Standalone QA launcher for the Windows flow. Not a replacement for the installed app.
const { app, BrowserWindow, ipcMain, session } = require('electron')
const path = require('node:path')
const { installCinemaCapture, PARTITION } = require('./cinema-capture.cjs')
const rawUrl = process.env.VISION_X_URL || 'http://127.0.0.1:5173'
const url = new URL(rawUrl)
if (url.username || url.password || (url.protocol !== 'https:' && !['http://127.0.0.1:5173', 'http://localhost:5173'].includes(url.origin))) throw new Error('Use the HTTPS URL of a trusted Vision X build.')
app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1400, height: 920,
    title: 'Vision X · Cinema QA',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), partition: 'persist:vision-cinema-qa-app', nodeIntegration: false, contextIsolation: true, sandbox: true },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, target) => {
    if (new URL(typeof target === 'string' ? target : event.url).origin !== url.origin) event.preventDefault()
  })
  win.webContents.session.setPermissionCheckHandler((_wc, name, requestingOrigin) =>
    requestingOrigin === url.origin && ['media', 'display-capture', 'fullscreen'].includes(name))
  win.webContents.session.setPermissionRequestHandler((wc, name, cb, details) => {
    const requestingUrl = details?.requestingUrl || wc?.getURL()
    let trusted = false
    try { trusted = new URL(requestingUrl).origin === url.origin } catch {}
    cb(wc === win.webContents && details?.isMainFrame !== false && trusted && ['media', 'display-capture', 'fullscreen'].includes(name))
  })
  installCinemaCapture({ win, ipcMain, BrowserWindow, guestSession: session.fromPartition(PARTITION), appOrigin: url.origin })
  void win.loadURL(url.href)
})
app.on('window-all-closed', () => app.quit())
