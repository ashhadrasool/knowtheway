import { describe, expect, it } from 'vitest';
import { appPathOf, appUrl, checkerBasePath } from '../../testing/urls';

describe('checker URLs', () => {
  it('derives the base path from baseURL', () => {
    expect(checkerBasePath('https://host/app/')).toBe('/app');
    expect(checkerBasePath('https://host/app')).toBe('/app');
    expect(checkerBasePath('http://localhost:4200')).toBe('');
    expect(checkerBasePath(undefined)).toBe('');
  });

  it('lets basePath override what baseURL implies', () => {
    expect(checkerBasePath('https://host/app/', '')).toBe('');
    expect(checkerBasePath('https://host/', '/console/')).toBe('/console');
    expect(checkerBasePath(undefined, 'console')).toBe('/console');
  });

  it('joins step paths and a content path to the base path', () => {
    expect(appUrl('/vendors', '/app', 'https://host/app/')).toBe('https://host/app/vendors');
    expect(appUrl('/knowtheway.json', '/app', 'https://host/app/')).toBe('https://host/app/knowtheway.json');
    expect(appUrl('/vendors', '', 'http://localhost:4200')).toBe('http://localhost:4200/vendors');
  });

  it('resolves relative paths against baseURL and leaves full URLs alone', () => {
    expect(appUrl('knowtheway.json', '/app', 'https://host/app/')).toBe('https://host/app/knowtheway.json');
    expect(appUrl('https://cdn.example.com/g.json', '/app', 'https://host/app/')).toBe('https://cdn.example.com/g.json');
  });

  it('adds the base path even without baseURL', () => {
    expect(appUrl('/vendors', '/app')).toBe('/app/vendors');
    expect(appUrl('/vendors', '')).toBe('/vendors');
  });

  it('matches page URLs with the base path removed', () => {
    expect(appPathOf('https://host/app/vendors?tab=2', '/app')).toBe('/vendors');
    expect(appPathOf('https://host/app', '/app')).toBe('/');
    expect(appPathOf('http://localhost:4200/vendors', '')).toBe('/vendors');
  });
});
