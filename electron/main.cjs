// Firestorm Royale — Electron Desktop Main Process with Automatic Delta Live Updates
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const BUNDLED_DIST_DIR = path.resolve(__dirname, '..', 'dist');
const LIVE_UPDATE_BASE_URLS = [
  'https://yukiyokoyama15-web.github.io/Firestorm-BattleGrounds',
  'https://raw.githubusercontent.com/yukiyokoyama15-web/Firestorm-BattleGrounds/gh-pages',
];
let activeLiveUpdateBaseUrl = LIVE_UPDATE_BASE_URLS[0];
const MANIFEST_TIMEOUT_MS = 6000;
const FILE_TIMEOUT_MS = 30000;
const MAX_CONCURRENT_DOWNLOADS = 4;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.usdz': 'model/vnd.usdz+zip',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.fbx': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

let staticServer = null;
let mainWindow = null;
let liveDistDir = null;

function isFirebaseAuthPopup(url) {
  try {
    const u = new URL(url);
    return (
      u.hostname === 'accounts.google.com' ||
      u.hostname.endsWith('.firebaseapp.com') ||
      u.hostname.endsWith('.google.com')
    );
  } catch {
    return false;
  }
}

function isSafeRelativePath(relPath) {
  if (typeof relPath !== 'string' || relPath.length === 0) return false;
  if (relPath.startsWith('/') || relPath.includes('\\') || relPath.includes('\0')) return false;
  const normalized = path.posix.normalize(relPath);
  if (normalized === '.' || normalized === '..' || normalized.startsWith('../') || normalized.startsWith('/')) {
    return false;
  }
  return true;
}

function safeResolveInside(baseDir, relPath) {
  const resolved = path.resolve(baseDir, '.' + path.sep + relPath);
  const baseWithSep = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;
  if (resolved !== baseDir && !resolved.startsWith(baseWithSep)) {
    return null;
  }
  return resolved;
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function encodeRelativeUrlPath(relPath) {
  return relPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function fetchBuffer(url, timeoutMs, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const client = parsed.protocol === 'http:' ? http : https;
    const req = client.get(
      parsed,
      {
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache',
          'User-Agent': 'FirestormRoyaleDesktop/1.0',
        },
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, parsed).toString();
          fetchBuffer(nextUrl, timeoutMs, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`HTTP ${status} em ${url}`));
          return;
        }
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', reject);
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error(`Timeout ao baixar ${url}`));
    });
    req.on('error', reject);
  });
}

function hashPrefix(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
}

function getSplashHtml() {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at top, #1f1308 0%, #09090b 65%);
    color: #f4f4f5;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    user-select: none;
  }
  .card {
    width: 380px;
    padding: 32px 28px;
    border-radius: 16px;
    border: 1px solid rgba(251, 146, 60, 0.25);
    background: rgba(15, 15, 18, 0.9);
    text-align: center;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
  }
  h1 {
    font-size: 24px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #fb923c;
    margin-bottom: 10px;
  }
  #status {
    font-size: 14px;
    color: #d4d4d8;
    margin-bottom: 18px;
    min-height: 20px;
  }
  .bar-bg {
    width: 100%;
    height: 8px;
    border-radius: 999px;
    background: #27272a;
    overflow: hidden;
  }
  #bar {
    height: 100%;
    width: 12%;
    border-radius: 999px;
    background: linear-gradient(90deg, #f97316, #facc15);
    transition: width 0.2s ease;
  }
</style>
</head>
<body>
  <div class="card">
    <h1>Firestorm Royale</h1>
    <div id="status">Verificando atualizações...</div>
    <div class="bar-bg"><div id="bar"></div></div>
  </div>
</body>
</html>`;
}

async function setSplashStatus(win, text, percent) {
  if (!win || win.isDestroyed()) return;
  try {
    const safeText = JSON.stringify(String(text));
    const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
    await win.webContents.executeJavaScript(
      `(() => {
        const s = document.getElementById('status');
        const b = document.getElementById('bar');
        if (s) s.textContent = ${safeText};
        if (b) b.style.width = '${clamped}%';
      })()`,
      true
    );
  } catch {
    // Splash already closed or navigated
  }
}

function parseIsoMs(iso) {
  if (typeof iso !== 'string' || !iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function getActiveManifests() {
  const bundled = readJsonSafe(path.join(BUNDLED_DIST_DIR, 'manifest.json'));
  const live = readJsonSafe(path.join(liveDistDir, 'manifest.json'));

  // If the user downloaded a newer EXE whose bundled manifest is newer than cached live-dist, reset live-dist.
  if (bundled && live) {
    const bundledMs = parseIsoMs(bundled.createdAt);
    const liveMs = parseIsoMs(live.createdAt);
    if (bundledMs > 0 && liveMs > 0 && bundledMs > liveMs) {
      try {
        fs.rmSync(liveDistDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failure
      }
      return { bundled, live: null };
    }
  }
  return { bundled, live };
}

function getLocalFileHash(relPath, manifests) {
  if (manifests.live && manifests.live.files && manifests.live.files[relPath]) {
    const liveFile = safeResolveInside(liveDistDir, relPath);
    if (liveFile && fs.existsSync(liveFile)) {
      return manifests.live.files[relPath].hash;
    }
  }
  if (manifests.bundled && manifests.bundled.files && manifests.bundled.files[relPath]) {
    const bundledFile = safeResolveInside(BUNDLED_DIST_DIR, relPath);
    if (bundledFile && fs.existsSync(bundledFile)) {
      return manifests.bundled.files[relPath].hash;
    }
  }
  return null;
}

function pruneObsoleteLiveFiles(validFilesSet) {
  if (!fs.existsSync(liveDistDir)) return;
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        try {
          if (fs.readdirSync(fullPath).length === 0) {
            fs.rmdirSync(fullPath);
          }
        } catch {
          // ignore
        }
        continue;
      }
      const relPath = path.relative(liveDistDir, fullPath).split(path.sep).join('/');
      if (relPath === 'manifest.json') continue;
      if (!validFilesSet.has(relPath)) {
        try {
          fs.unlinkSync(fullPath);
        } catch {
          // ignore
        }
      }
    }
  }
  try {
    walk(liveDistDir);
  } catch {
    // ignore
  }
}

async function inspectRemoteUpdate() {
  const manifests = getActiveManifests();
  const activeManifest = manifests.live || manifests.bundled;
  const currentBuildId = (activeManifest && activeManifest.buildId) || '';
  const currentCommitSha = (activeManifest && activeManifest.commitSha) || '';
  const currentCreatedMs = parseIsoMs(activeManifest && activeManifest.createdAt);

  const candidateBaseUrls = [];
  const pushUrls = (arr) => {
    if (!Array.isArray(arr)) return;
    for (const u of arr) {
      if (typeof u === 'string' && u.startsWith('https://') && !candidateBaseUrls.includes(u)) {
        candidateBaseUrls.push(u.replace(/\/+$/, ''));
      }
    }
  };
  pushUrls(manifests.live && manifests.live.updateUrls);
  pushUrls(manifests.bundled && manifests.bundled.updateUrls);
  pushUrls(LIVE_UPDATE_BASE_URLS);

  let remoteManifest = null;
  for (const baseUrl of candidateBaseUrls) {
    try {
      const url = `${baseUrl}/manifest.json?t=${Date.now()}`;
      const raw = await fetchBuffer(url, MANIFEST_TIMEOUT_MS);
      const parsed = JSON.parse(raw.toString('utf8'));
      if (
        parsed &&
        typeof parsed.buildId === 'string' &&
        parsed.files &&
        typeof parsed.files === 'object' &&
        parsed.files['index.html']
      ) {
        remoteManifest = parsed;
        activeLiveUpdateBaseUrl = baseUrl;
        break;
      }
    } catch {
      // try next baseUrl
    }
  }
  if (!remoteManifest) {
    return { hasUpdate: false, currentBuildId, manifests, remoteManifest: null, changed: [], validFilesSet: new Set() };
  }

  if (remoteManifest.buildId === currentBuildId) {
    return { hasUpdate: false, currentBuildId, manifests, remoteManifest, changed: [], validFilesSet: new Set() };
  }

  // Never downgrade or re-apply an update from the exact same Git commit or an older build timestamp.
  if (currentCommitSha && remoteManifest.commitSha && remoteManifest.commitSha === currentCommitSha) {
    return { hasUpdate: false, currentBuildId, manifests, remoteManifest, changed: [], validFilesSet: new Set() };
  }
  const remoteCreatedMs = parseIsoMs(remoteManifest.createdAt);
  if (currentCreatedMs > 0 && remoteCreatedMs > 0 && remoteCreatedMs <= currentCreatedMs) {
    return { hasUpdate: false, currentBuildId, manifests, remoteManifest, changed: [], validFilesSet: new Set() };
  }

  const changed = [];
  const validFilesSet = new Set();

  for (const [relPath, entry] of Object.entries(remoteManifest.files)) {
    if (!isSafeRelativePath(relPath) || !entry || typeof entry.hash !== 'string') {
      return { hasUpdate: false, currentBuildId, manifests, remoteManifest: null, changed: [], validFilesSet: new Set() };
    }
    validFilesSet.add(relPath);
    const localHash = getLocalFileHash(relPath, manifests);
    if (localHash !== entry.hash) {
      changed.push({ relPath, hash: entry.hash });
    }
  }

  return {
    hasUpdate: changed.length > 0,
    buildId: remoteManifest.buildId,
    totalFiles: changed.length,
    currentBuildId,
    manifests,
    remoteManifest,
    changed,
    validFilesSet,
  };
}

let updateInProgress = false;

async function downloadAndApplyUpdate(onProgress) {
  if (updateInProgress) {
    return { ok: false, error: 'Atualização já está em andamento.' };
  }
  updateInProgress = true;
  try {
    if (onProgress) {
      onProgress({
        phase: 'checking',
        progress: 6,
        completedFiles: 0,
        totalFiles: 0,
        message: 'Verificando arquivos da atualização...',
      });
    }

    const inspection = await inspectRemoteUpdate();
    if (!inspection.remoteManifest) {
      return { ok: false, error: 'Servidor de atualização indisponível.' };
    }

    const { remoteManifest, changed, validFilesSet } = inspection;
    fs.mkdirSync(liveDistDir, { recursive: true });

    if (changed.length === 0) {
      const manifestTmp = path.join(liveDistDir, 'manifest.json.tmp');
      const manifestDest = path.join(liveDistDir, 'manifest.json');
      fs.writeFileSync(manifestTmp, JSON.stringify(remoteManifest, null, 2) + '\n', 'utf8');
      fs.renameSync(manifestTmp, manifestDest);
      if (onProgress) {
        onProgress({
          phase: 'done',
          progress: 100,
          completedFiles: 0,
          totalFiles: 0,
          message: 'Jogo já está atualizado!',
          buildId: remoteManifest.buildId,
        });
      }
      return { ok: true, buildId: remoteManifest.buildId };
    }

    const nonIndex = changed.filter((item) => item.relPath !== 'index.html');
    const indexEntry = changed.find((item) => item.relPath === 'index.html');
    const total = changed.length;
    let completed = 0;

    if (onProgress) {
      onProgress({
        phase: 'downloading',
        progress: 10,
        completedFiles: 0,
        totalFiles: total,
        message: `Baixando atualização (0/${total})...`,
        buildId: remoteManifest.buildId,
      });
    }

    const downloadOne = async (item) => {
      const targetPath = safeResolveInside(liveDistDir, item.relPath);
      if (!targetPath) {
        throw new Error(`Caminho inválido: ${item.relPath}`);
      }
      const encodedPath = encodeRelativeUrlPath(item.relPath);
      const fileUrl = `${activeLiveUpdateBaseUrl}/${encodedPath}?h=${encodeURIComponent(item.hash)}`;
      const buf = await fetchBuffer(fileUrl, FILE_TIMEOUT_MS);
      const actualHash = hashPrefix(buf);
      if (actualHash !== item.hash) {
        throw new Error(`Hash inválido para ${item.relPath}`);
      }
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      const tmpPath = targetPath + '.tmp';
      fs.writeFileSync(tmpPath, buf);
      fs.renameSync(tmpPath, targetPath);
      completed += 1;
      const pct = 10 + Math.round((completed / total) * 85);
      if (onProgress) {
        onProgress({
          phase: 'downloading',
          progress: pct,
          completedFiles: completed,
          totalFiles: total,
          message: `Baixando atualização (${completed}/${total})...`,
          buildId: remoteManifest.buildId,
        });
      }
    };

    let cursor = 0;
    const workers = [];
    const workerCount = Math.min(MAX_CONCURRENT_DOWNLOADS, nonIndex.length);
    for (let i = 0; i < workerCount; i += 1) {
      workers.push(
        (async () => {
          while (cursor < nonIndex.length) {
            const idx = cursor;
            cursor += 1;
            await downloadOne(nonIndex[idx]);
          }
        })()
      );
    }
    await Promise.all(workers);

    if (indexEntry) {
      await downloadOne(indexEntry);
    }

    if (onProgress) {
      onProgress({
        phase: 'verifying',
        progress: 97,
        completedFiles: total,
        totalFiles: total,
        message: 'Finalizando instalação...',
        buildId: remoteManifest.buildId,
      });
    }

    const manifestTmp = path.join(liveDistDir, 'manifest.json.tmp');
    const manifestDest = path.join(liveDistDir, 'manifest.json');
    fs.writeFileSync(manifestTmp, JSON.stringify(remoteManifest, null, 2) + '\n', 'utf8');
    fs.renameSync(manifestTmp, manifestDest);
    pruneObsoleteLiveFiles(validFilesSet);

    if (onProgress) {
      onProgress({
        phase: 'done',
        progress: 100,
        completedFiles: total,
        totalFiles: total,
        message: 'Atualização concluída!',
        buildId: remoteManifest.buildId,
      });
    }
    return { ok: true, buildId: remoteManifest.buildId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Falha ao atualizar.';
    if (onProgress) {
      onProgress({
        phase: 'error',
        progress: 100,
        completedFiles: 0,
        totalFiles: 0,
        message: msg,
      });
    }
    return { ok: false, error: msg };
  } finally {
    updateInProgress = false;
  }
}

async function checkAndApplyLiveUpdate(win) {
  const result = await downloadAndApplyUpdate((payload) => {
    void setSplashStatus(win, payload.message, payload.progress);
  });
  if (!result.ok) {
    await setSplashStatus(win, 'Abrindo versão instalada...', 100);
  }
}

function resolveServedFile(relPath) {
  const cleanRel = relPath.replace(/^\/+/, '');
  const hasLiveManifest = liveDistDir && fs.existsSync(path.join(liveDistDir, 'manifest.json'));

  if (cleanRel) {
    if (hasLiveManifest) {
      const liveCandidate = safeResolveInside(liveDistDir, cleanRel);
      if (liveCandidate && fs.existsSync(liveCandidate) && !fs.statSync(liveCandidate).isDirectory()) {
        return liveCandidate;
      }
    }
    const bundledCandidate = safeResolveInside(BUNDLED_DIST_DIR, cleanRel);
    if (bundledCandidate && fs.existsSync(bundledCandidate) && !fs.statSync(bundledCandidate).isDirectory()) {
      return bundledCandidate;
    }
  }

  if (hasLiveManifest) {
    const liveIndex = path.join(liveDistDir, 'index.html');
    if (fs.existsSync(liveIndex)) return liveIndex;
  }
  return path.join(BUNDLED_DIST_DIR, 'index.html');
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
      let relPath = reqUrl;
      try {
        relPath = decodeURIComponent(reqUrl);
      } catch {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }
      if (relPath === '/' || relPath === '') relPath = '/index.html';

      const filePath = resolveServedFile(relPath);
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const stat = fs.statSync(filePath);
      const range = req.headers.range;

      if (range && (ext === '.mp4' || ext === '.mp3' || ext === '.webm' || ext === '.ogg')) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10) || 0;
        const end = parts[1] ? Math.min(stat.size - 1, parseInt(parts[1], 10)) : stat.size - 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': contentType,
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }

      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': stat.size,
        'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600',
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function createWindow() {
  liveDistDir = path.join(app.getPath('userData'), 'live-dist');

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    title: 'Firestorm Royale',
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isFirebaseAuthPopup(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
          },
        },
      };
    }
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(getSplashHtml())}`);
  await checkAndApplyLiveUpdate(mainWindow);

  const { server, port } = await startStaticServer();
  staticServer = server;

  if (mainWindow && !mainWindow.isDestroyed()) {
    await mainWindow.loadURL(`http://localhost:${port}/`);
  }
}

app.commandLine.appendSwitch('host-resolver-rules', 'MAP localhost 127.0.0.1');

app.whenReady().then(() => {
  liveDistDir = path.join(app.getPath('userData'), 'live-dist');

  ipcMain.handle('update:get-build-info', () => {
    const manifests = getActiveManifests();
    const active = manifests.live || manifests.bundled;
    return {
      buildId: (active && active.buildId) || 'local',
      version: (active && active.version) || '1.0.0',
    };
  });

  ipcMain.handle('update:check', async () => {
    const inspection = await inspectRemoteUpdate();
    return {
      hasUpdate: inspection.hasUpdate,
      buildId: inspection.buildId,
      totalFiles: inspection.totalFiles || 0,
      currentBuildId: inspection.currentBuildId,
    };
  });

  ipcMain.handle('update:apply', async (event) => {
    return downloadAndApplyUpdate((payload) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('update:progress', payload);
      }
    });
  });

  void createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
