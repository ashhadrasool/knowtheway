# Dismiss Blockers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Steps only target controls the user can reach; a blocked step guides the user to close the overlay on top; `match` learns what is reachable.

**Architecture:** Reachability lives in `engine/wait-for.ts`. The runner gains a blocked state that highlights a `[data-guide-dismiss]` control or reports `blocked`, then resumes the step when the target becomes reachable. The facade maps the new runner event to the widget and adds `visible` to `MatchContext`.

**Tech Stack:** TypeScript, vitest + jsdom, Playwright (Angular example), changesets.

**Spec:** `docs/specs/2026-12-14-dismiss-blockers-design.md`

## Global Constraints

- Reachable = visible and not in `[inert]`, not in a `<body>` child with `aria-hidden="true"`, not outside the topmost open modal `<dialog>`. The element's own `aria-hidden` is ignored.
- Dismiss attribute: `data-guide-dismiss`. Pick the last reachable one in document order.
- Strings: `ktw.step.dismiss` = `Close this first`; `ktw.step.blocked` = `Close what's open on top first`.
- Blocked state has no timeout; Escape does not exit the guide while blocked; Next hidden on the dismiss popover.
- `MatchContext.visible: string[]`, unique ids, document order, at most 50.
- Never click, focus-trap or press keys on the user's behalf.
- Repo rules: one-line past-tense commits, no prefixes, no attribution, no app-specific names. ES2020 lib (no `findLast`, `.at`).
- Release: minor changeset (0.5.0).

## Review Focus

1. A confirmation dialog opens over the drawer after clicking its close control: the highlight must move to a reachable dismiss control, or fall back to the blocked message, never stay on a covered one. Pinned in Task 2.
2. The user exits the guide while blocked: observers stop, nothing re-highlights later. Pinned in Task 2.
3. An icon target that carries its own `aria-hidden="true"` stays reachable. Pinned in Task 1.
4. The target disappears entirely while blocked (overlay closed by navigating away): the step must not hang silently; route change handling still pauses as today. Pinned in Task 2.
5. Back from a step inside a dialog to a step behind it: goes through the blocked flow. Pinned in Task 4 (e2e).

---

### Task 1: Reachability

**Files:** Modify `packages/knowtheway/src/engine/wait-for.ts`; Test `packages/knowtheway/test/engine/wait-for.test.ts`

**Interfaces — Produces:**
- `isReachable(el: HTMLElement): boolean`
- `findVisibleTarget(id, root?)` now returns the first **reachable** match (name kept; all callers want reachability).
- `findBlockedTarget(id: string, root?: ParentNode): HTMLElement | null` — first visible but unreachable match.
- `waitForTarget(id, timeoutMs, root?)` resolves with a reachable match, else a blocked one, as soon as either exists; null after the timeout.
- `waitForReachable(id: string): { promise: Promise<HTMLElement>; cancel(): void }` — no timeout.
- `findDismiss(): HTMLElement | null` — last reachable `[data-guide-dismiss]`.
- `reachableGuideIds(limit: number): string[]`

- [ ] Tests first: inert ancestor → not reachable, blocked found; body child `aria-hidden="true"` → not reachable; own `aria-hidden` on target → reachable; open modal dialog (stub `matches(':modal')`) → outside not reachable, inside reachable; `waitForTarget` resolves a blocked match without waiting for the timeout; `waitForReachable` resolves when `inert` is removed and never after `cancel()`; `findDismiss` picks the last reachable; `reachableGuideIds` dedupes, keeps order, caps.
- [ ] Run `cd packages/knowtheway && npx vitest run test/engine/wait-for.test.ts` → new tests FAIL.
- [ ] Implement. Run the file → PASS; `npm test && npx tsc --noEmit` → PASS.
- [ ] Commit `Made guide targets require the user to be able to reach them`.

### Task 2: Blocked state in the runner

**Files:** Modify `src/engine/runner.ts`, `src/widget/strings.ts`; Test `test/engine/runner.test.ts`

**Interfaces — Consumes:** Task 1. **Produces:** `RunnerEvent` member `{ type: 'blocked'; guideId: string; index: number; dismiss: boolean }`.

- [ ] Tests first: target behind `[inert]` with a reachable `[data-guide-dismiss]` → highlighter shows the dismiss element with text `Close this first`, `showNext: false`, event `blocked` with `dismiss: true`; removing `inert` → highlighter shows the target and event `step`; without a dismiss control → highlighter hidden, event `blocked` with `dismiss: false`; a newer reachable dismiss (confirm dialog) replaces the highlight; a dismiss that becomes covered with no other → hide + `blocked` `dismiss: false`; Escape while blocked does not exit, Escape after the step shows does; `exit()` while blocked stops observers (later un-inert shows nothing); a fully missing target still times out to `missing`.
- [ ] Run `npx vitest run test/engine/runner.test.ts` → FAIL.
- [ ] Implement in `go()` after `waitForTarget`: reachable → as today; blocked → enter blocked state using `waitForReachable` plus a `MutationObserver` that re-picks the dismiss control; cleanups via `this.cleanups`. Add the two strings.
- [ ] Run tests → PASS; full suite + typecheck → PASS.
- [ ] Commit `Guided the user to close an overlay that covers a step`.

### Task 3: Facade, widget and context.visible

**Files:** Modify `src/index.ts`, `src/types.ts`, `src/widget/know-the-way-element.ts`; Test `test/facade.test.ts`, `test/widget/widget.test.ts`

**Interfaces — Produces:** `MatchContext.visible: string[]`; `WidgetEvent` member `{ type: 'blocked'; dismiss: boolean }`.

- [ ] Tests first: `match` context has `visible` listing reachable ids only (an inert one excluded); widget on `blocked` with `dismiss: false` opens the panel with `Close what's open on top first` and an Exit button; with `dismiss: true` only announces `Close this first`; the next `step` clears the message.
- [ ] Run → FAIL. Implement: `onRunnerEvent` maps `blocked`; search context adds `visible: reachableGuideIds(50)`; widget handles the event.
- [ ] Run tests, full suite, typecheck → PASS.
- [ ] Commit `Told the widget and the match hook about blocked steps and reachable controls`.

### Task 4: Example, e2e, README, changeset

**Files:** `examples/angular/src/app/pages/vendor-detail.ts`, `examples/angular/e2e/widget.spec.ts`, `README.md`, `.changeset/dismiss-blockers.md`

- [ ] e2e first: `going back to a step behind the dialog guides the user to close it`: run add-contact to its dialog step, click Back, expect the Cancel button highlighted with `Close this first`, click Cancel, expect `vendor-contact-btn` highlighted.
- [ ] Run `cd examples/angular && npm run e2e -- -g "behind the dialog"` → FAIL.
- [ ] Example: page content outside the dialog gets `[attr.inert]="dialogOpen() ? '' : null"`; Cancel gets `data-guide-dismiss`.
- [ ] README: "Overlays" section (reachability rules, `data-guide-dismiss`, never closes for the user, Escape while blocked); `visible` in AI matching. Changeset minor: `Steps now skip controls covered by an open overlay and guide the user to close it first (mark close buttons with data-guide-dismiss). match also receives the controls the user can reach.`
- [ ] Run `npm test && npm run typecheck && npm run build && (cd examples/angular && npm run e2e)` → all PASS. Scan for app names → none.
- [ ] Commit `Documented overlays and added the dismiss example`.
