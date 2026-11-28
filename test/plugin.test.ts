import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const plugin = require('../plugin/withTouchque.js');
const { compileModsAsync, withGradleProperties, withPodfileProperties } = require('@expo/config-plugins');

// Paths are built from strings: React Native's global URL type is not node:url's.
const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'expo-sdk-58');
const LOCAL_MAVEN = "mavenLocal { content { includeGroup 'com.touchque' } }";
const PODFILE = `platform :ios, '16.0'

target 'Shop' do
  use_expo_modules!
  config = use_native_modules!
end
`;

describe('Expo config plugin helpers', () => {
  it('adds the Touchque pod once, inside the app target', () => {
    const once = plugin.addPod(PODFILE, plugin.podLine());
    const twice = plugin.addPod(once, plugin.podLine({ path: '/path/to/touchque-ios' }));
    expect(once).toContain("  pod 'Touchque', :git => 'https://github.com/Touchque/touchque-ios.git', :tag => '1.0.0' # @touchque/react-native");
    expect(twice.match(/pod 'Touchque'/g)).toHaveLength(1);
    expect(twice).toContain("pod 'Touchque', :path => '/path/to/touchque-ios'");
    expect(twice.indexOf("pod 'Touchque'")).toBeGreaterThan(twice.indexOf('use_expo_modules!'));
  });

  it('sets the Face ID text and background pushes without dropping what is there', () => {
    const plist = plugin.setInfoPlist({ NSFaceIDUsageDescription: 'Ours', UIBackgroundModes: ['audio'] });
    expect(plist.NSFaceIDUsageDescription).toBe('Ours');
    expect(plist.UIBackgroundModes).toEqual(['audio', 'remote-notification']);
    expect(plugin.setInfoPlist({}, { faceIDPermission: 'Confirm payments with Face ID.' }).NSFaceIDUsageDescription).toBe('Confirm payments with Face ID.');
  });

  it("reads the Podfile's own deployment target", () => {
    expect(plugin.podfileDeploymentTarget("platform :ios, podfile_properties['ios.deploymentTarget'] || '16.4'")).toBe('16.4');
    expect(plugin.podfileDeploymentTarget(PODFILE)).toBe('16.0');
    expect(plugin.podfileDeploymentTarget('platform :ios, min_ios_version_supported')).toBeNull();
    expect(plugin.podfileDeploymentTarget(null)).toBeNull();
  });

  it('raises a fixed Podfile platform below 16.0 and leaves the rest', () => {
    expect(plugin.raisePodfilePlatform("platform :ios, '15.1'\n")).toBe("platform :ios, '16.0'\n");
    expect(plugin.raisePodfilePlatform("platform :ios, '17.0'\n")).toBe("platform :ios, '17.0'\n");
    const expo = "platform :ios, podfile_properties['ios.deploymentTarget'] || '15.1'\n";
    expect(plugin.raisePodfilePlatform(expo)).toBe(expo);
  });

  it('never lowers the iOS deployment target in Podfile.properties.json', () => {
    const sdk58 = "platform :ios, podfile_properties['ios.deploymentTarget'] || '16.4'";
    const older = "platform :ios, podfile_properties['ios.deploymentTarget'] || '15.1'";
    const hermes = { 'expo.jsEngine': 'hermes' };
    // No key: the Podfile's default applies, and only a default below 16.0 is raised.
    expect(plugin.setPodfileProperties(hermes, sdk58)).toEqual(hermes);
    expect(plugin.setPodfileProperties(hermes, older)).toEqual({ ...hermes, 'ios.deploymentTarget': '16.0' });
    expect(plugin.setPodfileProperties(hermes, null)).toEqual(hermes);
    // A key: raised when lower, kept when higher.
    expect(plugin.setPodfileProperties({ 'ios.deploymentTarget': '15.1' }, sdk58)['ios.deploymentTarget']).toBe('16.0');
    expect(plugin.setPodfileProperties({ 'ios.deploymentTarget': '16.4' }, sdk58)['ios.deploymentTarget']).toBe('16.4');
    expect(plugin.setPodfileProperties({ 'ios.deploymentTarget': '17.2' }, older)['ios.deploymentTarget']).toBe('17.2');
  });

  it('raises the Xcode deployment target only where it is lower', () => {
    const configurations = plugin.setBuildSettings({
      A: { isa: 'XCBuildConfiguration', buildSettings: { IPHONEOS_DEPLOYMENT_TARGET: '15.1' }, name: 'Debug' },
      A_comment: 'Debug',
      B: { isa: 'XCBuildConfiguration', buildSettings: { IPHONEOS_DEPLOYMENT_TARGET: '"18.0"' }, name: 'Release' },
      C: { isa: 'XCBuildConfiguration', buildSettings: { PRODUCT_NAME: 'Shop' }, name: 'Release' },
      D: { isa: 'XCBuildConfiguration', buildSettings: { IPHONEOS_DEPLOYMENT_TARGET: '16.4' }, name: 'Release' },
    });
    expect(configurations.A.buildSettings.IPHONEOS_DEPLOYMENT_TARGET).toBe('16.0');
    expect(configurations.B.buildSettings.IPHONEOS_DEPLOYMENT_TARGET).toBe('"18.0"');
    expect(configurations.C.buildSettings).toEqual({ PRODUCT_NAME: 'Shop' });
    expect(configurations.D.buildSettings.IPHONEOS_DEPLOYMENT_TARGET).toBe('16.4');
  });

  it('never lowers the Android minSdkVersion', () => {
    const hermes = { type: 'property', key: 'hermesEnabled', value: 'true' };
    // No key: the template default applies, and only a default below 26 is raised.
    expect(plugin.setGradleProperties([hermes], '24')).toEqual([hermes, { type: 'property', key: 'android.minSdkVersion', value: '26' }]);
    expect(plugin.setGradleProperties([hermes], '28')).toEqual([hermes]);
    expect(plugin.setGradleProperties([hermes], null)).toEqual([hermes]);
    // A key: raised when lower, kept when higher.
    expect(plugin.setGradleProperties([{ type: 'property', key: 'android.minSdkVersion', value: '24' }], null))
      .toEqual([{ type: 'property', key: 'android.minSdkVersion', value: '26' }]);
    expect(plugin.setGradleProperties([{ type: 'property', key: 'android.minSdkVersion', value: '28' }], '24'))
      .toEqual([{ type: 'property', key: 'android.minSdkVersion', value: '28' }]);
  });

  it('adds the local Maven repository once, for the com.touchque group only', () => {
    const gradle = 'allprojects {\n  repositories {\n    google()\n  }\n}\n';
    const once = plugin.addMavenLocal(gradle);
    expect(once).toContain(`repositories {\n    ${LOCAL_MAVEN}`);
    expect(once).not.toContain('mavenLocal()');
    expect(plugin.addMavenLocal(once)).toBe(once);
    expect(plugin.addMavenLocal('apply plugin: "com.facebook.react.rootproject"\n')).toContain(`allprojects {\n  repositories {\n    ${LOCAL_MAVEN}`);
  });
});

describe('Expo config plugin on the Expo SDK 58 template (Expo mods, as in `expo prebuild`)', () => {
  const roots: string[] = [];
  afterEach(() => {
    roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
  });

  /** Runs the plugin through @expo/config-plugins on a copy of the template; `edit` changes the copy first. */
  async function prebuild(plugins: unknown[], { minSdk = '24', edit }: { minSdk?: string; edit?: (root: string) => void } = {}) {
    const root = mkdtempSync(join(tmpdir(), 'touchque-rn-plugin-'));
    roots.push(root);
    cpSync(TEMPLATE, root, { recursive: true });
    // React Native's version catalog: Expo's default minSdk without android.minSdkVersion.
    mkdirSync(join(root, 'node_modules', 'react-native', 'gradle'), { recursive: true });
    writeFileSync(join(root, 'node_modules', 'react-native', 'package.json'), '{ "name": "react-native", "version": "0.88.1" }\n');
    writeFileSync(join(root, 'node_modules', 'react-native', 'gradle', 'libs.versions.toml'), `[versions]\nminSdk = "${minSdk}"\ncompileSdk = "37"\n`);
    edit?.(root);

    let config: Record<string, any> = { name: 'HelloWorld', slug: 'hello-world', _internal: { projectRoot: root } };
    for (const entry of plugins) {
      const [fn, options] = Array.isArray(entry) ? entry : [entry, undefined];
      config = fn(config, options);
    }
    const history = config._internal.pluginHistory;
    await compileModsAsync(config, { projectRoot: root, platforms: ['ios', 'android'] });

    const read = (file: string) => readFileSync(join(root, file), 'utf8');
    return {
      history,
      podfile: read('ios/Podfile'),
      properties: JSON.parse(read('ios/Podfile.properties.json')) as Record<string, string>,
      pbxproj: read('ios/HelloWorld.xcodeproj/project.pbxproj'),
      infoPlist: read('ios/HelloWorld/Info.plist'),
      gradleProperties: read('android/gradle.properties'),
      buildGradle: read('android/build.gradle'),
    };
  }

  const targets = (pbxproj: string) => [...pbxproj.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([^;]+);/g)].map((m) => m[1]);

  it("keeps the template's iOS 16.4 and sets what the SDK needs", async () => {
    const out = await prebuild([plugin]);
    // The template's 16.4 (Podfile fallback and build settings) stays: no ios.deploymentTarget is written.
    expect(out.properties).toEqual({ 'expo.jsEngine': 'hermes', EX_DEV_CLIENT_NETWORK_INSPECTOR: 'true' });
    expect(out.podfile).toContain("platform :ios, podfile_properties['ios.deploymentTarget'] || '16.4'");
    expect(new Set(targets(out.pbxproj))).toEqual(new Set(['16.4']));
    // The pod line, right after use_expo_modules!.
    expect(out.podfile).toMatch(/use_expo_modules!\n\s+pod 'Touchque', :git => 'https:\/\/github\.com\/Touchque\/touchque-ios\.git', :tag => '1\.0\.0' # @touchque\/react-native\n/);
    // Face ID text and silent pushes.
    expect(out.infoPlist).toMatch(/<key>NSFaceIDUsageDescription<\/key>\s*<string>Approve requests with Face ID\.<\/string>/);
    expect(out.infoPlist).toMatch(/<key>UIBackgroundModes<\/key>\s*<array>\s*<string>remote-notification<\/string>/);
    // Android: React Native's minSdk 24 is below the SDK's 26.
    expect(out.gradleProperties).toMatch(/^android\.minSdkVersion=26$/m);
  });

  it('raises lower targets an app set, and never lowers higher ones', async () => {
    const low = await prebuild([plugin], {
      edit(root) {
        writeFileSync(join(root, 'ios', 'Podfile.properties.json'), JSON.stringify({ 'ios.deploymentTarget': '15.1' }));
        const pbxproj = join(root, 'ios', 'HelloWorld.xcodeproj', 'project.pbxproj');
        writeFileSync(pbxproj, readFileSync(pbxproj, 'utf8').replaceAll('IPHONEOS_DEPLOYMENT_TARGET = 16.4;', 'IPHONEOS_DEPLOYMENT_TARGET = 15.1;'));
        writeFileSync(join(root, 'android', 'gradle.properties'), 'android.minSdkVersion=24\n');
      },
    });
    expect(low.properties['ios.deploymentTarget']).toBe('16.0');
    expect(new Set(targets(low.pbxproj))).toEqual(new Set(['16.0']));
    expect(low.gradleProperties).toMatch(/^android\.minSdkVersion=26$/m);

    const high = await prebuild([plugin], {
      minSdk: '28',
      edit(root) {
        writeFileSync(join(root, 'ios', 'Podfile.properties.json'), JSON.stringify({ 'ios.deploymentTarget': '17.0' }));
      },
    });
    expect(high.properties['ios.deploymentTarget']).toBe('17.0');
    expect(new Set(targets(high.pbxproj))).toEqual(new Set(['16.4']));
    expect(high.gradleProperties).not.toMatch(/android\.minSdkVersion/);
  });

  it('runs once, with the options of the first entry', async () => {
    const out = await prebuild([
      [plugin, { iosPod: { path: '/path/to/touchque-ios' }, faceIDPermission: 'Confirm payments with Face ID.' }],
      plugin,
    ]);
    expect(out.history['@touchque/react-native']).toEqual({ name: '@touchque/react-native', version: '1.0.0' });
    expect(out.podfile.match(/pod 'Touchque'/g)).toHaveLength(1);
    expect(out.podfile).toContain("pod 'Touchque', :path => '/path/to/touchque-ios' # @touchque/react-native");
    expect(out.infoPlist).toContain('<string>Confirm payments with Face ID.</string>');
  });

  it('adds the local Maven repository (com.touchque only) on request, and nothing without it', async () => {
    const out = await prebuild([[plugin, { androidMavenLocal: true }]]);
    expect(out.buildGradle.split(LOCAL_MAVEN)).toHaveLength(2);
    expect(out.buildGradle).toMatch(/allprojects \{\n {2}repositories \{\n {4}mavenLocal \{ content \{ includeGroup 'com\.touchque' \} \}/);
    expect((await prebuild([plugin])).buildGradle).not.toContain('mavenLocal');
  });

  // A stand-in for expo-build-properties with { android: { minSdkVersion: 24 }, ios: { deploymentTarget: '16.4' } }:
  // it sets android.minSdkVersion in gradle.properties and ios.deploymentTarget in Podfile.properties.json, as the real
  // plugin does. Expo runs the plugins' changes in reverse order: the plugin listed first in "plugins" writes last.
  const buildProperties = (config: Record<string, unknown>) => {
    let next = withGradleProperties(config, (c: { modResults: { type: string; key?: string; value?: string }[] }) => {
      c.modResults = c.modResults.filter((p) => !(p.type === 'property' && p.key === 'android.minSdkVersion'));
      c.modResults.push({ type: 'property', key: 'android.minSdkVersion', value: '24' });
      return c;
    });
    next = withPodfileProperties(next, (c: { modResults: Record<string, string> }) => {
      c.modResults['ios.deploymentTarget'] = '16.4';
      return c;
    });
    return next;
  };

  it('has the last word on minSdkVersion only when listed before expo-build-properties', async () => {
    const first = await prebuild([plugin, buildProperties]);
    expect(first.gradleProperties).toMatch(/^android\.minSdkVersion=26$/m);
    expect(first.properties['ios.deploymentTarget']).toBe('16.4');

    // Listed after it, the raise to 26 is overwritten without a warning (the README says to list this plugin first).
    const after = await prebuild([buildProperties, plugin]);
    expect(after.gradleProperties).toMatch(/^android\.minSdkVersion=24$/m);
    expect(after.properties['ios.deploymentTarget']).toBe('16.4');
  });
});
