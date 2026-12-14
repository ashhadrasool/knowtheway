import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  findBlockedTarget,
  findDismiss,
  findVisibleTarget,
  isReachable,
  reachableGuideIds,
  waitForReachable,
  waitForTarget,
} from '../../src/engine/wait-for';

function makeTarget(id: string, tag = 'button'): HTMLElement {
  const el = document.createElement(tag);
  el.setAttribute('data-guide', id);
  // jsdom has no layout, so report a box for every element
  el.getClientRects = () => [{}] as unknown as DOMRectList;
  return el;
}

describe('wait-for', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('resolves immediately when the target is already visible', async () => {
    const el = makeTarget('save');
    document.body.appendChild(el);
    await expect(waitForTarget('save', 100)).resolves.toBe(el);
  });

  it('resolves when the target is added later', async () => {
    const promise = waitForTarget('save', 1000);
    const el = makeTarget('save');
    setTimeout(() => document.body.appendChild(el), 50);
    await vi.advanceTimersByTimeAsync(50);
    await expect(promise).resolves.toBe(el);
  });

  it('resolves null on timeout', async () => {
    const promise = waitForTarget('missing', 100);
    await vi.advanceTimersByTimeAsync(100);
    await expect(promise).resolves.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('skips a hidden first match and returns the visible second', () => {
    const first = makeTarget('save');
    first.style.display = 'none';
    const second = makeTarget('save');
    document.body.append(first, second);
    expect(findVisibleTarget('save')).toBe(second);
  });

  it('skips targets inside a hidden ancestor and visibility:hidden', () => {
    const wrap = document.createElement('div');
    wrap.hidden = true;
    const inner = makeTarget('a');
    wrap.appendChild(inner);
    const invisible = makeTarget('b');
    invisible.style.visibility = 'hidden';
    document.body.append(wrap, invisible);
    expect(findVisibleTarget('a')).toBeNull();
    expect(findVisibleTarget('b')).toBeNull();
  });

  it('skips elements with no layout box', () => {
    const el = makeTarget('save');
    el.getClientRects = () => [] as unknown as DOMRectList;
    document.body.appendChild(el);
    expect(findVisibleTarget('save')).toBeNull();
  });

  it('waits until a hidden target becomes visible', async () => {
    const el = makeTarget('save');
    el.style.display = 'none';
    document.body.appendChild(el);
    let resolved: HTMLElement | null | undefined;
    const promise = waitForTarget('save', 1000).then((r) => (resolved = r));
    await vi.advanceTimersByTimeAsync(49);
    expect(resolved).toBeUndefined();
    el.style.display = '';
    await vi.advanceTimersByTimeAsync(1);
    await promise;
    expect(resolved).toBe(el);
  });

  it('handles ids with quotes and brackets', () => {
    const el = makeTarget('a"b]c');
    document.body.appendChild(el);
    expect(findVisibleTarget('a"b]c')).toBe(el);
  });

  it('disconnects the observer and clears the timer after resolving', async () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const promise = waitForTarget('save', 1000);
    document.body.appendChild(makeTarget('save'));
    await vi.advanceTimersByTimeAsync(0);
    await promise;
    expect(disconnect).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('reachability', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  function layer(attrs: Record<string, string> = {}): HTMLElement {
    const div = document.createElement('div');
    for (const [k, v] of Object.entries(attrs)) div.setAttribute(k, v);
    document.body.appendChild(div);
    return div;
  }

  it('treats a target inside an inert subtree as blocked, not reachable', () => {
    const page = layer({ inert: '' });
    const el = makeTarget('save');
    page.appendChild(el);
    expect(isReachable(el)).toBe(false);
    expect(findVisibleTarget('save')).toBeNull();
    expect(findBlockedTarget('save')).toBe(el);
  });

  it('treats a target under a body child with aria-hidden="true" as blocked', () => {
    const page = layer({ 'aria-hidden': 'true' });
    const wrapper = document.createElement('section');
    page.appendChild(wrapper);
    const el = makeTarget('save');
    wrapper.appendChild(el);
    expect(isReachable(el)).toBe(false);
  });

  it("ignores the target's own aria-hidden, common on icons", () => {
    const page = layer();
    const icon = makeTarget('more', 'mat-icon');
    icon.setAttribute('aria-hidden', 'true');
    page.appendChild(icon);
    expect(isReachable(icon)).toBe(true);
  });

  it('treats targets outside the topmost open modal dialog as blocked', () => {
    const outside = makeTarget('outside');
    layer().appendChild(outside);
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    dialog.matches = ((sel: string) => sel === ':modal' || Element.prototype.matches.call(dialog, sel)) as typeof dialog.matches;
    const inside = makeTarget('inside');
    dialog.appendChild(inside);
    document.body.appendChild(dialog);
    expect(isReachable(outside)).toBe(false);
    expect(isReachable(inside)).toBe(true);
  });

  it('prefers a reachable match over a blocked one', () => {
    const blocked = makeTarget('save');
    layer({ inert: '' }).appendChild(blocked);
    const open = makeTarget('save');
    layer().appendChild(open);
    expect(findVisibleTarget('save')).toBe(open);
  });

  it('picks the last reachable dismiss control', () => {
    const first = makeTarget('close-a');
    first.setAttribute('data-guide-dismiss', '');
    layer().appendChild(first);
    const covered = makeTarget('close-b');
    covered.setAttribute('data-guide-dismiss', '');
    layer({ inert: '' }).appendChild(covered);
    const last = document.createElement('button');
    last.setAttribute('data-guide-dismiss', '');
    last.getClientRects = () => [{}] as unknown as DOMRectList;
    layer().appendChild(last);
    expect(findDismiss()).toBe(last);
    last.remove();
    expect(findDismiss()).toBe(first);
  });

  it('lists reachable guide ids once each, in order, up to a limit', () => {
    const page = layer();
    for (const id of ['a', 'b', 'a', 'c', 'd']) page.appendChild(makeTarget(id));
    layer({ inert: '' }).appendChild(makeTarget('hidden'));
    expect(reachableGuideIds(10)).toEqual(['a', 'b', 'c', 'd']);
    expect(reachableGuideIds(2)).toEqual(['a', 'b']);
  });

  it('looks for the open modal dialog once per listing, not once per control', () => {
    const page = layer();
    for (const id of ['a', 'b', 'c', 'd', 'e']) page.appendChild(makeTarget(id));
    const spy = vi.spyOn(document, 'querySelectorAll');
    reachableGuideIds(50);
    const dialogLookups = spy.mock.calls.filter(([selector]) => selector === 'dialog[open]').length;
    spy.mockRestore();
    expect(dialogLookups).toBe(1);
  });

  it('skips the style lookup for controls an inert layer already covers', () => {
    const covered = layer({ inert: '' });
    for (const id of ['x', 'y', 'z']) covered.appendChild(makeTarget(id));
    const spy = vi.spyOn(window, 'getComputedStyle');
    expect(reachableGuideIds(50)).toEqual([]);
    const calls = spy.mock.calls.length;
    spy.mockRestore();
    expect(calls).toBe(0);
  });

  describe('waiting', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('resolves a blocked target at once instead of waiting for the timeout', async () => {
      const el = makeTarget('save');
      layer({ inert: '' }).appendChild(el);
      await expect(waitForTarget('save', 1000)).resolves.toBe(el);
    });

    it('waitForReachable resolves when the inert layer is lifted', async () => {
      const page = layer({ inert: '' });
      const el = makeTarget('save');
      page.appendChild(el);
      const wait = waitForReachable('save');
      page.removeAttribute('inert');
      await expect(wait.promise).resolves.toBe(el);
    });

    it('waitForReachable never resolves after cancel', async () => {
      const page = layer({ inert: '' });
      page.appendChild(makeTarget('save'));
      const wait = waitForReachable('save');
      const done = vi.fn();
      void wait.promise.then(done);
      wait.cancel();
      page.removeAttribute('inert');
      await vi.advanceTimersByTimeAsync(10);
      expect(done).not.toHaveBeenCalled();
    });
  });
});
