const ALLOWED = 'driver-allowed-element';
const LINK_ATTRS = ['aria-controls', 'aria-owns'];

/**
 * Keeps the panels a highlighted control opens elsewhere on the page clickable, such as the
 * option list of a select or an autocomplete. driver.js turns pointer events off for everything
 * outside the highlighted element; its `driver-allowed-element` class is the way back in.
 * Returns a function that stops watching and removes the class from the panels it marked.
 */
export function allowLinkedPanels(target: HTMLElement): () => void {
  const marked = new Set<HTMLElement>();
  const doc = target.ownerDocument;

  const linkedIds = (): string[] => {
    const holders = [target, ...target.querySelectorAll<HTMLElement>(LINK_ATTRS.map((a) => `[${a}]`).join(','))];
    return holders.flatMap((el) => LINK_ATTRS.flatMap((a) => (el.getAttribute(a) ?? '').split(/\s+/).filter(Boolean)));
  };

  const sync = (): void => {
    const wanted = new Set<HTMLElement>();
    for (const id of linkedIds()) {
      const panel = doc.getElementById(id);
      // a panel inside the target is already clickable
      if (panel && !target.contains(panel)) wanted.add(panel);
    }
    for (const panel of marked) {
      if (!wanted.has(panel)) {
        panel.classList.remove(ALLOWED);
        marked.delete(panel);
      }
    }
    for (const panel of wanted) {
      // a class the page set itself stays when the step ends
      if (marked.has(panel) || panel.classList.contains(ALLOWED)) continue;
      panel.classList.add(ALLOWED);
      marked.add(panel);
    }
  };

  // panels open after the step shows, and their ids are set when they open
  const observer = new MutationObserver(sync);
  observer.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: LINK_ATTRS });
  sync();

  return () => {
    observer.disconnect();
    for (const panel of marked) panel.classList.remove(ALLOWED);
    marked.clear();
  };
}
