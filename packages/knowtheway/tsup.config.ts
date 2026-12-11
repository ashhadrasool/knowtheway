import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const define = { __KTW_VERSION__: JSON.stringify(version) };
// driver.js styles are inlined as a string and injected at init
const loader = { '.css': 'text' } as const;

export default defineConfig([
  {
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    define,
    loader,
    // driver.js stays external, but its stylesheet is inlined as a string so Node and bundlers never see a CSS import
    noExternal: ['driver.js/dist/driver.css'],
  },
  {
    // Node-side Playwright helper: not part of the browser bundles, and @playwright/test stays an optional peer
    entry: { testing: 'testing/check-guides.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    external: ['@playwright/test'],
  },
  {
    // src/iife.ts assigns the facade to globalThis.KnowTheWay; no globalName, so nothing wraps or overwrites it
    entry: { 'knowtheway.iife': 'src/iife.ts' },
    format: ['iife'],
    noExternal: [/.*/],
    minify: true,
    outExtension: () => ({ js: '.js' }),
    define,
    loader,
  },
]);
