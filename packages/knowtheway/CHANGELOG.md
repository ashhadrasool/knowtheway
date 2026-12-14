# knowtheway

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
