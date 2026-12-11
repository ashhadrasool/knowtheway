import { describe, expect, it } from 'vitest';
import { normalizeBasePath, stripBasePath, withBasePath } from '../../src/routing/base-path';

describe('base path helpers', () => {
  it('normalizes trailing slashes and the root', () => {
    expect(normalizeBasePath('/knowtheway/')).toBe('/knowtheway');
    expect(normalizeBasePath('/')).toBe('');
    expect(normalizeBasePath('app')).toBe('/app');
  });

  it('strips the base and always returns a leading slash', () => {
    expect(stripBasePath('/knowtheway/vendors/new', '/knowtheway')).toBe('/vendors/new');
    expect(stripBasePath('/knowtheway', '/knowtheway')).toBe('/');
    expect(stripBasePath('/knowtheway/', '/knowtheway')).toBe('/');
    expect(stripBasePath('/knowtheways/x', '/knowtheway')).toBe('/knowtheways/x');
    expect(stripBasePath('/vendors', '')).toBe('/vendors');
  });

  it('joins base and path without double slashes', () => {
    expect(withBasePath('/vendors', '/knowtheway')).toBe('/knowtheway/vendors');
    expect(withBasePath('/', '/knowtheway')).toBe('/knowtheway/');
    expect(withBasePath('/vendors', '')).toBe('/vendors');
  });
});
