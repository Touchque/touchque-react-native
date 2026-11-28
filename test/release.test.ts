// Release consistency: the versions and tags every install path names agree, so a release bump can't miss one.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Paths are built from strings: React Native's global URL type is not node:url's.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');
const pkg = JSON.parse(read('package.json'));

const podspec = read('touchque-react-native.podspec');
const plugin = read('plugin/withTouchque.js');
const readme = read('README.md');
const changelog = read('CHANGELOG.md');
const gradle = read('android/build.gradle');
const examplePodfile = read('example/ios/Podfile');

describe('release consistency', () => {
  it('tags the package with its plain version', () => {
    expect(podspec).toContain("s.version = package['version']");
    expect(podspec).toContain(":tag => s.version.to_s");
    expect(changelog).toMatch(new RegExp(`^## \\[${pkg.version.replace(/\./g, '\\.')}\\] — `, 'm'));
  });

  it('names one touchque-ios version everywhere', () => {
    const tag = /DEFAULT_POD = \{ git: '([^']+)', tag: '([^']+)' \}/.exec(plugin);
    expect(tag?.[1]).toBe('https://github.com/Touchque/touchque-ios.git');
    const ios = tag![2];
    const podTags = [podspec, readme, examplePodfile, plugin].flatMap((text) =>
      [...text.matchAll(/:tag => '([^'$]+)'|"tag": "([^"]+)"/g)].map((m) => m[1] ?? m[2]));
    expect(podTags.length).toBeGreaterThanOrEqual(5);
    expect(new Set(podTags)).toEqual(new Set([ios]));
    // CocoaPods: the same minor line (~> 1.0.0 allows 1.0.x).
    expect(podspec).toContain(`s.dependency 'Touchque/Bridge', '~> ${ios}'`);
    expect(readme).toContain(`git tag \`${ios}\``);
  });

  it('names one touchque-android version everywhere', () => {
    const android = /touchqueAndroidVersion', '([^']+)'/.exec(gradle)?.[1];
    expect(android).toMatch(/^\d+\.\d+\.\d+$/);
    const coordinates = [readme, changelog].flatMap((text) => [...text.matchAll(/com\.touchque:touchque-android:(\d+\.\d+\.\d+)/g)].map((m) => m[1]));
    expect(coordinates.length).toBeGreaterThanOrEqual(2);
    expect(new Set(coordinates)).toEqual(new Set([android]));
  });

  it('ships the built package only: no TypeScript source, example or tests', () => {
    expect(pkg.files).toEqual(['dist', 'ios', 'android/build.gradle', 'android/src', 'plugin', 'app.plugin.js', 'touchque-react-native.podspec', 'CHANGELOG.md']);
    for (const field of ['main', 'module', 'types']) expect(pkg[field]).toMatch(/^\.\/dist\//);
    expect(pkg).not.toHaveProperty('react-native');
    expect(pkg).not.toHaveProperty('source');
    expect(pkg.homepage).toBe('https://touchque.com');
    expect(pkg.repository.url).toBe('git+https://github.com/Touchque/touchque-react-native.git');
  });
});

describe('README', () => {
  it('documents the stable codes the native SDKs pass through', () => {
    const codes = [
      // configure, TLS pinning and offline codes
      'insecure_base_url', 'tls_pin_mismatch', 'offline_not_ready', 'not_for_this_phone', 'offline_qr_invalid', 'offline_keys_renewed',
      // refusals the user can try again (outcome.retryable)
      'APPROVAL_TOKEN_REQUIRED', 'APPROVE_FAILED', 'BIOMETRIC_ATTESTATION_EXPIRED', 'BIOMETRIC_ATTESTATION_REQUIRED', 'CHALLENGE_REQUIRED',
      'DEVICE_SECRET_UNAVAILABLE', 'HARDWARE_SIGNATURE_REQUIRED', 'NOT_AUTHENTICATED', 'NOT_CONNECTED', 'RISK_ENGINE_UNAVAILABLE', 'TIMEOUT',
      // the Mobile SDK switched off
      'feature_off', 'feature_not_in_plan', 'feature_read_only',
    ];
    expect(codes.filter((code) => !readme.includes(`\`${code}\``))).toEqual([]);
    expect(readme).toContain('retryable');
  });
});

describe('example', () => {
  const backend = read('example/backend/server.mjs');
  it('calls only routes its backend has', () => {
    // The backend's routes: 'METHOD /path' handlers, plus GET /demo/requests/{requestId}.
    const routes = [...backend.matchAll(/^ {2}'(GET|POST) (\/[^' ]*)':/gm)].map((m) => `${m[1]} ${m[2]}`);
    expect(routes).toContain('POST /demo/mobile/enroll');
    expect(backend).toContain('/^\\/demo\\/requests\\/([^/]+)$/');
    const known = (call: string) => routes.includes(call) || /^GET \/demo\/requests\/\{\}$/.test(call);
    // The app's calls: shop('METHOD', '/path' or `/path/${id}`, ...).
    const app = read('example/App.tsx');
    const calls = [...app.matchAll(/shop\(\s*'(GET|POST)',\s*(?:'([^']+)'|`([^`]+)`)/g)].map((m) => `${m[1]} ${(m[2] ?? m[3]).replace(/\$\{[^}]+\}/g, '{}')}`);
    expect(calls.length).toBeGreaterThanOrEqual(4);
    expect(calls.filter((call) => !known(call))).toEqual([]);
  });

  it('asks the user before it moves approvals from another phone', () => {
    const app = read('example/App.tsx');
    expect(app).toContain('Another phone approves for you');
    expect(app).toContain('Move approvals to this phone?');
    // replace: true is sent from the dialog's button only.
    expect([...app.matchAll(/enable\(true\)/g)]).toHaveLength(1);
    expect(app).toMatch(/onPress: run\(\(\) => enable\(true\)\)/);
  });
});

describe('public text', () => {
  const files = (dir: string): string[] =>
    readdirSync(join(ROOT, dir)).flatMap((name) => {
      const path = join(ROOT, dir, name);
      if (['node_modules', 'dist', 'Pods', 'build', 'fixtures', '.gradle'].includes(name)) return [];
      if (statSync(path).isDirectory()) return files(relative(ROOT, path));
      return /\.(md|ts|tsx|js|mjs|json|kt|swift|m|gradle|podspec|rb|yml|plist|xml|properties|pro)$|^Podfile$/.test(name) ? [relative(ROOT, path)] : [];
    });
  const text = ['.', 'src', 'plugin', 'ios', 'android', 'example', '.github']
    .flatMap((dir) => (dir === '.' ? readdirSync(ROOT).filter((n) => statSync(join(ROOT, n)).isFile()) : files(dir)))
    .filter((file) => !/package-lock\.json$/.test(file));

  it('spells the brand Touchque', () => {
    expect(text.filter((file) => /Touch[Q]ue/.test(read(file)))).toEqual([]); // capital Q
  });

  it('has no monorepo paths, local machine paths or local test servers', () => {
    expect(text.filter((file) => /\.\.\/\.\.\/\.\.\/|\.\.\/touchque-(ios|android)['"]|sdks\/|localhost:\d|\/Users\/|\/usr\/local\//.test(read(file)))).toEqual([]);
  });
});
