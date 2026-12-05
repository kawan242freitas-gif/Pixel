/*
  POLCORD para computador (Windows e Mac).
  Abre o POLCORD publicado (o mesmo de navegador e celular): todos conversam e entram nas mesmas calls,
  e as atualizações do site chegam sozinhas, sem reinstalar. O app acrescenta o que o navegador não tem:
  fica na bandeja ao fechar (continua avisando), contador no ícone, abrir junto com o computador e o
  seletor de tela para transmitir.
*/
const { app, BrowserWindow, Menu, Notification, Tray, desktopCapturer, dialog, ipcMain, nativeImage, screen, session, shell, systemPreferences, webContents, webFrameMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const updates = require('./updater');

const APP_URL = process.env.POLCORD_URL || 'https://polcord.vercel.app';
const ORIGIN = new URL(APP_URL).origin;
const TITLEBAR_H = 32;
const isMac = process.platform === 'darwin';
const ICON = path.join(__dirname, 'build', 'icon.png');

let win = null;
let tray = null;
let quitting = false;
let unread = 0;

// ---------- Aceleração de vídeo (placa de vídeo) ----------
/*
  Em alguns PCs com Windows, o driver da placa de vídeo faz o YouTube do app ficar preto e mudo (no navegador
  o mesmo vídeo toca). Dá para desligar a aceleração pela bandeja ou pelo aviso do player; vale ao reabrir.
*/
const SETTINGS = path.join(app.getPath('userData'), 'settings.json');
function readSettings() { try { return JSON.parse(fs.readFileSync(SETTINGS, 'utf8')); } catch { return {}; } }
function saveSettings(patch) { try { fs.writeFileSync(SETTINGS, JSON.stringify({ ...readSettings(), ...patch })); } catch { /* sem problema */ } }
const gpuOn = readSettings().gpu !== false;
if (!gpuOn) app.disableHardwareAcceleration();
/** Liga ou desliga a aceleração e reabre o app (só vale ao abrir). */
function setGpu(on) {
  if (on === gpuOn) return;
  saveSettings({ gpu: on });
  quitting = true;
  app.relaunch({ args: process.argv.slice(1).filter((a) => a !== '--hidden') });
  app.exit(0);
}
ipcMain.handle('app:gpu', () => gpuOn);
ipcMain.on('app:gpu-set', (_e, on) => setGpu(!!on));

const installedGameLaunchers = new Map();
function trustedMainFrame(event) {
  try { return event.sender === win?.webContents && event.senderFrame === win.webContents.mainFrame && new URL(event.senderFrame.url).origin === ORIGIN; }
  catch { return false; }
}
function acfValue(text, key) {
  return text.match(new RegExp(`"${key}"\\s+"([^"]+)"`, 'i'))?.[1]?.replace(/\\\\/g, '\\') || '';
}
function firstGameExecutable(folder) {
  if (!folder || !fs.existsSync(folder)) return '';
  const ignored = /^(unins|uninstall|crash|report|support|setup|launcher|unitycrashhandler)/i;
  const folders = [folder];
  try { folders.push(...fs.readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isDirectory()).slice(0, 30).map(entry => path.join(folder, entry.name))); } catch { return ''; }
  for (const current of folders) {
    try {
      const executable = fs.readdirSync(current, { withFileTypes: true }).find(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.exe') && !ignored.test(entry.name));
      if (executable) return path.join(current, executable.name);
    } catch { /* uma pasta protegida não impede a leitura das demais */ }
  }
  return '';
}
function steamPlaytimes() {
  const playtimes = new Map();
  const userdata = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam', 'userdata');
  let accounts = [];
  try { accounts = fs.readdirSync(userdata, { withFileTypes: true }).filter(entry => entry.isDirectory()); } catch { return playtimes; }
  for (const account of accounts) {
    try {
      const text = fs.readFileSync(path.join(userdata, account.name, 'config', 'localconfig.vdf'), 'utf8');
      for (const match of text.matchAll(/"(\d+)"\s*\{[^{}]*?"Playtime"\s+"(\d+)"[^{}]*\}/gis)) {
        const minutes = Number(match[2]);
        if (Number.isSafeInteger(minutes) && minutes >= 0 && minutes <= 10_000_000) playtimes.set(match[1], Math.max(playtimes.get(match[1]) || 0, minutes));
      }
    } catch { /* uma conta sem configuração não impede a leitura das demais */ }
  }
  return playtimes;
}
async function installedGames() {
  if (process.platform !== 'win32') return [];
  const games = new Map();
  const playtimes = steamPlaytimes();
  const steamRoots = new Set([path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam', 'steamapps')]);
  for (const root of [...steamRoots]) {
    try {
      const libraries = fs.readFileSync(path.join(root, 'libraryfolders.vdf'), 'utf8');
      for (const match of libraries.matchAll(/"path"\s+"([^"]+)"/gi)) steamRoots.add(path.join(match[1].replace(/\\\\/g, '\\'), 'steamapps'));
    } catch { /* a Steam pode não estar instalada */ }
  }
  for (const root of steamRoots) {
    let manifests = [];
    try { manifests = fs.readdirSync(root).filter(file => /^appmanifest_\d+\.acf$/i.test(file)); } catch { continue; }
    for (const manifest of manifests) {
      try {
        const text = fs.readFileSync(path.join(root, manifest), 'utf8');
        const appId = acfValue(text, 'appid');
        const name = acfValue(text, 'name').trim().slice(0, 100);
        const installDir = acfValue(text, 'installdir');
        if (!appId || !name) continue;
        games.set(`steam:${appId}`, { id: `steam:${appId}`, name, source: 'Steam', playtimeMinutes: playtimes.get(appId) ?? null, launch: `steam://rungameid/${appId}`, executable: firstGameExecutable(path.join(root, 'common', installDir)) });
      } catch { /* ignora somente o manifesto inválido */ }
    }
  }
  const epicRoot = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  let epicManifests = [];
  try { epicManifests = fs.readdirSync(epicRoot).filter(file => file.toLowerCase().endsWith('.item')); } catch { /* Epic pode não estar instalada */ }
  for (const manifest of epicManifests) {
    try {
      const item = JSON.parse(fs.readFileSync(path.join(epicRoot, manifest), 'utf8'));
      const name = String(item.DisplayName || '').trim().slice(0, 100);
      const appName = String(item.AppName || '');
      if (!name || !appName) continue;
      const id = `epic:${appName}`;
      const namespace = encodeURIComponent(item.CatalogNamespace || '');
      const catalog = encodeURIComponent(item.CatalogItemId || '');
      const launch = `com.epicgames.launcher://apps/${namespace}%3A${catalog}%3A${encodeURIComponent(appName)}?action=launch&silent=true`;
      games.set(id, { id, name, source: 'Epic Games', launch, executable: item.LaunchExecutable && item.InstallLocation ? path.join(item.InstallLocation, item.LaunchExecutable) : '' });
    } catch { /* ignora somente o manifesto inválido */ }
  }
  const result = [];
  installedGameLaunchers.clear();
  for (const game of [...games.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 80)) {
    let icon = null;
    try { if (game.executable && fs.existsSync(game.executable)) icon = (await app.getFileIcon(game.executable, { size: 'large' })).toDataURL(); } catch { /* o card usa um monograma quando não há ícone */ }
    installedGameLaunchers.set(game.id, game.launch);
    result.push({ id: game.id, name: game.name, source: game.source, playtimeMinutes: game.playtimeMinutes ?? null, icon });
  }
  return result;
}
ipcMain.handle('app:installed-games', async (event) => trustedMainFrame(event) ? installedGames() : []);
ipcMain.handle('app:launch-game', async (event, id) => {
  if (!trustedMainFrame(event) || typeof id !== 'string' || id.length > 160) return { ok: false, error: 'Jogo inválido.' };
  const launch = installedGameLaunchers.get(id);
  if (!launch) return { ok: false, error: 'Atualize a biblioteca e tente novamente.' };
  try { await shell.openExternal(launch); return { ok: true }; }
  catch { return { ok: false, error: 'O inicializador do jogo não respondeu.' }; }
});

// Expõe somente nomes de processos ao site confiável; jogos como FiveM rodam em processos auxiliares sem janela própria.
ipcMain.handle('app:game-icon', async (event, name) => {
  if (process.platform !== 'win32' || event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame || new URL(event.senderFrame.url).origin !== ORIGIN) return null;
  if (typeof name !== 'string' || !name.length || name.length > 100) return null;
  const script = '(Get-Process -Name $env:POLCORD_GAME_NAME -ErrorAction SilentlyContinue | Select-Object -First 1).Path';
  const file = await new Promise(resolve => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, timeout: 8000, env: { ...process.env, POLCORD_GAME_NAME: name } },
    (error, stdout) => resolve(error ? '' : stdout.trim())));
  if (!file) return null;
  return (await app.getFileIcon(file, { size: 'normal' })).toDataURL();
});
ipcMain.handle('app:running-processes', (event) => {
  if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame || new URL(event.senderFrame.url).origin !== ORIGIN) return [];
  return new Promise((resolve) => {
    if (process.platform !== 'win32' && process.platform !== 'darwin') return resolve([]);
    const command = process.platform === 'win32' ? 'powershell.exe' : 'ps';
    const args = process.platform === 'win32'
      ? ['-NoProfile', '-NonInteractive', '-Command', 'Get-Process | Select-Object -ExpandProperty ProcessName | ConvertTo-Json -Compress']
      : ['-axo', 'comm='];
    execFile(command, args, { windowsHide: true, timeout: 8000, maxBuffer: 1024 * 1024 }, (error, stdout) => {
      if (error) return resolve([]);
      try {
        const names = process.platform === 'win32' ? JSON.parse(stdout || '[]') : stdout.split(/\r?\n/).map((entry) => path.basename(entry));
        resolve([...new Set((Array.isArray(names) ? names : [names]).filter((name) => typeof name === 'string' && name.length < 100))].slice(0, 500));
      } catch { resolve([]); }
    });
  });
});
ipcMain.handle('app:cursor-position', (event) => trustedMainFrame(event) ? screen.getCursorScreenPoint() : null);
ipcMain.handle('app:foreground-process', (event) => {
  if (process.platform !== 'win32' || event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame || new URL(event.senderFrame.url).origin !== ORIGIN) return null;
  const script = `
Add-Type -Namespace Polcord -Name ForegroundWindow -MemberDefinition '[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow(); [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr hWnd, out uint processId);'
[uint32]$foregroundId = 0
[Polcord.ForegroundWindow]::GetWindowThreadProcessId([Polcord.ForegroundWindow]::GetForegroundWindow(), [ref]$foregroundId) | Out-Null
if ($foregroundId) { (Get-Process -Id $foregroundId -ErrorAction SilentlyContinue).ProcessName }
`.trim();
  return new Promise(resolve => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, timeout: 8000, maxBuffer: 8192 },
    (error, stdout) => resolve(error ? null : stdout.trim() || null)));
});

// um POLCORD aberto só: abrir de novo traz a janela para frente
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (!updates.isStarting()) show(); });

// Fora da Store, define a identidade usada por notificações e pela barra de tarefas.
// Na Store, o Windows fornece a identidade assinada do pacote e ela não deve ser substituída.
if (process.platform === 'win32' && !process.windowsStore) app.setAppUserModelId('app.polcord.desktop');

function show() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// aberto junto com o computador: começa escondido na bandeja (só avisando)
const startHidden = process.argv.includes('--hidden') || app.getLoginItemSettings().wasOpenedAsHidden;

/** Abrir junto com o computador (escondido na bandeja), para os avisos chegarem mesmo sem abrir o app. */
function setOpenAtLogin(on) {
  if (process.windowsStore) {
    void shell.openExternal('ms-settings:startupapps');
    return;
  }
  app.setLoginItemSettings({ openAtLogin: on, openAsHidden: on, args: on ? ['--hidden'] : [] });
}
/** Na primeira vez que o app roda, já liga o "abrir ao ligar o computador" (dá para desligar na bandeja). */
function firstRunDefaults() {
  // O APPX registra uma StartupTask no manifesto e o Windows deixa o usuário controlá-la.
  if (!app.isPackaged || process.windowsStore) return;
  const flag = path.join(app.getPath('userData'), 'first-run-done');
  if (fs.existsSync(flag)) return;
  setOpenAtLogin(true);
  try { fs.writeFileSync(flag, String(Date.now())); } catch { /* sem problema */ }
}

async function installCallNoiseControl(nativeMode) {
  const devices = navigator.mediaDevices;
  if (!devices) return;
  const tracks = new Set();
  const capture = devices.getUserMedia.bind(devices);
  devices.getUserMedia = async function (constraints) {
    const audio = constraints?.audio;
    if (!audio || audio.mandatory?.chromeMediaSource || audio.optional?.some?.(item => item.chromeMediaSource)) return capture(constraints);
    const mic = { ...(audio === true ? {} : audio) };
    const requestedNative = nativeMode;
    const stream = await capture(requestedNative ? { ...constraints, audio: { ...mic, noiseSuppression: true } } : constraints);
    for (const track of stream.getAudioTracks()) {
      for (const ref of tracks) if (ref.deref()?.readyState !== 'live') tracks.delete(ref);
      tracks.add(new WeakRef(track));
      if (requestedNative !== nativeMode) await track.applyConstraints({ ...track.getConstraints(), noiseSuppression: nativeMode });
    }
    return stream;
  };

  // Only inspect already loaded POLCORD entry modules. Find the preferences store by its public shape.
  const scanned = new Set();
  let prefs, pending = false;
  const current = () => nativeMode ? 'native' : prefs.getState().aiNoise === 'off' ? 'off' : 'ai';
  let switching = false;
  const sync = () => { for (const control of document.querySelectorAll('[data-polcord-settings-noise] select')) { control.value = current(); control.disabled = switching; } mountSettings(); };
  async function switchMode(event) {
    const control = event.currentTarget, mode = control.value, previous = nativeMode;
    const oldAi = prefs.getState().aiNoise;
    if (switching) return;
    switching = true;
    sync();
    async function setNative(enabled) {
      nativeMode = enabled;
      await Promise.all([...tracks].map(async ref => {
        const track = ref.deref();
        if (track?.readyState === 'live') await track.applyConstraints({ ...track.getConstraints(), noiseSuppression: enabled });
        else tracks.delete(ref);
      }));
    }
    try {
      if (mode !== 'ai') prefs.setState({ aiNoise: 'off' });
      if (previous !== (mode === 'native')) await setNative(mode === 'native');
      if (mode === 'ai') prefs.setState({ aiNoise: 'on' });
      await window.polcordDesktop.saveNativeNoiseMode(nativeMode);
      const needsCapture = [...tracks].some(ref => {
        const track = ref.deref();
        return track?.readyState === 'live' && typeof track.getSettings().noiseSuppression === 'boolean' &&
          track.getSettings().noiseSuppression !== nativeMode;
      });
      const status = control.parentElement.querySelector('[role="status"]');
      status.textContent = needsCapture ? 'Para concluir a troca do WebRTC, saia e entre na chamada.' : '';
      status.hidden = !needsCapture;
    } catch (error) {
      await setNative(previous).catch(console.error);
      prefs.setState({ aiNoise: oldAi });
      control.title = 'Falha ao trocar a supressão. Tente novamente.';
      console.error(error);
    } finally { switching = false; sync(); }
  }
  function makeRow() {
      const row = document.createElement('label');
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:4px;padding:4px 8px;color:var(--text);background:var(--panel);font:inherit;font-size:12px';
      row.append('Supressão de ruído');
      const select = document.createElement('select');
      select.setAttribute('aria-label', 'Supressão de ruído do microfone');
      select.style.cssText = 'max-width:56%;background:var(--panel-2);color:var(--text);border:1px solid var(--line);border-radius:5px;padding:3px';
      for (const [value, label] of [['ai','IA do POLCORD'],['native','WebRTC'],['off','Desligada']]) select.add(new Option(label,value));
      select.onchange = switchMode;
      row.append(select);
      row.style.flexWrap = 'wrap';
      const status = document.createElement('small');
      status.setAttribute('role', 'status');
      status.style.flexBasis = '100%';
      status.hidden = true;
      row.append(status);
      return row;
  }
  function mountSettings() {
    if (!prefs) return;
    const pane = [...document.querySelectorAll('.stack.narrow > .pane-head > h2')]
      .find(title => title.textContent.trim() === 'Voz e vídeo')?.closest('.stack.narrow');
    const heading = pane && [...pane.querySelectorAll('h3.sub-h')]
      .find(item => item.textContent.trim() === 'Supressão de ruído com IA');
    if (!heading) return;
    const hint = heading.nextElementSibling;
    if (!hint?.matches('p.side-note')) return;
    const blocked = hint.textContent.includes('administrador desligou');
    let row = pane.querySelector('[data-polcord-settings-noise]');
    const original = hint.nextElementSibling;
    if (original && !blocked && original.textContent.includes('Ligada') && original.textContent.includes('Desligada')) {
      original.style.display = 'none';
    }
    if (!row) {
      row = makeRow();
      row.dataset.polcordSettingsNoise = '';
      (original && original.style.display === 'none' ? original : hint).after(row);
    }
    const control = row.querySelector('select');
    control.options[0].disabled = blocked;
    control.value = blocked && current() === 'ai' ? 'off' : current();
  }
  async function mount() {
    if (pending || !document.querySelector('.userpanel, .pane-head')) return;
    pending = true;
    try {
      if (!prefs) {
        const urls = [...performance.getEntriesByType('resource').map(e => e.name),
          ...Array.from(document.querySelectorAll('script[type="module"][src],link[rel="modulepreload"]'), e => e.src || e.href)];
        for (const url of urls) {
          const u = new URL(url, location.href);
          if (u.origin !== location.origin || !/\/assets\/index-[\w-]+\.js$/.test(u.pathname) || scanned.has(url)) continue;
          scanned.add(url);
          const exports = await import(url).catch(() => ({}));
          prefs = Object.values(exports).find(x => typeof x?.getState === 'function' && typeof x?.setState === 'function' &&
            typeof x?.subscribe === 'function' && ['on','off'].includes(x.getState()?.aiNoise) && 'inputDevice' in x.getState());
          if (prefs) break;
        }
        if (!prefs) return;
        if (nativeMode) prefs.setState({ aiNoise: 'off' });
        prefs.subscribe(sync);
      }
      mountSettings();
    } finally { pending = false; }
  }
  const observer = new MutationObserver(records => {
    if (prefs && records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches('.pane-head, .sub-h, .stack.narrow, .side-note') || n.querySelector('.pane-head, .sub-h'))))) mountSettings();
    if (!prefs) void mount();
  });
  observer.observe(document.body, { childList:true, subtree:true });
  void mount();
}

function createWindow(hidden = false) {
  win = new BrowserWindow({
    show: !hidden,
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 520,
    backgroundColor: '#000000',
    title: 'POLCORD',
    icon: ICON,
    autoHideMenuBar: true,
    // O site da Vercel não desenha uma barra para arrastar a janela.
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(!isMac && { titleBarOverlay: { color: '#000000', symbolColor: '#eeeeee', height: TITLEBAR_H } }),
    trafficLightPosition: { x: 14, y: 14 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      spellcheck: true,
      backgroundThrottling: false, // som e avisos continuam com a janela escondida (ver "descanso" abaixo)
      webviewTag: true, // navegador da aba Atividade (cada página fica isolada, ver setupBrowser)
    },
  });
  // Hide the account popout and its two portal layers as soon as the toggle closes.
  win.webContents.on('dom-ready', () => {
    const contents = win.webContents;
    if (new URL(contents.getURL()).origin !== 'https://polcord.up.railway.app') return;
    void contents.executeJavaScript('(' + installCallNoiseControl.toString() + ')(' + (readSettings().nativeNoiseSuppression === true) + ')').catch(console.error);
    void contents.executeJavaScript(fs.readFileSync(path.join(process.resourcesPath, 'discord-template.js'), 'utf8')).catch(console.error);
    void contents.executeJavaScript("(function shortenServerSearch() {\n  const selector = 'form[role=\"search\"] input[aria-label^=\"Buscar em \"][placeholder^=\"Buscar Servidor\"]';\n  function update(input) {\n    if (!input.matches(selector)) return;\n    input.placeholder = input.placeholder.replace(/^Buscar Servidor(?:\\s+|$)/, 'Buscar ').trimEnd();\n  }\n  document.querySelectorAll(selector).forEach(update);\n  new MutationObserver(records => {\n    for (const record of records) {\n      if (record.type === 'attributes') update(record.target);\n      else for (const node of record.addedNodes) {\n        if (node.nodeType !== 1) continue;\n        if (node.matches(selector)) update(node);\n        else node.querySelectorAll(selector).forEach(update);\n      }\n    }\n  }).observe(document.body, {childList:true,subtree:true,attributes:true,attributeFilter:['placeholder','aria-label']});\n})()").catch(console.error);
    void contents.insertCSS(".pcard-modal > button.pcard-close { display: none !important; } .titlebar-mid .tile > b { font-size: 9px; line-height: 1; } .sidebar > .voicebar:has(+ .userpanel) { margin: 0; border-radius: 0; } .sidebar > .voicebar + .userpanel { box-shadow: inset 0 1px 0 var(--line); }").catch(console.error);
    void contents.insertCSS("body:has(.userpanel-me[aria-expanded=\"false\"]) > :is(.popout[role=\"dialog\"][aria-label=\"Seu perfil\"], .pf-back:has(+ .popout[role=\"dialog\"][aria-label=\"Seu perfil\"]), .popout[role=\"dialog\"][aria-label=\"Seu perfil\"] + .pf-front) { visibility: hidden !important; pointer-events: none !important; }").catch(console.error);
  });
  win.loadURL(APP_URL);
  // iframe do YouTube carregou: põe o som dele na saída escolhida no POLCORD
  win.webContents.on('did-frame-finish-load', (_e, isMain, pid, rid) => { if (!isMain) applyOutput(webFrameMain.fromId(pid, rid)); });

  // sem internet ou site fora do ar: tenta de novo sozinho
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMain) => {
    if (!isMain || code === -3) return;
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(OFFLINE)}`);
    setTimeout(() => win && win.loadURL(APP_URL), 5000);
  });

  // links de fora (YouTube, sites) abrem no navegador; o POLCORD fica no app
  win.webContents.setWindowOpenHandler(({ url }) => {
    // login do Spotify fica dentro do app: o player da aba Atividade usa essa sessão
    if (/^https:\/\/accounts\.spotify\.com\//.test(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 480, height: 740, parent: win, autoHideMenuBar: true, title: 'Entrar no Spotify', backgroundColor: '#121212',
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
        },
      };
    }
    if (!url.startsWith(ORIGIN)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // terminou o login do Spotify (voltou para o open.spotify.com): fecha a janelinha sozinha
  win.webContents.on('did-create-window', (child) => {
    child.webContents.on('did-navigate', (_e, url) => { if (url.startsWith('https://open.spotify.com')) child.close(); });
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN) && !url.startsWith('data:')) { e.preventDefault(); shell.openExternal(url); }
  });

  // contador de mensagens: o site põe "(3) POLCORD" no título
  win.on('page-title-updated', (e, title) => {
    e.preventDefault();
    const n = Number(/^\((\d+)\)/.exec(title)?.[1] ?? 0);
    setUnread(n);
  });

  // fechar a janela só esconde (continua avisando); sair de verdade pela bandeja ou Cmd+Q
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
  });
  win.on('focus', () => win.flashFrame(false));

  /*
    Descanso: com backgroundThrottling desligado, a página continuava desenhando 60 quadros por segundo
    (animações, efeitos de perfil, tema) mesmo escondida na bandeja ou minimizada, gastando processador o
    dia todo. Escondida, ela passa a "descansar" como uma aba de fundo do Chrome: para de desenhar, mas
    mensagens, avisos, sons e a call continuam. Ao mostrar a janela, volta tudo na hora.
  */
  const rest = (on) => {
    if (!win || win.isDestroyed()) return;
    win.webContents.setBackgroundThrottling(on);
    // o navegador da Atividade também descansa, menos enquanto está sendo transmitido para a call
    for (const wc of webContents.getAllWebContents()) {
      if (wc.getType() === 'webview' && wc.hostWebContents === win.webContents) wc.setBackgroundThrottling(on && !wc.isBeingCaptured());
    }
  };
  win.on('hide', () => rest(true));
  win.on('minimize', () => rest(true));
  win.on('show', () => rest(false));
  win.on('restore', () => rest(false));
  if (hidden) rest(true);
}

function setUnread(n) {
  const grew = n > unread;
  unread = n;
  if (isMac) app.dock.setBadge(n ? String(n) : '');
  else app.setBadgeCount(n);
  if (process.platform === 'win32' && win) {
    win.setOverlayIcon(n ? badgeIcon(n) : null, n ? `${n} não lidas` : '');
    if (grew && !win.isFocused()) win.flashFrame(true);
  }
  tray?.setToolTip(n ? `POLCORD — ${n} não lidas` : 'POLCORD');
}

/** Bolinha vermelha com o número, para a barra de tarefas do Windows. */
function badgeIcon(n) {
  const text = n > 9 ? '9+' : String(n);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="15" fill="#f23f43"/><text x="16" y="21.5" font-family="Segoe UI, Arial" font-size="${text.length > 1 ? 14 : 17}" font-weight="700" fill="#fff" text-anchor="middle">${text}</text></svg>`;
  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
}

function createTray() {
  const img = nativeImage.createFromPath(ICON).resize({ width: isMac ? 18 : 16, height: isMac ? 18 : 16 });
  tray = new Tray(img);
  tray.setToolTip('POLCORD');
  refreshTray();
  tray.on('click', show);
}

function refreshTray() {
  const menu = () => Menu.buildFromTemplate([
    ...(updates.isReady() ? [{ label: 'Reiniciar para atualizar', click: updates.install }, { type: 'separator' }] : []),
    { label: 'Abrir o POLCORD', click: show },
    { type: 'separator' },
    ...(process.windowsStore ? [{
      label: 'Gerenciar início com o Windows',
      click: () => void shell.openExternal('ms-settings:startupapps'),
    }] : [{
      label: 'Abrir ao ligar o computador',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => setOpenAtLogin(item.checked),
    }]),
    {
      label: 'Aceleração de vídeo (desligue se vídeos ficarem pretos)',
      type: 'checkbox',
      checked: gpuOn,
      click: (item) => setGpu(item.checked),
    },
    { label: 'Recarregar', click: () => win && win.reload() },
    { type: 'separator' },
    { label: 'Sair do POLCORD', click: () => { quitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(menu());
}

let lastShareOptions = null;
ipcMain.handle('app:take-share-options', () => { const value = lastShareOptions; lastShareOptions = null; return value; });

// ---------- Permissões: microfone, câmera, notificações, tela (só para o POLCORD) ----------
const ALLOWED = new Set(['media', 'notifications', 'fullscreen', 'clipboard-read', 'clipboard-sanitized-write', 'display-capture', 'speaker-selection']);
function setupPermissions() {
  const ses = session.defaultSession;
  const ours = (url) => typeof url === 'string' && url.startsWith(ORIGIN);
  // pedido de verdade (microfone etc.): só o próprio POLCORD, nunca um iframe de outro site (ex.: o YouTube)
  ses.setPermissionRequestHandler((wc, permission, cb, details) => cb(ours(wc.getURL()) && ours(details?.requestingUrl ?? wc.getURL()) && ALLOWED.has(permission)));
  ses.setPermissionCheckHandler((wc, permission) => !!wc && ours(wc.getURL()) && ALLOWED.has(permission));

  // transmitir a tela: mostra um seletor (telas e janelas) como o do Discord
  ses.setDisplayMediaRequestHandler(async (req, callback) => {
    lastShareOptions = null;
    // navegador compartilhado da aba Atividade: transmite só a página do <webview>, com o som dela, sem seletor
    const shared = takeBrowserShare();
    if (shared) {
      callback({ video: shared.mainFrame, audio: shared.mainFrame });
      // página parada não gera quadro novo, e a captura desiste ("Timeout starting video source"): força repintar
      for (const ms of [0, 100, 300, 800]) setTimeout(() => { if (!shared.isDestroyed()) shared.invalidate(); }, ms);
      return;
    }
    // sem a permissão de Gravação de Tela do macOS a lista vem com erro: avisa como liberar em vez de travar
    const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: true }).catch(() => null);
    if (!sources?.length) {
      callback({});
      if (isMac) void explainScreenPermission();
      return;
    }
    const picked = await pickSource(sources).catch(() => null);
    if (!picked) return callback({});
    // som do computador (Windows e Mac, Electron 44): se a página pede som e o app não entrega, o Electron recusa a
    // transmissão inteira ("Invalid capture constraints") — era por isso que no Mac a tela não ia
    const loopback = (process.platform === 'win32' || isMac) && req.audioRequested;
    lastShareOptions = picked.options || null;
    callback({ video: picked.source, audio: loopback ? 'loopback' : undefined });
  });
}

/*
  macOS: transmitir a tela exige a permissão "Gravação de Tela e Áudio do Sistema" para o POLCORD. Sem ela, o
  sistema nega a lista de telas. Explica o caminho, abre os Ajustes já na página certa e oferece reabrir o app
  (o macOS só aplica a permissão depois de reabrir).
*/
let explaining = false;
async function explainScreenPermission() {
  if (explaining) return;
  explaining = true;
  try {
    const status = systemPreferences.getMediaAccessStatus('screen');
    const { response } = await dialog.showMessageBox(win ?? undefined, {
      type: 'info',
      buttons: ['Abrir Ajustes', 'Reabrir o POLCORD', 'Agora não'],
      defaultId: 0,
      cancelId: 2,
      message: 'O macOS não deixou o POLCORD ver a tela',
      detail: (status === 'not-determined' ? '' : 'A permissão está desligada. ')
        + 'Em Ajustes do Sistema → Privacidade e Segurança → Gravação de Tela e Áudio do Sistema, ligue o POLCORD. '
        + 'Se ele já estiver na lista, desligue e ligue de novo. Depois reabra o POLCORD.',
    });
    if (response === 0) await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
    if (response === 1) { quitting = true; app.relaunch(); app.quit(); }
  } finally {
    explaining = false;
  }
}

/*
  Navegador compartilhado: a página pede para transmitir o navegador da Atividade (preload: shareBrowser).
  O app guarda qual <webview> vai na próxima captura (só um navegador desta janela, e por pouco tempo).
*/
let browserShare = null;
ipcMain.handle('browser:share', (e, id) => {
  const wc = webContents.fromId(Number(id));
  const ok = !!wc && !wc.isDestroyed() && wc.getType() === 'webview' && wc.hostWebContents === e.sender && e.sender === win?.webContents;
  browserShare = ok ? { wc, at: Date.now() } : null;
  return ok;
});
function takeBrowserShare() {
  const s = browserShare;
  browserShare = null;
  return s && !s.wc.isDestroyed() && Date.now() - s.at < 15000 ? s.wc : null;
}

/** Janela pequena para escolher o que transmitir. Devolve a fonte escolhida ou null. */
function pickSource(sources) {
  return new Promise((resolve) => {
    const picker = new BrowserWindow({
      width: 760, height: 700, parent: win, modal: true, center: true, alwaysOnTop: true,
      frame: false, resizable: false, minimizable: false, maximizable: false,
      title: 'Transmitir', backgroundColor: '#111111', autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
    });
    if (!isMac) { try { picker.setMenu(null); } catch { /* janela sem menu nativo */ } }
    const list = sources.map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL(), screen: s.id.startsWith('screen') }));
    let done = false;
    const finish = (id, options) => {
      if (done) return;
      done = true;
      ipcMain.removeHandler('picker:list');
      ipcMain.removeAllListeners('picker:choose');
      resolve(id ? { source: sources.find((s) => s.id === id) ?? null, options: options || null } : null);
      if (!picker.isDestroyed()) picker.close();
    };
    ipcMain.handle('picker:list', () => list);
    ipcMain.on('picker:choose', (_e, id, shareOptions) => finish(id, shareOptions));
    picker.on('closed', () => finish(null));
    picker.loadFile(path.join(__dirname, 'picker.html'));
  });
}

ipcMain.on('app:focus', () => show());
// a página avisa as cores do tema: os botões da janela (Windows/Linux) acompanham o fundo e o texto
ipcMain.on('app:titlebar', (e, c) => {
  if (isMac || !win || e.sender !== win.webContents || !c) return;
  const ok = (v) => typeof v === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v);
  if (!ok(c.color) || !ok(c.symbolColor)) return;
  try { win.setTitleBarOverlay({ color: c.color, symbolColor: c.symbolColor, height: TITLEBAR_H }); } catch { /* janela sem a barra desenhada */ }
});

// ---------- Saída de áudio da música (YouTube) ----------
/*
  O som da call vai para a saída escolhida no POLCORD, mas o player do YouTube é um iframe de outro site e
  o navegador sempre o manda para a saída padrão do computador. Com headset escolhido no POLCORD e outra
  saída padrão no Windows, a pessoa não ouvia música nenhuma. Aqui o app entra no iframe do YouTube e troca
  a saída do vídeo para a mesma da call (achada pelo nome do aparelho; os ids mudam de site para site).
*/
let audioOutput = ''; // nome do aparelho escolhido no POLCORD ('' = padrão do computador)
const YT_FRAME = /^https:\/\/www\.youtube(-nocookie)?\.com\//;
const sinkScript = (label) => `(async (label) => {
  let id = '';
  if (label) {
    const outs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
    id = (outs.find((d) => d.label === label) || {}).deviceId || '';
  }
  const apply = (v) => { if (v && v.setSinkId && v.sinkId !== id) v.setSinkId(id).catch(() => {}); };
  window.__polcordSink = apply;
  document.querySelectorAll('video, audio').forEach(apply);
  if (!window.__polcordSinkHook) {
    window.__polcordSinkHook = true;
    document.addEventListener('play', (e) => window.__polcordSink(e.target), true); // vídeo novo na mesma página
  }
})(${JSON.stringify(label)})`;
function applyOutput(frame) {
  if (!frame || !YT_FRAME.test(frame.url)) return;
  frame.executeJavaScript(sinkScript(audioOutput)).catch(() => {});
}
function applyOutputAll() {
  if (!win || win.isDestroyed()) return;
  for (const f of win.webContents.mainFrame.framesInSubtree) applyOutput(f);
}
ipcMain.on('app:audio-output', (_e, label) => {
  audioOutput = typeof label === 'string' ? label.slice(0, 300) : '';
  applyOutputAll();
});

// ---------- Notificações nativas (Windows e Mac), mesmo com a janela fechada na bandeja ----------
/*
  O site manda o aviso pronto (título, texto, foto já em PNG) e o app mostra pela central de notificações
  do sistema. Clicar abre a janela e leva direto para a conversa.
*/
const notes = new Map(); // guarda as notificações vivas (senão o clique se perde)
ipcMain.on('app:notify', (e, n) => {
  if (!win || e.sender !== win.webContents || !Notification.isSupported()) return;
  if (!n || typeof n.title !== 'string') return;
  const id = String(n.id || Date.now()).slice(0, 200);
  const icon = typeof n.icon === 'string' && n.icon.startsWith('data:image/png;base64,') && n.icon.length < 400_000
    ? nativeImage.createFromDataURL(n.icon) : nativeImage.createFromPath(ICON);
  const note = new Notification({ title: n.title.slice(0, 120), body: String(n.body || '').slice(0, 300), icon, silent: !!n.silent });
  notes.get(id)?.close();
  notes.set(id, note);
  note.on('click', () => {
    show();
    win?.webContents.send('app:notify-click', id);
    notes.delete(id);
  });
  note.on('close', () => notes.delete(id));
  note.show();
  while (notes.size > 30) notes.delete(notes.keys().next().value);
});

// ---------- Navegador da aba Atividade (<webview>) ----------
/*
  Só a página do POLCORD pode criar um <webview>, e cada um abre sem ponte com o computador: sem preload,
  sem Node, isolado e numa sessão própria (cookies e logins dos sites ficam separados do POLCORD).
  Os sites não ganham microfone, câmera nem notificação; só tela cheia (vídeos).
*/
const BROWSER_PARTITION = 'persist:polcord-browser';
function setupBrowser() {
  const bses = session.fromPartition(BROWSER_PARTITION);
  bses.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'fullscreen'));
  bses.setPermissionCheckHandler((_wc, permission) => permission === 'fullscreen');
  app.on('web-contents-created', (_e, contents) => {
    contents.on('will-attach-webview', (ev, prefs, params) => {
      const okHost = contents.getURL().startsWith(ORIGIN);
      const okSrc = /^(https?:|about:blank)/.test(params.src || 'about:blank');
      if (!okHost || !okSrc) return ev.preventDefault();
      delete prefs.preload;
      prefs.nodeIntegration = false;
      prefs.nodeIntegrationInSubFrames = false;
      prefs.contextIsolation = true;
      prefs.sandbox = true;
      prefs.webSecurity = true;
      prefs.partition = BROWSER_PARTITION;
      params.partition = BROWSER_PARTITION;
      // continua desenhando com a janela coberta: quem comanda pode olhar outra janela e a call segue vendo
      // (parado, a transmissão congelava ou nem começava: "Timeout starting video source")
      prefs.backgroundThrottling = false;
    });
    if (contents.getType() !== 'webview') return;
    // links que abririam outra janela abrem no próprio navegador da call
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) contents.loadURL(url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (ev, url) => { if (!/^(https?:|about:)/.test(url)) ev.preventDefault(); });
    // clicar, digitar ou rolar dentro da página = "começou a mexer" (para o navegador compartilhado da call).
    // O evento de foco do <webview> só vinha no primeiro clique.
    let lastInput = 0;
    contents.on('input-event', (_e, input) => {
      if (!/^(mouseDown|keyDown|rawKeyDown|mouseWheel|gestureScrollBegin|touchStart)$/.test(input.type)) return;
      const now = Date.now();
      if (now - lastInput < 1000) return;
      lastInput = now;
      const host = contents.hostWebContents;
      if (host && !host.isDestroyed()) host.send('browser:input', contents.id);
    });
  });
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null); // remove a barra nativa: Alt nao revela File/Edit/View/Window
  setupPermissions();
  setupBrowser();
  firstRunDefaults();
  await updates.checkAtStartup(); // Windows e Mac: atualiza antes de abrir, se tiver versão nova
  createWindow(startHidden);
  createTray();
  updates.watch(refreshTray);
  app.on('activate', show); // Mac: clicar no ícone do Dock abre a janela
});
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { /* continua na bandeja */ });

const OFFLINE = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body style="margin:0;height:100vh;display:grid;place-items:center;background:#000;color:#ddd;font-family:system-ui,sans-serif">
<div style="text-align:center"><h2 style="margin:0 0 8px">Sem conexão com o POLCORD</h2><p style="opacity:.7;margin:0">Tentando de novo em alguns segundos…</p></div></body></html>`;

ipcMain.handle("app:save-native-noise", (event, enabled) => {
  if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame || new URL(event.senderFrame.url).origin !== ORIGIN || typeof enabled !== "boolean") return;
  saveSettings({ nativeNoiseSuppression: enabled });
});

ipcMain.handle('app:discord-template', async (event, code) => {
  if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame || new URL(event.senderFrame.url).origin !== ORIGIN) throw Error('Origem inválida.');
  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(code)) throw Error('Código de modelo inválido.');
  const response = await fetch('https://discord.com/api/v10/guilds/templates/' + code, {redirect:'error',signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error(response.status === 404 ? 'Modelo não encontrado ou expirado.' : 'Discord indisponível (' + response.status + ').');
  const {name,serialized_source_guild} = await response.json();
  return {name,serialized_source_guild};
});
