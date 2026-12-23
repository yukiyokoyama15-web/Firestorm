const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const electronDir = path.join(rootDir, 'electron');
const stageDir = path.join(rootDir, 'desktop-lite-dist');
const stageDistDir = path.join(stageDir, 'dist');
const rootPkgPath = path.join(rootDir, 'package.json');
const electronPkgPath = path.join(rootDir, 'node_modules', 'electron', 'package.json');

// Assets inside public/assets/aistudio/ that are actively used by the app.
const KEEP_AISTUDIO_FILES = new Set(['videoplayback_f378d3f6.mp4']);

// Images inside src/assets/images/ referenced via raw /src/assets/images/... URLs.
const KEEP_SRC_IMAGES = new Set([
  'char_kael_1796580792138.jpg',
  'char_valk_1796580792776.jpg',
  'char_krono_1796580793317.jpg',
  'official_trailer_cover_1796682086649.jpg',
]);

function formatMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getDirSize(dirPath) {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += getDirSize(full);
    } else if (entry.isFile()) {
      total += fs.statSync(full).size;
    }
  }
  return total;
}

function hasFfmpeg() {
  const res = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  return res.status === 0;
}

function compressWithFfmpeg(inputPath, ffmpegArgs, label) {
  const origSize = fs.statSync(inputPath).size;
  const ext = path.extname(inputPath);
  const tmpPath = inputPath + `.lite.tmp${ext}`;
  try {
    const res = spawnSync(
      'ffmpeg',
      ['-y', '-loglevel', 'error', '-i', inputPath, ...ffmpegArgs, tmpPath],
      { stdio: 'pipe' }
    );
    if (res.status !== 0 || !fs.existsSync(tmpPath)) {
      fs.rmSync(tmpPath, { force: true });
      return 0;
    }
    const newSize = fs.statSync(tmpPath).size;
    // Keep compressed file only when it actually saves meaningful space.
    if (newSize > 0 && newSize < origSize * 0.96) {
      fs.renameSync(tmpPath, inputPath);
      const saved = origSize - newSize;
      console.log(`  [COMPRESSED] ${label}: ${formatMb(origSize)} -> ${formatMb(newSize)} (-${formatMb(saved)})`);
      return saved;
    }
    fs.rmSync(tmpPath, { force: true });
    return 0;
  } catch {
    fs.rmSync(tmpPath, { force: true });
    return 0;
  }
}

function removeFileIfExists(filePath, reason) {
  if (!fs.existsSync(filePath)) return 0;
  const size = fs.statSync(filePath).size;
  fs.rmSync(filePath, { force: true });
  console.log(`  [PRUNED] ${reason} (-${formatMb(size)})`);
  return size;
}

function removeDirIfExists(dirPath, reason) {
  if (!fs.existsSync(dirPath)) return 0;
  const size = getDirSize(dirPath);
  fs.rmSync(dirPath, { recursive: true, force: true });
  console.log(`  [PRUNED] ${reason} (-${formatMb(size)})`);
  return size;
}

function ensureExists(targetPath, label) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${label} não encontrado em: ${targetPath}`);
  }
}

function regenerateManifest(targetDistDir, appVersion) {
  const files = {};
  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;
      const relPath = path.relative(targetDistDir, fullPath).split(path.sep).join('/');
      if (relPath === 'manifest.json' || relPath === '.nojekyll' || relPath.startsWith('.git/')) {
        continue;
      }
      const content = fs.readFileSync(fullPath);
      const hash = crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
      files[relPath] = { hash, size: content.length };
    }
  }
  walk(targetDistDir);

  const shortSha = (process.env.GITHUB_SHA || 'local').slice(0, 8);
  const commitSha = (process.env.GITHUB_SHA || '').trim();
  const createdAt = new Date().toISOString();
  const stamp = createdAt.replace(/[-:TZ.]/g, '').slice(0, 14);
  const buildId = `${stamp}-${shortSha}-lite`;

  const repoSlug = (process.env.GITHUB_REPOSITORY || '').trim();
  const updateUrls = [];
  if (/^[^/\s]+\/[^/\s]+$/.test(repoSlug)) {
    const [owner, repo] = repoSlug.split('/');
    updateUrls.push(
      `https://${owner}.github.io/${repo}`,
      `https://raw.githubusercontent.com/${owner}/${repo}/gh-pages`
    );
  }

  const manifest = {
    buildId,
    commitSha,
    version: appVersion,
    edition: 'lite',
    createdAt,
    ...(updateUrls.length > 0 ? { updateUrls } : {}),
    fileCount: Object.keys(files).length,
    files,
  };

  fs.writeFileSync(path.join(targetDistDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`manifest.json (LITE) atualizado: buildId=${buildId}, arquivos=${manifest.fileCount}`);
}

ensureExists(path.join(distDir, 'index.html'), 'Build Vite (dist/index.html)');
ensureExists(path.join(electronDir, 'main.cjs'), 'Electron main (electron/main.cjs)');
ensureExists(path.join(electronDir, 'preload.cjs'), 'Electron preload (electron/preload.cjs)');
ensureExists(rootPkgPath, 'package.json');

const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8'));
const appVersion = rootPkg.version && rootPkg.version !== '0.0.0' ? rootPkg.version : '1.0.0';

let electronVersion;
if (fs.existsSync(electronPkgPath)) {
  const electronPkg = JSON.parse(fs.readFileSync(electronPkgPath, 'utf8'));
  electronVersion = electronPkg.version;
}

const origDistSize = getDirSize(distDir);
console.log(`Preparando Firestorm Royale LITE v${appVersion} (dist original: ${formatMb(origDistSize)})...`);

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });
fs.cpSync(distDir, stageDistDir, { recursive: true });
fs.cpSync(electronDir, path.join(stageDir, 'electron'), { recursive: true });

let totalPruned = 0;

// 1. Remove verified unused uploads inside dist/assets/aistudio/ (keeps videoplayback_f378d3f6.mp4)
const aistudioDir = path.join(stageDistDir, 'assets', 'aistudio');
if (fs.existsSync(aistudioDir)) {
  for (const entry of fs.readdirSync(aistudioDir)) {
    if (!KEEP_AISTUDIO_FILES.has(entry)) {
      totalPruned += removeFileIfExists(path.join(aistudioDir, entry), `aistudio/${entry}`);
    }
  }
}

// 2. Remove exact duplicate USDZ copy in dist/src/assets/ (already bundled by Vite in dist/assets/)
const srcAssetsDir = path.join(stageDistDir, 'src', 'assets');
if (fs.existsSync(srcAssetsDir)) {
  for (const entry of fs.readdirSync(srcAssetsDir, { withFileTypes: true })) {
    const full = path.join(srcAssetsDir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.usdz')) {
      totalPruned += removeFileIfExists(full, `src/assets/${entry.name} (duplicado)`);
    }
  }
}

// 3. Keep only the 4 images in dist/src/assets/images/ referenced via raw path
const srcImagesDir = path.join(stageDistDir, 'src', 'assets', 'images');
if (fs.existsSync(srcImagesDir)) {
  for (const entry of fs.readdirSync(srcImagesDir)) {
    if (!KEEP_SRC_IMAGES.has(entry)) {
      totalPruned += removeFileIfExists(path.join(srcImagesDir, entry), `src/assets/images/${entry}`);
    }
  }
}

// 4. Remove duplicate trailer.mp4 in dist/assets/video/ (app only loads /trailer.mp4)
totalPruned += removeFileIfExists(
  path.join(stageDistDir, 'assets', 'video', 'trailer.mp4'),
  'assets/video/trailer.mp4 (duplicado de /trailer.mp4)'
);
const videoDir = path.join(stageDistDir, 'assets', 'video');
if (fs.existsSync(videoDir) && fs.readdirSync(videoDir).length === 0) {
  fs.rmdirSync(videoDir);
}

// 5. Remove unused lobby_guitar_loop.mp3 (Vite bundles root 02 - Free Fire Lobby MP3)
totalPruned += removeFileIfExists(
  path.join(stageDistDir, 'assets', 'audio', 'lobby_guitar_loop.mp3'),
  'assets/audio/lobby_guitar_loop.mp3 (não utilizado)'
);
const audioDir = path.join(stageDistDir, 'assets', 'audio');
if (fs.existsSync(audioDir) && fs.readdirSync(audioDir).length === 0) {
  fs.rmdirSync(audioDir);
}

// 6. Remove duplicate fallback dist/AAA/ (identical copy of dist/textures/rino/)
totalPruned += removeDirIfExists(path.join(stageDistDir, 'AAA'), 'AAA/ (duplicado de textures/rino/)');

// 7. Compress actively used videos, music tracks, and kept portraits without dropping any feature
let totalCompressed = 0;
if (hasFfmpeg()) {
  console.log('Otimizando vídeos, músicas e imagens com ffmpeg (sem remover recursos)...');

  const trailerPath = path.join(stageDistDir, 'trailer.mp4');
  if (fs.existsSync(trailerPath)) {
    totalCompressed += compressWithFfmpeg(
      trailerPath,
      [
        '-vf', "scale='min(1280,iw)':-2",
        '-c:v', 'libx264',
        '-preset', 'slow',
        '-crf', '28',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-c:a', 'aac',
        '-b:a', '96k',
        '-ac', '2',
      ],
      'trailer.mp4'
    );
  }

  const memeClipPath = path.join(stageDistDir, 'assets', 'aistudio', 'videoplayback_f378d3f6.mp4');
  if (fs.existsSync(memeClipPath)) {
    totalCompressed += compressWithFfmpeg(
      memeClipPath,
      [
        '-vf', "scale='min(854,iw)':-2",
        '-c:v', 'libx264',
        '-preset', 'slow',
        '-crf', '27',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-c:a', 'aac',
        '-b:a', '96k',
        '-ac', '2',
      ],
      'videoplayback_f378d3f6.mp4'
    );
  }

  // Re-encode large MP3 music loops (> 500 KB) to crisp 96 kbps stereo
  const assetsDir = path.join(stageDistDir, 'assets');
  if (fs.existsSync(assetsDir)) {
    for (const entry of fs.readdirSync(assetsDir)) {
      if (!entry.toLowerCase().endsWith('.mp3')) continue;
      const mp3Path = path.join(assetsDir, entry);
      if (fs.statSync(mp3Path).size > 500 * 1024) {
        totalCompressed += compressWithFfmpeg(
          mp3Path,
          ['-c:a', 'libmp3lame', '-b:a', '96k', '-ar', '44100', '-ac', '2', '-map_metadata', '-1'],
          `assets/${entry}`
        );
      }
    }
  }

  // Optimize kept JPEG portraits / cover image (sharp at 1024px max, q:v 4)
  if (fs.existsSync(srcImagesDir)) {
    for (const entry of fs.readdirSync(srcImagesDir)) {
      if (!entry.toLowerCase().endsWith('.jpg') && !entry.toLowerCase().endsWith('.jpeg')) continue;
      const imgPath = path.join(srcImagesDir, entry);
      totalCompressed += compressWithFfmpeg(
        imgPath,
        ['-vf', "scale='min(1024,iw)':-2", '-q:v', '4', '-map_metadata', '-1'],
        `src/assets/images/${entry}`
      );
    }
  }
} else {
  console.warn('AVISO: ffmpeg não encontrado; mantendo mídia original (remoção de duplicados ainda aplicada).');
}

regenerateManifest(stageDistDir, appVersion);

const stagePkg = {
  name: 'firestorm-royale-lite',
  productName: 'Firestorm Royale Lite',
  version: appVersion,
  description: 'Firestorm Royale — Versão Lite Otimizada (mesmos recursos e qualidade)',
  author: 'GR Games · Firestorm Royale',
  main: 'electron/main.cjs',
};

const builderConfig = {
  appId: 'com.firestormroyale.game.lite',
  productName: 'Firestorm Royale Lite',
  ...(electronVersion ? { electronVersion } : {}),
  directories: {
    output: 'release',
  },
  files: ['dist/**/*', 'electron/**/*', 'package.json'],
  asar: true,
  npmRebuild: false,
  removePackageScripts: true,
  compression: 'maximum',
  electronLanguages: ['pt-BR', 'pt', 'en-US'],
  publish: null,
  win: {
    target: ['portable'],
  },
  portable: {
    artifactName: 'Firestorm-Royale-Lite-${version}-${arch}.${ext}',
  },
};

fs.writeFileSync(path.join(stageDir, 'package.json'), JSON.stringify(stagePkg, null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(stageDir, 'electron-builder.json'), JSON.stringify(builderConfig, null, 2) + '\n', 'utf8');

const finalDistSize = getDirSize(stageDistDir);
console.log(
  `Lite pronto em desktop-lite-dist/!\n` +
    `  dist original:   ${formatMb(origDistSize)}\n` +
    `  duplicados/lixo: -${formatMb(totalPruned)}\n` +
    `  compressão:      -${formatMb(totalCompressed)}\n` +
    `  dist LITE final: ${formatMb(finalDistSize)}`
);
