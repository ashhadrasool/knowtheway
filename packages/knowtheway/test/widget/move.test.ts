import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KnowTheWay } from '../../src/index';
import { __setHighlighterForTests } from '../../src/internal/test-hooks';
import type { KnowTheWayConfig } from '../../src/types';
import { CONTENT, fakeHighlighter, q, setPath } from './fixtures';

const POSITION_KEY = 'ktw:position';

function host(): HTMLElement {
  return document.querySelector('know-the-way') as HTMLElement;
}

/** jsdom has no layout: the widget reports where its inline style puts it, 48px square. */
function fakeLayout(el: HTMLElement): void {
  el.getBoundingClientRect = () => {
    const left = parseFloat(el.style.left) || 1024 - 20 - 48;
    const top = parseFloat(el.style.top) || 768 - 20 - 48;
    return { left, top, right: left + 48, bottom: top + 48, width: 48, height: 48, x: left, y: top, toJSON: () => ({}) } as DOMRect;
  };
}

function pointer(type: string, x: number, y: number): void {
  q('.ktw-launcher').dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: 1, bubbles: true }));
}

function drag(from: [number, number], to: [number, number]): void {
  pointer('pointerdown', ...from);
  pointer('pointermove', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
  pointer('pointermove', ...to);
  pointer('pointerup', ...to);
  // the browser follows a press and release on the same button with a click
  q('.ktw-launcher').click();
}

async function init(extra: Partial<KnowTheWayConfig> = {}) {
  return KnowTheWay.init({ settleMs: 0, guides: CONTENT, navigate: vi.fn(), timeoutMs: 50, ...extra });
}

beforeEach(() => {
  document.body.innerHTML = '<know-the-way></know-the-way>';
  sessionStorage.clear();
  localStorage.clear();
  setPath('/');
  __setHighlighterForTests(fakeHighlighter());
  fakeLayout(host());
});

afterEach(() => {
  KnowTheWay.destroy();
  __setHighlighterForTests(null);
});

describe('moving <know-the-way>', () => {
  it('follows the pointer when its button is dragged, without opening the panel', async () => {
    await init();
    drag([980, 724], [480, 224]);

    expect(host().style.left).toBe('456px');
    expect(host().style.top).toBe('200px');
    expect(q('.ktw-panel').hidden).toBe(true);
  });

  it('still opens the panel on a click that moves only a few pixels', async () => {
    await init();
    drag([980, 724], [982, 725]);

    expect(host().style.left).toBe('');
    expect(q('.ktw-panel').hidden).toBe(false);
  });

  it('remembers where it was moved to and comes back there', async () => {
    await init();
    drag([980, 724], [480, 224]);
    expect(JSON.parse(localStorage.getItem(POSITION_KEY) ?? 'null')).toEqual({ left: 456, top: 200 });

    KnowTheWay.destroy();
    document.body.innerHTML = '<know-the-way></know-the-way>';
    fakeLayout(host());
    await init();

    expect(host().style.left).toBe('456px');
    expect(host().style.top).toBe('200px');
  });

  it('keeps a remembered position inside the window', async () => {
    localStorage.setItem(POSITION_KEY, JSON.stringify({ left: 5000, top: -40 }));
    await init();

    expect(host().style.left).toBe(`${1024 - 48}px`);
    expect(host().style.top).toBe('0px');
  });

  it('cannot be dragged out of the window', async () => {
    await init();
    drag([980, 724], [-300, 2000]);

    expect(host().style.left).toBe('0px');
    expect(host().style.top).toBe(`${768 - 48}px`);
  });

  it('moves with Alt and the arrow keys', async () => {
    await init();
    const key = (k: string) =>
      q('.ktw-launcher').dispatchEvent(new KeyboardEvent('keydown', { key: k, altKey: true, bubbles: true, cancelable: true }));

    key('ArrowLeft');
    key('ArrowUp');

    expect(host().style.left).toBe(`${956 - 16}px`);
    expect(host().style.top).toBe(`${700 - 16}px`);
  });

  it('opens the panel below and to the right when moved to the top left', async () => {
    await init();
    drag([980, 724], [100, 100]);

    expect(host().getAttribute('data-ktw-panel-x')).toBe('right');
    expect(host().getAttribute('data-ktw-panel-y')).toBe('below');
  });

  it('opens the panel above and to the left when moved to the bottom right', async () => {
    await init();
    drag([980, 724], [900, 600]);

    expect(host().getAttribute('data-ktw-panel-x')).toBe('left');
    expect(host().getAttribute('data-ktw-panel-y')).toBe('above');
  });

  it('stays put and ignores a remembered position when movable is false', async () => {
    localStorage.setItem(POSITION_KEY, JSON.stringify({ left: 100, top: 100 }));
    await init({ movable: false });
    expect(host().style.left).toBe('');

    drag([980, 724], [480, 224]);

    expect(host().style.left).toBe('');
    expect(q('.ktw-panel').hidden).toBe(false);
  });
});
