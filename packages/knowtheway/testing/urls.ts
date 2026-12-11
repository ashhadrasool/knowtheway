import { normalizeBasePath, stripBasePath, withBasePath } from '../src/routing/base-path';

const ABSOLUTE_URL = /^[a-z][a-z\d+.-]*:/i;

/** The app's base path: the explicit option, else the path part of `baseURL` (https://host/app/ -> /app). */
export function checkerBasePath(baseURL?: string, basePath?: string): string {
  if (basePath !== undefined) return normalizeBasePath(basePath);
  if (!baseURL) return '';
  try {
    return normalizeBasePath(new URL(baseURL).pathname);
  } catch {
    return '';
  }
}

/** Turns an app-relative path such as /vendors into the URL to open; full URLs are used as they are. */
export function appUrl(path: string, base: string, baseURL?: string): string {
  if (ABSOLUTE_URL.test(path)) return path;
  const target = path.startsWith('/') ? withBasePath(path, base) : path;
  return baseURL ? new URL(target, baseURL).toString() : target;
}

/** The app-relative path of a full page URL. */
export function appPathOf(url: string, base: string): string {
  return stripBasePath(new URL(url).pathname, base);
}
