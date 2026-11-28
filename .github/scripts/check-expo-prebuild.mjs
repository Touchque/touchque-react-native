// Checks an Expo app after `npx expo prebuild` with the @touchque/react-native config plugin:
//   node check-expo-prebuild.mjs <app dir>
// The plugin must add what the Touchque SDKs need and never lower the template's own values: the iOS target the
// Podfile falls back to, and the minSdk of React Native's version catalog.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const app = process.argv[2] ?? '.';
const read = (file) => readFileSync(join(app, file), 'utf8');
const parts = (value) => String(value).split('.').map(Number);
const lower = (a, b) => {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0);
  return false;
};
const fail = (message) => {
  console.error(`::error::${message}`);
  process.exitCode = 1;
};

// iOS
const podfile = read('ios/Podfile');
const properties = JSON.parse(read('ios/Podfile.properties.json'));
const templateTarget = /podfile_properties\[\s*['"]ios\.deploymentTarget['"]\s*\]\s*\|\|\s*['"]([\d.]+)['"]/.exec(podfile)?.[1] ?? '16.0';
const iosTarget = properties['ios.deploymentTarget'] ?? templateTarget;
if (!/^\s*pod 'Touchque', :git => 'https:\/\/github\.com\/Touchque\/touchque-ios\.git', :tag => '[\d.]+' # @touchque\/react-native$/m.test(podfile)) {
  fail('ios/Podfile has no Touchque pod line');
}
if (lower(iosTarget, '16.0')) fail(`iOS deployment target ${iosTarget} is below 16.0`);
if (lower(iosTarget, templateTarget)) fail(`iOS deployment target ${iosTarget} is below the template's ${templateTarget}`);

const target = /^\s*target\s+'([^']+)'\s+do/m.exec(podfile)?.[1];
const infoPlist = read(`ios/${target}/Info.plist`);
if (!infoPlist.includes('<key>NSFaceIDUsageDescription</key>')) fail('Info.plist has no NSFaceIDUsageDescription');
if (!/<key>UIBackgroundModes<\/key>\s*<array>[\s\S]*?<string>remote-notification<\/string>/.test(infoPlist)) {
  fail('Info.plist has no remote-notification background mode');
}

// Android
const catalog = read('node_modules/react-native/gradle/libs.versions.toml');
const templateMinSdk = /^\s*minSdk\s*=\s*"(\d+)"/m.exec(catalog)?.[1] ?? '0';
const minSdk = /^android\.minSdkVersion=(\d+)$/m.exec(read('android/gradle.properties'))?.[1] ?? templateMinSdk;
if (lower(minSdk, '26')) fail(`Android minSdkVersion ${minSdk} is below 26`);
if (lower(minSdk, templateMinSdk)) fail(`Android minSdkVersion ${minSdk} is below React Native's ${templateMinSdk}`);

console.log(`iOS deployment target ${iosTarget} (template ${templateTarget}), Android minSdk ${minSdk} (React Native ${templateMinSdk})`);
