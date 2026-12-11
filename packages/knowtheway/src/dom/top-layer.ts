/**
 * Puts an element in the browser's top layer as a manual popover, or moves it back to the top.
 * Component libraries (for example Angular Material 22 menus and dialogs) open overlays as native
 * popovers with a full-screen backdrop; anything not in the top layer sits under that backdrop and
 * cannot be clicked. The most recently shown popover is drawn on top, so re-showing raises it.
 * Does nothing in browsers without the Popover API.
 */
export function raiseToTopLayer(el: HTMLElement): void {
  if (typeof el.showPopover !== 'function' || !el.isConnected) return;
  if (!el.hasAttribute('popover')) el.setAttribute('popover', 'manual');
  if (isPopoverOpen(el)) el.hidePopover();
  el.showPopover();
}

function isPopoverOpen(el: HTMLElement): boolean {
  try {
    return el.matches(':popover-open');
  } catch {
    // selector engines without popover support
    return false;
  }
}
