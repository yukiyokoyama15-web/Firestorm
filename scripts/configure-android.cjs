const fs = require('fs');
const path = require('path');

const isJ2Prime = process.argv.includes('--j2prime') || process.env.VITE_J2_PRIME === '1';
const isUniversal =
  isJ2Prime || process.argv.includes('--universal') || process.env.VITE_UNIVERSAL_ARM32 === '1';
const androidDir = path.resolve(__dirname, '..', 'android');
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
const appGradlePath = path.join(androidDir, 'app', 'build.gradle');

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

if (!xml.includes('android:extractNativeLibs')) {
  xml = xml.replace(/<application\b/, '<application android:extractNativeLibs="true"');
}

if (!xml.includes('android:allowBackup')) {
  xml = xml.replace(/<application\b/, '<application android:allowBackup="false"');
}

fs.writeFileSync(manifestPath, xml, 'utf8');

// Inject universal ARM32 + ARM64 abiFilters into android/app/build.gradle
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');
  if (!gradle.includes("abiFilters 'armeabi-v7a', 'arm64-v8a'") && !gradle.includes('abiFilters "armeabi-v7a", "arm64-v8a"')) {
    gradle = gradle.replace(
      /(defaultConfig\s*\{)/,
      `$1\n        ndk {\n            abiFilters 'armeabi-v7a', 'arm64-v8a'\n        }`
    );
  }
  // Ensure single universal APK (never split out ARM32)
  gradle = gradle.replace(/splits\s*\{[\s\S]*?abi\s*\{[\s\S]*?enable\s+true[\s\S]*?\}[\s\S]*?\}/g, (block) =>
    block.replace(/enable\s+true/, 'enable false')
  );
  fs.writeFileSync(appGradlePath, gradle, 'utf8');
  console.log("android/app/build.gradle atualizado: ndk { abiFilters 'armeabi-v7a', 'arm64-v8a' } (Universal ARM32 + ARM64).");
}

// Optimize gradle.properties for fast, low-overhead builds
const gradlePropsPath = path.join(androidDir, 'gradle.properties');
if (fs.existsSync(gradlePropsPath)) {
  let props = fs.readFileSync(gradlePropsPath, 'utf8');
  if (!props.includes('org.gradle.parallel=true')) {
    props += '\norg.gradle.parallel=true\n';
  }
  if (!props.includes('android.nonTransitiveRClass=true')) {
    props += 'android.nonTransitiveRClass=true\n';
  }
  fs.writeFileSync(gradlePropsPath, props, 'utf8');
}

if (isUniversal) {
  const varsGradlePath = path.join(androidDir, 'variables.gradle');
  if (fs.existsSync(varsGradlePath)) {
    let vars = fs.readFileSync(varsGradlePath, 'utf8');
    vars = vars.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 23');
    fs.writeFileSync(varsGradlePath, vars, 'utf8');
    console.log('variables.gradle atualizado: minSdkVersion = 23 (Android 6.0+ Universal ARM32/ARM64).');
  }
}

if (isJ2Prime) {
  const stringsPath = path.join(androidDir, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
  if (fs.existsSync(stringsPath)) {
    let stringsXml = fs.readFileSync(stringsPath, 'utf8');
    stringsXml = stringsXml
      .replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">Firestorm Royale</string>')
      .replace(
        /<string name="title_activity_main">[^<]*<\/string>/,
        '<string name="title_activity_main">Firestorm Royale</string>'
      );
    fs.writeFileSync(stringsPath, stringsXml, 'utf8');
    console.log('strings.xml atualizado para Firestorm Royale (HUD 100% Padrão, Universal ARM32/ARM64).');
  }
}

console.log(
  `AndroidManifest.xml e build.gradle atualizados (${
    isJ2Prime ? 'Universal J2 Prime ARM32+ARM64 Android 6.0+' : isUniversal ? 'Universal ARM32+ARM64 Android 6.0+' : 'Padrão'
  }) com permissões de rede, voz, extractNativeLibs e largeHeap.`
);


