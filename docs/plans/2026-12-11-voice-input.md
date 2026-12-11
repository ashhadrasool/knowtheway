# Voice Input Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A mic button in the widget's search box that turns one spoken question into a search, using the browser's built-in speech recognition.

**Architecture:** A small `src/widget/voice.ts` wraps `SpeechRecognition`/`webkitSpeechRecognition`. `<know-the-way>` renders a mic button when the host allows voice and the browser supports it, fills the input from interim results and calls its existing `search()` on the final one. A `voice` flag flows from config through `WidgetHost`.

**Tech Stack:** TypeScript, Shadow DOM custom element, Vitest + jsdom, Playwright (examples/angular).

**Spec:** `docs/specs/2026-12-11-voice-input-design.md`

## Global Constraints

- `voice?: boolean` in `KnowTheWayConfig`, default `true`; `false` hides the button.
- The mic starts only on a tap; recognizer runs with `continuous = false`, `interimResults = true`.
- No throw and no button where neither `SpeechRecognition` nor `webkitSpeechRecognition` exists.
- Language: `document.documentElement.lang`, else `navigator.language`.
- Strings, English defaults exactly:
  - `ktw.voice.start`: `Speak your question`
  - `ktw.voice.stop`: `Stop listening`
  - `ktw.voice.denied`: `Microphone access is blocked.`
  - `ktw.voice.none`: `I didn't hear anything.`
  - `ktw.voice.error`: `Voice input isn't working right now.`
- Error mapping: `not-allowed` and `service-not-allowed` → denied; `no-speech` → none; `aborted` → nothing; anything else → error.
- IIFE stays under the 30720 B gzip size limit. No company names anywhere in the repo.
- Commit messages: one line, past tense, no prefixes, no attribution.

## Review Focus

- Unsupported browser (Firefox): no button, no error, typed search unchanged.
- Tap mic, then close the panel or call `KnowTheWay.destroy()` mid-listen: recognizer aborted, no late search fires.
- Tap mic twice quickly: second tap cancels; no search; button returns to idle.
- Final result with only whitespace: no search, mic idle.
- An `error` event followed by `end`: message stays, button idle, a new tap starts a fresh recognizer.

---

### Task 1: Voice module, config flag and mic button

**Files:**
- Create: `packages/knowtheway/src/widget/voice.ts`
- Modify: `packages/knowtheway/src/types.ts` (add `voice?: boolean`), `packages/knowtheway/src/index.ts` (`createHost` passes `voice: config.voice !== false`), `packages/knowtheway/src/widget/know-the-way-element.ts`, `packages/knowtheway/src/widget/strings.ts`, `packages/knowtheway/src/widget/styles.ts`
- Test: `packages/knowtheway/test/widget/speech-stub.ts` (new), `packages/knowtheway/test/widget/voice.test.ts` (new)

**Interfaces:**
- Produces: `speechRecognitionCtor(win?: Window): SpeechCtor | null`; `listen(opts: { lang: string; onText(text: string): void; onFinal(text: string): void; onError(code: string): void; onEnd(): void }): { abort(): void } | null`. `WidgetHost.voice?: boolean`.
- Test stub: `installSpeech()` puts a `FakeRecognition` class on `window.webkitSpeechRecognition` and returns `{ last(): FakeRecognition | undefined, uninstall() }`; `FakeRecognition` has `say(text, final)`, `fail(code)`, `end()`, and records `started`, `aborted`, `lang`, `continuous`, `interimResults`.

- [ ] **Step 1: Write failing tests in `voice.test.ts`** (use `init`/`openPanel`/`q`/`resultLabels`/`message` from `test/widget/fixtures`):
  - `shows the mic only when speech recognition exists` — without stub `q('.ktw-mic')` is null or hidden; with stub visible, `aria-label` `Speak your question`, `aria-pressed` `false`.
  - `hides the mic when voice is false` — `init({ voice: false })` with stub: no visible `.ktw-mic`.
  - `tapping the mic starts one recognizer in the page language` — `document.documentElement.lang = 'de'`; click; `last().started` true, `lang` `de`, `continuous` false, `interimResults` true, `aria-pressed` `true`, label `Stop listening`.
  - `fills the box while speaking and searches on the final result` — `say('export us', false)` → input value `export us`, no results; `say('export users', true)` → input value `export users`, `resultLabels()` equals the typed-search labels for `export users`, `aria-pressed` `false`.
  - `a spoken why question opens why mode` — final `why can't I click this` → `message()` is the why prompt.
  - `tapping again cancels without searching` — click, click; `last().aborted` true; a later `say(..., true)` yields no results.
  - `closing the panel and destroy cancel listening` — two cases, each asserts `aborted` and no results after a late `say`.
  - `maps errors to messages` — `not-allowed`, `service-not-allowed`, `no-speech`, `network`, `aborted` → the five constant strings / no message; button idle afterwards.
  - `ignores a blank final result` — `say('   ', true)`: no search, idle.
- [ ] **Step 2: Run `npm test -w knowtheway -- voice`.** Expected: FAIL (no `.ktw-mic`).
- [ ] **Step 3: Implement.** Wrap input and mic in a `.ktw-search` flex row; mic hidden via `hidden` when `!host?.voice || !speechRecognitionCtor()`; re-evaluate in `sync()`. Abort in `closePanel`, `disconnectedCallback`, and `sync()` when host is gone. Ignore callbacks from an aborted session (session token). Listening style uses `--_accent`.
- [ ] **Step 4: Run `npm test -w knowtheway` and `npm run typecheck`.** Expected: all pass, 253 existing plus the new tests.
- [ ] **Step 5: Commit** `Added a mic button that turns a spoken question into a search`.

### Task 2: End-to-end test, docs and changeset

**Files:**
- Modify: `examples/angular/e2e/widget.spec.ts`, `README.md`
- Create: `.changeset/voice-input.md` (minor for `knowtheway`)

- [ ] **Step 1: Add e2e test** `speaks a question into the search box`: `page.addInitScript` installs a fake `webkitSpeechRecognition` that, on `start()`, emits a final result `export users` and `end`; open the widget, click `.ktw-mic` (shadow-piercing locator), expect the export-users guide result to show.
- [ ] **Step 2: README.** Config table row for `voice`; new `## Voice input` section after AI matching: tap to listen once, Chrome/Edge send audio to Google and Safari to Apple, Firefox hides the button, `voice: false` to hide it, the `ktw.voice.*` keys, no AI cost of its own.
- [ ] **Step 3: Verify** `npm run build`, size check, check-dist, `npx playwright test` in `examples/angular`, company-name grep 0.
- [ ] **Step 4: Commit** `Documented voice input and added its end-to-end test`.
