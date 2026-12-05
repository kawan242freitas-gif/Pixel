/*
  Ponte mínima entre o site e o app (o site continua sem acesso ao computador):
  - window.polcordDesktop: avisa que é o app e permite trazer a janela para frente (clique numa notificação);
  - seletor de tela: lista as telas/janelas e devolve a escolhida.
*/
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('polcordDesktop', {
  listRunningProcesses: () => ipcRenderer.invoke('app:running-processes'),
  listInstalledGames: () => ipcRenderer.invoke('app:installed-games'),
  launchGame: id => ipcRenderer.invoke('app:launch-game', id),
  foregroundProcess: () => ipcRenderer.invoke('app:foreground-process'),
  cursorPosition: () => ipcRenderer.invoke('app:cursor-position'),
  gameIcon: name => ipcRenderer.invoke('app:game-icon', name),
  saveNativeNoiseMode: (enabled) => ipcRenderer.invoke("app:save-native-noise", enabled),
  discordTemplate: (code) => ipcRenderer.invoke('app:discord-template', code),
  isDesktop: true,
  platform: process.platform,
  webview: true, // abre qualquer site dentro da aba Atividade (<webview>)
  focus: () => ipcRenderer.send('app:focus'),
  // janela sem moldura: a barra de título é da página e os botões do Windows seguem as cores do tema
  titleBar: true,
  setTitleBarColors: (color, symbolColor) => ipcRenderer.send('app:titlebar', { color, symbolColor }),
  // notificação nativa do sistema (funciona com a janela fechada na bandeja)
  notify: (n) => ipcRenderer.send('app:notify', n),
  onNotifyClick: (cb) => ipcRenderer.on('app:notify-click', (_e, id) => cb(id)),
  // saída de áudio escolhida no POLCORD (nome do aparelho): o app manda a música do YouTube para ela também
  setAudioOutput: (label) => ipcRenderer.send('app:audio-output', label),
  // aceleração de vídeo (placa de vídeo): ligada? / desligar ou ligar (o app reabre)
  getGpu: () => ipcRenderer.invoke('app:gpu'),
  setGpu: (on) => ipcRenderer.send('app:gpu-set', on),
  // navegador compartilhado: a próxima captura de tela é a página deste <webview> (id do webContents dele)
  shareBrowser: (webContentsId) => ipcRenderer.invoke('browser:share', webContentsId),
  // a pessoa mexeu dentro de um navegador da Atividade (id do webContents dele)
  onBrowserInput: (cb) => { const f = (_e, id) => cb(id); ipcRenderer.on('browser:input', f); return () => ipcRenderer.removeListener('browser:input', f); },
  // opções escolhidas no seletor de tela (resolução, fps, otimização e áudio)
  takeShareOptions: () => ipcRenderer.invoke('app:take-share-options'),
});

// janelinha de atualização ao abrir o app
contextBridge.exposeInMainWorld('polcordSplash', {
  onStatus: (cb) => ipcRenderer.on('splash:status', (_e, s) => cb(s)),
});

contextBridge.exposeInMainWorld('polcordPicker', {
  list: () => ipcRenderer.invoke('picker:list'),
  choose: (id, options) => ipcRenderer.send('picker:choose', id, options),
});
