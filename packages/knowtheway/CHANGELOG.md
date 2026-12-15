# knowtheway

## 0.8.0

### Minor Changes

- 6d73a96: Steps now wait for the page to settle before they show: no loading indicator on screen (the new `busy` option, default `[aria-busy="true"]`) and the step's element in the same place for `settleMs` (default 300). The highlight follows its element when the layout moves and moves to the new element when the page draws it again. A click or `appear:` advance that happens before the step shows still moves the guide on.

## 0.7.0

### Minor Changes

- 99811e4: Let users drag the widget to another place, or move it with Alt and the arrow keys. The place is remembered. Pass `movable: false` to turn this off.
- 650fdcf: Steps can be marked `optional: true`. The guide skips such a step when the next step's control is already usable, moves on from it as soon as that control becomes usable, and Back passes over it. `checkGuides` skips it the same way.

### Patch Changes

- 954363a: Kept dropdown lists clickable during a step. A list that the highlighted control opens elsewhere on the page, linked through `aria-controls` or `aria-owns`, used to ignore clicks until the step ended.
- 1b7e322: Listing the controls the user can reach for `match` now looks for the open modal dialog once per question and skips style lookups for controls a layer already covers.
- 03a64b1: While a step waits behind an overlay, the widget now ignores page changes that cannot cover or uncover a control and checks at most once every 100 ms, so busy pages stay smooth.

## 0.6.1

### Patch Changes

- 7fb2178: The "Close what's open on top first" message no longer pulls focus out of the open overlay; it is announced instead, and Exit is focused only when nothing on the page has focus.

## 0.6.0

### Minor Changes

- a81800e: Chat history is now shared by every tab of the site (localStorage, still forgotten after 30 minutes), and KnowTheWay.clearHistory() forgets it, for example on sign-out. Enter is ignored while a question is being answered, and the panel is marked aria-busy.

## 0.5.0

### Minor Changes

- e04c6f0: Steps now skip controls covered by an open overlay and guide the user to close it first (mark close buttons with data-guide-dismiss). match also receives the controls the user can reach.

## 0.4.0

### Minor Changes

- bc124fb: The match hook now receives recent questions, the current path and the running guide, so follow-up questions work. Once a tab has history, follow-up questions go to match first, even when keyword search alone would be confident, so hosts with match get more calls. Add history: false to keep the old behavior.

## 0.3.0

### Minor Changes

- 2958b31: Added a mic button to the search box that turns one spoken question into a search, using the browser's built-in speech recognition. Hide it with `voice: false`.

## 0.2.0

### Minor Changes

- 2b96b84: The widget and the disabled-reason tooltip now sit in the browser's top layer and move back on top when a menu or dialog opens, so they stay clickable above native-popover overlays such as Angular Material 22 menus. The tooltip flips above the control when there is no room below.

## 0.1.0

### Minor Changes

- 71c8ba4: First public release: guide widget, step-by-step engine, disabled-control reasons, recorder, optional AI match hook and Playwright guide checker.
