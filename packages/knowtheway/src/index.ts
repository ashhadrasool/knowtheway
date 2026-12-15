import { visibleContent } from './access/filter';
import { translateContent } from './content/translate';
import { validateContent } from './content/validate';
import { attachReasonTooltips, reasonFor } from './disabled/reasons';
import { createDriverHighlighter } from './engine/highlighter';
import { loadResumableRun } from './engine/run-store';
import { reachableGuideIds } from './engine/wait-for';
import { appendTurn, clearHistory, loadHistory, markOutcome, markPicked } from './search/history-store';
import { GuideRunner, type RunnerEvent } from './engine/runner';
import { Recorder } from './recorder/recorder';
import { resolveBasePath, stripBasePath, withBasePath } from './routing/base-path';
import { toCandidates } from './search/keyword';
import { DEFAULT_MATCH_THRESHOLD, resolveQuestion, type Resolution } from './search/resolve';
import type { Candidate, Content, Guide, KnowTheWayConfig, MatchContext } from './types';
import {
  defineWidgetElement,
  emitWidgetEvent,
  refreshRecorderView,
  setRecorderView,
  setWidgetHost,
  type WidgetHost,
} from './widget/know-the-way-element';
import { uiText } from './widget/strings';
import { injectGlobalStyles, removeGlobalStyles } from './widget/styles';
import { highlighterForTests } from './internal/test-hooks';

export type {
  AdvanceOn,
  Step,
  Page,
  Guide,
  Reason,
  Content,
  Candidate,
  KnowTheWayConfig,
  MatchContext,
  Turn,
} from './types';

declare const __KTW_VERSION__: string | undefined;

export const VERSION: string =
  typeof __KTW_VERSION__ === 'string' ? __KTW_VERSION__ : '0.0.0';

const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_BUSY = '[aria-busy="true"]';
const DEFAULT_SETTLE_MS = 300;

export interface KnowTheWayApi {
  /** Loads content and connects `<know-the-way>`. Never throws; errors are logged and returned. */
  init(config: KnowTheWayConfig): Promise<{ errors: string[] }>;
  /** Re-runs translation and permission filtering on the loaded content, without refetching. */
  refresh(): void;
  /** Starts a guide; false if it is unknown or not visible to the user. */
  start(guideId: string): Promise<boolean>;
  /** Tells a running guide that the host router changed the route. */
  routeChanged(): void;
  /** Starts recording clicks on `[data-guide]` elements into a guide. Throws unless `allowRecord` is true. */
  record(): void;
  /** Forgets the recent questions in every tab of the site. Call it when the user signs out. */
  clearHistory(): void;
  destroy(): void;
}

interface Instance {
  config: KnowTheWayConfig;
  /** Validated content before translation and filtering; null until loaded. */
  source: Content | null;
  /** What the user sees: translated and filtered. */
  content: Content;
  runner: GuideRunner;
  navigate: (path: string) => void | Promise<unknown>;
  /** Current app-relative path: location.pathname without the base path. */
  getPath: () => string;
  running: Guide | null;
  /** Bumped at the start of each search; only the newest search records its turn. */
  searchSeq: number;
  cleanups: (() => void)[];
  recorder: Recorder | null;
}

const LOG_PREFIX = '[knowtheway]';
const MAX_VISIBLE_IDS = 50;
const EMPTY: Content = { pages: [], guides: [], reasons: [] };

let instance: Instance | null = null;
// bumped by init and destroy; an init whose value is stale stops after its fetch
let generation = 0;

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

function warn(message: string): void {
  console.warn(`${LOG_PREFIX} ${message}`);
}

async function loadRaw(guides: KnowTheWayConfig['guides']): Promise<{ raw?: unknown; error?: string }> {
  if (typeof guides !== 'string') return { raw: guides };
  const failed = (why: string) => ({ error: `could not load content from "${guides}": ${why}` });
  try {
    const response = await fetch(guides);
    if (!response.ok) return failed(`HTTP ${response.status}`);
    return { raw: await response.json() };
  } catch (err) {
    return failed(errorText(err));
  }
}

function prepare(inst: Instance): Content {
  if (!inst.source) return EMPTY;
  return visibleContent(translateContent(inst.source, inst.config.t), inst.config.canSee);
}

async function startGuide(inst: Instance, guide: Guide, fromIndex = 0): Promise<void> {
  const started = inst.runner.start(guide, fromIndex);
  // set after start: starting synchronously exits the previous guide, whose 'exit' event must not clear this one
  inst.running = guide;
  await started;
}

function startById(inst: Instance, guideId: string): boolean {
  const guide = inst.content.guides.find((g) => g.id === guideId);
  if (!guide) return false;
  void startGuide(inst, guide);
  return true;
}

function onRunnerEvent(inst: Instance, event: RunnerEvent): void {
  if (instance !== inst) return;
  if (event.type === 'step') {
    const guide = inst.running?.id === event.guideId ? inst.running : inst.content.guides.find((g) => g.id === event.guideId);
    const step = guide?.steps[event.index];
    if (guide && step) emitWidgetEvent({ type: 'step', index: event.index, total: guide.steps.length, text: step.text });
  } else if (event.type === 'missing' || event.type === 'paused') {
    emitWidgetEvent({ type: event.type });
  } else if (event.type === 'blocked') {
    emitWidgetEvent({ type: 'blocked', dismiss: event.dismiss });
  } else {
    if (inst.config.history !== false) markOutcome(event.guideId, event.type === 'done' ? 'finished' : 'stopped');
    if (inst.running?.id === event.guideId) inst.running = null;
    emitWidgetEvent({ type: 'ended' });
  }
}

function shownIds(resolution: Resolution): string[] {
  if (resolution.kind === 'results') return resolution.results.map((c) => c.id);
  if (resolution.kind === 'none') return resolution.suggestions.map((c) => c.id);
  return [];
}

function createHost(inst: Instance): WidgetHost {
  const { config, runner } = inst;
  return {
    t: config.t,
    voice: config.voice !== false,
    movable: config.movable !== false,
    search: async (query) => {
      const seq = ++inst.searchSeq;
      const remember = config.history !== false;
      const active = runner.active;
      const context: MatchContext = {
        history: remember ? loadHistory() : [],
        path: inst.getPath(),
        visible: reachableGuideIds(MAX_VISIBLE_IDS),
      };
      if (active) context.activeGuide = { id: active.guideId, step: active.index };
      const resolution = await resolveQuestion(query, toCandidates(inst.content), {
        match: config.match,
        threshold: config.matchThreshold ?? DEFAULT_MATCH_THRESHOLD,
        whyPhrases: config.whyPhrases,
        matchTimeoutMs: config.matchTimeoutMs,
        context,
      });
      if (remember && seq === inst.searchSeq) appendTurn(query, shownIds(resolution));
      return resolution;
    },
    hasHistory: () => config.history !== false && loadHistory().length > 0,
    clearHistory: () => {
      inst.searchSeq++;
      clearHistory();
    },
    current: (list) => {
      const fresh = toCandidates(inst.content);
      return list.flatMap((c: Candidate) => fresh.find((f) => f.id === c.id && f.kind === c.kind) ?? []);
    },
    choose: (candidate) => {
      const remember = config.history !== false;
      if (candidate.kind === 'guide') {
        // starting exits a running guide synchronously, so its outcome lands before this pick
        startById(inst, candidate.id);
        if (remember) markPicked(candidate.id);
        return;
      }
      if (remember) markPicked(candidate.id);
      const page = inst.content.pages.find((p) => p.id === candidate.id);
      if (!page) return;
      const failed = (err: unknown) => warn(`navigation to "${page.path}" failed: ${errorText(err)}`);
      try {
        Promise.resolve(inst.navigate(page.path)).catch(failed);
      } catch (err) {
        failed(err);
      }
    },
    reasonAt: (el) => reasonFor(el, inst.content.reasons),
    canStart: (guideId) => inst.content.guides.some((g) => g.id === guideId),
    start: (guideId) => void startById(inst, guideId),
    retry: () => void runner.retry(),
    resume: () => void runner.resume(),
    exit: () => runner.exit(),
  };
}

function startRecording(inst: Instance): void {
  if (inst.recorder) return;
  const recorder = new Recorder(inst.getPath, refreshRecorderView);
  inst.recorder = recorder;
  recorder.start();
  const stop = () => {
    recorder.stop();
    if (inst.recorder === recorder) inst.recorder = null;
  };
  setRecorderView({
    json: () => JSON.stringify(recorder.toGuide(), null, 2),
    active: () => inst.recorder === recorder,
    stop,
    filename: 'recorded-guide.json',
  });
  inst.cleanups.push(() => {
    stop();
    setRecorderView(null);
  });
}

function onPopState(): void {
  KnowTheWay.routeChanged();
}

export const KnowTheWay: KnowTheWayApi = {
  async init(config) {
    KnowTheWay.destroy();
    const run = ++generation;
    const errors: string[] = [];
    try {
      injectGlobalStyles();
      const base = resolveBasePath(config.basePath);
      const getPath = () => stripBasePath(location.pathname, base);
      const navigate = config.navigate ?? ((path: string) => location.assign(withBasePath(path, base)));
      const inst: Instance = {
        config,
        source: null,
        content: EMPTY,
        navigate,
        getPath,
        running: null,
        searchSeq: 0,
        cleanups: [],
        recorder: null,
        runner: new GuideRunner({
          highlighter: highlighterForTests() ?? createDriverHighlighter(),
          navigate,
          getPath,
          timeoutMs: config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
          busy: config.busy ?? DEFAULT_BUSY,
          settleMs: config.settleMs ?? DEFAULT_SETTLE_MS,
          onEvent: (event) => onRunnerEvent(inst, event),
          text: (key, vars) => uiText(config.t, key, vars),
        }),
      };
      instance = inst;
      // history lives in localStorage: drop what has expired, or everything when history is off
      if (config.history === false) clearHistory();
      else loadHistory();

      const loaded = await loadRaw(config.guides);
      if (run !== generation) return { errors };
      if (loaded.error !== undefined) {
        errors.push(loaded.error);
      } else {
        const validated = validateContent(loaded.raw);
        errors.push(...validated.errors);
        inst.source = validated.content;
        inst.content = prepare(inst);

        const detachTooltips = attachReasonTooltips(() => inst.content.reasons);
        window.addEventListener('popstate', onPopState);
        inst.cleanups.push(detachTooltips, () => window.removeEventListener('popstate', onPopState));
        setWidgetHost(createHost(inst));

        const saved = loadResumableRun(inst.content, inst.getPath());
        const guide = saved && inst.content.guides.find((g) => g.id === saved.guideId);
        if (saved && guide) void startGuide(inst, guide, saved.stepIndex);
      }
      if (run === generation && config.allowRecord === true && new URLSearchParams(location.search).get('ktw-record') === '1') {
        startRecording(inst);
      }
    } catch (err) {
      errors.push(`init failed: ${errorText(err)}`);
    }
    for (const error of errors) warn(error);
    return { errors };
  },

  refresh() {
    const inst = instance;
    if (!inst?.source) return;
    try {
      inst.content = prepare(inst);
    } catch (err) {
      warn(`refresh failed: ${errorText(err)}`);
      return;
    }
    // a user who lost access to the running guide must not keep being guided through it
    const running = inst.running;
    if (running && !inst.content.guides.some((g) => g.id === running.id)) inst.runner.exit();
    emitWidgetEvent({ type: 'refresh' });
  },

  async start(guideId) {
    const inst = instance;
    const guide = inst?.content.guides.find((g) => g.id === guideId);
    if (!inst || !guide) return false;
    await startGuide(inst, guide);
    return true;
  },

  routeChanged() {
    instance?.runner.onRouteChange(instance.getPath());
  },

  record() {
    if (instance?.config.allowRecord !== true) throw new Error('Recording is disabled');
    startRecording(instance);
  },

  clearHistory() {
    if (instance) instance.searchSeq++;
    clearHistory();
    emitWidgetEvent({ type: 'history' });
  },

  destroy() {
    generation++;
    const inst = instance;
    // a question still on its way belongs to the old session: never store it
    if (inst) inst.searchSeq++;
    instance = null;
    setWidgetHost(null);
    removeGlobalStyles();
    if (!inst) return;
    for (const cleanup of inst.cleanups.splice(0)) cleanup();
    inst.runner.exit();
  },
};

defineWidgetElement();
