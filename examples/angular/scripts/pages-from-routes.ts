import type { Route, Routes } from '@angular/router';
import type { Page } from 'knowtheway';

/** What a route carries in `data.ktw` to appear in the help widget's page list. */
export interface KtwRouteData {
  title: string;
  keywords?: string[];
  requires?: string;
}

function ktwData(route: Route): KtwRouteData | undefined {
  const ktw: unknown = route.data?.['ktw'];
  return typeof ktw === 'object' && ktw !== null ? (ktw as KtwRouteData) : undefined;
}

function joinPath(prefix: string, path: string | undefined): string {
  const segments = [...prefix.split('/'), ...(path ?? '').split('/')].filter((segment) => segment !== '');
  return `/${segments.join('/')}`;
}

/** `/vendors/:id` becomes `vendors-id`; the root path becomes `home`. */
function idFor(path: string): string {
  const id = path.split('/').filter(Boolean).map((segment) => segment.replace(/^:/, '')).join('-');
  return id === '' ? 'home' : id;
}

/** Turns an Angular route list into knowtheway pages, walking children and skipping `**`. */
export function pagesFromRoutes(routes: Routes, prefix = ''): Page[] {
  const pages: Page[] = [];
  for (const route of routes) {
    if (route.path === '**') continue;
    const path = joinPath(prefix, route.path);
    const ktw = ktwData(route);
    if (ktw) {
      const page: Page = { id: idFor(path), path, title: ktw.title };
      if (ktw.keywords) page.keywords = ktw.keywords;
      if (ktw.requires) page.requires = ktw.requires;
      pages.push(page);
    }
    if (route.children) pages.push(...pagesFromRoutes(route.children, path));
  }
  return pages;
}
