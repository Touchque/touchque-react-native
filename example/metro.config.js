// Metro: the library's TypeScript source one folder up (a change shows up without a build), with this app's
// react / react-native. The published package resolves to its built dist/ instead.
const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const root = path.resolve(__dirname, '..');
const own = (name) => path.join(__dirname, 'node_modules', name);

module.exports = mergeConfig(getDefaultConfig(__dirname), {
  watchFolders: [root],
  resolver: {
    blockList: [new RegExp(`^${path.join(root, 'node_modules').replace(/[/\\.]/g, '\\$&')}\\/.*$`)],
    extraNodeModules: { react: own('react'), 'react-native': own('react-native') },
    nodeModulesPaths: [path.join(__dirname, 'node_modules')],
    resolveRequest: (context, moduleName, platform) =>
      moduleName === '@touchque/react-native'
        ? { type: 'sourceFile', filePath: path.join(root, 'src', 'index.ts') }
        : context.resolveRequest(context, moduleName, platform),
  },
});
