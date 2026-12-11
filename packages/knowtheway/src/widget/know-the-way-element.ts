import { NO_REASON_TEXT } from '../disabled/reasons';
import type { Resolution } from '../search/resolve';
import type { Candidate, Reason } from '../types';
import { PANEL_CSS } from './styles';

/** What the element needs from an initialized KnowTheWay instance. */
export interface WidgetHost {
  t?: (key: string) => string;
  search(query: string): Promise<Resolution>;
  /** The same candidates as currently visible and translated; hidden ones are dropped. */
  current(list: Candidate[]): Candidate[];
  choose(candidate: Candidate): void;
  reasonAt(el: Element): Reason | null;
  canStart(guideId: string): boolean;
  start(guideId: string): void;
  retry(): void;
  resume(): void;
  exit(): void;
}

/** What the recorder panel needs: the current JSON, whether recording is on, and a way to stop. */
export interface RecorderView {
  json(): string;
  active(): boolean;
  stop(): void;
  filename: string;
}

export type WidgetEvent =
  | { type: 'step'; index: number; total: number; text: string }
  | { type: 'missing' }
  | { type: 'paused' }
  | { type: 'ended' }
  | { type: 'refresh' };

const STRINGS: Record<string, string> = {
  'ktw.button.label': 'Help',
  'ktw.panel.label': 'Help',
  'ktw.search.label': 'Search help',
  'ktw.search.placeholder': 'Ask how to do something',
  'ktw.search.none': "I couldn't find that.",
  'ktw.result.page': 'Go to {title}',
  'ktw.why.button': "Why can't I click this?",
  'ktw.why.prompt': 'Click the control you want to know about. Press Esc to cancel.',
  'ktw.why.none': NO_REASON_TEXT,
  'ktw.why.showMe': 'Show me',
  'ktw.step.announce': 'Step {n} of {total}: {text}',
  'ktw.step.missing': "This step isn't available right now",
  'ktw.step.paused': 'The guide is paused.',
  'ktw.step.retry': 'Retry',
  'ktw.step.resume': 'Resume',
  'ktw.step.exit': 'Exit',
  'ktw.recorder.title': 'Recording guide',
  'ktw.recorder.stop': 'Stop',
  'ktw.recorder.copy': 'Copy',
  'ktw.recorder.download': 'Download',
};

let host: WidgetHost | null = null;
let recorderView: RecorderView | null = null;
const mounted = new Set<KnowTheWayElement>();

/** Connects every `<know-the-way>` to an instance, or disables them all when `next` is null. */
export function setWidgetHost(next: WidgetHost | null): void {
  host = next;
  for (const el of mounted) el.sync();
}

/** Shows the recorder panel in every `<know-the-way>`, or removes it when `next` is null. */
export function setRecorderView(next: RecorderView | null): void {
  recorderView = next;
  for (const el of mounted) el.syncRecorder();
}

/** Re-renders the recorder panel after its data changed. */
export function refreshRecorderView(): void {
  for (const el of mounted) el.syncRecorder();
}

export function emitWidgetEvent(event: WidgetEvent): void {
  for (const el of mounted) el.handle(event);
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  // plain text only: titles and reasons come from host content
  if (text !== undefined) el.textContent = text;
  if (el instanceof HTMLButtonElement) el.type = 'button';
  return el;
}

/** The link lives in the widget's shadow root so its click is never seen as a host-page click. */
function downloadJson(root: ShadowRoot, filename: string, json: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  root.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
}

type Action = [label: string, run: () => void];

// Lets the module load where HTMLElement does not exist (server rendering); the element is only defined in a browser.
const Base = (typeof HTMLElement === 'undefined' ? class {} : HTMLElement) as typeof HTMLElement;

class KnowTheWayElement extends Base {
  private readonly root = this.attachShadow({ mode: 'open' });
  private readonly launcher = make('button', 'ktw-launcher', '?');
  private readonly panel = make('div', 'ktw-panel');
  private readonly input = make('input', 'ktw-input');
  private readonly whyButton = make('button', 'ktw-why');
  private readonly message = make('div', 'ktw-message');
  private readonly results = make('ul', 'ktw-results');
  private readonly live = make('div', 'ktw-live');
  private recorderPanel: HTMLElement | null = null;
  private shown: Candidate[] = [];
  private searchSeq = 0;
  private why = false;
  private runnerMessage = false;

  constructor() {
    super();
    const style = make('style', '', PANEL_CSS);
    this.panel.id = 'ktw-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.hidden = true;
    this.launcher.setAttribute('aria-controls', 'ktw-panel');
    this.launcher.setAttribute('aria-expanded', 'false');
    this.input.type = 'search';
    this.live.setAttribute('aria-live', 'polite');
    this.panel.append(this.input, this.whyButton, this.message, this.results);
    this.root.append(style, this.launcher, this.panel, this.live);

    this.launcher.addEventListener('click', () => (this.panel.hidden ? this.openPanel() : this.closePanel(true)));
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') void this.search(this.input.value);
    });
    this.panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      // handled here: a running guide's own Escape listener must not also exit it
      e.stopPropagation();
      this.closePanel(true);
    });
    this.whyButton.addEventListener('click', () => this.startWhy());
    this.sync();
  }

  connectedCallback(): void {
    mounted.add(this);
    this.sync();
    this.syncRecorder();
  }

  disconnectedCallback(): void {
    mounted.delete(this);
    this.stopWhy();
    this.syncRecorder(true);
  }

  /** Renders or removes the recorder panel to match the current recorder view. */
  syncRecorder(detached = false): void {
    const view = detached ? null : recorderView;
    if (!view) {
      this.recorderPanel?.remove();
      this.recorderPanel = null;
      return;
    }
    const json = view.json();
    const panel = this.recorderPanel ?? this.buildRecorderPanel();
    const pre = panel.querySelector('.ktw-recorder-json');
    if (pre) pre.textContent = json;
    const stop = panel.querySelector<HTMLButtonElement>('.ktw-recorder-stop');
    if (stop) stop.disabled = !view.active();
  }

  private buildRecorderPanel(): HTMLElement {
    const panel = make('div', 'ktw-recorder');
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', this.s('ktw.recorder.title'));
    const json = make('pre', 'ktw-recorder-json');
    const row = make('div', 'ktw-actions');
    const action = (cls: string, key: string, run: (view: RecorderView) => void) => {
      const button = make('button', cls, this.s(key));
      button.addEventListener('click', () => {
        if (recorderView) run(recorderView);
      });
      return button;
    };
    row.append(
      action('ktw-recorder-stop', 'ktw.recorder.stop', (view) => {
        view.stop();
        this.syncRecorder();
      }),
      action('ktw-recorder-copy', 'ktw.recorder.copy', (view) => {
        void navigator.clipboard?.writeText?.(view.json())?.catch(() => undefined);
      }),
      action('ktw-recorder-download', 'ktw.recorder.download', (view) => downloadJson(this.root, view.filename, view.json())),
    );
    panel.append(make('p', 'ktw-recorder-title', this.s('ktw.recorder.title')), json, row);
    this.root.append(panel);
    this.recorderPanel = panel;
    return panel;
  }

  /** Re-reads the host: enables or disables the button and refreshes UI strings. */
  sync(): void {
    const ready = host !== null;
    this.launcher.disabled = !ready;
    this.launcher.setAttribute('aria-disabled', String(!ready));
    this.launcher.setAttribute('aria-label', this.s('ktw.button.label'));
    this.panel.setAttribute('aria-label', this.s('ktw.panel.label'));
    this.input.placeholder = this.s('ktw.search.placeholder');
    this.input.setAttribute('aria-label', this.s('ktw.search.label'));
    this.whyButton.textContent = this.s('ktw.why.button');
    if (!ready) {
      this.stopWhy();
      this.closePanel(false);
      this.setMessage(null);
      this.renderResults([]);
      this.runnerMessage = false;
    }
  }

  handle(event: WidgetEvent): void {
    if (event.type === 'step') {
      this.announce(this.format('ktw.step.announce', { n: event.index + 1, total: event.total, text: event.text }));
      if (this.runnerMessage) this.closePanel(false);
      this.clearRunnerMessage();
    } else if (event.type === 'missing' || event.type === 'paused') {
      const missing = event.type === 'missing';
      const text = this.s(missing ? 'ktw.step.missing' : 'ktw.step.paused');
      const proceed: Action = missing
        ? [this.s('ktw.step.retry'), () => host?.retry()]
        : [this.s('ktw.step.resume'), () => host?.resume()];
      this.stopWhy();
      this.renderResults([]);
      this.setMessage(text, [proceed, [this.s('ktw.step.exit'), () => host?.exit()]]);
      this.runnerMessage = true;
      this.announce(text);
      this.openPanel(false);
      this.message.querySelector('button')?.focus();
    } else if (event.type === 'ended') {
      this.clearRunnerMessage();
    } else if (host) {
      this.sync();
      this.renderResults(host.current(this.shown));
    }
  }

  private s(key: string): string {
    const translated = host?.t?.(key);
    // hosts' translators often echo unknown keys; fall back to English then
    return translated && translated !== key ? translated : (STRINGS[key] ?? key);
  }

  private format(key: string, vars: Record<string, string | number>): string {
    return this.s(key).replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
  }

  private openPanel(focusInput = true): void {
    if (!host) return;
    this.panel.hidden = false;
    this.launcher.setAttribute('aria-expanded', 'true');
    if (focusInput) this.input.focus();
  }

  private closePanel(returnFocus: boolean): void {
    this.stopWhy();
    this.panel.hidden = true;
    this.launcher.setAttribute('aria-expanded', 'false');
    if (returnFocus) this.launcher.focus();
  }

  private announce(text: string): void {
    this.live.textContent = text;
  }

  private setMessage(text: string | null, actions: Action[] = []): void {
    if (text === null) {
      this.message.replaceChildren();
      return;
    }
    const nodes: HTMLElement[] = [make('p', 'ktw-message-text', text)];
    if (actions.length > 0) {
      const row = make('div', 'ktw-actions');
      for (const [label, run] of actions) {
        const button = make('button', '', label);
        button.addEventListener('click', run);
        row.append(button);
      }
      nodes.push(row);
    }
    this.message.replaceChildren(...nodes);
  }

  private clearRunnerMessage(): void {
    if (!this.runnerMessage) return;
    this.runnerMessage = false;
    this.setMessage(null);
  }

  private async search(query: string): Promise<void> {
    if (!host || query.trim() === '') return;
    const seq = ++this.searchSeq;
    const resolution = await host.search(query);
    if (seq !== this.searchSeq || !host) return;
    this.runnerMessage = false;
    this.setMessage(null);
    if (resolution.kind === 'why') {
      this.renderResults([]);
      this.startWhy();
    } else if (resolution.kind === 'results') {
      this.renderResults(resolution.results);
    } else {
      this.setMessage(this.s('ktw.search.none'));
      this.renderResults(resolution.suggestions);
    }
  }

  private renderResults(list: Candidate[]): void {
    this.shown = list;
    this.results.replaceChildren(
      ...list.map((candidate) => {
        const label = candidate.kind === 'page' ? this.format('ktw.result.page', { title: candidate.title }) : candidate.title;
        const button = make('button', '', label);
        button.addEventListener('click', () => {
          this.closePanel(false);
          host?.choose(candidate);
        });
        const item = make('li', '');
        item.append(button);
        return item;
      }),
    );
  }

  private startWhy(): void {
    if (!host) return;
    this.renderResults([]);
    this.setMessage(this.s('ktw.why.prompt'));
    if (this.why) return;
    this.why = true;
    document.documentElement.classList.add('ktw-why-mode');
    window.addEventListener('pointerdown', this.onWhyPointer, true);
    window.addEventListener('click', this.onWhyClick, true);
    window.addEventListener('keydown', this.onWhyKey, true);
  }

  private stopWhy(): void {
    if (!this.why) return;
    this.why = false;
    document.documentElement.classList.remove('ktw-why-mode');
    window.removeEventListener('pointerdown', this.onWhyPointer, true);
    window.removeEventListener('click', this.onWhyClick, true);
    window.removeEventListener('keydown', this.onWhyKey, true);
  }

  /** Swallows a page event in why mode; events inside the widget pass through. */
  private intercept(e: Event): Element | null {
    if (e.composedPath().includes(this)) return null;
    e.preventDefault();
    e.stopImmediatePropagation();
    return e.target instanceof Element ? e.target : null;
  }

  // Browsers dispatch no click on a disabled control, so those are explained on pointerdown.
  private readonly onWhyPointer = (e: Event): void => {
    const target = this.intercept(e);
    if (target?.matches(':disabled')) this.explain(target);
  };

  private readonly onWhyClick = (e: Event): void => {
    const target = this.intercept(e);
    if (target) this.explain(target);
  };

  private readonly onWhyKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    this.stopWhy();
    this.setMessage(null);
  };

  private explain(target: Element): void {
    this.stopWhy();
    if (!host) return;
    const reason = host.reasonAt(target);
    const guide = reason?.guide;
    const actions: Action[] = [];
    if (guide !== undefined && host.canStart(guide)) {
      actions.push([
        this.s('ktw.why.showMe'),
        () => {
          this.closePanel(false);
          host?.start(guide);
        },
      ]);
    }
    this.setMessage(reason?.text ?? this.s('ktw.why.none'), actions);
    this.openPanel(false);
  }
}

export const ELEMENT_NAME = 'know-the-way';

/** Registers `<know-the-way>` once; a no-op outside the browser or when already defined. */
export function defineWidgetElement(): void {
  if (typeof customElements === 'undefined' || customElements.get(ELEMENT_NAME)) return;
  customElements.define(ELEMENT_NAME, KnowTheWayElement);
}
