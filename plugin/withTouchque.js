// Expo config plugin for @touchque/react-native (`npx expo prebuild`).
//
//   "plugins": [["@touchque/react-native", {
//     "faceIDPermission": "Approve requests with Face ID.",
//     "iosPod": { "git": "https://github.com/Touchque/touchque-ios.git", "tag": "1.0.0" },  // or { "path": "/path/to/touchque-ios" }
//     "androidMavenLocal": false
//   }]]
//
// iOS: the Face ID text, the remote-notification background mode, the Touchque pod line and a deployment
// target of at least 16.0. Android: minSdkVersion of at least 26. The plugin only raises a value that is lower
// than what the Touchque SDKs need: a higher one, set by the app or by the Expo template, stays as it is.
// Expo runs the plugins' changes in reverse order, so a plugin listed BEFORE this one in "plugins" (for example
// expo-build-properties with android.minSdkVersion 24) has the last word: list this plugin first.

const fs = require('fs');
const path = require('path');
const pkg = require('../package.json');

const MARK = '# @touchque/react-native';
// Gradle: the local Maven repository, for the com.touchque group only (never other libraries from it).
const MAVEN_LOCAL = "mavenLocal { content { includeGroup 'com.touchque' } } // @touchque/react-native";
// The touchque-ios tag this release is built and tested with (the native SDKs are released together).
const DEFAULT_POD = { git: 'https://github.com/Touchque/touchque-ios.git', tag: '1.0.0' };
const DEFAULT_FACE_ID = 'Approve requests with Face ID.';
const IOS_DEPLOYMENT_TARGET = '16.0'; // the Touchque pod and touchque-react-native.podspec
const ANDROID_MIN_SDK = '26'; // com.touchque:touchque-android and android/build.gradle

/** expo/config-plugins (what Expo recommends for libraries), else @expo/config-plugins. */
function configPlugins() {
  try {
    return require('expo/config-plugins');
  } catch (error) {
    if (error && error.code !== 'MODULE_NOT_FOUND') throw error;
    return require('@expo/config-plugins');
  }
}

/** "15.1" → [15, 1]; null when the value is not a version. */
function parseVersion(value) {
  const text = String(value ?? '').replace(/"/g, '').trim();
  return /^\d+(\.\d+)*$/.test(text) ? text.split('.').map(Number) : null;
}

/** Whether version `value` is lower than `minimum` (false when `value` is not a version). */
function isLower(value, minimum) {
  const have = parseVersion(value);
  const want = parseVersion(minimum);
  if (!have || !want) return false;
  for (let i = 0; i < Math.max(have.length, want.length); i++) {
    const diff = (have[i] || 0) - (want[i] || 0);
    if (diff) return diff < 0;
  }
  return false;
}

/** The value, or the minimum when the value is a lower version. Never lowers; a value that is not a version stays. */
function atLeast(value, minimum) {
  return isLower(value, minimum) ? minimum : value;
}

function readFile(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

/** The Podfile line for the Touchque pod, from { git, tag } or { path }. */
function podLine(source = DEFAULT_POD) {
  if (source.path) return `pod 'Touchque', :path => '${source.path}' ${MARK}`;
  return `pod 'Touchque', :git => '${source.git || DEFAULT_POD.git}', :tag => '${source.tag || DEFAULT_POD.tag}' ${MARK}`;
}

/** Adds (or replaces) the Touchque pod line inside the app target. */
function addPod(podfile, line) {
  const lines = podfile.split('\n').filter((l) => !l.includes(MARK));
  let at = lines.findIndex((l) => /^\s*use_expo_modules!/.test(l));
  if (at < 0) at = lines.findIndex((l) => /^\s*target\s+['"].+['"]\s+do/.test(l));
  if (at < 0) throw new Error('@touchque/react-native: no app target in ios/Podfile');
  const indent = (lines[at + 1] || '  ').match(/^\s*/)[0] || '  ';
  lines.splice(at + 1, 0, `${indent}${line}`);
  return lines.join('\n');
}

/**
 * The deployment target a Podfile uses when Podfile.properties.json has no ios.deploymentTarget:
 * the fallback of `platform :ios, podfile_properties['ios.deploymentTarget'] || '16.4'` (Expo's template),
 * or a fixed `platform :ios, '16.0'`. Null when the Podfile says neither.
 */
function podfileDeploymentTarget(podfile) {
  const text = podfile || '';
  const fallback = /podfile_properties\[\s*['"]ios\.deploymentTarget['"]\s*\]\s*\|\|\s*['"](\d+(?:\.\d+)*)['"]/.exec(text);
  if (fallback) return fallback[1];
  const fixed = /^[ \t]*platform[ \t]+:ios[ \t]*,[ \t]*['"](\d+(?:\.\d+)*)['"]/m.exec(text);
  return fixed ? fixed[1] : null;
}

/** A fixed `platform :ios, '15.1'` lower than 16.0 becomes 16.0. A platform line that reads Podfile.properties.json stays. */
function raisePodfilePlatform(podfile) {
  return podfile.replace(
    /^([ \t]*platform[ \t]+:ios[ \t]*,[ \t]*)(['"])(\d+(?:\.\d+)*)\2/m,
    (line, head, quote, version) => (isLower(version, IOS_DEPLOYMENT_TARGET) ? `${head}${quote}${IOS_DEPLOYMENT_TARGET}${quote}` : line),
  );
}

/** Face ID text (kept if the app has one) and the remote-notification background mode. */
function setInfoPlist(plist, { faceIDPermission } = {}) {
  const next = { ...plist };
  if (faceIDPermission || !next.NSFaceIDUsageDescription) next.NSFaceIDUsageDescription = faceIDPermission || DEFAULT_FACE_ID;
  const modes = new Set(next.UIBackgroundModes || []);
  modes.add('remote-notification');
  next.UIBackgroundModes = [...modes];
  return next;
}

/**
 * ios/Podfile.properties.json: an ios.deploymentTarget lower than 16.0 is raised to 16.0. Without the key the Podfile's
 * own target applies (`podfile`: the Podfile's text), and the key is written only when that target is lower than 16.0,
 * so a template default above it (16.4 in Expo SDK 58) is never replaced.
 */
function setPodfileProperties(properties, podfile) {
  const current = properties['ios.deploymentTarget'];
  if (parseVersion(current)) {
    const target = atLeast(current, IOS_DEPLOYMENT_TARGET);
    return target === current ? properties : { ...properties, 'ios.deploymentTarget': target };
  }
  if (!isLower(podfileDeploymentTarget(podfile), IOS_DEPLOYMENT_TARGET)) return properties;
  return { ...properties, 'ios.deploymentTarget': IOS_DEPLOYMENT_TARGET };
}

/** The app's Xcode build configurations: an IPHONEOS_DEPLOYMENT_TARGET lower than 16.0 is raised to 16.0. */
function setBuildSettings(configurations) {
  for (const entry of Object.values(configurations)) {
    const settings = entry && typeof entry === 'object' ? entry.buildSettings : null;
    if (!settings || !parseVersion(settings.IPHONEOS_DEPLOYMENT_TARGET)) continue;
    settings.IPHONEOS_DEPLOYMENT_TARGET = atLeast(settings.IPHONEOS_DEPLOYMENT_TARGET, IOS_DEPLOYMENT_TARGET);
  }
  return configurations;
}

/**
 * The minSdk an Expo app gets without android.minSdkVersion in gradle.properties: the fallback in
 * android/build.gradle (older templates: `findProperty('android.minSdkVersion') ?: '23'`), else the minSdk of
 * React Native's version catalog (Expo SDK 58: 24). Null when neither is found.
 */
function defaultMinSdk(projectRoot, platformProjectRoot) {
  const gradle = readFile(path.join(platformProjectRoot, 'build.gradle')) || '';
  const fallback = /findProperty\(\s*['"]android\.minSdkVersion['"]\s*\)\s*\?:\s*['"]?(\d+)/.exec(gradle);
  if (fallback) return fallback[1];
  try {
    const reactNative = path.dirname(require.resolve('react-native/package.json', { paths: [projectRoot] }));
    const catalog = readFile(path.join(reactNative, 'gradle', 'libs.versions.toml')) || '';
    const minSdk = /^[ \t]*minSdk[ \t]*=[ \t]*"(\d+)"/m.exec(catalog);
    return minSdk ? minSdk[1] : null;
  } catch {
    return null;
  }
}

/**
 * android/gradle.properties: an android.minSdkVersion lower than 26 is raised to 26. Without the key the template's
 * default applies (`fallback`, see defaultMinSdk), and the key is written only when that default is lower than 26.
 */
function setGradleProperties(properties, fallback) {
  const item = properties.find((p) => p.type === 'property' && p.key === 'android.minSdkVersion');
  if (item && parseVersion(item.value)) {
    item.value = atLeast(item.value, ANDROID_MIN_SDK);
    return properties;
  }
  if (!isLower(fallback, ANDROID_MIN_SDK)) return properties;
  if (item) {
    item.value = ANDROID_MIN_SDK;
    return properties;
  }
  return [...properties, { type: 'property', key: 'android.minSdkVersion', value: ANDROID_MIN_SDK }];
}

/**
 * The local Maven repository, for a com.touchque:touchque-android you published there
 * (`./gradlew :touchque:publishToMavenLocal` in touchque-android). Only the com.touchque group comes from it.
 */
function addMavenLocal(gradle) {
  if (gradle.includes(MAVEN_LOCAL)) return gradle;
  const at = gradle.search(/allprojects\s*\{\s*repositories\s*\{/);
  if (at < 0) return `${gradle}\nallprojects {\n  repositories {\n    ${MAVEN_LOCAL}\n  }\n}\n`;
  const open = gradle.indexOf('{', gradle.indexOf('repositories', at)) + 1;
  return `${gradle.slice(0, open)}\n    ${MAVEN_LOCAL}${gradle.slice(open)}`;
}

function withTouchque(config, options = {}) {
  const {
    WarningAggregator, withInfoPlist, withDangerousMod, withProjectBuildGradle, withPodfileProperties, withXcodeProject,
    withGradleProperties,
  } = configPlugins();

  config = withInfoPlist(config, (c) => {
    c.modResults = setInfoPlist(c.modResults, options);
    return c;
  });
  config = withPodfileProperties(config, (c) => {
    const podfile = readFile(path.join(c.modRequest.platformProjectRoot, 'Podfile'));
    const current = c.modResults['ios.deploymentTarget'];
    if (!c.modRequest.introspect && !parseVersion(current) && !podfileDeploymentTarget(podfile)) {
      WarningAggregator.addWarningIOS(pkg.name, `Could not find the iOS deployment target. The Touchque SDK needs ${IOS_DEPLOYMENT_TARGET} or higher.`);
    }
    c.modResults = setPodfileProperties(c.modResults, podfile);
    return c;
  });
  config = withXcodeProject(config, (c) => {
    setBuildSettings(c.modResults.pbxXCBuildConfigurationSection());
    return c;
  });
  config = withDangerousMod(config, ['ios', async (c) => {
    const file = path.join(c.modRequest.platformProjectRoot, 'Podfile');
    fs.writeFileSync(file, raisePodfilePlatform(addPod(fs.readFileSync(file, 'utf8'), podLine(options.iosPod))));
    return c;
  }]);
  config = withGradleProperties(config, (c) => {
    const item = c.modResults.find((p) => p.type === 'property' && p.key === 'android.minSdkVersion');
    const fallback = item && parseVersion(item.value) ? null : defaultMinSdk(c.modRequest.projectRoot, c.modRequest.platformProjectRoot);
    if (!c.modRequest.introspect && !(item && parseVersion(item.value)) && !fallback) {
      WarningAggregator.addWarningAndroid(pkg.name, `Could not find the Android minSdkVersion. The Touchque SDK needs ${ANDROID_MIN_SDK} or higher.`);
    }
    c.modResults = setGradleProperties(c.modResults, fallback);
    return c;
  });
  if (options.androidMavenLocal) {
    config = withProjectBuildGradle(config, (c) => {
      c.modResults.contents = addMavenLocal(c.modResults.contents);
      return c;
    });
  }
  return config;
}

/** The plugin, applied once even when app.json lists it twice. */
function plugin(config, options) {
  return configPlugins().createRunOncePlugin(withTouchque, pkg.name, pkg.version)(config, options);
}

module.exports = plugin;
module.exports.withTouchque = withTouchque;
module.exports.podLine = podLine;
module.exports.addPod = addPod;
module.exports.setInfoPlist = setInfoPlist;
module.exports.addMavenLocal = addMavenLocal;
module.exports.podfileDeploymentTarget = podfileDeploymentTarget;
module.exports.raisePodfilePlatform = raisePodfilePlatform;
module.exports.setPodfileProperties = setPodfileProperties;
module.exports.setBuildSettings = setBuildSettings;
module.exports.defaultMinSdk = defaultMinSdk;
module.exports.setGradleProperties = setGradleProperties;
