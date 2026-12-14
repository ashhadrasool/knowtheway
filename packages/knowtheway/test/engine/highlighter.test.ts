import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDriverHighlighter, type Highlighter, type PopoverSpec } from '../../src/engine/highlighter';

function makeTarget(): HTMLElement {
  const el = document.createElement('button');
  // jsdom has no layout, so report a box for the target
  el.getClientRects = () => [{}] as unknown as DOMRectList;
  document.body.appendChild(el);
  return el;
}

function makeSpec(overrides: Partial<PopoverSpec> = {}): PopoverSpec {
  return {
    text: 'Click Add vendor',
    index: 1,
    total: 3,
    showNext: true,
    showBack: true,
    labels: { next: 'Next', back: 'Back', exit: 'Exit', progress: '2 of 3' },
    onNext: vi.fn(),
    onBack: vi.fn(),
    onExit: vi.fn(),
    ...overrides,
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const query = (selector: string) => document.querySelector<HTMLElement>(selector);

describe('createDriverHighlighter', () => {
  let highlighter: Highlighter;

  beforeEach(() => {
    document.body.innerHTML = '';
    highlighter = createDriverHighlighter();
  });

  afterEach(() => {
    highlighter.hide();
  });

  it('renders step text as plain text, never as HTML', async () => {
    const text = '<img src=x onerror=alert(1)>';
    highlighter.show(makeTarget(), makeSpec({ text }));
    await settle();
    const description = query('.driver-popover-description');
    expect(description?.textContent).toBe(text);
    expect(document.querySelector('img')).toBeNull();
  });

  it('shows progress and Back / Next buttons that call the spec', async () => {
    const spec = makeSpec();
    highlighter.show(makeTarget(), spec);
    await settle();
    expect(query('.driver-popover-progress-text')?.textContent).toBe('2 of 3');
    query('.driver-popover-next-btn')?.click();
    query('.driver-popover-prev-btn')?.click();
    expect(spec.onNext).toHaveBeenCalledTimes(1);
    expect(spec.onBack).toHaveBeenCalledTimes(1);
  });

  it('hides Next and Back when the spec says so', async () => {
    highlighter.show(makeTarget(), makeSpec({ index: 0, showNext: false, showBack: false }));
    await settle();
    expect(query('.driver-popover-next-btn')?.style.display).toBe('none');
    expect(query('.driver-popover-prev-btn')?.style.display).toBe('none');
  });

  it('exits from the close button but not from an overlay click', async () => {
    const spec = makeSpec();
    highlighter.show(makeTarget(), spec);
    await settle();
    const overlay = query('.driver-overlay');
    expect(overlay).not.toBeNull();
    overlay?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(spec.onExit).not.toHaveBeenCalled();
    expect(query('.driver-popover')).not.toBeNull();

    query('.driver-popover-close-btn')?.click();
    expect(spec.onExit).toHaveBeenCalledTimes(1);
  });

  it('uses the labels from the spec', async () => {
    highlighter.show(makeTarget(), makeSpec({ labels: { next: 'Weiter', back: 'Zurück', exit: 'Beenden', progress: '2 von 3' } }));
    await settle();
    expect(query('.driver-popover-next-btn')?.textContent).toBe('Weiter');
    expect(query('.driver-popover-prev-btn')?.textContent).toBe('Zurück');
    expect(query('.driver-popover-close-btn')?.getAttribute('aria-label')).toBe('Beenden');
    expect(query('.driver-popover-progress-text')?.textContent).toBe('2 von 3');
  });

  it('removes the popover on hide', async () => {
    highlighter.show(makeTarget(), makeSpec());
    await settle();
    highlighter.hide();
    expect(query('.driver-popover')).toBeNull();
  });

  it('lets the user click a list the highlighted control opens elsewhere on the page', async () => {
    const input = makeTarget();
    highlighter.show(input, makeSpec());
    await settle();

    const panel = document.createElement('div');
    panel.id = 'company-options';
    panel.innerHTML = '<div role="option">Slack</div>';
    document.body.appendChild(panel);
    input.setAttribute('aria-controls', 'company-options');
    await settle();

    expect(panel.classList.contains('driver-allowed-element')).toBe(true);
  });

  it('follows aria-owns on an element inside the highlighted control', async () => {
    const field = makeTarget();
    const trigger = document.createElement('span');
    field.appendChild(trigger);
    const panel = document.createElement('div');
    panel.id = 'role-options';
    document.body.appendChild(panel);
    trigger.setAttribute('aria-owns', 'role-options');

    highlighter.show(field, makeSpec());
    await settle();

    expect(panel.classList.contains('driver-allowed-element')).toBe(true);
  });

  it('makes the list unclickable again when the step ends', async () => {
    const input = makeTarget();
    const panel = document.createElement('div');
    panel.id = 'company-options';
    document.body.appendChild(panel);
    input.setAttribute('aria-controls', 'company-options');
    highlighter.show(input, makeSpec());
    await settle();

    highlighter.hide();

    expect(panel.classList.contains('driver-allowed-element')).toBe(false);
  });

  it('leaves a list alone that the page marked itself', async () => {
    const input = makeTarget();
    const panel = document.createElement('div');
    panel.id = 'company-options';
    panel.className = 'driver-allowed-element';
    document.body.appendChild(panel);
    input.setAttribute('aria-controls', 'company-options');
    highlighter.show(input, makeSpec());
    await settle();

    highlighter.hide();

    expect(panel.classList.contains('driver-allowed-element')).toBe(true);
  });
});
