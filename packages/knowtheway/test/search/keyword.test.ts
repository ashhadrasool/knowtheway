import { describe, it, expect } from 'vitest';
import { toCandidates, searchKeyword } from '../../src/search/keyword';
import type { Content } from '../../src/types';

const content: Content = {
  pages: [
    { id: 'vendors', path: '/vendors', title: 'Vendors', keywords: ['suppliers'] },
    { id: 'reports', path: '/reports', title: 'Reports' },
    { id: 'jp', path: '/jp', title: 'ベンダー 一覧' },
  ],
  guides: [{ id: 'add-vendor', title: 'Add a vendor', steps: [] }],
  reasons: [],
};
const candidates = toCandidates(content);

describe('toCandidates', () => {
  it('lists pages then guides with default keywords', () => {
    expect(candidates.map((c) => [c.id, c.kind])).toEqual([
      ['vendors', 'page'], ['reports', 'page'], ['jp', 'page'], ['add-vendor', 'guide'],
    ]);
    expect(candidates[1]?.keywords).toEqual([]);
  });
});

describe('searchKeyword', () => {
  it('ranks the guide above the page for "add vendor"', () => {
    const r = searchKeyword('add vendor', candidates);
    expect(r[0]?.candidate.id).toBe('add-vendor');
    expect(r[1]?.candidate.id).toBe('vendors');
  });
  it('matches keywords by prefix', () => {
    const r = searchKeyword('supplier', candidates);
    expect(r.map((x) => x.candidate.id)).toEqual(['vendors']);
  });
  it('ignores case and punctuation', () => {
    expect(searchKeyword('ADD, Vendor?', candidates)).toEqual(searchKeyword('add vendor', candidates));
  });
  it('returns [] for empty or whitespace query', () => {
    expect(searchKeyword('', candidates)).toEqual([]);
    expect(searchKeyword('   ', candidates)).toEqual([]);
  });
  it('scores an exact title match 1 and keeps scores in (0, 1]', () => {
    const r = searchKeyword('vendors', candidates);
    expect(r[0]?.score).toBe(1);
    for (const x of r) { expect(x.score).toBeGreaterThan(0); expect(x.score).toBeLessThanOrEqual(1); }
  });
  it('tokenizes non-Latin titles', () => {
    expect(searchKeyword('ベンダー', candidates)[0]?.candidate.id).toBe('jp');
  });
});
