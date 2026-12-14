---
'knowtheway': patch
---

While a step waits behind an overlay, the widget now ignores page changes that cannot cover or uncover a control and checks at most once every 100 ms, so busy pages stay smooth.
