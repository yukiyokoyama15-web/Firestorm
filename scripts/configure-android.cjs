const fs = require('fs');
const path = require('path');

const isJ2Prime = process.argv.includes('--j2prime') || process.env.VITE_J2_PRIME === '1';
const androidDir = path.resolve(__dirname, '..', 'android');
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');

if (!fs.existsSync(manifestPath)) {
  throw new Error(`AndroidManifest.xml não encontrado em: ${manifestPath}`);
}

let xml = fs.readFileSync(manifestPath, 'utf8');

const permissions = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
];

for (const perm of permissions) {
  if (!xml.includes(perm)) {
    xml = xml.replace(
      /<application\b/,
      `    <uses-permission android:name="${perm}" />\n    <application`
    );
  }
}

if (!xml.includes('android:usesCleartextTraffic')) {
  xml = xml.replace(/<application\b/, '<application android:usesCleartextTraffic="true"');
}

if (!xml.includes('android:largeHeap')) {
  xml = xml.replace(/<application\b/, '<application android:largeHeap="true"');
}

if (!xml.includes('android:hardwareAccelerated')) {
  xml = xml.replace(/<application\b/, '<application android:hardwareAccelerated="true"');
}

fs.writeFileSync(manifestPath, xml, 'utf8');

if (isJ2Prime) {
  const varsGradlePath = path.join(androidDir, 'variables.gradle');
  if (fs.existsSync(varsGradlePath)) {
    let vars = fs.readFileSync(varsGradlePath, 'utf8');
    vars = vars.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 23');
    fs.writeFileSync(varsGradlePath, vars, 'utf8');
    console.log('variables.gradle atualizado: minSdkVersion = 23 (Android 6.0 Marshmallow / J2 Prime).');
  }

  const stringsPath = path.join(androidDir, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
  if (fs.existsSync(stringsPath)) {
    let stringsXml = fs.readFileSync(stringsPath, 'utf8');
    stringsXml = stringsXml
      .replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">Firestorm J2 Prime</string>')
      .replace(
        /<string name="title_activity_main">[^<]*<\/string>/,
        '<string name="title_activity_main">Firestorm J2 Prime</string>'
      );
    fs.writeFileSync(stringsPath, stringsXml, 'utf8');
    console.log('strings.xml atualizado para Firestorm J2 Prime.');
  }
}

console.log(
  `AndroidManifest.xml atualizado (${isJ2Prime ? 'Modo J2 Prime Android 6.0+' : 'Padrão'}) com permissões de rede, voz e largeHeap.`
);

