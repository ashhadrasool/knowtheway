/** Least time between two checks while the page keeps changing. */
export const LAYER_CHECK_MS = 100;

// Attributes that can cover, uncover, show or hide a control, or mark a guide or close control.
// Anything else (aria-valuenow, data-progress, title...) changes often on live pages and never matters here.
const LAYER_ATTRIBUTES = [
  'inert',
  'aria-hidden',
  'aria-modal',
  'open',
  'hidden',
  'style',
  'class',
  'popover',
  'data-guide',
  'data-guide-dismiss',
];

/**
 * Calls `check` when the page changes in a way that can cover or uncover a control: at once on the first change,
 * then at most once per LAYER_CHECK_MS while changes keep coming, and once more after the last one.
 * Returns a function that stops watching and drops any pending check.
 */
export function observeLayers(check: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  let stopped = false;

  const run = (): void => {
    if (stopped) return;
    pending = false;
    check();
    timer = setTimeout(() => {
      timer = undefined;
      if (pending) run();
    }, LAYER_CHECK_MS);
  };

  const observer = new MutationObserver(() => {
    if (timer === undefined) run();
    else pending = true;
  });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: LAYER_ATTRIBUTES });

  return () => {
    stopped = true;
    observer.disconnect();
    if (timer !== undefined) clearTimeout(timer);
  };
}
