/** The part of the browser's SpeechRecognition the widget uses. */
interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

export type SpeechCtor = new () => Recognizer;

/** The browser's speech recognition constructor (prefixed in Chrome and Safari), or null where there is none. */
export function speechRecognitionCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface ListenOptions {
  lang: string;
  /** Words heard so far, while the user is still speaking. */
  onText(text: string): void;
  /** The finished question. */
  onFinal(text: string): void;
  /** A SpeechRecognition error code such as "not-allowed" or "no-speech". */
  onError(code: string): void;
  /** Listening stopped without a result or an error. */
  onEnd(): void;
}

/**
 * Listens for one question. Exactly one of onFinal, onError or onEnd runs, once;
 * after abort() none does. Returns null when recognition is missing or will not start.
 */
export function listen(opts: ListenOptions): { abort(): void } | null {
  const Ctor = speechRecognitionCtor();
  if (!Ctor) return null;
  let live = true;
  const done = (): boolean => {
    if (!live) return false;
    live = false;
    return true;
  };
  let rec: Recognizer;
  try {
    rec = new Ctor();
    rec.lang = opts.lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.onresult = (e) => {
      if (!live) return;
      let text = '';
      let final = false;
      for (let i = 0; i < e.results.length; i++) {
        const result = e.results[i];
        if (!result) continue;
        text += result[0]?.transcript ?? '';
        if (result.isFinal) final = true;
      }
      if (!final) opts.onText(text);
      else if (done()) opts.onFinal(text);
    };
    rec.onerror = (e) => {
      if (done()) opts.onError(e.error);
    };
    rec.onend = () => {
      if (done()) opts.onEnd();
    };
    rec.start();
  } catch {
    return null;
  }
  return {
    abort: () => {
      if (!done()) return;
      try {
        rec.abort();
      } catch {
        // already stopped
      }
    },
  };
}
