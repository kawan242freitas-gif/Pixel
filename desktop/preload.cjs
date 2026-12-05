const { contextBridge, ipcRenderer } = require('electron')
const name = 'vision:cinema-capture'
const command = (action, arg) => ipcRenderer.invoke(name, action, arg)
contextBridge.exposeInMainWorld('polcordDesktop', {
  isDesktop: true,
  prepareCinema: () => command('prepare'),
  armCinemaCapture: () => ipcRenderer.sendSync(name + ':arm') === true,
  showCinema: () => command('show'),
  navigateCinema: url => command('navigate', url),
  cinemaBack: () => command('back'),
  cinemaForward: () => command('forward'),
  cinemaReload: () => command('reload'),
  stopCinema: () => command('stop'),
  onCinemaClosed: callback => {
    const listener = () => callback()
    ipcRenderer.on(name + ':closed', listener)
    return () => ipcRenderer.removeListener(name + ':closed', listener)
  },
})
