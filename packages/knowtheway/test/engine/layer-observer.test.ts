import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAYER_CHECK_MS, observeLayers } from '../../src/engine/layer-observer';

const settle = () => Promise.resolve();

describe('observeLayers', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="a"></div>';
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  const el = () => document.getElementById('a') as HTMLElement;

  it('checks at once on the first change', async () => {
    const check = vi.fn();
    const stop = observeLayers(check);
    el().setAttribute('inert', '');
    await settle();
    expect(check).toHaveBeenCalledTimes(1);
    stop();
  });

  it('ignores attributes that cannot cover or uncover a control', async () => {
    const check = vi.fn();
    const stop = observeLayers(check);
    el().setAttribute('aria-valuenow', '5');
    el().setAttribute('data-progress', '40');
    el().setAttribute('title', 'x');
    await settle();
    vi.advanceTimersByTime(LAYER_CHECK_MS * 2);
    expect(check).not.toHaveBeenCalled();
    stop();
  });

  it('checks at most once per interval during a burst, then once after it', async () => {
    const check = vi.fn();
    const stop = observeLayers(check);
    for (let i = 0; i < 20; i++) {
      el().style.width = `${i}px`;
      await settle();
      vi.advanceTimersByTime(2);
    }
    expect(check).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(LAYER_CHECK_MS);
    expect(check).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(LAYER_CHECK_MS * 3);
    expect(check).toHaveBeenCalledTimes(2);
    stop();
  });

  it('notices added and removed elements', async () => {
    const check = vi.fn();
    const stop = observeLayers(check);
    document.body.appendChild(document.createElement('dialog'));
    await settle();
    expect(check).toHaveBeenCalledTimes(1);
    stop();
  });

  it('stops checking, including a pending check, once stopped', async () => {
    const check = vi.fn();
    const stop = observeLayers(check);
    el().setAttribute('inert', '');
    await settle();
    el().removeAttribute('inert');
    await settle();
    stop();
    vi.advanceTimersByTime(LAYER_CHECK_MS * 2);
    el().setAttribute('hidden', '');
    await settle();
    expect(check).toHaveBeenCalledTimes(1);
  });
});
