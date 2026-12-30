const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

const KEEP_AISTUDIO_FILES = new Set(['videoplayback_f378d3f6.mp4']);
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
    if (entry.isDirectory()) total += getDirSize(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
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
  const tmpPath = inputPath + `.j2.tmp${ext}`;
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
    if (newSize > 0 && newSize < origSize * 0.95) {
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

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error('dist/index.html não encontrado. Execute VITE_J2_PRIME=1 npm run build antes.');
}

const origSize = getDirSize(distDir);
console.log(`Otimizando dist/ para Galaxy J2 Prime (tamanho inicial: ${formatMb(origSize)})...`);

let pruned = 0;

// 1. Prune unused AI Studio uploads
const aistudioDir = path.join(distDir, 'assets', 'aistudio');
if (fs.existsSync(aistudioDir)) {
  for (const entry of fs.readdirSync(aistudioDir)) {
    if (!KEEP_AISTUDIO_FILES.has(entry)) {
      pruned += removeFileIfExists(path.join(aistudioDir, entry), `aistudio/${entry}`);
    }
  }
}

// 2. Remove duplicate USDZ copy inside dist/src/assets/
const srcAssetsDir = path.join(distDir, 'src', 'assets');
if (fs.existsSync(srcAssetsDir)) {
  for (const entry of fs.readdirSync(srcAssetsDir, { withFileTypes: true })) {
    const full = path.join(srcAssetsDir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.usdz')) {
      pruned += removeFileIfExists(full, `src/assets/${entry.name} (duplicado)`);
    }
  }
}

// 3. Keep only active portrait images in dist/src/assets/images/
const srcImagesDir = path.join(distDir, 'src', 'assets', 'images');
if (fs.existsSync(srcImagesDir)) {
  for (const entry of fs.readdirSync(srcImagesDir)) {
    if (!KEEP_SRC_IMAGES.has(entry)) {
      pruned += removeFileIfExists(path.join(srcImagesDir, entry), `src/assets/images/${entry}`);
    }
  }
}

// 4. Remove duplicate trailer and unused guitar loop
pruned += removeFileIfExists(path.join(distDir, 'assets', 'video', 'trailer.mp4'), 'assets/video/trailer.mp4');
pruned += removeFileIfExists(path.join(distDir, 'assets', 'audio', 'lobby_guitar_loop.mp3'), 'assets/audio/lobby_guitar_loop.mp3');

// 5. Remove duplicate AAA texture folder
pruned += removeDirIfExists(path.join(distDir, 'AAA'), 'AAA/ (duplicado)');

// 6. Compress media for 8GB storage / 1.5GB RAM J2 Prime
let compressed = 0;
if (hasFfmpeg()) {
  const trailerPath = path.join(distDir, 'trailer.mp4');
  if (fs.existsSync(trailerPath)) {
    compressed += compressWithFfmpeg(
      trailerPath,
      [
        '-vf', "scale='min(854,iw)':-2",
        '-c:v', 'libx264',
        '-preset', 'slow',
        '-crf', '30',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-c:a', 'aac',
        '-b:a', '64k',
        '-ac', '1',
      ],
      'trailer.mp4'
    );
  }

  const memeClipPath = path.join(distDir, 'assets', 'aistudio', 'videoplayback_f378d3f6.mp4');
  if (fs.existsSync(memeClipPath)) {
    compressed += compressWithFfmpeg(
      memeClipPath,
      [
        '-vf', "scale='min(640,iw)':-2",
        '-c:v', 'libx264',
        '-preset', 'slow',
        '-crf', '30',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-c:a', 'aac',
        '-b:a', '64k',
        '-ac', '1',
      ],
      'videoplayback_f378d3f6.mp4'
    );
  }

  const assetsDir = path.join(distDir, 'assets');
  if (fs.existsSync(assetsDir)) {
    for (const entry of fs.readdirSync(assetsDir)) {
      if (!entry.toLowerCase().endsWith('.mp3')) continue;
      const mp3Path = path.join(assetsDir, entry);
      if (fs.statSync(mp3Path).size > 300 * 1024) {
        compressed += compressWithFfmpeg(
          mp3Path,
          ['-c:a', 'libmp3lame', '-b:a', '64k', '-ar', '32000', '-ac', '1', '-map_metadata', '-1'],
          `assets/${entry}`
        );
      }
    }
  }

  if (fs.existsSync(srcImagesDir)) {
    for (const entry of fs.readdirSync(srcImagesDir)) {
      if (!entry.toLowerCase().endsWith('.jpg') && !entry.toLowerCase().endsWith('.jpeg')) continue;
      compressed += compressWithFfmpeg(
        path.join(srcImagesDir, entry),
        ['-vf', "scale='min(720,iw)':-2", '-q:v', '6', '-map_metadata', '-1'],
        `src/assets/images/${entry}`
      );
    }
  }
}

// 6.5. Garantir CSS 100% compatível com Android 6.0 WebView (remove @layer, oklch, color-mix, etc.)
const { processDistCss } = require('./compat-css-android.cjs');
processDistCss(distDir);

// 7. Regenerate manifest.json
const files = {};
function walk(currentDir) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (!entry.isFile()) continue;
    const rel = path.relative(distDir, full).split(path.sep).join('/');
    if (rel === 'manifest.json' || rel === '.nojekyll' || rel.startsWith('.git/')) continue;
    const buf = fs.readFileSync(full);
    files[rel] = {
      hash: crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16),
      size: buf.length,
    };
  }
}
walk(distDir);

const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const appVersion = rootPkg.version && rootPkg.version !== '0.0.0' ? rootPkg.version : '1.0.0';
const shortSha = (process.env.GITHUB_SHA || 'local').slice(0, 8);
const createdAt = new Date().toISOString();
const stamp = createdAt.replace(/[-:TZ.]/g, '').slice(0, 14);
const buildId = `${stamp}-${shortSha}-j2prime`;

fs.writeFileSync(
  path.join(distDir, 'manifest.json'),
  JSON.stringify(
    {
      buildId,
      commitSha: (process.env.GITHUB_SHA || '').trim(),
      version: appVersion,
      edition: 'j2prime',
      createdAt,
      fileCount: Object.keys(files).length,
      files,
    },
    null,
    2
  ) + '\n',
  'utf8'
);

const finalSize = getDirSize(distDir);
console.log(
  `Dist J2 Prime pronto!\n` +
    `  original:  ${formatMb(origSize)}\n` +
    `  removido:  -${formatMb(pruned)}\n` +
    `  comprimido:-${formatMb(compressed)}\n` +
    `  final:     ${formatMb(finalSize)}`
);
