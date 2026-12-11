/** A scripted stand-in for the browser's SpeechRecognition, which jsdom does not have. */
export class FakeRecognition {
  lang = '';
  continuous = true;
  interimResults = false;
  started = false;
  aborted = false;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onend: (() => void) | null = null;

  start(): void {
    this.started = true;
  }

  /** Like a browser: aborting reports an "aborted" error, then ends. */
  abort(): void {
    this.aborted = true;
    this.fail('aborted');
    this.end();
  }

  say(text: string, final: boolean): void {
    const result = Object.assign([{ transcript: text }], { isFinal: final });
    this.onresult?.({ resultIndex: 0, results: [result] });
  }

  fail(error: string): void {
    this.onerror?.({ error });
  }

  end(): void {
    this.onend?.();
  }
}

type SpeechWindow = { webkitSpeechRecognition?: unknown; SpeechRecognition?: unknown };

/** Installs the fake as `webkitSpeechRecognition` and tracks each instance the widget creates. */
export function installSpeech(): { last(): FakeRecognition | undefined; all: FakeRecognition[]; uninstall(): void } {
  const all: FakeRecognition[] = [];
  const w = window as unknown as SpeechWindow;
  w.webkitSpeechRecognition = class extends FakeRecognition {
    constructor() {
      super();
      all.push(this);
    }
  };
  return {
    all,
    last: () => all[all.length - 1],
    uninstall: () => {
      delete w.webkitSpeechRecognition;
      delete w.SpeechRecognition;
    },
  };
}
