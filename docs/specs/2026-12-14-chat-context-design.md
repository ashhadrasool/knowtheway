# Chat context: design

Status: draft 2026-12-14. Small change.

## Intent

Today every question reaches the `match` hook on its own. A follow-up such as "and how do I delete it?" fails, because the AI never sees what "it" was. Give the hook the conversation so far, so follow-ups land on the right guide, without adding a backend to the widget or changing what the AI is allowed to answer.

## Goals

- The widget remembers the recent conversation in the current tab: each question, what it showed, what the user picked, and how far a picked guide got.
- The `match` hook receives that history, the current page and the guide in progress, as a third argument.
- Follow-ups reach the hook even when keyword search alone would have been confident.
- Existing hooks keep working unchanged: the third argument is optional to read.
- A host can turn the memory off with `history: false`.
- A user can clear the conversation from the panel.
- Stays generic: no app, AI provider, model, endpoint or prompt is built in. The widget only hands the history to the host's `match` hook; which AI answers it, and how, is the host's choice. With no hook, nothing new is sent anywhere and search works as today.

## Non-goals

- Free-text answers. The hook still returns a guide or page id, or null. A chat that answers in words is a separate, later change.
- Memory across tabs, devices or sign-ins.
- Storing anything on a server. The widget has no backend; what the host's endpoint does with the history is the host's business.

## Anti-goals

- Questions left behind on a shared computer after the tab is closed.
- An old conversation steering a new, unrelated question with no way for the user to reset it.
- A broken or slow hook breaking search. The current fallback rules (timeout, rejection, unknown id → keyword results) stay as they are.

## Approaches

1. **The widget keeps the history in `sessionStorage` and sends it with each question; the host endpoint stays stateless (picked by the user).** No new infrastructure, works with any AI provider, and the history is gone when the tab closes. Cost: the request grows with the history, so it is capped.
2. **The host stores the conversation on its server under an id the widget sends.** Survives reloads on other devices, but every host must build storage and a retention policy. Rejected: too much to ask of a drop-in widget.
3. **A provider feature that keeps the conversation server side (for example a model API's thread feature).** Ties the widget's design to one provider and is best effort, so the client still needs its own copy. Rejected: the widget is provider neutral.

## Design

- **Config:** `history?: boolean`, default `true`. `false` means nothing is stored and the hook gets an empty history.
- **Hook signature:**
  ```ts
  match?: (question: string, candidates: Candidate[], context: MatchContext) => Promise<string | null>;

  interface MatchContext {
    history: Turn[];          // oldest first, at most 10
    path: string;             // current app path, base path removed
    activeGuide?: { id: string; step: number };  // step is 0-based
  }

  interface Turn {
    question: string;         // as asked, trimmed, at most 500 characters
    shown: string[];          // candidate ids the widget showed for it, in order
    picked?: string;          // the id the user opened, if any
    outcome?: 'finished' | 'stopped';  // for a picked guide: ran to the end, or was closed early
  }
  ```
  `Turn` carries no timestamps or user data beyond the question text.
- **What is recorded:** every question that reaches search, typed or spoken, including why-mode questions (`shown` is empty for those). A pick and a guide's outcome update the latest turn they belong to.
- **Storage:** one `sessionStorage` key, `ktw:history`, next to the existing `ktw:run`. Last 10 turns kept. The whole history expires 30 minutes after its last change, the same window as a paused guide. Unreadable or malformed data is dropped silently, like `ktw:run`. Storage errors (private mode, quota) make the memory best effort: search still works.
- **Search order:** unchanged for the first question. When the history has at least one turn and a `match` hook exists, the widget asks the hook first, before the keyword shortcut. If the hook returns null, times out or returns an unknown id, the widget shows the keyword results exactly as today. Why-mode questions still skip the hook.
- **Clearing:** a "Start over" link appears in the panel while the history is not empty. It clears `ktw:history` (not a paused guide's `ktw:run`) and empties the search box. Translatable as `ktw.history.clear`.
- **Privacy note in README:** the history holds the user's own questions, lives only in the tab's `sessionStorage`, and is sent to the host's `match` endpoint with each question.
- **README:** document `MatchContext`, `history: false`, and a provider-neutral backend sketch (plain pseudo-steps, no SDK) that turns the history into alternating user/assistant messages, puts the fixed instructions and the candidate list first so prompt caching can reuse them, and accepts only an id from the candidates.
- **Release:** minor changeset (0.4.0).

## Tests that pin it

- History store: keeps the last 10, trims long questions, expires after 30 minutes, drops malformed data, survives storage errors.
- Resolve: with history and a hook, the hook is asked even when keyword search is confident; on null, timeout or an unknown id the keyword results come back; why-mode skips the hook.
- Hook context: receives history, path and the active guide; receives an empty history with `history: false`.
- Widget: "Start over" shows only with history, and clears history without touching a paused guide.
- End to end: a stubbed hook that resolves "and how do I delete it?" from the previous turn opens the right guide.

## Left to the builder

Module layout, exact placement and styling of "Start over", and how pick and outcome events are wired from the runner into the store.
