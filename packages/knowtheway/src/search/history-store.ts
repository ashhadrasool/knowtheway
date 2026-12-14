import type { Turn } from '../types';

interface StoredHistory { turns: Turn[]; savedAt: number }

export const HISTORY_KEY = 'ktw:history';
const KEY = HISTORY_KEY;
const MAX_TURNS = 10;
const MAX_QUESTION = 500;
const MAX_AGE_MS = 30 * 60 * 1000;

function isTurn(value: unknown): value is Turn {
  if (typeof value !== 'object' || value === null) return false;
  const turn = value as Record<string, unknown>;
  return (
    typeof turn.question === 'string' &&
    Array.isArray(turn.shown) &&
    turn.shown.every((id) => typeof id === 'string') &&
    (turn.picked === undefined || typeof turn.picked === 'string') &&
    (turn.outcome === undefined || turn.outcome === 'finished' || turn.outcome === 'stopped')
  );
}

function isStored(value: unknown): value is StoredHistory {
  if (typeof value !== 'object' || value === null) return false;
  const stored = value as Record<string, unknown>;
  return (
    Array.isArray(stored.turns) &&
    stored.turns.every(isTurn) &&
    typeof stored.savedAt === 'number' &&
    Number.isFinite(stored.savedAt)
  );
}

export function clearHistory(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage unavailable
  }
}

function save(turns: Turn[], now: number): void {
  try {
    const stored: StoredHistory = { turns: turns.slice(-MAX_TURNS), savedAt: now };
    localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    // storage unavailable (private mode, quota): the history is best effort
  }
}

/** The recent turns, oldest first; empty when missing, malformed or older than 30 minutes. */
export function loadHistory(now: number = Date.now()): Turn[] {
  let parsed: unknown;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return [];
    parsed = JSON.parse(raw);
  } catch {
    clearHistory();
    return [];
  }
  // age is negative when the clock moved backwards; allow the same 30 minutes of skew
  if (!isStored(parsed) || Math.abs(now - parsed.savedAt) > MAX_AGE_MS) {
    clearHistory();
    return [];
  }
  return parsed.turns;
}

function latest(turns: Turn[], test: (turn: Turn) => boolean): Turn | undefined {
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i];
    if (turn && test(turn)) return turn;
  }
  return undefined;
}

export function appendTurn(question: string, shown: string[], now: number = Date.now()): void {
  const turns = loadHistory(now);
  turns.push({ question: question.trim().slice(0, MAX_QUESTION), shown: [...shown] });
  save(turns, now);
}

/** Records a pick on the latest turn that showed `id`, reopening it if it had an outcome. */
export function markPicked(id: string, now: number = Date.now()): void {
  const turns = loadHistory(now);
  const turn = latest(turns, (t) => t.shown.includes(id));
  if (!turn) return;
  turn.picked = id;
  delete turn.outcome;
  save(turns, now);
}

/** Records how a picked guide ended, on the latest turn that picked it and has no outcome yet. */
export function markOutcome(guideId: string, outcome: 'finished' | 'stopped', now: number = Date.now()): void {
  const turns = loadHistory(now);
  const turn = latest(turns, (t) => t.picked === guideId && t.outcome === undefined);
  if (!turn) return;
  turn.outcome = outcome;
  save(turns, now);
}
