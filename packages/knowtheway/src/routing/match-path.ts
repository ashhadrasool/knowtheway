const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIGITS = /^\d+$/;
const LONG_HEX = /^[0-9a-f]{12,}$/i;

function segmentsOf(path: string): string[] {
  const clean = path.split('#')[0]?.split('?')[0] ?? '';
  return clean.split('/').filter((segment) => segment !== '');
}

export function matchPath(pattern: string, path: string): boolean {
  const patternSegments = segmentsOf(pattern);
  const pathSegments = segmentsOf(path);
  const last = patternSegments[patternSegments.length - 1];

  if (last === '*') {
    const fixed = patternSegments.slice(0, -1);
    if (pathSegments.length <= fixed.length) return false;
    return fixed.every((segment, i) => segment.startsWith(':') || segment === pathSegments[i]);
  }

  if (patternSegments.length !== pathSegments.length) return false;
  return patternSegments.every((segment, i) => segment.startsWith(':') || segment === pathSegments[i]);
}

export function isPattern(path: string): boolean {
  return segmentsOf(path).some((segment) => segment === '*' || segment.startsWith(':'));
}

function isIdLike(segment: string): boolean {
  return DIGITS.test(segment) || UUID.test(segment) || LONG_HEX.test(segment);
}

export function generalizePath(path: string): string {
  const segments = segmentsOf(path).map((segment) => (isIdLike(segment) ? ':id' : segment));
  return '/' + segments.join('/');
}
