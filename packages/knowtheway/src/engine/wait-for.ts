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

/** First element with `data-guide="<id>"` that is actually visible, or null. */
export function findVisibleTarget(id: string, root: ParentNode = document): HTMLElement | null {
  const candidates = root.querySelectorAll<HTMLElement>(`[data-guide="${escapeId(id)}"]`);
  for (const el of candidates) {
    if (isVisible(el)) return el;
  }
  return null;
}

/** Resolves with the visible target as soon as it appears, or null after `timeoutMs`. */
export function waitForTarget(
  id: string,
  timeoutMs: number,
  root: ParentNode = document,
): Promise<HTMLElement | null> {
  const existing = findVisibleTarget(id, root);
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new MutationObserver(() => {
      const found = findVisibleTarget(id, root);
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
