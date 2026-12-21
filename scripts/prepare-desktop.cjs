const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const electronDir = path.join(rootDir, 'electron');
const stageDir = path.join(rootDir, 'desktop-dist');
const rootPkgPath = path.join(rootDir, 'package.json');
const electronPkgPath = path.join(rootDir, 'node_modules', 'electron', 'package.json');

function ensureExists(targetPath, label) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${label} não encontrado em: ${targetPath}`);
  }
}

ensureExists(path.join(distDir, 'index.html'), 'Build Vite (dist/index.html)');
ensureExists(path.join(electronDir, 'main.cjs'), 'Electron main (electron/main.cjs)');
ensureExists(path.join(electronDir, 'preload.cjs'), 'Electron preload (electron/preload.cjs)');
ensureExists(rootPkgPath, 'package.json');
ensureExists(electronPkgPath, 'Pacote electron (node_modules/electron/package.json)');

const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8'));
const electronPkg = JSON.parse(fs.readFileSync(electronPkgPath, 'utf8'));
const appVersion = rootPkg.version && rootPkg.version !== '0.0.0' ? rootPkg.version : '1.0.0';
const electronVersion = electronPkg.version;

if (!electronVersion) {
  throw new Error('Não foi possível detectar a versão do Electron em node_modules/electron/package.json');
}

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });

fs.cpSync(distDir, path.join(stageDir, 'dist'), { recursive: true });
fs.cpSync(electronDir, path.join(stageDir, 'electron'), { recursive: true });

const stagePkg = {
  name: 'firestorm-royale',
  productName: 'Firestorm Royale',
  version: appVersion,
  description: 'Firestorm Royale — Battle Royale 3D',
  author: 'Firestorm Royale',
  main: 'electron/main.cjs',
};

const builderConfig = {
  appId: 'com.firestormroyale.game',
  productName: 'Firestorm Royale',
  electronVersion,
  directories: {
    output: 'release',
  },
  files: [
    'dist/**/*',
    'electron/**/*',
    'package.json',
  ],
  asar: true,
  npmRebuild: false,
  compression: 'store',
  publish: null,
  win: {
    target: ['portable'],
  },
  portable: {
    artifactName: 'Firestorm-Royale-Portable-${version}-${arch}.${ext}',
  },
};

fs.writeFileSync(path.join(stageDir, 'package.json'), JSON.stringify(stagePkg, null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(stageDir, 'electron-builder.json'), JSON.stringify(builderConfig, null, 2) + '\n', 'utf8');

console.log(`Staging pronto em desktop-dist/ (Firestorm Royale v${appVersion}, Electron v${electronVersion})`);
