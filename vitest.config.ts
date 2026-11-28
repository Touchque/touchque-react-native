import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Paths are built from strings: React Native's global URL type is not node:url's (tsconfig.test.json checks this file).
const root = dirname(fileURLToPath(import.meta.url));

// The tests run against a small stand-in for react-native (the real package is a devDependency for its types only).
export default defineConfig({
  resolve: { alias: { 'react-native': join(root, 'test', 'react-native.ts') } },
  test: { include: ['test/**/*.test.ts'] },
});
