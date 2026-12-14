import type { Resolution } from '../search/resolve';
import { HISTORY_KEY } from '../search/history-store';
import type { Candidate, Reason } from '../types';
import { uiText } from './strings';
import { raiseToTopLayer } from '../dom/top-layer';
import { PANEL_CSS } from './styles';
import { listen, speechRecognitionCtor } from './voice';
import { POSITION_KEY, type Point, clampToViewport, loadPosition, savePosition } from './position';

/** What the element needs from an initialized KnowTheWay instance. */
export interface WidgetHost {
  t?: (key: string) => string;
  /** Whether the mic button may show (it also needs browser support). */
  voice?: boolean;
  /** Whether the user may drag the button to another place. */
  movable?: boolean;
  search(query: string): Promise<Resolution>;
  /** Whether there are earlier questions to start over from. */
  hasHistory(): boolean;
  /** Forgets earlier questions; a paused guide is kept. */
  clearHistory(): void;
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
  | { type: 'blocked'; dismiss: boolean }
  | { type: 'ended' }
  | { type: 'refresh' }
  | { type: 'history' };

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

const MIC_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
  '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';

/** How far the pointer must travel before a press on the button becomes a drag. */
const DRAG_THRESHOLD = 4;
/** How far one Alt+arrow key press moves the widget. */
const KEY_STEP = 16;
/** Gap between the panel and the window edge. */
const PANEL_MARGIN = 8;
/** The panel's distance from the widget's near edge, as set in the styles. */
const PANEL_OFFSET = 60;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const VOICE_ERRORS: Record<string, string> = {
  'not-allowed': 'ktw.voice.denied',
  'service-not-allowed': 'ktw.voice.denied',
  'no-speech': 'ktw.voice.none',
};

// Lets the module load where HTMLElement does not exist (server rendering); the element is only defined in a browser.
const Base = (typeof HTMLElement === 'undefined' ? class {} : HTMLElement) as typeof HTMLElement;

class KnowTheWayElement extends Base {
  private readonly root = this.attachShadow({ mode: 'open' });
  private readonly launcher = make('button', 'ktw-launcher', '?');
  private readonly panel = make('div', 'ktw-panel');
  private readonly input = make('input', 'ktw-input');
  private readonly mic = make('button', 'ktw-mic');
  private voiceSession: { abort(): void } | null = null;
  private readonly whyButton = make('button', 'ktw-why');
  private readonly startOverButton = make('button', 'ktw-start-over');
  private readonly message = make('div', 'ktw-message');
  private readonly results = make('ul', 'ktw-results');
  private readonly live = make('div', 'ktw-live');
  private recorderPanel: HTMLElement | null = null;
  private shown: Candidate[] = [];
  private searchSeq = 0;
  private searching = false;
  private syncedHost: WidgetHost | null = null;
  private why = false;
  /** Another popover opened (toggle events do not bubble, so this listens in the capture phase): move back on top. */
  private readonly onPageToggle = (e: Event): void => {
    if (e.target !== this && (e as ToggleEvent).newState === 'open') raiseToTopLayer(this);
  };
  private runnerMessage = false;
  /** Where the user put the widget, before it is kept inside the window; null when it sits where the page put it. */
  private placed: Point | null = null;
  private drag: { id: number; x: number; y: number; from: Point; moved: boolean } | null = null;
  /** A drag just ended on the button: the click the browser sends after it must not open the panel. */
  private dragEnded = false;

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
    // static markup, no host content
    this.mic.innerHTML = MIC_ICON;
    const searchRow = make('div', 'ktw-search');
    searchRow.append(this.input, this.mic);
    this.panel.append(searchRow, this.whyButton, this.startOverButton, this.message, this.results);
    this.root.append(style, this.launcher, this.panel, this.live);

    this.launcher.addEventListener('click', () => {
      if (this.dragEnded) {
        this.dragEnded = false;
        return;
      }
      if (this.panel.hidden) this.openPanel();
      else this.closePanel(true);
    });
    this.launcher.addEventListener('pointerdown', this.onDragStart);
    this.launcher.addEventListener('pointermove', this.onDragMove);
    this.launcher.addEventListener('pointerup', this.onDragEnd);
    this.launcher.addEventListener('pointercancel', this.onDragEnd);
    this.launcher.addEventListener('keydown', this.onMoveKey);
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') void this.search(this.input.value);
    });
    this.panel.addEventListener('keydown', (e) => {
      // Escape while an IME is composing only cancels the composition
      if (e.key !== 'Escape' || e.isComposing) return;
      // handled here: a running guide's own Escape listener must not also exit it
      e.stopPropagation();
      this.closePanel(true);
    });
    this.whyButton.addEventListener('click', () => this.startWhy());
    this.startOverButton.addEventListener('click', () => this.startOver());
    this.mic.addEventListener('click', () => (this.voiceSession ? this.stopVoice() : this.startVoice()));
    this.sync();
  }

  connectedCallback(): void {
    mounted.add(this);
    this.sync();
    this.syncRecorder();
    // Stay clickable above popover overlays the host opens later (menus, dialogs).
    document.addEventListener('toggle', this.onPageToggle, true);
    window.addEventListener('storage', this.onStorage);
    window.addEventListener('resize', this.onResize);
    raiseToTopLayer(this);
  }

  disconnectedCallback(): void {
    document.removeEventListener('toggle', this.onPageToggle, true);
    window.removeEventListener('storage', this.onStorage);
    window.removeEventListener('resize', this.onResize);
    mounted.delete(this);
    this.stopWhy();
    this.stopVoice();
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
    // a new or removed instance: a question still on its way belongs to the old one
    if (host !== this.syncedHost) {
      this.syncedHost = host;
      this.searchSeq++;
      this.setSearching(false);
    }
    this.launcher.disabled = !ready;
    this.launcher.setAttribute('aria-disabled', String(!ready));
    this.launcher.setAttribute('aria-label', this.s('ktw.button.label'));
    this.panel.setAttribute('aria-label', this.s('ktw.panel.label'));
    this.input.placeholder = this.s('ktw.search.placeholder');
    this.input.setAttribute('aria-label', this.s('ktw.search.label'));
    this.whyButton.textContent = this.s('ktw.why.button');
    this.startOverButton.textContent = this.s('ktw.history.clear');
    this.syncStartOver();
    this.mic.hidden = !(host?.voice && speechRecognitionCtor());
    this.syncPosition();
    this.setMicState();
    if (!ready) {
      this.stopWhy();
      this.closePanel(false);
      this.setMessage(null);
      this.renderResults([]);
      this.runnerMessage = false;
    }
  }

  handle(event: WidgetEvent): void {
    if (event.type === 'history') {
      this.resetSearch();
    } else if (event.type === 'step') {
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
      // focus in the open layer stays there: its own keys (Escape) and focus trap must keep working
      const focused = document.activeElement;
      if (!focused || focused === document.body || focused === this) this.message.querySelector('button')?.focus();
    } else if (event.type === 'blocked') {
      if (event.dismiss) {
        if (this.runnerMessage) this.closePanel(false);
        this.clearRunnerMessage();
        this.announce(this.s('ktw.step.dismiss'));
        return;
      }
      const text = this.s('ktw.step.blocked');
      this.stopWhy();
      this.renderResults([]);
      this.setMessage(text, [[this.s('ktw.step.exit'), () => host?.exit()]]);
      this.runnerMessage = true;
      this.announce(text);
      this.openPanel(false);
      // focus in the open layer stays there: its own keys (Escape) and focus trap must keep working
      const focused = document.activeElement;
      if (!focused || focused === document.body || focused === this) this.message.querySelector('button')?.focus();
    } else if (event.type === 'ended') {
      this.clearRunnerMessage();
    } else if (host) {
      this.sync();
      this.renderResults(host.current(this.shown));
    }
  }

  private s(key: string): string {
    return uiText(host?.t, key);
  }

  private format(key: string, vars: Record<string, string | number>): string {
    return uiText(host?.t, key, vars);
  }

  private openPanel(focusInput = true): void {
    if (!host) return;
    this.panel.hidden = false;
    this.launcher.setAttribute('aria-expanded', 'true');
    this.syncStartOver();
    if (focusInput) this.input.focus();
  }

  private closePanel(returnFocus: boolean): void {
    this.stopWhy();
    this.stopVoice();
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

  // another tab of the site asked a question, started over or moved the widget: both are shared
  private readonly onStorage = (e: StorageEvent): void => {
    if (e.key === null || e.key === HISTORY_KEY) this.syncStartOver();
    if (e.key === null || e.key === POSITION_KEY) this.syncPosition();
  };

  private movable(): boolean {
    return host?.movable === true;
  }

  /** Puts the widget where the user last moved it, or back where the page put it. */
  private syncPosition(): void {
    const saved = this.movable() ? loadPosition() : null;
    if (saved) this.place(saved);
    else this.unplace();
  }

  private size(): { width: number; height: number } {
    const rect = this.getBoundingClientRect();
    // the panel is positioned absolutely, so the widget's own box is the button
    return { width: rect.width || 48, height: rect.height || 48 };
  }

  /** Moves the widget to a point, kept inside the window, and opens the panel toward the larger free space. */
  private place(point: Point): void {
    this.placed = point;
    const { width, height } = this.size();
    const { left, top } = clampToViewport(point, width, height);
    this.style.left = `${left}px`;
    this.style.top = `${top}px`;
    this.style.right = 'auto';
    this.style.bottom = 'auto';
    const below = top + height / 2 < window.innerHeight / 2;
    this.setAttribute('data-ktw-panel-x', left + width / 2 < window.innerWidth / 2 ? 'right' : 'left');
    this.setAttribute('data-ktw-panel-y', below ? 'below' : 'above');
    const room = below ? window.innerHeight - top - PANEL_OFFSET : top + height - PANEL_OFFSET;
    this.style.setProperty('--_panel-max', `${Math.max(120, room - PANEL_MARGIN)}px`);
  }

  private unplace(): void {
    if (!this.placed) return;
    this.placed = null;
    for (const prop of ['left', 'top', 'right', 'bottom', '--_panel-max']) this.style.removeProperty(prop);
    this.removeAttribute('data-ktw-panel-x');
    this.removeAttribute('data-ktw-panel-y');
  }

  private currentPoint(): Point {
    const rect = this.getBoundingClientRect();
    return { left: rect.left, top: rect.top };
  }

  private readonly onResize = (): void => {
    if (this.placed) this.place(this.placed);
  };

  private readonly onDragStart = (e: PointerEvent): void => {
    this.dragEnded = false;
    if (!this.movable() || e.button !== 0 || this.launcher.disabled) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: this.currentPoint(), moved: false };
    try {
      this.launcher.setPointerCapture(e.pointerId);
    } catch {
      // the pointer is already gone: moves outside the button are missed, the drag still works over it
    }
  };

  private readonly onDragMove = (e: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    drag.moved = true;
    const { width, height } = this.size();
    this.place(clampToViewport({ left: drag.from.left + dx, top: drag.from.top + dy }, width, height));
  };

  private readonly onDragEnd = (e: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || e.pointerId !== drag.id) return;
    this.drag = null;
    if (!drag.moved || !this.placed) return;
    this.dragEnded = e.type === 'pointerup';
    savePosition(this.placed);
  };

  /** Alt+arrow keys move the widget for keyboard users. */
  private readonly onMoveKey = (e: KeyboardEvent): void => {
    const arrow = ARROWS[e.key];
    if (!arrow || !e.altKey || !this.movable()) return;
    e.preventDefault();
    const from = this.currentPoint();
    const { width, height } = this.size();
    const point = clampToViewport({ left: from.left + arrow[0] * KEY_STEP, top: from.top + arrow[1] * KEY_STEP }, width, height);
    this.place(point);
    savePosition(point);
  };

  private setSearching(searching: boolean): void {
    this.searching = searching;
    this.panel.setAttribute('aria-busy', String(searching));
  }

  private syncStartOver(): void {
    this.startOverButton.hidden = !host?.hasHistory();
  }

  private startOver(): void {
    host?.clearHistory();
    this.resetSearch();
    this.input.focus();
  }

  /** Drops the question in progress and clears the box, the message and the results. */
  private resetSearch(): void {
    this.searchSeq++;
    this.setSearching(false);
    this.input.value = '';
    this.setMessage(null);
    this.renderResults([]);
    this.syncStartOver();
  }

  private clearRunnerMessage(): void {
    if (!this.runnerMessage) return;
    this.runnerMessage = false;
    this.setMessage(null);
  }

  private async search(query: string): Promise<void> {
    // one question at a time: a second Enter while the answer is on its way is ignored
    if (!host || query.trim() === '' || this.searching) return;
    const seq = ++this.searchSeq;
    this.setSearching(true);
    let resolution: Resolution;
    try {
      resolution = await host.search(query);
    } finally {
      if (seq === this.searchSeq) this.setSearching(false);
    }
    if (seq !== this.searchSeq || !host) return;
    this.syncStartOver();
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

  private startVoice(): void {
    if (!host) return;
    this.setMessage(null);
    const session = listen({
      lang: document.documentElement.lang || navigator.language,
      onText: (text) => {
        this.input.value = text;
      },
      onFinal: (text) => {
        this.voiceIdle();
        this.input.value = text;
        void this.search(text);
      },
      onError: (code) => {
        this.voiceIdle();
        if (code !== 'aborted') this.setMessage(this.s(VOICE_ERRORS[code] ?? 'ktw.voice.error'));
      },
      onEnd: () => this.voiceIdle(),
    });
    if (!session) {
      this.setMessage(this.s('ktw.voice.error'));
      return;
    }
    this.voiceSession = session;
    this.setMicState();
  }

  private stopVoice(): void {
    const session = this.voiceSession;
    this.voiceIdle();
    session?.abort();
  }

  private voiceIdle(): void {
    this.voiceSession = null;
    this.setMicState();
  }

  private setMicState(): void {
    const on = this.voiceSession !== null;
    this.mic.setAttribute('aria-pressed', String(on));
    this.mic.setAttribute('aria-label', this.s(on ? 'ktw.voice.stop' : 'ktw.voice.start'));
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

  // Browsers dispatch no click on a disabled control or anything inside it, so those are explained on pointerdown.
  private readonly onWhyPointer = (e: Event): void => {
    const target = this.intercept(e);
    if (target?.closest(':disabled')) this.explain(target);
  };

  private readonly onWhyClick = (e: Event): void => {
    const target = this.intercept(e);
    if (target) this.explain(target);
  };

  private readonly onWhyKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.isComposing) return;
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
