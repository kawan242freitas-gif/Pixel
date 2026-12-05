const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { installCinemaCapture, CHANNEL } = require('./cinema-capture.cjs')

function fixture() {
  const origin = 'https://vision-qa.invalid'
  const frame = { url: origin + '/' }
  frame.top = frame
  const host = Object.assign(new EventEmitter(), { mainFrame: frame, isDestroyed: () => false, send() {},
    session: { setDisplayMediaRequestHandler(fn) { this.capture = fn } } })
  const guestSession = { setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, on() {} }
  const ipcMain = new EventEmitter()
  ipcMain.handle = (name, handler) => { ipcMain.handler = handler }
  ipcMain.removeHandler = () => {}
  let win
  class BrowserWindow extends EventEmitter {
    constructor(opts) {
      super()
      win = this
      this.options = opts
      const guestFrame = { url: '' }; guestFrame.top = guestFrame
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: guestFrame, isDestroyed: () => !!this.destroyed, getURL: () => guestFrame.url, setWindowOpenHandler() {},
      })
    }
    async loadURL(url) { this.webContents.mainFrame.url = url }
    show() { this.shown = true }
    isDestroyed() { return !!this.destroyed }
    destroy() { this.destroyed = true; this.emit('closed') }
  }
  installCinemaCapture({ win: { webContents: host }, BrowserWindow, ipcMain, guestSession, appOrigin: origin })
  const command = (action, value) => ipcMain.handler({ sender: host, senderFrame: frame }, action, value)
  const arm = (senderFrame = frame) => {
    const event = { sender:host, senderFrame }
    ipcMain.emit(CHANNEL + ':arm', event)
    return event.returnValue
  }
  const capture = (overrides = {}) => {
    let result
    host.session.capture({ frame, securityOrigin: origin, userGesture: true, videoRequested: true, audioRequested: true, ...overrides }, data => { result = data })
    return result
  }
  return { arm, command, capture, window: () => win, origin, frame }
}

test('desktop gives one user-activated grant of only the Cinema window, with guest audio', async () => {
  const f = fixture()
  assert.equal(f.arm(), false)
  assert.equal(await f.command('prepare'), true)
  assert.equal(f.window().options.show, false)
  assert.equal(f.window().options.webPreferences.sandbox, true)
  assert.equal(await f.command('show'), false)
  assert.equal(f.arm(), true)
  const granted = f.capture()
  assert.equal(granted.video, f.window().webContents.mainFrame)
  assert.equal(granted.audio, granted.video)
  assert.notEqual(granted.video, f.frame)
  assert.equal(granted.enableLocalEcho, true)
  assert.equal(f.capture(), null)
  assert.equal(await f.command('show'), true)
  assert.equal(f.window().shown, true)
  assert.equal(await f.command('navigate', 'file:///test'), false)
  assert.equal(await f.command('navigate', 'https://example.test/'), true)
  assert.equal(f.arm(), false)
  assert.equal(await f.command('stop'), true)
  assert.equal(f.window().destroyed, true)
})

test('desktop refuses untrusted frames, unarmed and stale requests', async () => {
  const f = fixture()
  await f.command('prepare')
  assert.equal(f.arm({url:f.origin + '/'}), false)
  assert.equal(f.capture(), null)
  assert.equal(f.arm(), true)
  assert.equal(f.capture({ userGesture:false }), null)
  assert.equal(f.capture(), null)
  assert.equal(f.arm(), true)
  f.window().webContents.mainFrame.url = 'https://other.test/'
  assert.equal(f.capture(), null)
})
