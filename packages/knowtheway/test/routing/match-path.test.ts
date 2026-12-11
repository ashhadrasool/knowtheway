import { describe, expect, it } from 'vitest';
import { generalizePath, isPattern, matchPath, pathsOverlap } from '../../src/routing/match-path';

describe('matchPath', () => {
  it('matches exact paths and ignores trailing slash', () => {
    expect(matchPath('/vendors', '/vendors')).toBe(true);
    expect(matchPath('/vendors', '/vendors/')).toBe(true);
  });

  it('matches :param segments', () => {
    expect(matchPath('/vendors/:id/edit', '/vendors/42/edit')).toBe(true);
    expect(matchPath('/vendors/:id/edit', '/vendors/42')).toBe(false);
    expect(matchPath('/vendors/:id', '/vendors/42/edit')).toBe(false);
  });

  it('matches trailing wildcard', () => {
    expect(matchPath('/docs/*', '/docs/a/b/c')).toBe(true);
    expect(matchPath('/docs/*', '/docs')).toBe(false);
  });

  it('ignores query and hash', () => {
    expect(matchPath('/vendors', '/vendors?tab=2#top')).toBe(true);
  });

  it('matches root', () => {
    expect(matchPath('/', '/')).toBe(true);
    expect(matchPath('/', '/vendors')).toBe(false);
  });
});

describe('isPattern', () => {
  it('detects params and wildcards', () => {
    expect(isPattern('/vendors/:id')).toBe(true);
    expect(isPattern('/docs/*')).toBe(true);
    expect(isPattern('/vendors')).toBe(false);
  });
});

describe('generalizePath', () => {
  it('replaces id-like segments', () => {
    expect(generalizePath('/vendors/123/edit')).toBe('/vendors/:id/edit');
    expect(generalizePath('/v/3f2b1c9e-8a7d-4e6f-9b0a-1c2d3e4f5a6b')).toBe('/v/:id');
    expect(generalizePath('/blob/a3f9c2e1b7d4')).toBe('/blob/:id');
  });

  it('keeps non-id segments and strips query', () => {
    expect(generalizePath('/vendors/new')).toBe('/vendors/new');
    expect(generalizePath('/vendors?x=1')).toBe('/vendors');
    expect(generalizePath('/blob/abcdef')).toBe('/blob/abcdef');
  });
});

describe('pathsOverlap', () => {
  it('overlaps renamed params', () => {
    expect(pathsOverlap('/vendors/:id', '/vendors/:vendorId')).toBe(true);
  });
  it('overlaps a param with a literal', () => {
    expect(pathsOverlap('/vendors/:id', '/vendors/new')).toBe(true);
  });
  it('overlaps a param with a trailing wildcard', () => {
    expect(pathsOverlap('/admin/:x', '/admin/*')).toBe(true);
  });
  it('ignores query and hash', () => {
    expect(pathsOverlap('/vendors/:id?tab=a', '/vendors/:id')).toBe(true);
    expect(pathsOverlap('/vendors/:id#x', '/vendors/:id/')).toBe(true);
  });
  it('does not overlap different literals or lengths', () => {
    expect(pathsOverlap('/vendors/:id', '/settings')).toBe(false);
    expect(pathsOverlap('/vendors/:id', '/vendors/:id/edit')).toBe(false);
  });
  it('requires at least one segment under a wildcard', () => {
    expect(pathsOverlap('/docs/*', '/docs')).toBe(false);
    expect(pathsOverlap('/docs/*', '/docs/a/b')).toBe(true);
  });
});
