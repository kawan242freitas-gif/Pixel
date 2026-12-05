/*
  Atualização automática do Mac, feita à mão. O app do Mac é assinado só "ad-hoc" (sem a assinatura paga
  da Apple), e o atualizador padrão do Electron (Squirrel.Mac) recusa esse tipo de app. Então:
    1. lê /api/desktop-update/mac/latest-mac.json (publicado pelo GitHub Actions) e compara a versão;
    2. baixa o .zip do POLCORD.app do processador certo (chip Apple ou Intel) e confere o sha512;
    3. extrai com o ditto numa pasta temporária e confere a assinatura;
    4. troca o POLCORD.app em uso (em geral /Applications/POLCORD.app) pelo novo e reabre.
  Sem permissão de escrever na pasta (usuário sem ser administrador), o Mac pede a senha uma vez.
  Qualquer falha: devolve erro e o POLCORD abre normal, na versão de antes.
*/
const { app, net } = require('electron');
const { execFile, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// O feed Mac atual só é trocado quando o pipeline Mac também publicar latest-mac.json.
const FEED = process.env.POLCORD_UPDATE_FEED || 'https://polcord.up.railway.app/api/desktop-update/mac';

const run = (cmd, args, timeout = 120_000) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve(stdout)));
});

/** "1.1.23" > "1.1.9"? */
function newer(a, b) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0;
  }
  return false;
}

/** O POLCORD.app em uso (sobe de .../POLCORD.app/Contents/MacOS/POLCORD). null se não der para trocar. */
function bundlePath() {
  const b = path.resolve(app.getPath('exe'), '..', '..', '..');
  if (!b.endsWith('.app')) return null;
  // aberto direto do .dmg ou "isolado" pelo macOS (App Translocation): não tem onde gravar
  if (b.startsWith('/Volumes/') || b.includes('/AppTranslocation/')) return null;
  return b;
}

const canUpdate = () => process.platform === 'darwin' && app.isPackaged && !!bundlePath();

/** Sobras de uma troca interrompida (POLCORD.app.old / .new ao lado do app). */
function cleanLeftovers() {
  const b = bundlePath();
  if (!b) return;
  for (const p of [`${b}.old`, `${b}.new`]) fs.rm(p, { recursive: true, force: true }, () => {});
}

/** Versão nova para este Mac, ou null. */
async function check() {
  const res = await net.fetch(`${FEED}/latest-mac.json`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`feed ${res.status}`);
  const feed = await res.json();
  const entry = feed.files?.[process.arch];
  if (!feed.version || !entry?.file || !entry.sha512 || !newer(feed.version, app.getVersion())) return null;
  return { version: feed.version, ...entry };
}

/**
  Baixa e prepara a versão nova. Devolve o caminho do POLCORD.app novo (numa pasta temporária).
  onProgress({ percent, transferred, total }); signal (AbortSignal) cancela.
*/
async function download(update, onProgress = () => {}, signal) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polcord-update-'));
  try {
    const zip = path.join(dir, 'update.zip');
    const res = await net.fetch(`${FEED}/${encodeURIComponent(update.file)}`, { cache: 'no-store', signal });
    if (!res.ok || !res.body) throw new Error(`download ${res.status}`);
    const total = Number(update.size) || Number(res.headers.get('content-length')) || 0;
    const hash = crypto.createHash('sha512');
    const out = fs.createWriteStream(zip);
    let transferred = 0;
    try {
      for await (const chunk of res.body) {
        hash.update(chunk);
        transferred += chunk.length;
        if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
        onProgress({ percent: total ? (transferred / total) * 100 : 0, transferred, total });
      }
    } finally {
      await new Promise((r) => out.end(r));
    }
    if (hash.digest('hex') !== update.sha512) throw new Error('arquivo baixado não confere (sha512)');

    const unpacked = path.join(dir, 'app');
    await run('/usr/bin/ditto', ['-x', '-k', zip, unpacked]);
    fs.rmSync(zip, { force: true });
    const name = fs.readdirSync(unpacked).find((f) => f.endsWith('.app'));
    if (!name) throw new Error('zip sem o .app');
    const newApp = path.join(unpacked, name);
    await run('/usr/bin/xattr', ['-cr', newApp]); // tira a "quarentena" e outros atributos
    await run('/usr/bin/codesign', ['--verify', '--deep', newApp]); // app inteiro e sem estrago
    // é mesmo a versão anunciada (senão abriria, acharia "versão nova" de novo e ficaria em ciclo)
    const got = (await run('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', path.join(newApp, 'Contents', 'Info.plist')])).trim();
    if (got !== update.version) throw new Error(`zip traz a versão ${got}, esperava ${update.version}`);
    return newApp;
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}

const sh = (s) => `'${s.replace(/'/g, `'\\''`)}'`;

/**
  Troca o POLCORD.app em uso pelo novo. Com o app ainda aberto dá para renomear a pasta dele (o macOS
  segura os arquivos abertos), então a troca é: copia o novo ao lado (.new), renomeia o atual para .old,
  o .new para o nome certo e apaga o .old. Se algo der errado no meio, volta o antigo.
*/
async function swap(newApp) {
  const target = bundlePath();
  if (!target) throw new Error('app fora de uma pasta gravável');
  const tmp = `${target}.new`, old = `${target}.old`;
  const script = [
    `rm -rf ${sh(tmp)} ${sh(old)}`,
    `/usr/bin/ditto ${sh(newApp)} ${sh(tmp)}`,
    `mv ${sh(target)} ${sh(old)}`,
    `{ mv ${sh(tmp)} ${sh(target)} || { mv ${sh(old)} ${sh(target)}; exit 1; }; }`,
    `rm -rf ${sh(old)}`,
  ].join(' && ');

  let writable = true;
  try {
    fs.accessSync(path.dirname(target), fs.constants.W_OK);
    fs.accessSync(target, fs.constants.W_OK);
  } catch { writable = false; }

  try {
    if (writable) await run('/bin/sh', ['-c', script]);
    else {
      // pasta de administrador (ex.: /Applications de um usuário comum): o Mac pede a senha
      const as = script.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      await run('/usr/bin/osascript', ['-e', `do shell script "${as}" with prompt "O POLCORD quer se atualizar." with administrator privileges`], 300_000);
    }
  } finally {
    fs.rmSync(path.resolve(newApp, '..', '..'), { recursive: true, force: true }); // antes de o app fechar
  }
  return target;
}

/** Fecha este POLCORD e abre o novo assim que ele sair. */
function relaunch(target) {
  const child = spawn('/bin/sh', ['-c', `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.2; done; open ${sh(target)}`], { detached: true, stdio: 'ignore' });
  child.unref();
  app.exit(0);
}

module.exports = { canUpdate, cleanLeftovers, check, download, swap, relaunch };
