// Angular's partially compiled libraries need the JIT compiler when loaded outside the CLI build.
import '@angular/compiler';
import { readFileSync, writeFileSync } from 'node:fs';
import { routes } from '../src/app/app.routes';
import { pagesFromRoutes } from './pages-from-routes';

// Rewrites only the `pages` list of the content file; guides and reasons are left as written.
const file = new URL('../public/knowtheway.json', import.meta.url);
const content = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
content['pages'] = pagesFromRoutes(routes);
writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`);
console.log(`Wrote ${(content['pages'] as unknown[]).length} pages to public/knowtheway.json`);
