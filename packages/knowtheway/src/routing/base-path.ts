/** Normalizes a base path: no trailing slash, and '' means the app is served at the domain root. */
export function normalizeBasePath(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (trimmed === '') return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/**
 * The app's base path: the explicit config value, else the path of the document's <base href>.
 * Without a <base> element document.baseURI is just the current page URL, so it must not be used.
 */
export function resolveBasePath(explicit?: string): string {
  if (explicit !== undefined) return normalizeBasePath(explicit);
  const baseElement = document.querySelector<HTMLBaseElement>('base[href]');
  if (!baseElement) return '';
  try {
    return normalizeBasePath(new URL(baseElement.href).pathname);
  } catch {
    return '';
  }
}

/** Removes the base prefix from a pathname; the result always starts with '/'. */
export function stripBasePath(pathname: string, base: string): string {
  if (base === '') return pathname;
  if (pathname === base) return '/';
  return pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : pathname;
}

/** Prefixes an app-relative path with the base path, without doubling slashes. */
export function withBasePath(path: string, base: string): string {
  if (base === '') return path;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}
