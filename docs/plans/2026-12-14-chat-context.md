# Chat Context Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the `match` hook the recent conversation, current path and running guide, so follow-up questions resolve to the right guide.

**Architecture:** A small `sessionStorage` store (`ktw:history`) records turns. `createHost` in `index.ts` builds a `MatchContext` before each search, records the turn after it, and marks picks and guide outcomes from the existing `choose` and runner events. `resolveQuestion` asks the hook first when there is history. The widget only gains a "Start over" button driven by two new `WidgetHost` methods.

**Tech Stack:** TypeScript, vitest + jsdom (package tests), Playwright (Angular example e2e), changesets.

**Spec:** `docs/specs/2026-12-14-chat-context-design.md`

## Global Constraints

- Stays generic: no app, AI provider, model, endpoint or prompt is built in. Nothing new is sent anywhere when there is no `match` hook.
- Config `history?: boolean`, default `true`. `false`: nothing is read from or written to `ktw:history`, and the hook gets `history: []`.
- Storage key `ktw:history`. At most 10 turns, oldest first. Question trimmed, then cut to 500 characters. Whole history expires 30 minutes after its last change (absolute difference, like `ktw:run`).
- Malformed or unreadable stored data is dropped silently and the key removed. Storage errors never break search.
- `Turn` has exactly `question`, `shown`, optional `picked`, optional `outcome: 'finished' | 'stopped'`. No timestamps on turns.
- `MatchContext` is `{ history: Turn[]; path: string; activeGuide?: { id: string; step: number } }`; `step` is 0-based; `path` is app-relative (base path removed).
- Existing two-argument hooks must still type-check and work.
- Why-mode questions never call the hook; they are recorded with `shown: []`.
- New UI string key `ktw.history.clear`, English `Start over`.
- Release: minor changeset (0.4.0).
- Repo rules: one-line past-tense commit messages, no prefixes, no attribution. No app-specific names anywhere.

## Review Focus

1. Hook answers after the user already typed a new question: the stale search must not record a turn. Pinned in Task 3.
2. Storage throws on `setItem` (private mode, quota): nothing throws, search still works and the hook gets `history: []`. Pinned in Task 1.
3. A guide resumed after reload finishes: its outcome must still land on the stored turn that picked it. Pinned in Task 3.
4. Starting a second guide while one runs fires `exit` for the first: that turn gets `stopped`, the new one stays open. Pinned in Task 3.
5. "Start over" while a guide is paused must not clear `ktw:run`. Pinned in Task 4.

---

### Task 1: Types and history store

**Files:**
- Modify: `packages/knowtheway/src/types.ts`
- Create: `packages/knowtheway/src/search/history-store.ts`
- Test: `packages/knowtheway/test/search/history-store.test.ts`

**Interfaces:**
- Produces (types.ts, exported from `src/index.ts` as types):
  - `interface Turn { question: string; shown: string[]; picked?: string; outcome?: 'finished' | 'stopped' }`
  - `interface MatchContext { history: Turn[]; path: string; activeGuide?: { id: string; step: number } }`
  - `KnowTheWayConfig.match?: (question: string, candidates: Candidate[], context: MatchContext) => Promise<string | null>`
  - `KnowTheWayConfig.history?: boolean` with doc comment `Remembers recent questions in this tab and passes them to match. Default: true.`
- Produces (history-store.ts):
  - `loadHistory(now?: number): Turn[]`
  - `appendTurn(question: string, shown: string[], now?: number): void`
  - `markPicked(id: string, now?: number): void` — latest turn whose `shown` contains `id` gets `picked = id` and its `outcome` removed
  - `markOutcome(guideId: string, outcome: 'finished' | 'stopped', now?: number): void` — latest turn with `picked === guideId` and no `outcome`
  - `clearHistory(): void`
  - Stored shape: `{ turns: Turn[]; savedAt: number }` under `ktw:history`.

- [ ] **Step 1: Write the failing tests** (`describe('history store')`, `beforeEach(() => sessionStorage.clear())`)

```ts
it('returns an empty history when nothing is stored', () => {
  expect(loadHistory()).toEqual([]);
});
it('appends turns oldest first and keeps the last 10', () => {
  for (let i = 0; i < 12; i++) appendTurn(`q${i}`, [`g${i}`], 1000);
  const turns = loadHistory(1000);
  expect(turns).toHaveLength(10);
  expect(turns[0]).toEqual({ question: 'q2', shown: ['g2'] });
  expect(turns[9]?.question).toBe('q11');
});
it('trims questions and cuts them to 500 characters', () => {
  appendTurn(`  ${'a'.repeat(600)}  `, [], 1000);
  expect(loadHistory(1000)[0]?.question).toBe('a'.repeat(500));
});
it('expires 30 minutes after the last change', () => {
  appendTurn('q', [], 0);
  expect(loadHistory(30 * 60 * 1000)).toHaveLength(1);
  expect(loadHistory(30 * 60 * 1000 + 1)).toEqual([]);
  expect(sessionStorage.getItem('ktw:history')).toBeNull();
});
it('drops malformed data and removes the key', () => {
  sessionStorage.setItem('ktw:history', '{"turns":[{"question":1}],"savedAt":0}');
  expect(loadHistory(0)).toEqual([]);
  expect(sessionStorage.getItem('ktw:history')).toBeNull();
  sessionStorage.setItem('ktw:history', 'not json');
  expect(loadHistory(0)).toEqual([]);
});
it('marks a pick on the latest turn that showed it', () => {
  appendTurn('a', ['x', 'y'], 0); appendTurn('b', ['y'], 0);
  markPicked('x', 0);
  expect(loadHistory(0).map((t) => t.picked)).toEqual(['x', undefined]);
});
it('marks the outcome on the latest open pick only', () => {
  appendTurn('a', ['g'], 0); markPicked('g', 0); markOutcome('g', 'stopped', 0);
  appendTurn('b', ['g'], 0); markPicked('g', 0); markOutcome('g', 'finished', 0);
  markOutcome('g', 'stopped', 0);
  expect(loadHistory(0).map((t) => t.outcome)).toEqual(['stopped', 'finished']);
});
it('keeps working when storage throws', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
  expect(() => appendTurn('q', [], 0)).not.toThrow();
  expect(loadHistory(0)).toEqual([]);
});
it('clears the history', () => {
  appendTurn('q', [], 0); clearHistory();
  expect(loadHistory(0)).toEqual([]);
});
```

- [ ] **Step 2: Run and see them fail**

Run: `cd packages/knowtheway && npx vitest run test/search/history-store.test.ts`
Expected: FAIL, cannot resolve `../../src/search/history-store`.

- [ ] **Step 3: Add the types and implement the store**

Mirror `src/engine/run-store.ts`: every storage call in `try/catch`, a type guard for the stored shape (every turn checked field by field, `outcome` only `'finished' | 'stopped'`), `Math.abs(now - savedAt) <= 30 * 60 * 1000`. Every write rewrites `savedAt = now`.

- [ ] **Step 4: Run tests and typecheck**

Run: `cd packages/knowtheway && npx vitest run test/search/history-store.test.ts && npm run typecheck`
Expected: all PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add packages/knowtheway/src/types.ts packages/knowtheway/src/search/history-store.ts packages/knowtheway/test/search/history-store.test.ts
git commit -m "Added the chat history store"
```

### Task 2: Ask the hook first for follow-ups

**Files:**
- Modify: `packages/knowtheway/src/search/resolve.ts`
- Test: `packages/knowtheway/test/search/resolve.test.ts`

**Interfaces:**
- Consumes: `MatchContext` (Task 1).
- Produces: `ResolveOptions.context?: MatchContext`. `askMatch` passes `context ?? { history: [], path: '' }` as the hook's third argument.

Order when `opts.match` exists and `context.history.length > 0` (after the why check):
1. Ask the hook. A known id → `{ kind: 'results', results: [that candidate], source: 'match' }`.
2. Otherwise fall back to keyword: top score ≥ threshold → keyword results; any keyword results → `{ kind: 'none', suggestions }`; none → `{ kind: 'none', suggestions: [] }`.
Without history the existing order is unchanged.

- [ ] **Step 1: Write the failing tests** (add to `describe('resolveQuestion')`)

```ts
it('passes the context to match', async () => {
  const match = vi.fn().mockResolvedValue(null);
  const context = { history: [], path: '/x', activeGuide: { id: 'g', step: 1 } };
  await resolveQuestion('zzz', candidates, { match, threshold: 0.5, context });
  expect(match).toHaveBeenCalledWith('zzz', candidates, context);
});
it('asks match first when there is history, even if keywords are confident', async () => {
  const match = vi.fn().mockResolvedValue(candidates[1]!.id);
  const context = { history: [{ question: 'earlier', shown: [] }], path: '/' };
  const r = await resolveQuestion(candidates[0]!.title, candidates, { match, threshold: 0.5, context });
  expect(r).toEqual({ kind: 'results', results: [candidates[1]], source: 'match' });
});
it('falls back to confident keyword results when the follow-up match returns null', async () => {
  const match = vi.fn().mockResolvedValue(null);
  const context = { history: [{ question: 'earlier', shown: [] }], path: '/' };
  const r = await resolveQuestion(candidates[0]!.title, candidates, { match, threshold: 0.5, context });
  expect(r.kind).toBe('results');
  expect(r.kind === 'results' && r.source).toBe('keyword');
});
it('never asks match for a why question, even with history', async () => {
  const match = vi.fn();
  const context = { history: [{ question: 'earlier', shown: [] }], path: '/' };
  expect(await resolveQuestion("why can't I click this", candidates, { match, threshold: 0.5, context })).toEqual({ kind: 'why' });
  expect(match).not.toHaveBeenCalled();
});
```

Use the file's existing `candidates` fixture; if it names it differently, use that name.

- [ ] **Step 2: Run and see them fail**

Run: `cd packages/knowtheway && npx vitest run test/search/resolve.test.ts`
Expected: the 4 new tests FAIL; existing tests PASS.

- [ ] **Step 3: Implement** in `resolve.ts` as described above. Keep timeout, rejection and unknown-id handling exactly as today.

- [ ] **Step 4: Run tests**

Run: `cd packages/knowtheway && npx vitest run test/search && npm run typecheck`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/knowtheway/src/search/resolve.ts packages/knowtheway/test/search/resolve.test.ts
git commit -m "Asked the match hook first for follow-up questions"
```

### Task 3: Record turns and build the context in the host

**Files:**
- Modify: `packages/knowtheway/src/index.ts`, `packages/knowtheway/src/widget/know-the-way-element.ts` (only the `WidgetHost` interface)
- Test: `packages/knowtheway/test/facade.test.ts` (new `describe('KnowTheWay chat history')`)

**Interfaces:**
- Consumes: store functions (Task 1), `ResolveOptions.context` (Task 2), `runner.active` (`{ guideId, index } | null`), `inst.getPath()`.
- Produces on `WidgetHost`: `hasHistory(): boolean` and `clearHistory(): void`. With `history: false`, `hasHistory()` is always `false`.

Behavior in `createHost` (all store calls skipped when `config.history === false`):
- `search(query)`: build `context = { history: loadHistory(), path: inst.getPath(), activeGuide }` (`activeGuide` omitted when no guide runs; `{ id: guideId, step: index }` otherwise), resolve, then `appendTurn(query, shownIds)` where `shownIds` is `[]` for why, the result ids for `results`, the suggestion ids for `none`. Return the resolution.
- `choose(candidate)`: `markPicked(candidate.id)` before starting or navigating.
- `onRunnerEvent`: `done` → `markOutcome(guideId, 'finished')`; `exit` → `markOutcome(guideId, 'stopped')`.
- Stale-search guard: the host keeps its own counter, bumped at the start of each `search`. A search records its turn only if no newer search started before it resolved, matching the widget's `searchSeq` rule that drops stale results.

- [ ] **Step 1: Write the failing tests** (use the file's existing init helpers and fake highlighter; `beforeEach(() => sessionStorage.clear())`)

```ts
it('passes earlier questions, the path and the running guide to match', async () => {
  const match = vi.fn().mockResolvedValue(null);
  await init({ match });                       // file's helper with a content fixture holding guide 'g1'
  await host().search('first');
  host().choose(candidate('g1'));              // starts g1
  await host().search('and the next one?');
  const context = match.mock.calls.at(-1)![2];
  expect(context.history).toEqual([{ question: 'first', shown: expect.any(Array) }]);
  expect(context.activeGuide).toEqual({ id: 'g1', step: 0 });
  expect(context.path).toBe(location.pathname);
});
it('records the pick and a stopped outcome when the guide is exited', async () => { /* search, choose g1, host().exit(); expect loadHistory()[0] to include { picked: 'g1', outcome: 'stopped' } */ });
it('records a finished outcome for a guide resumed after reload', async () => { /* store a turn picking g1, saveRun g1 last step, init, resume, finish; expect outcome 'finished' */ });
it('marks the first guide stopped when a second one starts', async () => { /* two turns, choose g1 then g2; expect outcomes ['stopped', undefined] */ });
it('sends an empty history and stores nothing with history: false', async () => { /* init({ match, history: false }); two searches; expect second call's context.history toEqual([]) and sessionStorage.getItem('ktw:history') toBeNull(); host().hasHistory() false */ });
it('does not record a search that a newer one overtook', async () => { /* match: first call resolves after a deferred, second immediately; start both, resolve the first last; expect loadHistory().map(t => t.question) toEqual(['second']) */ });
it('clearHistory empties the history and keeps a paused run', async () => { /* saveRun(...), appendTurn, host().clearHistory(); loadHistory() empty, sessionStorage 'ktw:run' not null */ });
```

The commented tests carry their exact assertions; write them in the file's style.

- [ ] **Step 2: Run and see them fail**

Run: `cd packages/knowtheway && npx vitest run test/facade.test.ts`
Expected: new tests FAIL.

- [ ] **Step 3: Implement** the behavior above in `index.ts`; add the two methods to `WidgetHost`.

- [ ] **Step 4: Run all package tests**

Run: `cd packages/knowtheway && npm test && npm run typecheck`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/knowtheway/src/index.ts packages/knowtheway/src/widget/know-the-way-element.ts packages/knowtheway/test/facade.test.ts
git commit -m "Passed recent questions and the running guide to the match hook"
```

### Task 4: "Start over" in the panel

**Files:**
- Modify: `packages/knowtheway/src/widget/know-the-way-element.ts`, `packages/knowtheway/src/widget/strings.ts`, `packages/knowtheway/src/widget/styles.ts`
- Test: `packages/knowtheway/test/widget/widget.test.ts` (new `describe('start over')`), fake host in `test/widget/fixtures.ts` gains `hasHistory` / `clearHistory`

**Interfaces:**
- Consumes: `WidgetHost.hasHistory()`, `WidgetHost.clearHistory()` (Task 3).
- Produces: a `<button class="ktw-start-over">` in the panel, text from `ktw.history.clear` (`'Start over'`), `hidden` unless `host.hasHistory()`. Visibility refreshed after every search, on `sync()`, and on panel open.
- Click: `host.clearHistory()`, empty the input, clear results and message, hide the button, focus the input.

- [ ] **Step 1: Write the failing tests**

```ts
it('hides Start over when there is no history', () => { /* fake host hasHistory: () => false; open panel; expect button.hidden true */ });
it('shows Start over after a search that leaves history', async () => { /* hasHistory flips to true after search; expect hidden false and text 'Start over' */ });
it('clears history, input and results on Start over and keeps the guide controls', async () => { /* click; expect clearHistory called once, input.value '', no .ktw-results buttons, button hidden, exit() not called */ });
it('translates the Start over label', () => { /* t maps 'ktw.history.clear' to 'Neu beginnen'; expect text */ });
```

- [ ] **Step 2: Run and see them fail**

Run: `cd packages/knowtheway && npx vitest run test/widget/widget.test.ts`
Expected: new tests FAIL.

- [ ] **Step 3: Implement** the button, the string and a minimal style matching the existing text-style buttons (`.ktw-why` is the nearest example).

- [ ] **Step 4: Run all package tests**

Run: `cd packages/knowtheway && npm test && npm run typecheck`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/knowtheway/src/widget packages/knowtheway/test/widget
git commit -m "Added a Start over button that clears the chat history"
```

### Task 5: Example, end-to-end test, README and changeset

**Files:**
- Modify: `examples/angular/src/app/knowtheway.ts`, `examples/angular/e2e/widget.spec.ts`, `README.md`
- Create: `.changeset/chat-context.md`

**Interfaces:**
- Consumes: the public `match` signature and `MatchContext` type from `knowtheway`.

- [ ] **Step 1: Write the failing e2e test**

```ts
test('answers a follow-up from the previous question', async ({ page }) => {
  await openApp(page);
  await ask(page, 'supplier');
  await page.locator('.ktw-results button', { hasText: 'Add a vendor' }).click();
  await page.keyboard.press('Escape');                       // exits the guide
  await ask(page, 'show me that again');
  await expect(page.locator('.ktw-results button')).toHaveText(['Add a vendor']);
  await expect(page.locator('.ktw-start-over')).toBeVisible();
  await page.locator('.ktw-start-over').click();
  await expect(page.locator('.ktw-start-over')).toBeHidden();
});
```

- [ ] **Step 2: Run and see it fail**

Run: `cd examples/angular && npm run e2e -- e2e/widget.spec.ts -g "follow-up"`
Expected: FAIL (no result for "show me that again").

- [ ] **Step 3: Extend the example's stand-in hook**

`match` keeps the supplier rule and adds: `/\bthat again\b/i` returns `context.history.at(-1)?.picked ?? null`. Update its doc comment to say it stands in for an AI service that sees the conversation.

- [ ] **Step 4: README and changeset**

- Config table: change the `match` row's type to `(question, candidates, context) => Promise<string \| null>`; add row `history` | `boolean` | `true` | `Remembers recent questions in this tab and passes them to match.`
- `## AI matching`: document `context` (`history`, `path`, `activeGuide`) and that follow-ups ask `match` first. Add a "Chat history" subsection: what is stored, where (`sessionStorage`, this tab, 30 minutes, last 10), that it is sent with each question to the host's `match`, `history: false`, and the Start over button.
- A provider-neutral backend sketch as numbered plain steps, no SDK: put fixed instructions and the candidate list first so prompt caching can reuse them; turn `history` into alternating user and assistant messages (assistant = the picked title, or "no pick"); add the new question last; accept only an id from `candidates`, else return `null`.
- `.changeset/chat-context.md`: `'knowtheway': minor` with one line: `The match hook now receives recent questions, the current path and the running guide, so follow-up questions work. Add history: false to turn it off.`

- [ ] **Step 5: Run everything**

Run: `npm test && npm run typecheck && npm run build && (cd examples/angular && npm run e2e)`
Expected: all PASS, including the new e2e test.

- [ ] **Step 6: Check nothing app-specific slipped in, then commit**

Run a search for the names of any app this was tried in → no output.

```bash
git add examples/angular README.md .changeset/chat-context.md
git commit -m "Documented chat history and added a follow-up example"
```
