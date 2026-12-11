export type AdvanceOn = 'click' | 'next' | `appear:${string}`;
export interface Step { path?: string; target: string; text: string; advanceOn: AdvanceOn; requires?: string; testSkipClick?: boolean }
export interface Page { id: string; path: string; title: string; keywords?: string[]; requires?: string }
export interface Guide { id: string; title: string; keywords?: string[]; requires?: string; steps: Step[] }
export interface Reason { id: string; text: string; guide?: string }
export interface Content { pages: Page[]; guides: Guide[]; reasons: Reason[] }
export interface Candidate { id: string; kind: 'page' | 'guide'; title: string; keywords: string[] }
export interface KnowTheWayConfig {
  guides: string | Content;
  navigate?: (path: string) => void | Promise<unknown>;
  canSee?: (item: Page | Guide | Step) => boolean;
  match?: (question: string, candidates: Candidate[]) => Promise<string | null>;
  t?: (key: string) => string;
  whyPhrases?: string[];
  /** Path the app is served under, e.g. '/app'. Default: detected from the document's <base href>. */
  basePath?: string;
  allowRecord?: boolean;
  /** Shows a mic button in the search box where the browser supports speech recognition. Default: true. */
  voice?: boolean;
  timeoutMs?: number;
  matchThreshold?: number;
  matchTimeoutMs?: number;
}
