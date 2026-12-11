# KnowTheWay: design

Date: 2026-12-11
Status: draft, pending owner approval

## 1. What it is and why

KnowTheWay is an open-source, drop-in widget for web apps. A user types a question like
"how do I add a vendor?" and the widget takes them to the right page, then highlights the
controls they need, one step at a time, in order. It also answers "why can't I click this?"
for disabled controls.

Why it exists: users of large business apps get lost. They can't find the page they need,
and grey buttons give no reason. Paid "digital adoption" tools (WalkMe, Whatfix, Pendo,
Userpilot, Appcues, Command AI) solve parts of this, but they are expensive, often send page
data to a third-party server, and are poor at explaining disabled controls. KnowTheWay aims
to be free, self-hosted, simple to add, and accurate.

First adopter: an existing Angular 22 + Angular Material single-page app with role-based
privileges. The adopter's integration (labels, guide files, AI endpoint) lives in the
adopter's own repo. Nothing about any adopter goes in this repo.

## 2. Goals

- Answer "where is X" by navigating to the right page.
- Answer "how do I do X" with an ordered, highlighted, step-by-step guide.
- Answer "why is this disabled" with a reason supplied by the host app, plus a "Show me"
  guide when a missing prior step is the cause.
- Work the same in Angular, React, and plain HTML. v1 ships and tests Angular only (owner
  decision); the core has no framework code so the others follow without core changes.
- Make guides cheap to create (record, don't hand-write).
- Never send users to wrong places: every target is something the host app declared.

## 3. Non-goals (v1)

- Doing tasks for the user (filling forms, clicking buttons, creating records).
- Answering data questions ("how many open findings do I have?").
- A hosted SaaS, dashboard, or analytics backend.
- MCP or any agent framework. Not needed: the AI only picks from a list.
- Mobile-native apps.

## 4. Anti-goals (failure even if it "works")

- The AI invents a page, a step, or a disabled reason that the host app did not declare.
- A guide shows a page or control the current user is not allowed to use.
- The package holds or ships an AI API key, or sends page content anywhere by default.
- Navigation causes a full page reload in a single-page app.
- A broken guide (missing element) leaves the user stuck behind an overlay.

## 5. Constraints

- License: MIT. Highlighting is built on driver.js (MIT). Verify its license and version at
  build time.
- Framework-agnostic core in plain TypeScript. No Angular or React dependency in the core.
- Small: target under 30 KB gzipped for core + widget, driver.js included.
- No network calls from the package except the host-supplied `guides` URL and the optional
  host-supplied `match` function.
- Text in guides must be translatable by the host app (see 7.6).
- Public repo: no adopter names, code, screenshots, data, or privilege names anywhere.
  Demos use a fake sample app.

## 6. Approaches considered

| Approach | Summary | Trade-off | Decision |
| --- | --- | --- | --- |
| A. Scripted guides + keyword search | Host declares pages and guides in JSON; widget searches titles/keywords | Cheap, always correct; misses natural phrasing | Built first, always available |
| B. A + AI picker | When keyword search is weak, host backend asks an LLM to pick a guide ID from the list | Understands normal questions; can only choose declared guides | **Chosen** (AI optional) |
| C. AI reads live DOM and plans steps | LLM sees the page and decides what to highlight | Fragile, wrong highlights, costly, untestable | Rejected |

Also rejected: building the overlay ourselves (driver.js already does it, MIT, tiny);
Shepherd.js and Intro.js (non-MIT licensing, verify if reconsidered).

## 7. Design

### 7.1 Packages (monorepo)

- `knowtheway`: core engine + `<know-the-way>` web component + recorder. Ships ESM + types,
  CJS, and a single IIFE file for `<script>` use (served free by jsDelivr / unpkg).
- `examples/angular`: a fake Angular sample app used for the demo and end-to-end tests.
  Not published. v1 targets Angular: this is the only example app, the demo site, and the
  quickstart in v1. `examples/react` and `examples/html` come after v1. The core stays
  framework-agnostic regardless, so adding them needs no core changes.
- Optional later: `@knowtheway/angular`, `@knowtheway/react` thin wrappers, only if the
  plain adapter proves awkward.

### 7.2 Host integration (adapter)

```ts
KnowTheWay.init({
  guides: '/assets/knowtheway.json',        // URL or object: pages + guides
  navigate: (path) => router.navigateByUrl(path), // host router, no reload
  canSee: (item) => perms.has(item.requires),     // filter pages/guides per user
  match: (question, candidates) => api.match(question, candidates), // optional AI
  t: (key) => translate(key),                     // optional i18n
});
```

The widget is placed once: `<know-the-way></know-the-way>`. Angular needs
`CUSTOM_ELEMENTS_SCHEMA`; React renders it as a normal tag.

`navigate` is optional. Without it the engine uses `location.assign(path)`, which is what
multi-page sites need (see 7.5 on resuming after a page load).

`requires` is an opaque string the host defines. The package never interprets it; it only
passes the page, guide, or step object to `canSee`. A host that needs "A and B" encodes it
in the string and parses it in `canSee`.

### 7.3 Labels in the host app

- `data-guide="<id>"` on any element a guide can point at. Stable ids, not text, CSS
  classes, or position (those break on translation, restyle, or layout change).
- `data-guide-disabled-reason="<reasonId>"` on a disabled control. The host sets it to a
  reason id when disabled and removes it when enabled.

### 7.4 Content file

```json
{
  "pages": [
    { "id": "vendors", "path": "/vendors", "title": "Vendors",
      "keywords": ["suppliers", "third parties"], "requires": "vendors.view" }
  ],
  "guides": [
    { "id": "add-vendor", "title": "Add a vendor",
      "keywords": ["new vendor", "create supplier"], "requires": "vendors.edit",
      "steps": [
        { "path": "/vendors", "target": "vendor-add-btn",
          "text": "Click Add to start.", "advanceOn": "click" },
        { "target": "vendor-name-input", "text": "Type the vendor name.", "advanceOn": "next" },
        { "target": "vendor-save-btn", "text": "Click Save.", "advanceOn": "click" }
      ] }
  ],
  "reasons": [
    { "id": "needs-contact", "text": "Add a primary contact first.", "guide": "add-contact" },
    { "id": "no-access", "text": "You don't have access." }
  ]
}
```

- `path` on a step means "be on this route first"; the engine calls `navigate` if needed.
- Paths can be patterns: `/vendors/:id/edit`. `:name` matches one path segment; a trailing
  `/*` matches the rest. Query strings and hashes are ignored when matching. The engine can
  only navigate to a fixed path. A step whose `path` is a pattern is never navigated to;
  an earlier step must get the user there (for example "Click any vendor in the list" with
  `advanceOn: "click"` on a labeled row). The content validator rejects a guide whose first
  step has a pattern path but no reachable step before it.
- Permissions per step: a step may have its own `requires`. Before a guide is offered, the
  engine checks the guide, every step's `requires`, and the `requires` of every page whose
  `path` matches a step's `path`. If `canSee` rejects any of them, the guide is hidden.
- `advanceOn`: `click` (user clicks the target), `next` (user presses Next), or
  `appear:<id>` (wait until another labeled element appears, e.g. a dialog opened).
- A JSON Schema for this file ships with the package so editors can validate it.

Page map generation: hosts usually already have a route list. Each host writes its own
small script to turn its router config into `pages`. Examples ship for Angular Router and
React Router.

### 7.5 Engine behavior

- Finding elements: query `[data-guide="<id>"]`, waiting with `MutationObserver`. Default
  timeout 10 s, configurable, because apps render tables, tabs, and dialogs after data loads.
- Timeout or missing element: close the overlay, show "This step isn't available right now"
  with Retry and Exit. Never leave the page locked.
- Element hidden or off screen: scroll it into view before highlighting.
- Route changes by the user mid-guide: if the next step's target is not on the new page,
  pause and offer Resume or Exit.
- Page loads: the running guide id and step index are saved in `sessionStorage` on every
  step. On `init`, if a saved guide exists and the current path matches the expected step,
  the guide resumes; otherwise the saved state is dropped. This makes guides work on
  multi-page sites and survive an accidental refresh in single-page apps. Saved state
  expires after 30 minutes.
- Highlight, dim, popup, Next/Back/Skip: driver.js.
- Only one guide runs at a time. Esc always exits.

### 7.6 Widget

- Floating button (corner configurable) opens a panel with a search box.
- Results list mixes pages ("Go to Vendors") and guides ("Add a vendor"), filtered by
  `canSee`.
- "Why can't I click this?" mode: cursor changes, user clicks a grey control, widget reads
  its `data-guide-disabled-reason`, shows the reason text and a "Show me" button if the
  reason has a `guide`. A control with no reason shows "No reason was provided for this
  control."
- Disabled controls with a reason also get a hover tooltip, independent of the panel.
- Styling: CSS custom properties (`--ktw-accent`, `--ktw-radius`, font) so hosts can match
  their theme. Shadow DOM for the widget; the driver.js overlay is light DOM and styled with
  the same variables.
- Text: if `t` is not supplied, all content strings are shown as written. If `t` is
  supplied, every human-readable content string is a key passed to `t`: page and guide
  `title`, `keywords` (each entry), step `text`, and reason `text`. Translation happens once
  at `init` and again when the host calls `KnowTheWay.refresh()` (e.g. after a language
  change). Search, the candidates sent to `match`, and display all use the translated
  strings. Widget UI strings also go through `t`, with English defaults.
- Accessible: keyboard reachable, focus moves to the step popup, ARIA live region announces
  each step.

### 7.7 Matching

1. Keyword search runs locally on title + keywords (simple scored token match, no library
   needed in v1).
2. If the best score is below a threshold and `match` is provided, call
   `match(question, candidates)` where `candidates` is the user-visible list of
   `{ id, kind, title, keywords }`. It must return an id from that list or `null`.
3. The engine rejects any returned id not in `candidates`. `null` shows "I couldn't find
   that" plus the top keyword results.
4. A question like "why is X disabled" is detected by simple phrases and switches the widget
   into "Why can't I click this?" mode instead of matching. English phrases ship by default;
   hosts can replace or extend them with `whyPhrases: string[]` in config for other
   languages.

The host's backend owns the AI call, provider, key, prompt, rate limit, and logging. The
package ships a reference prompt and a tiny reference Node handler in `examples/` only.

### 7.8 Recorder

- Enabled by `KnowTheWay.record()` from the console, or `?ktw-record=1` when the host allows
  it (`allowRecord: true` in config).
- While recording, each click on a `[data-guide]` element records `{ path, target,
  advanceOn: "click" }`. Recorded paths are generalized: segments that look like IDs
  (all digits, UUIDs, or long hex) become `:id`, so the guide is not tied to one record.
  The developer can adjust patterns by hand. Clicks on unlabeled elements show a warning badge ("not labeled")
  so the developer knows to add a label.
- Stop shows the guide JSON in a panel with Copy and Download. The developer edits text and
  pastes it into the content file.
- Recorder never sends anything over the network.

### 7.9 Testing

- Unit tests for matching, content validation, and the step state machine (Vitest).
- End-to-end tests (Playwright) on the Angular example app, running every guide start to
  finish. Later example apps get the same tests.
- A reusable `knowtheway/testing` helper for Playwright (Playwright is a peer dependency of
  this entry point only; the main package does not depend on it). API:
  `checkGuides(page, content, { login?, inputs?, clickThrough? })`.
  - Default ("reach" mode): for each guide the test user can see, walk the steps. Navigate
    where the engine would, and check each target appears within the timeout. For `click`
    steps whose next step depends on the click (dialogs, row clicks), it clicks; it never
    clicks a step marked `"testSkipClick": true` (e.g. Save, Delete, Send), and stops that
    guide there with a pass.
  - `clickThrough: true` clicks every `click` step and fills `next` steps from
    `inputs[guideId][stepIndex]`. Meant for disposable test environments only, since it
    creates real records.
  - `login` is an async hook the host supplies to sign in before checks. The helper never
    stores credentials.
  - Reports every guide with the first missing target, so a removed or renamed label is
    caught in the host's CI before users see a broken guide.

### 7.10 Publishing

- npm package `knowtheway` (name free as of 2026-12-11; claim with a `0.0.1` placeholder).
- GitHub Actions: test on every push; publish on tag using npm trusted publishing (OIDC,
  no stored token) with provenance.
- Changesets for version bumps and changelog. `0.x` until the content file format and
  config API are stable, then `1.0.0`.
- Published under the owner's personal npm account as the unscoped name `knowtheway`. The
  owner publishes the `0.0.1` placeholder and links trusted publishing; the plan lists these
  as owner steps. Scoped wrapper packages (`@knowtheway/angular`, `@knowtheway/react`) are
  out of scope for v1.
- Demo site on GitHub Pages built from `examples/angular`.
- README: 5-minute Angular quickstart and a GIF of a guide running. React and HTML
  quickstarts are added with their example apps.

## 8. Rollout order

1. Core engine + content format + keyword search + widget (A).
2. Disabled reasons + tooltip + "Why can't I click this?" mode.
3. Recorder.
4. `match` hook (B) + reference prompt/handler.
5. Testing helper, Angular example app, docs, demo site, first npm release.
6. First adopter integration (in the adopter's repo, not here).
7. After v1: React and plain HTML example apps and quickstarts.

## 9. Decisions made by the assistant (owner may override)

- Disabled reasons and the recorder are in v1, not later.
- Monorepo with one published package; framework wrappers only if needed.
- Package and custom element names: `knowtheway`, `<know-the-way>`, CSS prefix `--ktw-`.
- Element wait timeout 10 s default.
- Keyword search hand-written, no fuzzy-search library in v1.
- Vitest + Playwright for tests; tsup or Vite library mode for builds (builder's choice).
- Multi-page sites are supported: guide state is saved in `sessionStorage` and resumed on
  load; `navigate` defaults to `location.assign`.
- Route patterns (`:id`, `/*`) in content; the engine never navigates to a pattern path;
  the recorder generalizes ID-like segments.
- Permissions are checked per guide, per step, and per page a step lands on; `requires`
  stays one opaque string.
- With `t`, all content strings (titles, keywords, step and reason text) are keys; search
  runs on translated text; "why" phrases are configurable per language.
- Testing helper defaults to a safe "reach" mode that never clicks Save-like steps;
  full click-through is opt-in for disposable environments.

## 10. Left to the builder

- Keyword scoring details and the AI-fallback threshold.
- Exact widget layout and default theme.
- Build tool choice between tsup and Vite library mode.
- Structure of the Angular example app (use current Angular with standalone components).
