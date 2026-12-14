# Guiding the user past open overlays: design

Status: approved 2026-12-14. Small change.

## Intent

When a drawer, dialog or other overlay is open, the rest of the page is usually inert and covered. Today a guide step still finds a control behind the overlay and highlights it where the user cannot click it, and the AI hook cannot tell an overlay is open. Instead, the widget should show the user how to close what is on top, then carry on, and tell the hook what the user can reach right now.

## Goals

- A control only counts as a step target when the user can reach it.
- When a step's control is present but blocked, the widget highlights the open layer's close control with "Close this first" and continues by itself once the control is reachable.
- The app marks close controls with `data-guide-dismiss`; one tag on a shared drawer or dialog component covers every instance.
- With no dismiss control, the widget says "Close what's open on top first" and keeps waiting.
- The same applies after a step navigates: a control on the new page behind a still-open overlay goes through the same flow.
- `match` receives `context.visible`: the tagged controls the user can reach now.
- Stays generic: no framework, component library, app or provider is assumed.

## Non-goals

- Closing anything for the user (pressing Escape, clicking close). An overlay may hold unsaved input or ask for confirmation first; the user decides.
- Guessing close controls from icons, text or class names.

## Anti-goals

- A highlight on a control the user cannot click.
- A guide that gives up with "not available" while the control is merely covered.

## Approaches

1. **Reachability rules plus a `data-guide-dismiss` tag (picked by the user).** Standards based, cheap, works with Angular Material, the CDK, native dialogs and most libraries.
2. Close the overlay automatically (Escape or a click). Rejected: can drop unsaved edits and skip confirmations.
3. Write "close the drawer" steps into guides. Rejected: authors cannot know which overlay will be open.

## Design

- **Reachable** = visible as today, and none of: inside an `[inert]` subtree; inside a child of `<body>` that has `aria-hidden="true"` (how modal dialog libraries hide the rest of the page; the element's own `aria-hidden`, common on icons, does not count); outside the topmost open modal `<dialog>`.
- **Step flow:** after any navigation, the runner waits for the target as today. If it finds the target only behind a layer, it enters the blocked state instead of timing out:
  - the last reachable `[data-guide-dismiss]` in document order is highlighted with `ktw.step.dismiss` ("Close this first"), with Back and Exit but no Next; it is re-picked whenever the page changes (a confirmation dialog may cover it);
  - with none, the panel shows `ktw.step.blocked` ("Close what's open on top first") with Exit;
  - there is no timeout; as soon as the target is reachable the step shows normally;
  - while blocked, Escape does not exit the guide, so the user can close the overlay with Escape.
- **`appear:` and route checks** use reachability too.
- **`context.visible`:** unique reachable `data-guide` ids in document order, at most 50, always present (may be empty).
- **README:** a section on overlays and `data-guide-dismiss`, and `visible` in AI matching.
- **Release:** minor (0.5.0).

## Left to the builder

Internal event names, how the blocked state is wired between runner, facade and widget, styling.
