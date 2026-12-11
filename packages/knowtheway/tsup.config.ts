import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const define = { __KTW_VERSION__: JSON.stringify(version) };

export default defineConfig([
  {
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    define,
  },
  {
    entry: { 'knowtheway.iife': 'src/index.ts' },
    format: ['iife'],
    globalName: 'KnowTheWay',
    noExternal: [/.*/],
    minify: true,
    outExtension: () => ({ js: '.js' }),
    define,
  },
]);
