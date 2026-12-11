import { vi } from 'vitest';

/** jsdom has no Popover API: a minimal stand-in that records calls and tracks open state. */
export function stubPopoverApi() {
  const open = new Set<Element>();
  const calls: string[] = [];
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  const originalMatches = Element.prototype.matches;
  proto.showPopover = vi.fn(function (this: HTMLElement) {
    calls.push(`show:${this.tagName.toLowerCase()}`);
    open.add(this);
  });
  proto.hidePopover = vi.fn(function (this: HTMLElement) {
    calls.push(`hide:${this.tagName.toLowerCase()}`);
    open.delete(this);
  });
  Element.prototype.matches = function (this: Element, selector: string): boolean {
    if (selector === ':popover-open') return open.has(this);
    return originalMatches.call(this, selector);
  } as typeof Element.prototype.matches;
  return {
    calls,
    isOpen: (el: Element) => open.has(el),
    restore() {
      delete proto.showPopover;
      delete proto.hidePopover;
      Element.prototype.matches = originalMatches;
    },
  };
}

/** Fires the non-bubbling `toggle` event a popover sends when it opens or closes. */
export function fireToggle(el: Element, newState: 'open' | 'closed'): void {
  const event = new Event('toggle');
  Object.defineProperty(event, 'newState', { value: newState });
  el.dispatchEvent(event);
}
