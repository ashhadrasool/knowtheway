import { isPattern, matchPath } from '../routing/match-path';
import type { Guide, Step } from '../types';
import { uiText, type UiText } from '../widget/strings';
import type { Highlighter, PopoverSpec } from './highlighter';
import { clearRun, saveRun } from './run-store';
import { observeLayers } from './layer-observer';
import { boxOf, isBusy, findBlockedTarget, findDismiss, findVisibleTarget, isReachable, waitForReachable, waitForSettled } from './wait-for';

export type RunnerEvent =
  | { type: 'step'; guideId: string; index: number }
  | { type: 'missing'; guideId: string; index: number }
  | { type: 'paused'; guideId: string; index: number }
  /** The step's control is covered by an open layer; `dismiss` says whether its close control is highlighted. */
  | { type: 'blocked'; guideId: string; index: number; dismiss: boolean }
  | { type: 'done'; guideId: string }
  | { type: 'exit'; guideId: string };

export interface RunnerDeps {
  highlighter: Highlighter;
  navigate: (path: string) => void | Promise<unknown>;
  getPath: () => string;
  timeoutMs: number;
  /** Selector for loading indicators: a step waits while one is on screen. Default: none. */
  busy?: string;
  /** How long a step's control must stay in place before the step shows. Default: 0. */
  settleMs?: number;
  onEvent: (e: RunnerEvent) => void;
  /** Translates popover labels (`ktw.popover.*`). Default: English. */
  text?: UiText;
}

const APPEAR = 'appear:';

/** Time between two checks that the shown control is still in place. */
export const TRACK_MS = 150;

/** How long past the settle time the previous popover may stay while the next step waits. */
const LINGER_MS = 150;

export class GuideRunner {
  private guide: Guide | null = null;
  private index = 0;
  // bumped on every transition; async continuations from an older value do nothing
  private generation = 0;
  private cleanups: (() => void)[] = [];
  // generation whose navigate or target wait is still pending
  private inFlight = 0;
  // true while the step's control is covered by an open layer
  private blocked = false;
  // blocked state when the current Escape began: the layer's own handler may close it before ours runs
  private escapeWhileBlocked = false;

  constructor(private readonly deps: RunnerDeps) {}

  get active(): { guideId: string; index: number } | null {
    return this.guide ? { guideId: this.guide.id, index: this.index } : null;
  }

  async start(guide: Guide, fromIndex = 0): Promise<void> {
    if (this.guide) this.exit();
    this.guide = guide;
    window.addEventListener('keydown', this.onKeydownCapture, true);
    document.addEventListener('keydown', this.onKeydown);
    await this.go(fromIndex);
  }

  async next(): Promise<void> {
    if (this.guide) await this.go(this.index + 1);
  }

  async back(): Promise<void> {
    const guide = this.guide;
    if (!guide) return;
    const index = this.backIndex(guide, this.index);
    if (index >= 0) await this.go(index);
  }

  async retry(): Promise<void> {
    if (this.guide) await this.go(this.index);
  }

  async resume(): Promise<void> {
    const guide = this.guide;
    if (!guide) return;
    const run = this.begin();
    const anchor = this.anchorPath(guide, this.index);
    if (anchor !== undefined && !isPattern(anchor) && !matchPath(anchor, this.deps.getPath())) {
      this.inFlight = run;
      await this.navigateTo(anchor);
      if (run !== this.generation) return;
    }
    await this.go(this.index);
  }

  exit(): void {
    const guide = this.guide;
    if (!guide) return;
    this.stop();
    this.deps.onEvent({ type: 'exit', guideId: guide.id });
  }

  onRouteChange(path: string): void {
    const guide = this.guide;
    const step = guide?.steps[this.index];
    if (!guide || !step) return;
    // our own navigation or a pending target wait settles as 'step' or 'missing'
    if (this.inFlight === this.generation) return;
    if (findVisibleTarget(step.target)) return;
    const anchor = this.anchorPath(guide, this.index);
    if (anchor !== undefined && matchPath(anchor, path)) return;
    this.begin();
    this.deps.highlighter.hide();
    this.deps.onEvent({ type: 'paused', guideId: guide.id, index: this.index });
  }

  private readonly onKeydownCapture = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') this.escapeWhileBlocked = this.blocked;
  };

  private readonly onKeydown = (e: KeyboardEvent): void => {
    // Escape while an IME is composing cancels the composition, not the guide
    // while blocked, Escape belongs to the open layer: it is how many overlays close
    if (e.key === 'Escape' && !e.isComposing && !this.blocked && !this.escapeWhileBlocked) this.exit();
  };

  /** Starts a new transition: invalidates pending work and removes step listeners. */
  private begin(): number {
    this.generation++;
    this.blocked = false;
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    return this.generation;
  }

  private stop(): void {
    this.begin();
    this.guide = null;
    window.removeEventListener('keydown', this.onKeydownCapture, true);
    document.removeEventListener('keydown', this.onKeydown);
    this.deps.highlighter.hide();
    clearRun();
  }

  private finish(guide: Guide): void {
    this.stop();
    this.deps.onEvent({ type: 'done', guideId: guide.id });
  }

  private async go(index: number): Promise<void> {
    const guide = this.guide;
    if (!guide) return;
    const run = this.begin();
    const step = guide.steps[index];
    if (!step) {
      this.finish(guide);
      return;
    }
    this.index = index;
    this.inFlight = run;
    // saved before any navigation: a full page load must find this step, not the one before it
    saveRun({ guideId: guide.id, stepIndex: index });
    // the previous popover must not linger while the next target loads or the page settles
    this.hideWhileWaiting(step, run);

    if (step.path !== undefined && !isPattern(step.path) && !matchPath(step.path, this.deps.getPath())) {
      await this.navigateTo(step.path);
      if (run !== this.generation) return;
    }

    if (this.canSkip(guide, index)) {
      await this.go(index + 1);
      return;
    }

    const el = await this.waitForStep(guide, index);
    if (run !== this.generation) return;
    if (el === 'skip') {
      await this.go(index + 1);
      return;
    }
    this.inFlight = 0;
    if (!el) {
      this.deps.highlighter.hide();
      this.deps.onEvent({ type: 'missing', guideId: guide.id, index });
      return;
    }

    if (!isReachable(el)) {
      // waits without a timeout, so it runs in the background: start() and next() resolve once the user is guided
      void this.clearBlocker(guide, index, run).then((outcome) => {
        if (run !== this.generation) return;
        // the control left the page while blocked: wait for it again, with the timeout, as for any step
        if (outcome === 'gone') void this.go(index);
        else if (outcome) this.show(guide, index, run, outcome);
      });
      return;
    }
    this.show(guide, index, run, el);
  }

  /**
   * Hides the previous popover at once when the next target is missing or the page is loading, otherwise once
   * the wait outlasts the settle time: a step that shows right away replaces it without a flicker.
   */
  private hideWhileWaiting(step: Step, run: number): void {
    if (!findVisibleTarget(step.target) || isBusy(this.deps.busy)) {
      this.deps.highlighter.hide();
      return;
    }
    const timer = setTimeout(() => {
      if (run === this.generation && this.inFlight === run) this.deps.highlighter.hide();
    }, (this.deps.settleMs ?? 0) + LINGER_MS);
    this.cleanups.push(() => clearTimeout(timer));
  }

  /** An optional step is skipped when the next step's control is already usable: the user is past it. */
  private canSkip(guide: Guide, index: number): boolean {
    const next = guide.steps[index + 1];
    return guide.steps[index]?.optional === true && next !== undefined && findVisibleTarget(next.target) !== null;
  }

  /** The step Back goes to: the nearest earlier one that would not be skipped, or -1. */
  private backIndex(guide: Guide, index: number): number {
    let back = index - 1;
    while (back >= 0 && this.canSkip(guide, back)) back--;
    return back;
  }

  /** The step's control, or 'skip' for an optional step whose next control becomes usable first. */
  private async waitForStep(guide: Guide, index: number): Promise<HTMLElement | 'skip' | null> {
    const step = guide.steps[index] as Step;
    const next = guide.steps[index + 1];
    const target = waitForSettled(step.target, this.deps.timeoutMs, { busy: this.deps.busy, settleMs: this.deps.settleMs ?? 0 });
    const early = this.advancedEarly(guide, index);
    const nextReady = step.optional && next ? waitForReachable(next.target) : null;
    try {
      return await Promise.race([
        target,
        ...(early ? [early.promise.then(() => 'skip' as const)] : []),
        ...(nextReady ? [nextReady.promise.then(() => 'skip' as const)] : []),
      ]);
    } finally {
      early?.cancel();
      nextReady?.cancel();
    }
  }

  /**
   * Resolves when the user does what the step asks before it shows, while the page settles: clicks its control,
   * or makes its `appear:` target show up (one already on screen when the wait began does not count).
   * Saves the next step first, as an advance does. Null for steps that advance on Next.
   */
  private advancedEarly(guide: Guide, index: number): { promise: Promise<void>; cancel(): void } | null {
    const step = guide.steps[index] as Step;
    const appear = step.advanceOn.startsWith(APPEAR) ? step.advanceOn.slice(APPEAR.length) : null;
    if (step.advanceOn !== 'click' && (appear === null || findVisibleTarget(appear))) return null;
    let stop = (): void => undefined;
    const promise = new Promise<void>((resolve) => {
      const done = (): void => {
        stop();
        if (guide.steps[index + 1]) saveRun({ guideId: guide.id, stepIndex: index + 1 });
        else clearRun();
        resolve();
      };
      if (appear !== null) {
        stop = observeLayers(() => {
          if (findVisibleTarget(appear)) done();
        });
        return;
      }
      const onClick = (e: MouseEvent): void => {
        let node = e.target instanceof Element ? e.target : null;
        while (node && node.getAttribute('data-guide') !== step.target) node = node.parentElement;
        if (node) done();
      };
      document.addEventListener('click', onClick, true);
      stop = () => document.removeEventListener('click', onClick, true);
    });
    return { promise, cancel: () => stop() };
  }

  /**
   * Guides the user to close the layer covering the step's control: highlights the topmost close control,
   * or reports that something is on top. Resolves with the control once reachable, or 'gone' when it leaves the page;
   * never closes anything itself.
   */
  private async clearBlocker(guide: Guide, index: number, run: number): Promise<HTMLElement | 'gone' | null> {
    const step = guide.steps[index] as Step;
    this.blocked = true;
    let shown: HTMLElement | null | undefined;
    let onGone: (() => void) | undefined;
    const gone = new Promise<'gone'>((resolve) => {
      onGone = () => resolve('gone');
    });
    const point = (): void => {
      if (run !== this.generation) return;
      if (!findBlockedTarget(step.target) && !findVisibleTarget(step.target)) {
        onGone?.();
        return;
      }
      const dismiss = findDismiss();
      if (dismiss === shown) return;
      shown = dismiss;
      if (!dismiss) {
        this.deps.highlighter.hide();
        this.deps.onEvent({ type: 'blocked', guideId: guide.id, index, dismiss: false });
        return;
      }
      dismiss.scrollIntoView?.({ block: 'center' });
      const text = this.deps.text ?? ((key, vars) => uiText(undefined, key, vars));
      this.deps.highlighter.show(dismiss, {
        text: text('ktw.step.dismiss'),
        index,
        total: guide.steps.length,
        showNext: false,
        showBack: this.backIndex(guide, index) >= 0,
        labels: this.popoverLabels(index, guide.steps.length),
        onNext: () => undefined,
        onBack: () => {
          if (run === this.generation) void this.back();
        },
        onExit: () => this.exit(),
      });
      this.deps.onEvent({ type: 'blocked', guideId: guide.id, index, dismiss: true });
    };
    const stopWatching = observeLayers(point);
    const wait = waitForReachable(step.target);
    this.cleanups.push(() => {
      stopWatching();
      wait.cancel();
    });
    point();
    const outcome = await Promise.race([wait.promise, gone]);
    stopWatching();
    wait.cancel();
    if (run !== this.generation) return null;
    this.blocked = false;
    return outcome;
  }

  private show(guide: Guide, index: number, run: number, el: HTMLElement): void {
    const step = guide.steps[index] as Step;
    el.scrollIntoView?.({ block: 'center' });
    const ifCurrent = (fn: () => void) => () => {
      if (run === this.generation) fn();
    };
    this.deps.highlighter.show(el, {
      text: step.text,
      index,
      total: guide.steps.length,
      showNext: step.advanceOn === 'next',
      showBack: this.backIndex(guide, index) >= 0,
      labels: this.popoverLabels(index, guide.steps.length),
      onNext: ifCurrent(() => void this.next()),
      onBack: ifCurrent(() => void this.back()),
      // not generation-bound: exit is idempotent and must work while the next step loads
      onExit: () => this.exit(),
    });
    this.deps.onEvent({ type: 'step', guideId: guide.id, index });
    this.armAdvance(guide, index, el, ifCurrent(() => void this.next()));
    this.track(guide, index, run, el);
    const next = guide.steps[index + 1];
    // the user may get past an optional step another way, such as a link elsewhere on the page
    if (step.optional && next) this.watchFor(next.target, ifCurrent(() => void this.next()));
  }

  /**
   * Keeps the highlight on the shown control: redraws it when the control moves, and shows the step again
   * when the page replaces the control, such as a table drawn again with new rows.
   */
  private track(guide: Guide, index: number, run: number, el: HTMLElement): void {
    let box = boxOf(el);
    const timer = setInterval(() => {
      // a click that advances the step claims the transition first
      if (run !== this.generation || this.inFlight === run) return;
      if (!el.isConnected) {
        // a control gone with a route change is a pause, which onRouteChange reports
        const anchor = this.anchorPath(guide, index);
        if (anchor === undefined || matchPath(anchor, this.deps.getPath())) void this.go(index);
        return;
      }
      const now = boxOf(el);
      if (now === box) return;
      box = now;
      this.deps.highlighter.refresh?.();
    }, TRACK_MS);
    this.cleanups.push(() => clearInterval(timer));
  }

  private popoverLabels(index: number, total: number): PopoverSpec['labels'] {
    const text = this.deps.text ?? ((key, vars) => uiText(undefined, key, vars));
    return {
      next: text('ktw.popover.next'),
      back: text('ktw.popover.back'),
      exit: text('ktw.popover.exit'),
      progress: text('ktw.popover.progress', { n: index + 1, total }),
    };
  }

  private armAdvance(guide: Guide, index: number, el: HTMLElement, advance: () => void): void {
    const step = guide.steps[index] as Step;
    if (step.advanceOn === 'click') {
      // the click may make the host router navigate; claim the transition now so that route change is not a pause,
      // and advance after the event so a link's own handler still runs and cancels the browser's full-page navigation
      const onClick = (): void => {
        this.inFlight = this.generation;
        // a real link may load a new page before the deferred advance runs; that page must resume the next step
        if (guide.steps[index + 1]) saveRun({ guideId: guide.id, stepIndex: index + 1 });
        else clearRun();
        const timer = setTimeout(advance, 0);
        this.cleanups.push(() => clearTimeout(timer));
      };
      el.addEventListener('click', onClick, { once: true, capture: true });
      this.cleanups.push(() => el.removeEventListener('click', onClick, { capture: true }));
    } else if (step.advanceOn.startsWith(APPEAR)) {
      this.watchFor(step.advanceOn.slice(APPEAR.length), advance);
    }
  }

  /** Calls `advance` once the target appears; no timeout, the user may take a while. */
  private watchFor(id: string, advance: () => void): void {
    const observer = new MutationObserver(() => {
      if (findVisibleTarget(id)) {
        observer.disconnect();
        advance();
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    this.cleanups.push(() => observer.disconnect());
    if (findVisibleTarget(id)) {
      observer.disconnect();
      queueMicrotask(advance);
    }
  }

  private async navigateTo(path: string): Promise<void> {
    try {
      await this.deps.navigate(path);
    } catch {
      // a failed navigation surfaces as a missing target after the wait
    }
  }

  /** Nearest step path at or before `index`; steps without a path stay on the previous page. */
  private anchorPath(guide: Guide, index: number): string | undefined {
    for (let i = index; i >= 0; i--) {
      const path = guide.steps[i]?.path;
      if (path !== undefined) return path;
    }
    return undefined;
  }
}
