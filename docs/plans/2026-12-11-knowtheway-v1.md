# KnowTheWay v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `knowtheway` v0.1.0: a framework-agnostic in-app guide widget (pages, step guides, disabled reasons, recorder, optional AI match hook, Playwright testing helper), with an Angular example app and demo.

**Architecture:** One npm package in an npm-workspaces monorepo. Pure logic modules (path matching, validation, translation, access, search) feed a guide runner that highlights through a thin `Highlighter` wrapper over driver.js, and a `<know-the-way>` custom element (Shadow DOM) for the panel. A single `KnowTheWay` facade wires config to everything. The Angular example app consumes the package from the workspace and is the e2e and demo target.

**Tech Stack:** TypeScript (strict), driver.js (MIT), tsup (ESM + CJS + `.d.ts` + IIFE), Vitest + jsdom, Playwright, Angular (latest stable, standalone components), Changesets, GitHub Actions.

**Spec:** `docs/specs/2026-12-11-knowtheway-design.md`. Read it before starting any task.

## Global Constraints

- License MIT. Verify driver.js is MIT at install time; stop and report if not.
- Core has no Angular or React imports. Only `examples/angular` uses Angular.
- Bundle: core + widget + driver.js under **30 KB gzipped** (IIFE build).
- No network calls from the package except fetching the host's `guides` URL and calling the host's `match`.
- The package never holds an AI key and never sends page content anywhere.
- Navigation never reloads a single-page app: always go through config `navigate`; default `location.assign(path)` only when `navigate` is absent.
- Names: package `knowtheway`, element `<know-the-way>`, CSS custom properties prefix `--ktw-`, global `KnowTheWay` in the IIFE build, sessionStorage key `ktw:run`.
- Defaults: element wait timeout **10000 ms**; saved run state expires after **30 minutes**.
- Attributes: `data-guide="<id>"`, `data-guide-disabled-reason="<reasonId>"`.
- Public repo: never mention any adopter (company, product, code, privilege names). Example data is a fake app ("Acme Vendors").
- Commit messages: one line, past tense, no prefixes, no trailing period (e.g. `Added path pattern matching`).

## Review Focus

1. **Duplicate labels on one page** (same `data-guide` in repeated rows): use the first *visible* match, not the first in DOM. Test in Task 7.
2. **Target present but hidden** (inside a collapsed tab or `display:none`): keep waiting until visible or timeout, never highlight an invisible box. Test in Task 7.
3. **Host `match` throws, rejects, or hangs**: fall back to keyword results within **8000 ms**; the widget never spins forever. Test in Task 6.
4. **Saved run is stale** (guide removed, step index out of range, content changed between deploys): drop the state silently, no error overlay. Test in Task 8.
5. **Content fails to load or validate**: `init` resolves, logs errors to console, the widget renders a disabled button with no crash; host app keeps working. Test in Task 11.

---

## File Structure

```
package.json                       # npm workspaces: packages/*, examples/*
LICENSE  README.md  .changeset/
.github/workflows/ci.yml  release.yml  pages.yml
packages/knowtheway/
  package.json  tsup.config.ts  vitest.config.ts  tsconfig.json
  schema/knowtheway.schema.json    # JSON Schema for content files
  src/
    index.ts                       # KnowTheWay facade + type exports
    types.ts                       # all shared types
    routing/match-path.ts          # pattern matching, generalizePath
    content/validate.ts            # content validation
    content/translate.ts           # apply t() to content
    access/filter.ts               # canSee over guides/steps/pages
    search/keyword.ts              # local keyword scoring
    search/why.ts                  # "why disabled" detection
    search/resolve.ts              # keyword -> match hook -> result
    engine/wait-for.ts             # wait for visible [data-guide]
    engine/run-store.ts            # sessionStorage run state
    engine/highlighter.ts          # driver.js wrapper
    engine/runner.ts               # guide state machine
    disabled/reasons.ts            # tooltips + reason lookup
    widget/know-the-way-element.ts # custom element
    widget/styles.ts               # shadow CSS + overlay CSS
    recorder/recorder.ts           # record mode
  testing/check-guides.ts          # Playwright helper (entry: knowtheway/testing)
  test/**/*.test.ts
examples/angular/                  # Angular sample app + e2e
```

---

### Task 1: Workspace scaffold and shared types

**Files:**
- Create: `package.json`, `LICENSE`, `packages/knowtheway/{package.json,tsconfig.json,tsup.config.ts,vitest.config.ts}`, `packages/knowtheway/src/types.ts`, `packages/knowtheway/src/index.ts`, `.github/workflows/ci.yml`
- Test: `packages/knowtheway/test/smoke.test.ts`

**Interfaces:**
- Produces (in `types.ts`, exported from `index.ts`):
```ts
export type AdvanceOn = 'click' | 'next' | `appear:${string}`;
export interface Step { path?: string; target: string; text: string; advanceOn: AdvanceOn; requires?: string; testSkipClick?: boolean }
export interface Page { id: string; path: string; title: string; keywords?: string[]; requires?: string }
export interface Guide { id: string; title: string; keywords?: string[]; requires?: string; steps: Step[] }
export interface Reason { id: string; text: string; guide?: string }
export interface Content { pages: Page[]; guides: Guide[]; reasons: Reason[] }
export interface Candidate { id: string; kind: 'page' | 'guide'; title: string; keywords: string[] }
export interface KnowTheWayConfig {
  guides: string | Content;
  navigate?: (path: string) => void | Promise<unknown>;
  canSee?: (item: Page | Guide | Step) => boolean;
  match?: (question: string, candidates: Candidate[]) => Promise<string | null>;
  t?: (key: string) => string;
  whyPhrases?: string[];
  allowRecord?: boolean;
  timeoutMs?: number;            // default 10000
  matchThreshold?: number;       // builder picks default
  matchTimeoutMs?: number;       // default 8000
}
export const VERSION: string;
```

- [ ] **Step 1:** Root `package.json` with `"private": true`, `"workspaces": ["packages/*", "examples/*"]`, scripts `test`, `build`, `lint` delegating to workspaces. `LICENSE` MIT, copyright "Ashhad Rasool".
- [ ] **Step 2:** `packages/knowtheway/package.json`: name `knowtheway`, version `0.0.0`, `"type": "module"`, exports `.` (import/require/types) and `./testing`, `peerDependencies` `@playwright/test` marked optional via `peerDependenciesMeta`, dependency `driver.js`. tsup builds `src/index.ts` to esm+cjs+dts and a separate IIFE with `globalName: 'KnowTheWay'` and driver.js bundled. Vitest env `jsdom`.
- [ ] **Step 3: Write the failing test** `smoke.test.ts`: `expect(VERSION).toMatch(/^\d+\.\d+\.\d+/)`.
- [ ] **Step 4:** Run `npm test -w knowtheway`. Expected: FAIL, `VERSION` not exported.
- [ ] **Step 5:** Add `types.ts` exactly as above; `index.ts` exports types and `VERSION` (injected by tsup `define` from package.json; fallback `'0.0.0'` in tests).
- [ ] **Step 6:** Run `npm test -w knowtheway` and `npm run build -w knowtheway`. Expected: PASS; `dist/` has `index.js`, `index.cjs`, `index.d.ts`, `knowtheway.iife.js`.
- [ ] **Step 7:** `ci.yml`: on push/PR, Node LTS, `npm ci`, `npm test`, `npm run build`.
- [ ] **Step 8: Commit** `Added workspace scaffold and shared types`

---

### Task 2: Path patterns

**Files:**
- Create: `packages/knowtheway/src/routing/match-path.ts`
- Test: `packages/knowtheway/test/routing/match-path.test.ts`

**Interfaces:**
- Produces: `matchPath(pattern: string, path: string): boolean`, `isPattern(path: string): boolean`, `generalizePath(path: string): string`

- [ ] **Step 1: Write the failing tests**
```ts
expect(matchPath('/vendors', '/vendors')).toBe(true);
expect(matchPath('/vendors', '/vendors/')).toBe(true);
expect(matchPath('/vendors/:id/edit', '/vendors/42/edit')).toBe(true);
expect(matchPath('/vendors/:id/edit', '/vendors/42')).toBe(false);
expect(matchPath('/vendors/:id', '/vendors/42/edit')).toBe(false);
expect(matchPath('/docs/*', '/docs/a/b/c')).toBe(true);
expect(matchPath('/vendors', '/vendors?tab=2#top')).toBe(true);
expect(isPattern('/vendors/:id')).toBe(true);
expect(isPattern('/docs/*')).toBe(true);
expect(isPattern('/vendors')).toBe(false);
expect(generalizePath('/vendors/123/edit')).toBe('/vendors/:id/edit');
expect(generalizePath('/v/3f2b1c9e-8a7d-4e6f-9b0a-1c2d3e4f5a6b')).toBe('/v/:id');
expect(generalizePath('/blob/a3f9c2e1b7d4')).toBe('/blob/:id');   // hex, length >= 12
expect(generalizePath('/vendors/new')).toBe('/vendors/new');
expect(generalizePath('/vendors?x=1')).toBe('/vendors');
```
- [ ] **Step 2:** Run `npx vitest run test/routing`. Expected: FAIL.
- [ ] **Step 3:** Implement. Strip `?` and `#` parts and a trailing `/` (except root) before comparing; compare segment by segment; `:name` matches one non-empty segment; trailing `/*` matches one or more remaining segments. ID-like = all digits, UUID, or hex of length ≥ 12.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5: Commit** `Added path pattern matching`

---

### Task 3: Content validation and JSON Schema

**Files:**
- Create: `packages/knowtheway/src/content/validate.ts`, `packages/knowtheway/schema/knowtheway.schema.json`
- Test: `packages/knowtheway/test/content/validate.test.ts`

**Interfaces:**
- Consumes: `Content` (Task 1), `isPattern` (Task 2)
- Produces: `validateContent(raw: unknown): { content: Content; errors: string[] }`. Invalid guides/pages/reasons are dropped from `content`; each drop adds one human-readable error naming the id. Missing top-level arrays default to `[]`.

- [ ] **Step 1: Write the failing tests** (one `it` each):
  - valid sample (1 page, 1 guide with 3 steps, 2 reasons) → `errors` empty, content deep-equals input.
  - `raw` not an object → `content` all empty, `errors.length === 1`.
  - duplicate guide id → second dropped, error contains `duplicate guide id "add-vendor"`.
  - step with `advanceOn: 'hover'` → guide dropped, error contains `add-vendor`.
  - `advanceOn: 'appear:vendor-dialog'` accepted.
  - guide whose **first** step `path` is a pattern (`/vendors/:id`) → dropped, error contains `first step path is a pattern`.
  - later step with a pattern path after a fixed-path step → accepted.
  - reason with `guide: 'missing'` → reason kept but `guide` removed, error contains `unknown guide "missing"`.
  - guide with zero steps → dropped.
- [ ] **Step 2:** Run `npx vitest run test/content/validate`. Expected: FAIL.
- [ ] **Step 3:** Implement hand-written checks (no schema runtime dependency). Write `knowtheway.schema.json` (draft 2020-12) describing the same shape for editor use; add a test that `JSON.parse` of the schema succeeds and its `$id` is `https://unpkg.com/knowtheway/schema/knowtheway.schema.json`. Add `schema/` to package `files`.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5: Commit** `Added content validation and JSON schema`

---

### Task 4: Translation and access filtering

**Files:**
- Create: `packages/knowtheway/src/content/translate.ts`, `packages/knowtheway/src/access/filter.ts`
- Test: `packages/knowtheway/test/content/translate.test.ts`, `packages/knowtheway/test/access/filter.test.ts`

**Interfaces:**
- Consumes: `Content`, `Page`, `Guide`, `Step` (Task 1), `matchPath` (Task 2)
- Produces:
  - `translateContent(content: Content, t?: (key: string) => string): Content`: returns a new object; with `t`, maps page/guide `title`, each `keywords` entry, step `text`, reason `text`; ids, paths, `requires` untouched. Without `t`, returns the same values.
  - `visibleContent(content: Content, canSee?: (item: Page | Guide | Step) => boolean): Content`: pages filtered by `canSee(page)`; a guide is kept only if `canSee(guide)`, `canSee(step)` for every step, and `canSee(page)` for every page whose `path` pattern-matches a step `path`. Reasons unchanged. No `canSee` → everything visible. `canSee` throwing → that item is not visible.

- [ ] **Step 1: Write the failing tests**
  - translate: `t = k => 'T:' + k` turns guide title `add.title` into `T:add.title`, keyword `['k1']` into `['T:k1']`, step text and reason text likewise; `steps[0].target` unchanged; input object not mutated.
  - filter: guide requiring `vendors.edit` hidden when `canSee = i => i.requires !== 'vendors.edit'`.
  - filter: guide visible but its step 2 has `requires: 'admin'` → guide hidden.
  - filter: guide visible, step `path: '/settings'`, page `{path:'/settings', requires:'admin'}` hidden by canSee → guide hidden.
  - filter: step `path: '/vendors/:id'` and page `{path:'/vendors/:id', requires:'x'}` hidden → guide hidden (pattern-to-pattern compare uses string equality when both are patterns).
  - filter: `canSee` throws for a page → that page hidden, no exception escapes.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement both.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `Added content translation and permission filtering`

---

### Task 5: Keyword search and why detection

**Files:**
- Create: `packages/knowtheway/src/search/keyword.ts`, `packages/knowtheway/src/search/why.ts`
- Test: `packages/knowtheway/test/search/keyword.test.ts`, `packages/knowtheway/test/search/why.test.ts`

**Interfaces:**
- Consumes: `Content`, `Candidate`
- Produces:
  - `toCandidates(content: Content): Candidate[]` (pages then guides, `keywords` default `[]`).
  - `searchKeyword(query: string, candidates: Candidate[]): { candidate: Candidate; score: number }[]`: sorted by score desc, score 0 excluded, score in `[0, 1]`.
  - `DEFAULT_WHY_PHRASES: string[]` = `['why is', 'why can\'t i', 'why cant i', 'why is it disabled', 'greyed out', 'grayed out', 'disabled']`
  - `isWhyQuestion(query: string, phrases?: string[]): boolean`

- [ ] **Step 1: Write the failing tests**
  - `searchKeyword('add vendor', ...)` ranks guide "Add a vendor" first over page "Vendors".
  - keyword hit: query `'supplier'` finds page with keyword `'suppliers'` (prefix match counts).
  - case and punctuation ignored: `'ADD, Vendor?'` same top result as `'add vendor'`.
  - empty or whitespace query → `[]`.
  - top exact title match scores `1`.
  - `isWhyQuestion('Why is Send disabled?')` true; `'how do I add a vendor'` false; with `phrases: ['pourquoi']`, `'Pourquoi ce bouton'` true and `'why is'` false.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement: lowercase, strip punctuation, split tokens; score = matched query tokens / query tokens, where a token matches if any title or keyword token starts with it; title hits weigh more than keyword hits (builder picks weights, keep exact-title = 1).
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `Added keyword search and why-question detection`

---

### Task 6: Question resolution with optional AI match

**Files:**
- Create: `packages/knowtheway/src/search/resolve.ts`
- Test: `packages/knowtheway/test/search/resolve.test.ts`

**Interfaces:**
- Consumes: `searchKeyword`, `isWhyQuestion`, `Candidate`
- Produces:
```ts
export type Resolution =
  | { kind: 'why' }
  | { kind: 'results'; results: Candidate[]; source: 'keyword' | 'match' }
  | { kind: 'none'; suggestions: Candidate[] };
export function resolveQuestion(query: string, candidates: Candidate[], opts: {
  match?: KnowTheWayConfig['match']; threshold: number; whyPhrases?: string[]; matchTimeoutMs?: number;
}): Promise<Resolution>;
```
  `results` from keyword is the top 5. From `match`, `results` is the single matched candidate.

- [ ] **Step 1: Write the failing tests**
  - why question → `{ kind: 'why' }`, `match` not called.
  - top keyword score ≥ threshold → `source: 'keyword'`, `match` not called.
  - below threshold, `match` returns `'add-vendor'` (in candidates) → `{ kind:'results', source:'match', results:[addVendor] }`.
  - `match` returns `'invented-id'` → `{ kind:'none', suggestions: top keyword results }`.
  - `match` returns `null` → `kind: 'none'`.
  - `match` rejects → `kind: 'none'` with keyword suggestions, no throw. *(Review Focus 3)*
  - `match` never resolves → resolves `kind: 'none'` after `matchTimeoutMs` (use fake timers, 8000 default). *(Review Focus 3)*
  - `match` receives only the candidates passed in (assert argument equals the input array).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement with `Promise.race` against a timeout.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `Added question resolution with optional match hook`

---

### Task 7: Waiting for targets

**Files:**
- Create: `packages/knowtheway/src/engine/wait-for.ts`
- Test: `packages/knowtheway/test/engine/wait-for.test.ts`

**Interfaces:**
- Produces: `findVisibleTarget(id: string, root?: ParentNode): HTMLElement | null` and `waitForTarget(id: string, timeoutMs: number, root?: ParentNode): Promise<HTMLElement | null>` (null on timeout; uses `MutationObserver` on `document.body` with `subtree, childList, attributes`; disconnects on resolve).
- Visible = connected, not inside an element with `hidden`, computed `display` not `none`, `visibility` not `hidden`, and `getClientRects().length > 0`. In jsdom, tests stub `getClientRects` via a helper.

- [ ] **Step 1: Write the failing tests**
  - element already present and visible → resolves immediately with it.
  - element added after 50 ms → resolves with it.
  - never added, timeout 100 → resolves `null`.
  - two elements with same `data-guide`, first `display:none` → returns the second. *(Review Focus 1)*
  - element present but `display:none`, made visible at 50 ms → resolves with it, not before. *(Review Focus 2)*
  - observer disconnected after resolve (spy on `disconnect`).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `Added visible target waiting`

---

### Task 8: Run state store

**Files:**
- Create: `packages/knowtheway/src/engine/run-store.ts`
- Test: `packages/knowtheway/test/engine/run-store.test.ts`

**Interfaces:**
- Consumes: `Content`, `matchPath`
- Produces:
```ts
export interface RunState { guideId: string; stepIndex: number; savedAt: number }
export function saveRun(state: Omit<RunState, 'savedAt'>, now?: number): void;   // key 'ktw:run'
export function clearRun(): void;
export function loadResumableRun(content: Content, currentPath: string, now?: number): RunState | null;
```
  `loadResumableRun` returns state only if: not older than 30 min, guide exists in `content`, `stepIndex` in range, and the step's `path` (or the nearest earlier step `path`) matches `currentPath`, or the step has no `path` at all. Otherwise it clears storage and returns `null`.

- [ ] **Step 1: Write the failing tests**
  - save then load on matching path → returns state.
  - older than 30 min → `null` and storage cleared.
  - guide id not in content → `null`, cleared. *(Review Focus 4)*
  - `stepIndex` ≥ steps length → `null`, cleared. *(Review Focus 4)*
  - path mismatch → `null`, cleared.
  - corrupt JSON in storage → `null`, no throw.
  - `sessionStorage` throws (private mode stub) → save/load are no-ops, no throw.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `Added saved run state with expiry`

---

### Task 9: Highlighter and guide runner

**Files:**
- Create: `packages/knowtheway/src/engine/highlighter.ts`, `packages/knowtheway/src/engine/runner.ts`
- Test: `packages/knowtheway/test/engine/runner.test.ts`

**Interfaces:**
- Consumes: `waitForTarget`, `findVisibleTarget` (Task 7), `saveRun`, `clearRun` (Task 8), `matchPath`, `isPattern` (Task 2), `Guide`, `Step`
- Produces:
```ts
export interface PopoverSpec { text: string; index: number; total: number; showNext: boolean; showBack: boolean;
  onNext(): void; onBack(): void; onExit(): void }
export interface Highlighter { show(el: HTMLElement, spec: PopoverSpec): void; hide(): void }
export function createDriverHighlighter(): Highlighter;   // driver.js; overlay click does NOT exit
export type RunnerEvent =
  | { type: 'step'; guideId: string; index: number }
  | { type: 'missing'; guideId: string; index: number }   // widget shows Retry / Exit
  | { type: 'paused'; guideId: string; index: number }    // user left route; widget shows Resume / Exit
  | { type: 'done'; guideId: string } | { type: 'exit'; guideId: string };
export class GuideRunner {
  constructor(deps: { highlighter: Highlighter; navigate: (path: string) => void | Promise<unknown>;
    getPath: () => string; timeoutMs: number; onEvent: (e: RunnerEvent) => void });
  start(guide: Guide, fromIndex?: number): Promise<void>;
  next(): Promise<void>; back(): Promise<void>; retry(): Promise<void>; resume(): Promise<void>;
  exit(): void;
  onRouteChange(path: string): void;
  readonly active: { guideId: string; index: number } | null;
}
```

Behavior per step: if step has fixed `path` and `getPath()` does not match it, call `navigate(path)`; a pattern `path` is never navigated to. Then `waitForTarget`; on `null` → `highlighter.hide()`, emit `missing`. On found → `scrollIntoView({block:'center'})`, `highlighter.show`, `saveRun`, emit `step`. `advanceOn: 'click'` → one-shot click listener on the target advances; `showNext` false. `'next'` → `showNext` true. `'appear:<id>'` → `waitForTarget(<id>)` advances when it appears; `showNext` false. Last step advance → `clearRun`, `hide`, emit `done`. `start` while active → exits the current one first (emit `exit`). `exit` → remove listeners, `hide`, `clearRun`, emit `exit`. `Escape` keydown on `document` while active → `exit`. `onRouteChange(path)`: if active and the current step target is not found by `findVisibleTarget` and current step `path` (if any) does not match → `hide`, emit `paused`.

- [ ] **Step 1: Write the failing tests** with a fake `Highlighter` recording calls and a fake `navigate` that sets `getPath()`:
  - 3-step guide `add-vendor` (click, next, click): start on `/` navigates to `/vendors`, shows step 0; clicking the target shows step 1; `next()` shows step 2; clicking target emits `done` and `hide` called.
  - `navigate` not called when already on `/vendors`.
  - step with pattern path `/vendors/:id` is not navigated to.
  - missing target (timeout 50) → emits `missing`, highlighter hidden; `retry()` after adding the element shows it.
  - `appear:vendor-dialog` advances when the dialog element is added.
  - Escape → emits `exit`, storage key `ktw:run` removed.
  - `start` of guide B while A active → emits `exit` for A, then `step` for B.
  - `onRouteChange('/settings')` mid-guide with target gone → emits `paused`; `resume()` navigates back and re-shows.
  - `saveRun` writes `{guideId:'add-vendor', stepIndex:1}` after step 1 shows.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement runner, then `createDriverHighlighter` using driver.js `driver({ allowClose: false, overlayClickBehavior: () => {} , ...})` and `highlight({ element, popover })`; check driver.js current API names in its README at install time and adapt; the runner tests do not touch driver.js.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `Added guide runner and driver.js highlighter`

---

### Task 10: Disabled reasons

**Files:**
- Create: `packages/knowtheway/src/disabled/reasons.ts`
- Test: `packages/knowtheway/test/disabled/reasons.test.ts`

**Interfaces:**
- Consumes: `Reason`
- Produces:
  - `reasonFor(el: Element, reasons: Reason[]): Reason | null`: reads `data-guide-disabled-reason` on `el` or its closest ancestor that has it.
  - `NO_REASON_TEXT = 'No reason was provided for this control.'`
  - `attachReasonTooltips(reasons: () => Reason[], root?: HTMLElement): () => void`: for every element with the attribute, show a tooltip (`role="tooltip"`, class `ktw-tooltip`) on `mouseenter`/`focusin` with the reason text, hide on leave/blur; keeps working as elements are added/removed or the attribute changes (MutationObserver); returns a detach function. Uses event delegation on `root` (default `document`); disabled buttons do not fire mouse events in some browsers, so delegate on `pointerover` at the document and resolve the target with `elementFromPoint` fallback.

- [ ] **Step 1: Write the failing tests**
  - `reasonFor` on a button with `data-guide-disabled-reason="needs-contact"` returns that reason.
  - unknown id → `null`.
  - attribute on wrapper span, element is the inner button → found.
  - tooltip appears with text `Add a primary contact first.` on `pointerover`, removed on `pointerout`.
  - attribute removed (button enabled) → no tooltip on hover.
  - detach → no tooltips afterwards.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `Added disabled-reason lookup and tooltips`

---

### Task 11: Widget element and KnowTheWay facade

**Files:**
- Create: `packages/knowtheway/src/widget/know-the-way-element.ts`, `packages/knowtheway/src/widget/styles.ts`
- Modify: `packages/knowtheway/src/index.ts`
- Test: `packages/knowtheway/test/widget/widget.test.ts`, `packages/knowtheway/test/facade.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 2 to 10.
- Produces (`index.ts`):
```ts
export const KnowTheWay: {
  init(config: KnowTheWayConfig): Promise<{ errors: string[] }>;
  refresh(): void;                  // re-run translate + filter (language or permission change)
  start(guideId: string): Promise<boolean>;  // false if not visible / unknown
  record(): void;                   // Task 12; throws if allowRecord not true
  destroy(): void;
};
```
  Element `<know-the-way>` registered once (guard `customElements.get`). Attribute `position` = `bottom-right` (default) | `bottom-left` | `top-right` | `top-left`.

Widget behavior: floating button opens a panel with a search input; Enter calls `resolveQuestion`; `results` render as a list (pages labeled "Go to <title>", guides by title); clicking a page calls `navigate(page.path)`; clicking a guide calls the runner. `why` result or a "Why can't I click this?" button enters why mode: next click anywhere (capture phase, `preventDefault` + `stopPropagation`) is resolved with `reasonFor`; shows reason text or `NO_REASON_TEXT`, plus "Show me" if the reason has a visible `guide`; Esc cancels why mode. Runner `missing` → panel message "This step isn't available right now" with Retry and Exit; `paused` → Resume and Exit. All widget strings pass through `t` with English defaults. Theme via `--ktw-accent`, `--ktw-radius`, `--ktw-font`. Panel and popover are keyboard reachable; an `aria-live="polite"` region announces "Step N of M: <text>".

`init` flow: load content (fetch if string; on fetch/parse failure → errors), `validateContent`, `translateContent`, `visibleContent`, `attachReasonTooltips`, `loadResumableRun` → `runner.start(guide, index)` if found. Never throws; errors go to `console.warn` prefixed `[knowtheway]` and are returned.

- [ ] **Step 1: Write the failing tests**
  - `init` with inline content renders nothing itself; with `<know-the-way>` in DOM, clicking its button opens the panel (query shadow root).
  - typing "add vendor" + Enter lists "Add a vendor"; clicking it starts the runner (fake highlighter injected via an internal `__setHighlighterForTests`).
  - page result click calls `navigate('/vendors')`.
  - guide hidden by `canSee` never appears in results.
  - why mode: clicking a disabled button with reason `needs-contact` shows its text and a "Show me" button that starts `add-contact`.
  - why mode on a control without a reason shows `No reason was provided for this control.`
  - `init({ guides: '/missing.json' })` with fetch rejecting → resolves `{ errors: [..1 item..] }`, widget button has `disabled` and `aria-disabled="true"`, no throw. *(Review Focus 5)*
  - content with one invalid guide → valid ones still searchable, error returned. *(Review Focus 5)*
  - saved run on matching path → runner resumes at saved step after `init`.
  - `t` supplied → panel placeholder uses `t('ktw.search.placeholder')`.
  - `start('unknown')` → `false`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement element and facade.
- [ ] **Step 4:** Run `npm test -w knowtheway`. Expected: all PASS.
- [ ] **Step 5:** Add a size check script `scripts/size.mjs` (gzip the IIFE, fail if ≥ 30720 bytes) and run it in `ci.yml` after build. Run `npm run build -w knowtheway && node packages/knowtheway/scripts/size.mjs`. Expected: prints size, exit 0.
- [ ] **Step 6: Commit** `Added widget element and KnowTheWay facade`

---

### Task 12: Recorder

**Files:**
- Create: `packages/knowtheway/src/recorder/recorder.ts`
- Modify: `packages/knowtheway/src/index.ts` (wire `record()` and `?ktw-record=1`)
- Test: `packages/knowtheway/test/recorder/recorder.test.ts`

**Interfaces:**
- Consumes: `generalizePath` (Task 2), `Step`, `Guide`
- Produces: `class Recorder { constructor(getPath: () => string); start(): void; stop(): Guide; readonly steps: Step[] }` and a recorder panel inside the widget shadow root with Stop, Copy, Download (`<guide-id>.json`).

Each click (capture phase) on an element with or inside `[data-guide]` appends `{ path: generalizePath(getPath()), target, text: '', advanceOn: 'click' }`; `path` is omitted when equal to the previous step's path. Clicks on unlabeled elements add no step and show a "not labeled" badge near the click for 2 s. `stop()` returns `{ id: 'recorded-guide', title: '', steps }`. No network use.

- [ ] **Step 1: Write the failing tests**
  - clicks on `vendor-add-btn` at `/vendors`, then `vendor-save-btn` at `/vendors/new` → two steps with paths `/vendors`, `/vendors/new`.
  - click at `/vendors/42/edit` records path `/vendors/:id/edit`.
  - second click on same path omits `path`.
  - click on unlabeled element → no step, badge element `.ktw-unlabeled` present.
  - `KnowTheWay.record()` without `allowRecord: true` throws `Recording is disabled`.
  - `?ktw-record=1` with `allowRecord: true` starts recording on `init`.
  - no `fetch` calls during recording (spy).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `Added guide recorder`

---

### Task 13: Angular example app

**Files:**
- Create: `examples/angular/` (Angular CLI, standalone, no SSR), including `src/app/knowtheway.ts`, `public/knowtheway.json`, pages below
- Test: `examples/angular/e2e/widget.spec.ts`, `examples/angular/playwright.config.ts`

**Interfaces:**
- Consumes: `KnowTheWay`, `KnowTheWayConfig` from the workspace package.

Fake "Acme Vendors" app with an in-memory store and a role switcher (`admin` / `viewer`) in the header:
- Routes: `/` home, `/vendors` list (rows labeled `vendor-row`, button `vendor-add-btn`), `/vendors/new` form (`vendor-name-input`, `vendor-save-btn`), `/vendors/:id` detail (`vendor-contact-btn`, `vendor-send-report-btn` disabled with `needs-contact` until a contact exists), `/settings` (admin only, `requires: 'settings.view'`).
- Content: pages for each route; guides `add-vendor` (3 steps), `add-contact` (`/vendors` → click any `vendor-row` → pattern step on `/vendors/:id` → `vendor-contact-btn` with `advanceOn: 'appear:contact-dialog'` → save with `testSkipClick: true`); reasons `needs-contact` (guide `add-contact`) and `no-access`.
- `knowtheway.ts`: `provideAppInitializer` calls `KnowTheWay.init` with `navigate: p => router.navigateByUrl(p)`, `canSee` from the role service, `allowRecord: !environment.production`, and a fake `match` that returns `'add-vendor'` for questions containing "supplier" (demonstrates the hook; no AI).
- `CUSTOM_ELEMENTS_SCHEMA` on the root component; `<know-the-way>` in `app.html`. Role change calls `KnowTheWay.refresh()`.
- Page map example (spec 7.4): routes carry `data: { ktw: { title, keywords?, requires? } }`; `scripts/pages-from-routes.ts` exports `pagesFromRoutes(routes: Routes, prefix?: string): Page[]` walking children recursively, joining paths, skipping routes without `data.ktw` and wildcard `**`. `public/knowtheway.json` `pages` is generated by `npm run pages -w examples/angular`. Unit test `scripts/pages-from-routes.spec.ts` (Vitest): nested `vendors` → `:id` child yields `/vendors/:id`; route without `data.ktw` skipped; `**` skipped.

- [ ] **Step 1: Write the failing e2e tests** (`widget.spec.ts`):
  - open widget, search "add vendor", run guide: highlight on `vendor-add-btn`, then name input, then save; after save the new vendor row exists; no full reload (assert a `window.__ktwMarker` set on load survives).
  - search "supplier" → match hook result "Add a vendor" shown.
  - viewer role: search "settings" shows no Settings result.
  - why mode on disabled Send report shows "Add a primary contact first." and Show me starts `add-contact`.
  - refresh mid-guide on `/vendors/new` resumes at the name step.
- [ ] **Step 2:** Run `npx playwright test -c examples/angular`. Expected: FAIL (app not built).
- [ ] **Step 3:** Build the app as described.
- [ ] **Step 4:** Run again. Expected: PASS. Add the e2e job to `ci.yml`.
- [ ] **Step 5: Commit** `Added Angular example app with e2e tests`

---

### Task 14: Playwright testing helper

**Files:**
- Create: `packages/knowtheway/testing/check-guides.ts` (tsup entry → `dist/testing.*`, export `./testing`)
- Test: `examples/angular/e2e/check-guides.spec.ts`

**Interfaces:**
- Consumes: `Content`, `validateContent`, `visibleContent`, `matchPath`, `isPattern`
- Produces:
```ts
export interface CheckGuidesOptions {
  baseURL?: string; timeoutMs?: number;                      // default 10000
  canSee?: (item: Page | Guide | Step) => boolean;
  login?: (page: import('@playwright/test').Page) => Promise<void>;
  clickThrough?: boolean;                                     // default false
  inputs?: Record<string, Record<number, string>>;            // guideId -> stepIndex -> text
}
export interface GuideCheckResult { guideId: string; ok: boolean; failedStep?: number; missingTarget?: string }
export function checkGuides(page: Page, content: Content | string, opts?: CheckGuidesOptions): Promise<GuideCheckResult[]>;
```
Per guide: `login` once before all; `page.goto(baseURL + path)` for fixed paths when the URL does not match; wait for a visible `[data-guide="<target>"]`; reach mode clicks `click` steps unless `testSkipClick` (then stop that guide with `ok: true`); `appear:` steps wait for the named target after the click; clickThrough mode clicks every `click` step and fills `next` steps from `inputs`. Never stores credentials.

- [ ] **Step 1: Write the failing test**: against the example app, `checkGuides(page, '/knowtheway.json', { baseURL })` returns all `ok: true`; then with a content copy where `add-vendor` step 1 target is `does-not-exist`, result for `add-vendor` is `{ ok: false, failedStep: 1, missingTarget: 'does-not-exist' }` within 15 s total.
- [ ] **Step 2:** Run `npx playwright test -c examples/angular check-guides`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `Added Playwright guide checker`

---

### Task 15: Docs, demo site, and release pipeline

**Files:**
- Create: `README.md`, `.changeset/config.json`, `.changeset/initial-release.md`, `.github/workflows/release.yml`, `.github/workflows/pages.yml`, `docs/assets/demo.gif`, `docs/OWNER_STEPS.md`

- [ ] **Step 1:** README: what it is (2 lines), GIF, 5-minute Angular quickstart (install, `provideAppInitializer` snippet from Task 13, `<know-the-way>`, `CUSTOM_ELEMENTS_SCHEMA`, labels, content file with `$schema`), config table (every `KnowTheWayConfig` field with default), content format, disabled reasons, recorder, AI `match` hook (host backend owns key and prompt; include a short reference prompt: "Pick the single best id from this list for the user's question, or reply null. Reply with the id only."), testing helper, license. No adopter mentions.
- [ ] **Step 2:** Record `demo.gif` from the example app (add-vendor guide + why mode). Keep under 3 MB.
- [ ] **Step 3:** Changesets init; `initial-release.md` bumps `knowtheway` to `0.1.0` (minor).
- [ ] **Step 4:** `release.yml`: on push to `main`, `changesets/action` opens a version PR; on merge, `npm publish --provenance --access public` with `permissions: id-token: write` for npm trusted publishing. Check current npm trusted-publishing requirements (npm CLI version) in npm docs and pin accordingly.
- [ ] **Step 5:** `pages.yml`: build `examples/angular` with `--base-href /knowtheway/` and deploy to GitHub Pages.
- [ ] **Step 6:** `docs/OWNER_STEPS.md` lists what only the owner can do: publish `0.0.1` placeholder (`npm publish` of an empty package with README "coming soon"), configure the npm trusted publisher for `ashhadrasool/knowtheway` + `release.yml`, enable GitHub Pages (Actions source), make the repo public after a final adopter-mention check (`git grep -i` for adopter names returns nothing).
- [ ] **Step 7:** Run `npm test && npm run build && npx playwright test -c examples/angular`. Expected: all PASS.
- [ ] **Step 8: Commit** `Added README, demo site and release pipeline`
