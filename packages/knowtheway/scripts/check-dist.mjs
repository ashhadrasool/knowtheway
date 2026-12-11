// Loads the built ESM and CJS entries in plain Node and fails if either cannot load or still imports CSS.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const dist = new URL('../dist/', import.meta.url);
const failures = [];

const CSS_IMPORT = /(?:\bimport\b[^;]*?|\brequire\()\s*["'][^"']*\.css["']/;
for (const file of ['index.js', 'index.cjs']) {
  const source = readFileSync(new URL(file, dist), 'utf8');
  if (CSS_IMPORT.test(source)) failures.push(`${file} still imports a .css file`);
}

if (!existsSync(new URL('testing.js', dist))) failures.push('testing.js is missing from dist');
for (const file of ['index.js', 'index.cjs', 'knowtheway.iife.js']) {
  const source = readFileSync(new URL(file, dist), 'utf8');
  if (/@playwright\/test|testing\.(c?js)/.test(source)) failures.push(`${file} references the Playwright testing helper`);
}

async function check(label, load) {
  try {
    const mod = await load();
    if (typeof mod.KnowTheWay?.init !== 'function') failures.push(`${label}: KnowTheWay.init is not a function`);
  } catch (err) {
    failures.push(`${label}: failed to load (${err instanceof Error ? err.message : String(err)})`);
  }
}

await check('ESM dist/index.js', () => import(new URL('index.js', dist).href));
await check('CJS dist/index.cjs', () => createRequire(import.meta.url)(new URL('index.cjs', dist).pathname));

if (failures.length > 0) {
  for (const failure of failures) console.error(`check-dist: ${failure}`);
  process.exit(1);
}
console.log('check-dist: ESM and CJS entries load in Node and export KnowTheWay.init');
