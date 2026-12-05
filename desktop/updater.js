/*
  Atualização automática (Windows instalado e Mac), no estilo da Steam: o app se atualiza sozinho,
  sem o instalador aparecer de novo.
  - Ao abrir: janelinha "Procurando atualizações…". Tendo versão nova, baixa (com barra de progresso),
    instala em silêncio e reabre já atualizado. Sem internet ou servidor lento, abre normal.
  - Aberto na bandeja: procura de tempos em tempos e baixa em segundo plano; quando fica pronta,
    avisa e instala ao reiniciar (ou ao sair do POLCORD), sem derrubar ninguém de uma call.
  As versões novas vêm do GitHub Actions (.github/workflows/desktop.yml), publicadas no B2 e entregues
  pelo servidor do POLCORD (/api/desktop-update/win e /mac). Windows: electron-updater. Mac: atualizador
  próprio (mac-update.js), porque o do Electron não aceita app sem a assinatura paga da Apple.
*/
const { app, BrowserWindow, Notification } = require('electron');
const path = require('node:path');
const mac = require('./mac-update');

// Pacotes da Microsoft Store são atualizados pela própria Store. O feed genérico
// continua exclusivo ao instalador NSIS para evitar dois atualizadores concorrentes.
const isWin = process.platform === 'win32' && app.isPackaged && !process.windowsStore;
const isMac = mac.canUpdate();
const enabled = isWin || isMac;
// O GitHub Release é publicado pela mesma alteração que atualiza o site na Vercel.
// Instalações antigas ainda usam o feed Railway até receberem este bootstrap.
const FEED = process.env.POLCORD_UPDATE_FEED || 'https://github.com/kawan242freitas-gif/Pixel/releases/latest/download';
const EVERY = 30 * 60 * 1000; // procura de novo a cada 30 minutos (com o app aberto o dia todo na bandeja)

let updater = null;
let starting = true;
let ready = false;
let onReadyCb = () => {};
let staged = null; // Mac: app novo já baixado, esperando reiniciar

function get() {
  if (!updater) {
    updater = require('electron-updater').autoUpdater;
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.logger = null;
    updater.setFeedURL({ provider: 'generic', url: FEED, useMultipleRangeRequest: false });
  }
  return updater;
}

const mb = (b) => `${Math.round(b / 1024 / 1024)} MB`;

/** Ao abrir o app. Resolve quando o POLCORD pode abrir; se houver atualização, instala e reabre sozinho. */
function checkAtStartup() {
  if (!enabled) { starting = false; return Promise.resolve(); }
  return isMac ? macStartup() : winStartup();
}

function openSplash() {
  const splash = new BrowserWindow({
    width: 300, height: 320, frame: false, resizable: false, maximizable: false, show: false, center: true,
    backgroundColor: '#000000', title: 'POLCORD', icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  splash.loadFile(path.join(__dirname, 'splash.html'));
  splash.once('ready-to-show', () => splash.show());
  const send = (s) => { if (!splash.isDestroyed()) splash.webContents.send('splash:status', s); };
  return { splash, send };
}

function winStartup() {
  const u = get();
  const { splash, send } = openSplash();
  return new Promise((resolve) => {
    let stall;
    const wait = (ms) => { clearTimeout(stall); stall = setTimeout(open, ms); };
    const handlers = {
      'update-not-available': () => open(),
      error: () => open(),
      'update-available': (info) => { wait(30_000); send({ text: 'Baixando atualização…', percent: 0, info: `Versão ${info.version}` }); },
      'download-progress': (p) => { wait(30_000); send({ text: 'Baixando atualização…', percent: p.percent, info: `${mb(p.transferred)} de ${mb(p.total)}` }); },
      'update-downloaded': () => {
        stop();
        send({ text: 'Atualizando…', info: 'O POLCORD já vai abrir' });
        setTimeout(() => u.quitAndInstall(true, true), 700); // instala em silêncio e reabre
      },
    };
    function stop() {
      clearTimeout(stall);
      for (const [e, h] of Object.entries(handlers)) u.off(e, h);
    }
    // abre o POLCORD normal (se um download ficou pela metade, ele continua em segundo plano)
    function open() {
      stop();
      starting = false;
      if (!splash.isDestroyed()) splash.destroy();
      resolve();
    }
    for (const [e, h] of Object.entries(handlers)) u.on(e, h);
    wait(10_000); // servidor sem responder: não segura o app
    u.checkForUpdates().catch(open);
  });
}

function macStartup() {
  mac.cleanLeftovers();
  const { splash, send } = openSplash();
  const ctl = new AbortController();
  let stall;
  const wait = (ms) => { clearTimeout(stall); stall = setTimeout(() => ctl.abort(), ms); };
  const open = () => {
    clearTimeout(stall);
    starting = false;
    if (!splash.isDestroyed()) splash.destroy();
  };
  const aborted = new Promise((_, rej) => ctl.signal.addEventListener('abort', () => rej(new Error('tempo esgotado'))));
  aborted.catch(() => {});
  return (async () => {
    try {
      wait(10_000); // servidor sem responder: não segura o app
      const update = await Promise.race([mac.check(), aborted]);
      if (!update) return open();
      wait(30_000);
      send({ text: 'Baixando atualização…', percent: 0, info: `Versão ${update.version}` });
      const newApp = await mac.download(update, (p) => {
        wait(30_000);
        send({ text: 'Baixando atualização…', percent: p.percent, info: `${mb(p.transferred)} de ${mb(p.total)}` });
      }, ctl.signal);
      clearTimeout(stall);
      send({ text: 'Atualizando…', info: 'O POLCORD já vai abrir' });
      const target = await mac.swap(newApp);
      mac.relaunch(target);
      await new Promise(() => {}); // o app está fechando
    } catch {
      open(); // qualquer problema: abre normal, na versão de antes
    }
  })();
}

/** Com o app aberto: procura de tempos em tempos e avisa quando a atualização estiver pronta. */
function watch(onReady) {
  if (!enabled) return;
  onReadyCb = onReady;
  if (isMac) return macWatch();
  const u = get();
  u.on('error', () => {});
  u.on('update-downloaded', () => {
    if (starting || ready) return;
    notifyReady();
  });
  setInterval(() => { if (!ready) u.checkForUpdates().catch(() => {}); }, EVERY);
}

function notifyReady() {
  ready = true;
  onReadyCb();
  const n = new Notification({ title: 'Atualização do POLCORD pronta', body: 'Clique para reiniciar e atualizar (leva poucos segundos).' });
  n.on('click', install);
  n.show();
}

/** Mac com o app aberto: baixa em segundo plano; troca ao reiniciar pelo aviso ou ao sair do POLCORD. */
function macWatch() {
  let busy = false;
  const tick = async () => {
    if (busy || ready) return;
    busy = true;
    try {
      const update = await mac.check();
      if (update) { staged = await mac.download(update); notifyReady(); }
    } catch { /* tenta de novo mais tarde */ }
    busy = false;
  };
  setInterval(tick, EVERY);
  // saindo do POLCORD com a atualização baixada: troca antes de fechar (abre já novo da próxima vez)
  let swapping = false;
  app.on('before-quit', (e) => {
    if (!staged || swapping) return;
    e.preventDefault();
    swapping = true;
    mac.swap(staged).catch(() => {}).finally(() => { staged = null; app.exit(0); });
  });
}

/** Reinicia já atualizado. */
function install() {
  if (!ready) return;
  if (!isMac) return get().quitAndInstall(true, true);
  const s = staged;
  staged = null;
  mac.swap(s).then(mac.relaunch, () => { ready = false; onReadyCb(); });
}

module.exports = { checkAtStartup, watch, install, isReady: () => ready, isStarting: () => starting };
