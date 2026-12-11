import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findVisibleTarget, waitForTarget } from '../../src/engine/wait-for';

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
