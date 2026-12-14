import driverCss from 'driver.js/dist/driver.css';

const STYLE_ID = 'ktw-styles';

const THEME = `
.ktw-tooltip {
  z-index: 2147483647;
  /* undo the browser's popover defaults; position comes from inline left/top */
  right: auto;
  bottom: auto;
  margin: 0;
  border: 0;
  overflow: visible;
  max-width: 280px;
  padding: 6px 10px;
  border-radius: var(--ktw-radius, 8px);
  background: #1f2937;
  color: #fff;
  font: 13px/1.4 var(--ktw-font, system-ui, sans-serif);
  pointer-events: none;
}
.driver-popover {
  border-radius: var(--ktw-radius, 8px);
  font-family: var(--ktw-font, system-ui, sans-serif);
}
.driver-popover-title, .driver-popover-description, .driver-popover-footer button {
  font-family: inherit;
}
.driver-popover-footer button {
  border-radius: calc(var(--ktw-radius, 8px) / 2);
}
.driver-popover-next-btn {
  background: var(--ktw-accent, #2563eb) !important;
  border-color: var(--ktw-accent, #2563eb) !important;
  color: #fff !important;
  text-shadow: none !important;
}
.driver-popover-footer button:focus-visible {
  outline: 2px solid var(--ktw-accent, #2563eb);
  outline-offset: 2px;
}
html.ktw-why-mode, html.ktw-why-mode * {
  cursor: help !important;
}
`;

/** Light-DOM styles: driver.js overlay, reason tooltips and why-mode cursor. Injected once. */
export function injectGlobalStyles(doc: Document = document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = driverCss + THEME;
  doc.head.appendChild(style);
}

export function removeGlobalStyles(doc: Document = document): void {
  doc.getElementById(STYLE_ID)?.remove();
}

/** Styles inside the widget's shadow root. */
export const PANEL_CSS = `
:host {
  --_accent: var(--ktw-accent, #2563eb);
  --_radius: var(--ktw-radius, 8px);
  position: fixed;
  z-index: 2147483000;
  top: auto;
  left: auto;
  bottom: 20px;
  right: 20px;
  /* undo the browser's popover defaults; the element is a popover so it sits in the top layer */
  margin: 0;
  border: 0;
  padding: 0;
  background: transparent;
  overflow: visible;
  font: 14px/1.4 var(--ktw-font, system-ui, sans-serif);
  color: #111827;
}
:host([position="bottom-left"]) { right: auto; left: 20px; }
:host([position="top-right"]) { bottom: auto; top: 20px; }
:host([position="top-left"]) { bottom: auto; top: 20px; right: auto; left: 20px; }
* { box-sizing: border-box; font: inherit; }
button { cursor: pointer; }
button:focus-visible, input:focus-visible { outline: 2px solid var(--_accent); outline-offset: 2px; }
.ktw-launcher {
  touch-action: none;
  width: 48px; height: 48px; border: 0; border-radius: 50%;
  background: var(--_accent); color: #fff; font-size: 20px; font-weight: 600;
  box-shadow: 0 4px 12px rgba(0, 0, 0, .2);
}
.ktw-launcher:disabled { opacity: .5; cursor: not-allowed; }
.ktw-panel {
  position: absolute; bottom: 60px; right: 0; width: 320px; max-height: min(70vh, var(--_panel-max, 70vh)); overflow: auto;
  padding: 12px; border-radius: var(--_radius); background: #fff;
  box-shadow: 0 8px 24px rgba(0, 0, 0, .18);
}
:host([position="bottom-left"]) .ktw-panel, :host([position="top-left"]) .ktw-panel { right: auto; left: 0; }
:host([position="top-right"]) .ktw-panel, :host([position="top-left"]) .ktw-panel { bottom: auto; top: 60px; }
.ktw-panel[hidden] { display: none; }
.ktw-search { display: flex; gap: 6px; align-items: center; }
.ktw-mic {
  flex: none; display: grid; place-items: center; width: 34px; height: 34px; padding: 0;
  border: 1px solid #d1d5db; border-radius: 50%; background: none; color: #4b5563;
}
.ktw-mic[hidden] { display: none; }
.ktw-mic[aria-pressed="true"] { border-color: var(--_accent); background: var(--_accent); color: #fff; }
.ktw-mic svg { width: 16px; height: 16px; }
.ktw-input {
  flex: 1; min-width: 0; width: 100%; padding: 8px 10px; border: 1px solid #d1d5db; border-radius: calc(var(--_radius) / 2);
}
.ktw-why, .ktw-start-over, .ktw-actions button, .ktw-results button {
  border: 1px solid transparent; border-radius: calc(var(--_radius) / 2); background: none; text-align: left;
}
.ktw-why { margin-top: 8px; padding: 4px 0; color: var(--_accent); }
.ktw-start-over { margin-top: 8px; margin-left: 12px; padding: 4px 0; color: inherit; opacity: 0.75; }
.ktw-start-over[hidden] { display: none; }
.ktw-message:empty { display: none; }
.ktw-message { margin-top: 10px; }
.ktw-message-text { margin: 0 0 6px; }
.ktw-actions { display: flex; gap: 8px; }
.ktw-actions button { padding: 4px 10px; border-color: var(--_accent); color: var(--_accent); }
.ktw-results { list-style: none; margin: 10px 0 0; padding: 0; }
.ktw-results button { display: block; width: 100%; padding: 6px 8px; }
.ktw-results button:hover { background: #f3f4f6; }
.ktw-recorder {
  position: absolute; bottom: 60px; right: 0; width: 320px; padding: 12px;
  border-radius: var(--_radius); background: #fff; box-shadow: 0 8px 24px rgba(0, 0, 0, .18);
}
:host([position="bottom-left"]) .ktw-recorder, :host([position="top-left"]) .ktw-recorder { right: auto; left: 0; }
:host([position="top-right"]) .ktw-recorder, :host([position="top-left"]) .ktw-recorder { bottom: auto; top: 60px; }
:host([data-ktw-panel-x="right"]) .ktw-panel, :host([data-ktw-panel-x="right"]) .ktw-recorder { right: auto; left: 0; }
:host([data-ktw-panel-x="left"]) .ktw-panel, :host([data-ktw-panel-x="left"]) .ktw-recorder { left: auto; right: 0; }
:host([data-ktw-panel-y="below"]) .ktw-panel, :host([data-ktw-panel-y="below"]) .ktw-recorder { bottom: auto; top: 60px; }
:host([data-ktw-panel-y="above"]) .ktw-panel, :host([data-ktw-panel-y="above"]) .ktw-recorder { top: auto; bottom: 60px; }
.ktw-recorder-title { margin: 0 0 6px; font-weight: 600; }
.ktw-recorder-json {
  max-height: 200px; margin: 0 0 8px; padding: 8px; overflow: auto; border-radius: calc(var(--_radius) / 2);
  background: #f3f4f6; font: 12px/1.4 ui-monospace, monospace; white-space: pre-wrap; word-break: break-all;
}
.ktw-recorder .ktw-actions button { padding: 4px 10px; border: 1px solid var(--_accent); border-radius: calc(var(--_radius) / 2); background: none; color: var(--_accent); }
.ktw-recorder .ktw-actions button:disabled { opacity: .5; cursor: not-allowed; }
.ktw-live {
  position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;
}
`;
