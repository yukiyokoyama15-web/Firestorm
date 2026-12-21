const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const pkgPath = path.join(rootDir, 'package.json');

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error(`dist/index.html não encontrado em: ${distDir}`);
}

const pkg = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, 'utf8')) : {};
const version = pkg.version && pkg.version !== '0.0.0' ? pkg.version : '1.0.0';
const shortSha = (process.env.GITHUB_SHA || 'local').slice(0, 8);
const commitSha = (process.env.GITHUB_SHA || '').trim();
const createdAt = new Date().toISOString();
const stamp = createdAt.replace(/[-:TZ.]/g, '').slice(0, 14);
const buildId = `${stamp}-${shortSha}`;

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
    const relPath = path.relative(distDir, fullPath).split(path.sep).join('/');
    if (relPath === 'manifest.json' || relPath === '.nojekyll' || relPath.startsWith('.git/')) {
      continue;
    }
    const content = fs.readFileSync(fullPath);
    const hash = crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
    files[relPath] = {
      hash,
      size: content.length,
    };
  }
}

walk(distDir);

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
  version,
  createdAt,
  ...(updateUrls.length > 0 ? { updateUrls } : {}),
  fileCount: Object.keys(files).length,
  files,
};

const outPath = path.join(distDir, 'manifest.json');
fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(`manifest.json gerado: buildId=${buildId}, arquivos=${manifest.fileCount}`);
