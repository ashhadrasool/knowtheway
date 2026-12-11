// Fails when the gzipped IIFE bundle (core + widget + driver.js) reaches the size budget.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const LIMIT_BYTES = 30720;
const file = new URL('../dist/knowtheway.iife.js', import.meta.url);

let source;
try {
  source = readFileSync(file);
} catch {
  console.error(`size: ${file.pathname} not found, run the build first`);
  process.exit(1);
}

const size = gzipSync(source, { level: 9 }).length;
console.log(`knowtheway.iife.js: ${size} bytes gzipped (limit ${LIMIT_BYTES})`);
if (size >= LIMIT_BYTES) {
  console.error(`size: over budget by ${size - LIMIT_BYTES + 1} bytes`);
  process.exit(1);
}
