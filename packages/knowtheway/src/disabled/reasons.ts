import { raiseToTopLayer } from '../dom/top-layer';
import type { Reason } from '../types';

const ATTR = 'data-guide-disabled-reason';
const TOOLTIP_GAP_PX = 6;

export const NO_REASON_TEXT = 'No reason was provided for this control.';

/** Finds the reason for `el`, reading the attribute on it or its closest ancestor that has it. */
export function reasonFor(el: Element, reasons: Reason[]): Reason | null {
  const holder = el.closest(`[${ATTR}]`);
  const id = holder?.getAttribute(ATTR);
  if (!id) return null;
  return reasons.find((reason) => reason.id === id) ?? null;
}

let tooltipCounter = 0;

/**
 * Shows a tooltip with the reason when the pointer or keyboard focus reaches an element carrying
 * `data-guide-disabled-reason`. Returns a function that detaches everything.
 */
export function attachReasonTooltips(reasons: () => Reason[], root: HTMLElement | Document = document): () => void {
  const doc = root instanceof Document ? root : root.ownerDocument;
  const tooltip = doc.createElement('div');
  tooltip.className = 'ktw-tooltip';
  tooltip.setAttribute('role', 'tooltip');
  tooltip.id = `ktw-tooltip-${++tooltipCounter}`;
  tooltip.style.position = 'fixed';

  let active: Element | null = null;

  // Only observes while a tooltip is shown, and reacts only to changes that concern the active control.
  const observer = new MutationObserver((records) => {
    if (!active) return;
    const concerned =
      !active.isConnected ||
      records.some((record) => record.type === 'attributes' && record.target === active);
    if (!concerned) return;
    if (!active.isConnected || !active.hasAttribute(ATTR)) hide();
    else render(active);
  });
  const observed: Node = root instanceof Document ? root.documentElement : root;
  const observeOptions: MutationObserverInit = {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [ATTR],
  };

  const addDescribedBy = (el: Element): void => {
    const tokens = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    if (!tokens.includes(tooltip.id)) tokens.push(tooltip.id);
    el.setAttribute('aria-describedby', tokens.join(' '));
  };

  const removeDescribedBy = (el: Element): void => {
    const tokens = (el.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .filter((token) => token && token !== tooltip.id);
    if (tokens.length) el.setAttribute('aria-describedby', tokens.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const holderOf = (node: EventTarget | null): Element | null =>
    node instanceof Element ? node.closest(`[${ATTR}]`) : null;

  const render = (holder: Element): void => {
    // Plain text only: reason text may come from the host's content files.
    const text = reasonFor(holder, reasons())?.text ?? NO_REASON_TEXT;
    // Skip identical text: rewriting it is a DOM mutation, which would re-trigger the observer forever.
    if (tooltip.textContent !== text) tooltip.textContent = text;
    const rect = holder.getBoundingClientRect();
    tooltip.style.left = `${rect.left}px`;
    // Below the control, or above it when there is no room below.
    const below = rect.bottom + TOOLTIP_GAP_PX;
    const height = tooltip.offsetHeight;
    const viewHeight = doc.defaultView?.innerHeight ?? Infinity;
    const top = height > 0 && below + height > viewHeight ? Math.max(0, rect.top - TOOLTIP_GAP_PX - height) : below;
    tooltip.style.top = `${top}px`;
  };

  const show = (holder: Element): void => {
    if (active && active !== holder) removeDescribedBy(active);
    active = holder;
    render(holder);
    if (!tooltip.isConnected) doc.body.appendChild(tooltip);
    raiseToTopLayer(tooltip);
    // Measured again now that it is in the page, so it can flip above the control.
    render(holder);
    addDescribedBy(holder);
    observer.observe(observed, observeOptions);
  };

  const hide = (): void => {
    observer.disconnect();
    if (active) removeDescribedBy(active);
    active = null;
    tooltip.remove();
  };

  // Disabled buttons may not report themselves as the event target, so look under the pointer too.
  const resolveFromPointer = (e: Event): Element | null => {
    const direct = holderOf(e.target);
    if (direct) return direct;
    if (typeof doc.elementFromPoint !== 'function' || !(e instanceof MouseEvent)) return null;
    return holderOf(doc.elementFromPoint(e.clientX, e.clientY));
  };

  const onPointerOver = (e: Event): void => {
    const holder = resolveFromPointer(e);
    if (holder) show(holder);
  };

  const onPointerOut = (e: Event): void => {
    if (!active) return;
    const related = (e as MouseEvent).relatedTarget;
    if (related instanceof Node && active.contains(related)) return;
    hide();
  };

  const onFocusIn = (e: Event): void => {
    const holder = holderOf(e.target);
    if (holder) show(holder);
  };

  const onFocusOut = (e: Event): void => {
    const related = (e as FocusEvent).relatedTarget;
    if (active && related instanceof Node && active.contains(related)) return;
    hide();
  };

  const target: EventTarget = root;
  target.addEventListener('pointerover', onPointerOver);
  target.addEventListener('pointerout', onPointerOut);
  target.addEventListener('focusin', onFocusIn);
  target.addEventListener('focusout', onFocusOut);

  return () => {
    target.removeEventListener('pointerover', onPointerOver);
    target.removeEventListener('pointerout', onPointerOut);
    target.removeEventListener('focusin', onFocusIn);
    target.removeEventListener('focusout', onFocusOut);
    observer.disconnect();
    hide();
  };
}
