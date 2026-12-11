# Voice input: design

Status: approved 2026-12-11. Small change.

## Intent

Let a user speak a question into the widget's search box instead of typing it. Nobody asked for it; it is a low-cost convenience, so it must stay small and cost the host app nothing.

## Goals

- A mic button inside the search box. Tapping it listens once; the spoken words fill the box and run the same search as typed text.
- Shown by default wherever the browser supports speech recognition. The mic only listens after a tap; it never starts on its own.
- A host can hide the button with `voice: false`.
- No new cost: speech-to-text uses the browser's built-in Web Speech API. No API key, no backend, no AI call of its own. A spoken question reaches the AI `match` hook only in the same cases a typed one does.

## Non-goals

- Cloud or on-device speech models, wake words, continuous listening, voice output.
- Voice commands that act on the page.

## Anti-goals

- Listening without a tap, or keeping the mic open after the question ends.
- A visible button that does nothing (unsupported browser) or a library that throws where speech recognition is missing.

## Approaches

1. **Browser Web Speech API (picked by the user).** Free, tiny, built in. Chrome sends audio to Google and Safari to Apple; Firefox has no support, so the button hides there.
2. Cloud speech service (Whisper API, Deepgram). Paid per minute and needs a key, so a backend. Rejected: the widget has no backend.
3. Whisper in the browser. Free but a 40 to 150 MB model download. Rejected: the widget is under 30 KB.

## Design

- **Config:** `voice?: boolean`, default `true`. `false` hides the mic button.
- **Button:** `.ktw-mic` sits at the end of the search box. Rendered only when `voice` is not `false` and `SpeechRecognition` or `webkitSpeechRecognition` exists. `aria-pressed` shows listening; its label switches between "Speak your question" and "Stop listening".
- **Flow:** tap the mic, the recognizer starts once (not continuous) with interim results. Interim text fills the box as the user speaks. On the final result the mic stops and the widget searches the text, exactly as Enter does. The text stays in the box for the user to edit and search again.
- **Stop:** tapping the mic again cancels without searching. Closing the panel, the instance being destroyed and the element leaving the page also cancel.
- **Language:** `<html lang>`, else `navigator.language`.
- **Errors:** blocked mic shows "Microphone access is blocked."; no speech shows "I didn't hear anything."; any other error shows "Voice input isn't working right now." A cancel shows nothing. All are `ktw.voice.*` keys, translatable like the rest.
- **Why mode:** unchanged. A spoken "why can't I…" resolves to why mode through the same search.
- **README:** a Voice input section that says where the audio goes, and a Config row.
- **Release:** minor changeset (0.3.0).

## Left to the builder

Exact CSS for the button and its listening state, internal module shape, test fixture details.
