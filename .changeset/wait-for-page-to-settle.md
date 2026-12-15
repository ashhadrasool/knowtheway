---
"knowtheway": minor
---

Steps now wait for the page to settle before they show: no loading indicator on screen (the new `busy` option, default `[aria-busy="true"]`) and the step's element in the same place for `settleMs` (default 300). The highlight follows its element when the layout moves and moves to the new element when the page draws it again. A click or `appear:` advance that happens before the step shows still moves the guide on.
