import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_REASON_TEXT, attachReasonTooltips, reasonFor } from '../../src/disabled/reasons';
import type { Reason } from '../../src/types';
import { stubPopoverApi } from '../dom/popover-stub';

const REASONS: Reason[] = [
  { id: 'needs-contact', text: 'Add a primary contact first.' },
  { id: 'xss', text: '<img src=x onerror=alert(1)>' },
];

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function fire(el: Element, type: string, init: MouseEventInit = {}): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, ...init }));
}

function makeButton(reasonId?: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.disabled = true;
  if (reasonId) button.setAttribute('data-guide-disabled-reason', reasonId);
  document.body.appendChild(button);
  return button;
}

const tooltips = () => document.querySelectorAll('[role="tooltip"].ktw-tooltip');

describe('reasonFor', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('returns the reason for the attribute on the element', () => {
    const button = makeButton('needs-contact');
    expect(reasonFor(button, REASONS)).toEqual(REASONS[0]);
  });

  it('returns null for an unknown id', () => {
    const button = makeButton('nope');
    expect(reasonFor(button, REASONS)).toBeNull();
  });

  it('returns null when no ancestor has the attribute', () => {
    const button = makeButton();
    expect(reasonFor(button, REASONS)).toBeNull();
  });

  it('finds the attribute on a wrapper when the element is the inner button', () => {
    const span = document.createElement('span');
    span.setAttribute('data-guide-disabled-reason', 'needs-contact');
    const button = document.createElement('button');
    span.appendChild(button);
    document.body.appendChild(span);
    expect(reasonFor(button, REASONS)).toEqual(REASONS[0]);
  });
});

describe('attachReasonTooltips', () => {
  let detach: (() => void) | null = null;

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    detach?.();
    detach = null;
  });

  it('shows the reason on pointerover and removes it on pointerout', () => {
    const button = makeButton('needs-contact');
    detach = attachReasonTooltips(() => REASONS);

    fire(button, 'pointerover');
    const tip = document.querySelector('[role="tooltip"]');
    expect(tip?.classList.contains('ktw-tooltip')).toBe(true);
    expect(tip?.textContent).toBe('Add a primary contact first.');
    expect(button.getAttribute('aria-describedby')).toBe(tip?.id);

    fire(button, 'pointerout');
    expect(tooltips().length).toBe(0);
    expect(button.hasAttribute('aria-describedby')).toBe(false);
  });

  it('shows the fallback text when the reason id is unknown', () => {
    const button = makeButton('nope');
    detach = attachReasonTooltips(() => REASONS);
    fire(button, 'pointerover');
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(NO_REASON_TEXT);
  });

  it('shows no tooltip when the attribute is removed', () => {
    const button = makeButton('needs-contact');
    detach = attachReasonTooltips(() => REASONS);
    button.removeAttribute('data-guide-disabled-reason');
    fire(button, 'pointerover');
    expect(tooltips().length).toBe(0);
  });

  it('shows the tooltip for a button inside a wrapper span', () => {
    const span = document.createElement('span');
    span.setAttribute('data-guide-disabled-reason', 'needs-contact');
    const button = document.createElement('button');
    button.disabled = true;
    span.appendChild(button);
    document.body.appendChild(span);
    detach = attachReasonTooltips(() => REASONS);

    fire(button, 'pointerover');
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Add a primary contact first.');
    expect(span.hasAttribute('aria-describedby')).toBe(true);
  });

  it('shows the tooltip when the pointer is over an element inside the disabled button', () => {
    const button = makeButton('needs-contact');
    const label = document.createElement('span');
    label.textContent = 'Send';
    button.appendChild(label);
    detach = attachReasonTooltips(() => REASONS);

    fire(label, 'pointerover');
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Add a primary contact first.');
    expect(button.hasAttribute('aria-describedby')).toBe(true);
    expect(reasonFor(label, REASONS)).toEqual(REASONS[0]);

    fire(label, 'pointerout', { relatedTarget: button });
    expect(tooltips().length).toBe(1);
  });

  it('falls back to elementFromPoint when the event target has no reason', () => {
    const button = makeButton('needs-contact');
    const outside = document.createElement('div');
    document.body.appendChild(outside);
    detach = attachReasonTooltips(() => REASONS);
    const original = document.elementFromPoint;
    document.elementFromPoint = () => button;
    try {
      fire(outside, 'pointerover', { clientX: 5, clientY: 5 });
    } finally {
      document.elementFromPoint = original;
    }
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Add a primary contact first.');
  });

  it('works when elementFromPoint is missing', () => {
    const outside = document.createElement('div');
    document.body.appendChild(outside);
    detach = attachReasonTooltips(() => REASONS);
    expect(() => fire(outside, 'pointerover')).not.toThrow();
    expect(tooltips().length).toBe(0);
  });

  it('shows on focusin and hides on focusout', () => {
    const span = document.createElement('span');
    span.tabIndex = 0;
    span.setAttribute('data-guide-disabled-reason', 'needs-contact');
    document.body.appendChild(span);
    detach = attachReasonTooltips(() => REASONS);

    span.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Add a primary contact first.');
    span.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(tooltips().length).toBe(0);
  });

  it('renders reason text as plain text, never as HTML', () => {
    const button = makeButton('xss');
    detach = attachReasonTooltips(() => REASONS);
    fire(button, 'pointerover');
    const tip = document.querySelector('[role="tooltip"]');
    expect(tip?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(document.querySelector('img')).toBeNull();
  });

  it('hides the tooltip when the attribute is removed while shown', async () => {
    const button = makeButton('needs-contact');
    detach = attachReasonTooltips(() => REASONS);
    fire(button, 'pointerover');
    button.removeAttribute('data-guide-disabled-reason');
    await tick();
    expect(tooltips().length).toBe(0);
    expect(button.hasAttribute('aria-describedby')).toBe(false);
  });

  it('updates the tooltip text when the attribute changes while shown', async () => {
    const button = makeButton('needs-contact');
    detach = attachReasonTooltips(() => REASONS);
    fire(button, 'pointerover');
    button.setAttribute('data-guide-disabled-reason', 'xss');
    await tick();
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('hides the tooltip when the control is removed from the page', async () => {
    const button = makeButton('needs-contact');
    detach = attachReasonTooltips(() => REASONS);
    fire(button, 'pointerover');
    button.remove();
    await tick();
    expect(tooltips().length).toBe(0);
  });

  it('picks up controls added after attaching', () => {
    detach = attachReasonTooltips(() => REASONS);
    const button = makeButton('needs-contact');
    fire(button, 'pointerover');
    expect(tooltips().length).toBe(1);
  });

  it('removes the tooltip and stops listening after detach', () => {
    const button = makeButton('needs-contact');
    detach = attachReasonTooltips(() => REASONS);
    fire(button, 'pointerover');
    detach();
    detach = null;
    expect(tooltips().length).toBe(0);
    fire(button, 'pointerover');
    expect(tooltips().length).toBe(0);
  });

  it('keeps the host aria-describedby token while shown and after hide', () => {
    const button = makeButton('needs-contact');
    button.setAttribute('aria-describedby', 'host-help');
    detach = attachReasonTooltips(() => REASONS);

    fire(button, 'pointerover');
    const id = document.querySelector('[role="tooltip"]')?.id;
    expect(button.getAttribute('aria-describedby')).toBe(`host-help ${id}`);

    fire(button, 'pointerout');
    expect(button.getAttribute('aria-describedby')).toBe('host-help');
  });

  it('observes only while a tooltip is shown', () => {
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    try {
      const button = makeButton('needs-contact');
      detach = attachReasonTooltips(() => REASONS);
      expect(observe).not.toHaveBeenCalled();
      fire(button, 'pointerover');
      expect(observe).toHaveBeenCalledTimes(1);
      disconnect.mockClear();
      fire(button, 'pointerout');
      expect(disconnect).toHaveBeenCalled();
    } finally {
      observe.mockRestore();
      disconnect.mockRestore();
    }
  });

  it('ignores unrelated mutations while shown', async () => {
    const button = makeButton('needs-contact');
    detach = attachReasonTooltips(() => REASONS);
    fire(button, 'pointerover');
    const spy = vi.spyOn(button, 'getBoundingClientRect');
    document.body.appendChild(document.createElement('div'));
    const other = makeButton('xss');
    other.setAttribute('data-guide-disabled-reason', 'needs-contact');
    await tick();
    expect(spy).not.toHaveBeenCalled();
    expect(tooltips().length).toBe(1);
  });
});

describe('attachReasonTooltips placement and top layer', () => {
  let detach: (() => void) | null = null;
  let popover: ReturnType<typeof stubPopoverApi>;
  const innerHeight = window.innerHeight;

  beforeEach(() => {
    document.body.innerHTML = '';
    popover = stubPopoverApi();
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('ktw-tooltip') ? 40 : 0;
    });
  });

  afterEach(() => {
    detach?.();
    detach = null;
    popover.restore();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'innerHeight', { value: innerHeight, configurable: true });
  });

  function buttonAt(top: number, bottom: number): HTMLButtonElement {
    const button = makeButton('needs-contact');
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({ top, bottom, left: 10, right: 60, width: 50, height: bottom - top, x: 10, y: top, toJSON: () => ({}) } as DOMRect);
    return button;
  }

  it('shows the tooltip in the top layer, above popover menus', () => {
    const button = buttonAt(100, 120);
    detach = attachReasonTooltips(() => REASONS);
    fire(button, 'pointerover');
    const tip = document.querySelector('.ktw-tooltip') as HTMLElement;
    expect(tip.getAttribute('popover')).toBe('manual');
    expect(popover.isOpen(tip)).toBe(true);
  });

  it('opens below the control when there is room', () => {
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    const button = buttonAt(100, 120);
    detach = attachReasonTooltips(() => REASONS);
    fire(button, 'pointerover');
    expect((document.querySelector('.ktw-tooltip') as HTMLElement).style.top).toBe('126px');
  });

  it('flips above the control when there is no room below', () => {
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    const button = buttonAt(760, 780);
    detach = attachReasonTooltips(() => REASONS);
    fire(button, 'pointerover');
    // 760 - 6 gap - 40 height
    expect((document.querySelector('.ktw-tooltip') as HTMLElement).style.top).toBe('714px');
  });
});
