import type { Candidate, Content } from '../types';

const TITLE_WEIGHT = 1;
const KEYWORD_WEIGHT = 0.6;

export function toCandidates(content: Content): Candidate[] {
  const pages = content.pages.map((p): Candidate => ({ id: p.id, kind: 'page', title: p.title, keywords: p.keywords ?? [] }));
  const guides = content.guides.map((g): Candidate => ({ id: g.id, kind: 'guide', title: g.title, keywords: g.keywords ?? [] }));
  return [...pages, ...guides];
}

function tokenize(text: string): string[] {
  return text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
}

const MIN_STEM_LENGTH = 3;

function tokenMatches(queryToken: string, candidateToken: string): boolean {
  if (candidateToken.startsWith(queryToken)) return true;
  return [...candidateToken].length >= MIN_STEM_LENGTH && queryToken.startsWith(candidateToken);
}

export function searchKeyword(query: string, candidates: Candidate[]): { candidate: Candidate; score: number }[] {
  const allTokens = tokenize(query);
  const longTokens = allTokens.filter((t) => [...t].length > 1);
  const queryTokens = longTokens.length > 0 ? longTokens : allTokens;
  if (queryTokens.length === 0) return [];
  const results: { candidate: Candidate; score: number }[] = [];
  for (const candidate of candidates) {
    const titleTokens = tokenize(candidate.title);
    const keywordTokens = candidate.keywords.flatMap(tokenize);
    let total = 0;
    for (const q of queryTokens) {
      if (titleTokens.some((t) => tokenMatches(q, t))) total += TITLE_WEIGHT;
      else if (keywordTokens.some((t) => tokenMatches(q, t))) total += KEYWORD_WEIGHT;
    }
    const score = total / queryTokens.length;
    if (score > 0) results.push({ candidate, score });
  }
  return results.sort((a, b) => b.score - a.score);
}
