import { describe, expect, it } from 'vitest';
import { translateContent } from '../../src/content/translate';
import type { Content } from '../../src/types';

const sample = (): Content => ({
  pages: [{ id: 'p1', path: '/vendors', title: 'page.title', keywords: ['pk'], requires: 'r' }],
  guides: [
    {
      id: 'add',
      title: 'add.title',
      keywords: ['k1'],
      requires: 'vendors.edit',
      steps: [{ path: '/vendors', target: '#btn', text: 'step.text', advanceOn: 'click' }],
    },
  ],
  reasons: [{ id: 'r1', text: 'reason.text', guide: 'add' }],
});

describe('translateContent', () => {
  const t = (key: string) => 'T:' + key;

  it('translates titles, keywords, step text and reason text', () => {
    const out = translateContent(sample(), t);
    expect(out.guides[0]?.title).toBe('T:add.title');
    expect(out.guides[0]?.keywords).toEqual(['T:k1']);
    expect(out.guides[0]?.steps[0]?.text).toBe('T:step.text');
    expect(out.pages[0]?.title).toBe('T:page.title');
    expect(out.pages[0]?.keywords).toEqual(['T:pk']);
    expect(out.reasons[0]?.text).toBe('T:reason.text');
  });

  it('leaves ids, paths, targets and requires untouched', () => {
    const out = translateContent(sample(), t);
    expect(out.guides[0]?.id).toBe('add');
    expect(out.guides[0]?.requires).toBe('vendors.edit');
    expect(out.guides[0]?.steps[0]?.target).toBe('#btn');
    expect(out.guides[0]?.steps[0]?.path).toBe('/vendors');
    expect(out.pages[0]?.path).toBe('/vendors');
    expect(out.pages[0]?.requires).toBe('r');
    expect(out.reasons[0]?.guide).toBe('add');
  });

  it('does not mutate the input', () => {
    const input = sample();
    translateContent(input, t);
    expect(input).toEqual(sample());
  });

  it('returns equal values without t', () => {
    const input = sample();
    const out = translateContent(input);
    expect(out).toEqual(input);
    expect(out).not.toBe(input);
  });
});
