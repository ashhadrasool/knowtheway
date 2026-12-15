import { observeLayers } from './layer-observer';

function escapeId(id: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(id);
  return id.replace(/["\\]/g, '\\$&');
}

function isVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.closest('[hidden]')) return false;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return el.getClientRects().length > 0;
}

function isModal(dialog: Element): boolean {
  try {
    return dialog.matches(':modal');
  } catch {
    // engines without :modal support have no native modal dialogs to account for
    return false;
  }
}

/** The topmost open modal `<dialog>`, or null. */
function topModal(): Element | null {
  const open = document.querySelectorAll('dialog[open]');
  for (let i = open.length - 1; i >= 0; i--) {
    const dialog = open[i];
    if (dialog && isModal(dialog)) return dialog;
  }
  return null;
}

/** The ancestor of `el` that is a direct child of `<body>`, if any. */
function bodyChildOf(el: Element): Element | null {
  let node: Element | null = el;
  while (node && node.parentElement !== document.body) node = node.parentElement;
  return node;
}

/**
 * Visible and usable: not inside an inert subtree, not inside a page region that a modal layer
 * hid with aria-hidden on a child of `<body>`, and not outside the topmost open modal dialog.
 * The element's own aria-hidden (common on icons) does not count.
 */
export function isReachable(el: HTMLElement): boolean {
  return reachableUnder(el, topModal());
}

// Layer checks run first: they are cheap, and a covered control then needs no style lookup.
function reachableUnder(el: HTMLElement, modal: Element | null): boolean {
  if (!el.isConnected) return false;
  if (el.closest('[inert]')) return false;
  const region = bodyChildOf(el);
  if (region && region !== el && region.getAttribute('aria-hidden') === 'true') return false;
  if (modal && !modal.contains(el)) return false;
  return isVisible(el);
}

function candidates(id: string, root: ParentNode): NodeListOf<HTMLElement> {
  return root.querySelectorAll<HTMLElement>(`[data-guide="${escapeId(id)}"]`);
}

/** First element with `data-guide="<id>"` that the user can reach, or null. */
export function findVisibleTarget(id: string, root: ParentNode = document): HTMLElement | null {
  for (const el of candidates(id, root)) {
    if (isReachable(el)) return el;
  }
  return null;
}

/** First element with `data-guide="<id>"` that is on screen but covered by an open layer, or null. */
export function findBlockedTarget(id: string, root: ParentNode = document): HTMLElement | null {
  for (const el of candidates(id, root)) {
    if (isVisible(el) && !isReachable(el)) return el;
  }
  return null;
}

/** The close control of the topmost layer: the last reachable `[data-guide-dismiss]`, or null. */
export function findDismiss(root: ParentNode = document): HTMLElement | null {
  const all = root.querySelectorAll<HTMLElement>('[data-guide-dismiss]');
  for (let i = all.length - 1; i >= 0; i--) {
    const el = all[i];
    if (el && isReachable(el)) return el;
  }
  return null;
}

/** Ids of the labeled controls the user can reach now, once each, in document order. */
export function reachableGuideIds(limit: number, root: ParentNode = document): string[] {
  const ids = new Set<string>();
  const modal = topModal();
  for (const el of root.querySelectorAll<HTMLElement>('[data-guide]')) {
    if (ids.size >= limit) break;
    const id = el.getAttribute('data-guide');
    if (id && !ids.has(id) && reachableUnder(el, modal)) ids.add(id);
  }
  return [...ids];
}

function present(id: string, root: ParentNode): HTMLElement | null {
  return findVisibleTarget(id, root) ?? findBlockedTarget(id, root);
}

/**
 * Resolves as soon as the target is on screen: reachable if possible, otherwise covered by a layer
 * (check with `isReachable`). Resolves null after `timeoutMs`.
 */
export function waitForTarget(
  id: string,
  timeoutMs: number,
  root: ParentNode = document,
): Promise<HTMLElement | null> {
  const existing = present(id, root);
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new MutationObserver(() => {
      const found = present(id, root);
      if (found) settle(found);
    });
    const settle = (value: HTMLElement | null) => {
      clearTimeout(timer);
      observer.disconnect();
      resolve(value);
    };
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    timer = setTimeout(() => settle(null), timeoutMs);
  });
}

/** Time between two checks while waiting for the page to settle. */
export const SETTLE_CHECK_MS = 50;

export interface SettleOptions {
  /** Selector for loading indicators; the page is busy while one is on screen. */
  busy?: string;
  /** How long the target must keep the same box before it counts as settled. */
  settleMs: number;
}

/** Whether a loading indicator matching `selector` is on screen. */
export function isBusy(selector: string | undefined, root: ParentNode = document): boolean {
  if (!selector) return false;
  for (const el of root.querySelectorAll<HTMLElement>(selector)) {
    if (isVisible(el)) return true;
  }
  return false;
}

/** The element's box as a string, to tell whether it moved. */
export function boxOf(el: HTMLElement): string {
  const r = el.getBoundingClientRect();
  return `${r.x},${r.y},${r.width},${r.height}`;
}

/**
 * Waits for the target as `waitForTarget` does, then for the page to settle: no loading indicator matching
 * `busy` on screen, and the target in the same place for `settleMs`. A target the page replaces is found again.
 * Gives up at `timeoutMs` in all: then it resolves with the target if one is on screen, settled or not, else null.
 */
export async function waitForSettled(
  id: string,
  timeoutMs: number,
  options: SettleOptions,
  root: ParentNode = document,
): Promise<HTMLElement | null> {
  const deadline = Date.now() + timeoutMs;
  const first = await waitForTarget(id, timeoutMs, root);
  if (!first || (!options.busy && options.settleMs <= 0)) return first;

  return new Promise((resolve) => {
    let lastBox = boxOf(first);
    let still = Date.now();
    const check = (): void => {
      const now = Date.now();
      const current = present(id, root);
      const box = current ? boxOf(current) : '';
      if (!current || box !== lastBox || isBusy(options.busy, root)) {
        lastBox = box;
        still = now;
      } else if (now - still >= options.settleMs) {
        resolve(current);
        return;
      }
      if (now >= deadline) {
        resolve(current);
        return;
      }
      setTimeout(check, Math.min(SETTLE_CHECK_MS, deadline - now));
    };
    check();
  });
}

/** Resolves once the target is reachable; no timeout. After `cancel()` it never resolves. */
export function waitForReachable(id: string, root: ParentNode = document): { promise: Promise<HTMLElement>; cancel(): void } {
  let stop: (() => void) | undefined;
  let cancelled = false;
  const promise = new Promise<HTMLElement>((resolve) => {
    const check = (): boolean => {
      if (cancelled) return true;
      const found = findVisibleTarget(id, root);
      if (!found) return false;
      stop?.();
      resolve(found);
      return true;
    };
    if (check()) return;
    stop = observeLayers(() => void check());
  });
  return {
    promise,
    cancel: () => {
      cancelled = true;
      stop?.();
    },
  };
}
