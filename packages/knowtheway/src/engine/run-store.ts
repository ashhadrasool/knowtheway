import { matchPath } from '../routing/match-path';
import type { Content } from '../types';

export interface RunState { guideId: string; stepIndex: number; savedAt: number }

const KEY = 'ktw:run';
const MAX_AGE_MS = 30 * 60 * 1000;

export function saveRun(state: Omit<RunState, 'savedAt'>, now: number = Date.now()): void {
  try {
    const run: RunState = { guideId: state.guideId, stepIndex: state.stepIndex, savedAt: now };
    sessionStorage.setItem(KEY, JSON.stringify(run));
  } catch {
    // storage unavailable (private mode, quota): resuming is best effort
  }
}

export function clearRun(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // storage unavailable
  }
}

function readRun(): unknown {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function isRunState(value: unknown): value is RunState {
  if (typeof value !== 'object' || value === null) return false;
  const run = value as Record<string, unknown>;
  return (
    typeof run.guideId === 'string' &&
    typeof run.stepIndex === 'number' &&
    Number.isInteger(run.stepIndex) &&
    run.stepIndex >= 0 &&
    typeof run.savedAt === 'number' &&
    Number.isFinite(run.savedAt)
  );
}

export function loadResumableRun(content: Content, currentPath: string, now: number = Date.now()): RunState | null {
  const stored = readRun();
  if (stored === undefined) return null;

  const run = isRunState(stored) ? stored : null;
  // age is negative when the clock moved backwards; allow the same 30 minutes of skew
  const fresh = run !== null && Math.abs(now - run.savedAt) <= MAX_AGE_MS;
  const guide = run && fresh ? content.guides.find((g) => g.id === run.guideId) : undefined;
  const step = guide && run ? guide.steps[run.stepIndex] : undefined;

  if (!run || !guide || !step) {
    clearRun();
    return null;
  }

  // nearest path at or before the saved step; none means the run can resume on any page
  let anchor: string | undefined;
  for (let i = run.stepIndex; i >= 0 && anchor === undefined; i--) anchor = guide.steps[i]?.path;

  if (anchor !== undefined && !matchPath(anchor, currentPath)) {
    clearRun();
    return null;
  }
  return run;
}
