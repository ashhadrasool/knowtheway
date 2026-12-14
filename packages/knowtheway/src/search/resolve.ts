import type { Candidate, KnowTheWayConfig, MatchContext } from '../types';
import { searchKeyword } from './keyword';
import { isWhyQuestion } from './why';

export const DEFAULT_MATCH_THRESHOLD = 0.5;
export const DEFAULT_MATCH_TIMEOUT_MS = 8000;
const MAX_KEYWORD_RESULTS = 5;

export type Resolution =
  | { kind: 'why' }
  | { kind: 'results'; results: Candidate[]; source: 'keyword' | 'match' }
  | { kind: 'none'; suggestions: Candidate[] };

export interface ResolveOptions {
  match?: KnowTheWayConfig['match'];
  threshold: number;
  whyPhrases?: string[];
  matchTimeoutMs?: number;
  /** Recent conversation and location, passed to `match`. With history, `match` is asked before keywords. */
  context?: MatchContext;
}

// Resolves to null on rejection, a synchronous throw, or timeout, so a broken host hook never breaks search.
async function askMatch(
  match: NonNullable<KnowTheWayConfig['match']>,
  query: string,
  candidates: Candidate[],
  context: MatchContext,
  timeoutMs: number,
): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve().then(() => match(query, candidates, context)), timeout]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveQuestion(query: string, candidates: Candidate[], opts: ResolveOptions): Promise<Resolution> {
  if (isWhyQuestion(query, opts.whyPhrases)) return { kind: 'why' };

  const ranked = searchKeyword(query, candidates).slice(0, MAX_KEYWORD_RESULTS);
  const top = ranked[0];
  const keywordCandidates = ranked.map((r) => r.candidate);
  const confident = top !== undefined && top.score >= opts.threshold;
  const context = opts.context ?? { history: [], path: '', visible: [] };
  const followUp = opts.match !== undefined && context.history.length > 0;

  if (confident && !followUp) {
    return { kind: 'results', results: keywordCandidates, source: 'keyword' };
  }

  if (!opts.match) {
    return keywordCandidates.length > 0
      ? { kind: 'results', results: keywordCandidates, source: 'keyword' }
      : { kind: 'none', suggestions: [] };
  }

  const id = await askMatch(opts.match, query, candidates, context, opts.matchTimeoutMs ?? DEFAULT_MATCH_TIMEOUT_MS);
  const matched = id === null ? undefined : candidates.find((c) => c.id === id);
  if (matched) return { kind: 'results', results: [matched], source: 'match' };
  if (confident) return { kind: 'results', results: keywordCandidates, source: 'keyword' };
  return { kind: 'none', suggestions: keywordCandidates };
}
