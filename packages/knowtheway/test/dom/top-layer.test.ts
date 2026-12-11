import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { raiseToTopLayer } from '../../src/dom/top-layer';
import { stubPopoverApi } from './popover-stub';

describe('raiseToTopLayer', () => {
  let popover: ReturnType<typeof stubPopoverApi> | null = null;

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    popover?.restore();
    popover = null;
  });

  it('makes the element a manual popover and shows it', () => {
    popover = stubPopoverApi();
    const el = document.body.appendChild(document.createElement('div'));
    raiseToTopLayer(el);
    expect(el.getAttribute('popover')).toBe('manual');
    expect(popover.isOpen(el)).toBe(true);
    expect(popover.calls).toEqual(['show:div']);
  });

  it('hides then shows an open element so it moves to the top', () => {
    popover = stubPopoverApi();
    const el = document.body.appendChild(document.createElement('div'));
    raiseToTopLayer(el);
    raiseToTopLayer(el);
    expect(popover.calls).toEqual(['show:div', 'hide:div', 'show:div']);
    expect(popover.isOpen(el)).toBe(true);
  });

  it('keeps an existing popover attribute', () => {
    popover = stubPopoverApi();
    const el = document.body.appendChild(document.createElement('div'));
    el.setAttribute('popover', 'auto');
    raiseToTopLayer(el);
    expect(el.getAttribute('popover')).toBe('auto');
  });

  it('does nothing for a detached element', () => {
    popover = stubPopoverApi();
    const el = document.createElement('div');
    raiseToTopLayer(el);
    expect(popover.calls).toEqual([]);
    expect(el.hasAttribute('popover')).toBe(false);
  });

  it('does nothing without the Popover API', () => {
    const el = document.body.appendChild(document.createElement('div'));
    expect(() => raiseToTopLayer(el)).not.toThrow();
    expect(el.hasAttribute('popover')).toBe(false);
  });
});
