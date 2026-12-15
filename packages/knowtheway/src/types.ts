export type AdvanceOn = 'click' | 'next' | `appear:${string}`;
export interface Step { path?: string; target: string; text: string; advanceOn: AdvanceOn; requires?: string; testSkipClick?: boolean; optional?: boolean }
export interface Page { id: string; path: string; title: string; keywords?: string[]; requires?: string }
export interface Guide { id: string; title: string; keywords?: string[]; requires?: string; steps: Step[] }
export interface Reason { id: string; text: string; guide?: string }
export interface Content { pages: Page[]; guides: Guide[]; reasons: Reason[] }
export interface Candidate { id: string; kind: 'page' | 'guide'; title: string; keywords: string[] }
/** One earlier question in this tab and what came of it. */
export interface Turn {
  question: string;
  /** Candidate ids the widget showed for it, in order. */
  shown: string[];
  /** The id the user opened, if any. */
  picked?: string;
  /** For a picked guide: ran to the end, or was closed early. */
  outcome?: 'finished' | 'stopped';
}
/** What `match` receives besides the question: the recent conversation and where the user is. */
export interface MatchContext {
  /** Oldest first, at most 10. Empty when `history` is false. */
  history: Turn[];
  /** Current app path, base path removed. */
  path: string;
  /** `data-guide` ids the user can reach right now (not covered by an open layer), in page order, at most 50. */
  visible: string[];
  /** The guide running now; `step` is 0-based. */
  activeGuide?: { id: string; step: number };
}
export interface KnowTheWayConfig {
  guides: string | Content;
  navigate?: (path: string) => void | Promise<unknown>;
  canSee?: (item: Page | Guide | Step) => boolean;
  match?: (question: string, candidates: Candidate[], context: MatchContext) => Promise<string | null>;
  /** Remembers recent questions in this tab and passes them to match. Default: true. */
  history?: boolean;
  t?: (key: string) => string;
  whyPhrases?: string[];
  /** Path the app is served under, e.g. '/app'. Default: detected from the document's <base href>. */
  basePath?: string;
  allowRecord?: boolean;
  /** Shows a mic button in the search box where the browser supports speech recognition. Default: true. */
  voice?: boolean;
  /** Lets the user drag the button (or press Alt and an arrow key on it) to move the widget. The place is remembered. Default: true. */
  movable?: boolean;
  timeoutMs?: number;
  /**
   * Selector for the app's loading indicators, such as spinners and progress bars. A step waits while one is on screen,
   * up to timeoutMs. Default: '[aria-busy="true"]'.
   */
  busy?: string;
  /** How long a step's control must stay in place before the step shows, so it is not placed mid-load. Default: 300. */
  settleMs?: number;
  matchThreshold?: number;
  matchTimeoutMs?: number;
}
