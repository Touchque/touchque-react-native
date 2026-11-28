// Checks what `npm pack` puts in the package:
//   npm pack --dry-run --json --ignore-scripts > pack.json && node check-pack.mjs pack.json
// The package is the built JavaScript (dist/), the native glue (ios/, android/), the Expo config plugin, the podspec,
// README, LICENSE and CHANGELOG. Never the TypeScript source, the example, the tests or the CI files.
import { readFileSync } from 'node:fs';

const [pack] = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const files = pack.files.map((f) => f.path).sort();

const allowed = /^(dist|plugin|ios|android)\/|^(app\.plugin\.js|touchque-react-native\.podspec|README\.md|LICENSE|CHANGELOG\.md|package\.json)$/;
const required = [
  'dist/index.js', 'dist/index.mjs', 'dist/index.d.ts', 'dist/index.d.mts',
  'plugin/withTouchque.js', 'app.plugin.js', 'touchque-react-native.podspec',
  'ios/TouchqueNative.swift', 'ios/TouchqueNative.m',
  'android/build.gradle', 'android/src/main/AndroidManifest.xml',
  'android/src/main/java/com/touchque/reactnative/TouchqueModule.kt',
  'android/src/main/java/com/touchque/reactnative/TouchquePackage.kt',
  'README.md', 'LICENSE', 'CHANGELOG.md', 'package.json',
];

const missing = required.filter((f) => !files.includes(f));
const unexpected = files.filter((f) => !allowed.test(f));
if (missing.length || unexpected.length) {
  console.error(`::error::npm pack: missing ${JSON.stringify(missing)}, unexpected ${JSON.stringify(unexpected)}`);
  process.exit(1);
}
console.log(`${files.length} files:\n  ${files.join('\n  ')}`);
