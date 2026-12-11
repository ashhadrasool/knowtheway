import { describe, expect, it } from 'vitest';
import { visibleContent } from '../../src/access/filter';
import type { Content, Guide, Page, Step } from '../../src/types';

type Item = Page | Guide | Step;

const guide = (over: Partial<Guide> = {}): Guide => ({
  id: 'g',
  title: 'G',
  steps: [{ target: '#a', text: 'a', advanceOn: 'click' }],
  ...over,
});

const content = (guides: Guide[], pages: Page[] = []): Content => ({
  pages,
  guides,
  reasons: [{ id: 'r', text: 'why' }],
});

describe('visibleContent', () => {
  it('shows everything without canSee', () => {
    const c = content([guide()], [{ id: 'p', path: '/x', title: 'X', requires: 'a' }]);
    expect(visibleContent(c)).toEqual(c);
  });

  it('hides a guide whose own requires is denied', () => {
    const c = content([guide({ requires: 'vendors.edit' })]);
    const out = visibleContent(c, (i: Item) => i.requires !== 'vendors.edit');
    expect(out.guides).toEqual([]);
  });

  it('hides a guide when one of its steps is denied', () => {
    const c = content([
      guide({
        steps: [
          { target: '#a', text: 'a', advanceOn: 'click' },
          { target: '#b', text: 'b', advanceOn: 'next', requires: 'admin' },
        ],
      }),
    ]);
    expect(visibleContent(c, (i: Item) => i.requires !== 'admin').guides).toEqual([]);
  });

  it('hides a guide when a page on a step path is denied', () => {
    const c = content(
      [guide({ steps: [{ path: '/settings', target: '#a', text: 'a', advanceOn: 'click' }] })],
      [{ id: 'p', path: '/settings', title: 'S', requires: 'admin' }],
    );
    const out = visibleContent(c, (i: Item) => i.requires !== 'admin');
    expect(out.guides).toEqual([]);
    expect(out.pages).toEqual([]);
  });

  it('compares pattern step paths with the page path by string equality', () => {
    const c = content(
      [guide({ steps: [{ path: '/vendors/:id', target: '#a', text: 'a', advanceOn: 'click' }] })],
      [{ id: 'p', path: '/vendors/:id', title: 'V', requires: 'x' }],
    );
    expect(visibleContent(c, (i: Item) => i.requires !== 'x').guides).toEqual([]);
  });

  it('hides a guide when a renamed-param page is hidden', () => {
    const c = content(
      [guide({ steps: [{ path: '/vendors/:id', target: '#a', text: 'a', advanceOn: 'click' }] })],
      [{ id: 'p', path: '/vendors/:vendorId', title: 'V', requires: 'x' }],
    );
    expect(visibleContent(c, (i: Item) => i.requires !== 'x').guides).toEqual([]);
  });

  it('hides a guide when a literal page under the pattern is hidden', () => {
    const c = content(
      [guide({ steps: [{ path: '/vendors/:id', target: '#a', text: 'a', advanceOn: 'click' }] })],
      [{ id: 'p', path: '/vendors/new', title: 'V', requires: 'x' }],
    );
    expect(visibleContent(c, (i: Item) => i.requires !== 'x').guides).toEqual([]);
  });

  it('matches a concrete step path against a pattern page', () => {
    const c = content(
      [guide({ steps: [{ path: '/vendors/42', target: '#a', text: 'a', advanceOn: 'click' }] })],
      [{ id: 'p', path: '/vendors/:id', title: 'V', requires: 'x' }],
    );
    expect(visibleContent(c, (i: Item) => i.requires !== 'x').guides).toEqual([]);
  });

  it('keeps a guide whose step page is unrelated to the hidden page', () => {
    const c = content(
      [guide({ steps: [{ path: '/home', target: '#a', text: 'a', advanceOn: 'click' }] })],
      [{ id: 'p', path: '/settings', title: 'S', requires: 'admin' }],
    );
    expect(visibleContent(c, (i: Item) => i.requires !== 'admin').guides).toHaveLength(1);
  });

  it('treats a throwing canSee as not visible', () => {
    const c = content([guide()], [{ id: 'p', path: '/x', title: 'X' }]);
    const canSee = (i: Item) => {
      if ('path' in i && 'title' in i) throw new Error('boom');
      return true;
    };
    let out: Content | undefined;
    expect(() => {
      out = visibleContent(c, canSee);
    }).not.toThrow();
    expect(out?.pages).toEqual([]);
    expect(out?.guides).toHaveLength(1);
  });

  it('leaves reasons unchanged', () => {
    const c = content([guide({ requires: 'n' })]);
    expect(visibleContent(c, () => false).reasons).toEqual(c.reasons);
  });
});
