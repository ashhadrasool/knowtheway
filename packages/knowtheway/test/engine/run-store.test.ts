import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearRun, loadResumableRun, saveRun } from '../../src/engine/run-store';
import type { Content } from '../../src/types';

const KEY = 'ktw:run';
const MIN = 60 * 1000;
const NOW = 1_700_000_000_000;

const content: Content = {
  pages: [],
  reasons: [],
  guides: [
    {
      id: 'invite',
      title: 'Invite',
      steps: [
        { path: '/vendors', target: 'a', text: 'a', advanceOn: 'click' },
        { target: 'b', text: 'b', advanceOn: 'click' },
        { path: '/vendors/:id', target: 'c', text: 'c', advanceOn: 'click' },
      ],
    },
    {
      id: 'free',
      title: 'Free',
      steps: [
        { target: 'a', text: 'a', advanceOn: 'click' },
        { target: 'b', text: 'b', advanceOn: 'click' },
      ],
    },
  ],
};

function stored(value: unknown): void {
  sessionStorage.setItem(KEY, JSON.stringify(value));
}

describe('run-store', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('saves then loads on a matching path', () => {
    saveRun({ guideId: 'invite', stepIndex: 0 }, NOW);
    expect(loadResumableRun(content, '/vendors', NOW + MIN)).toEqual({ guideId: 'invite', stepIndex: 0, savedAt: NOW });
  });

  it('uses the key ktw:run', () => {
    saveRun({ guideId: 'invite', stepIndex: 0 }, NOW);
    expect(sessionStorage.getItem(KEY)).not.toBeNull();
  });

  it('clearRun removes the saved state', () => {
    saveRun({ guideId: 'invite', stepIndex: 0 }, NOW);
    clearRun();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('drops state older than 30 minutes and clears storage', () => {
    saveRun({ guideId: 'invite', stepIndex: 0 }, NOW);
    expect(loadResumableRun(content, '/vendors', NOW + 30 * MIN + 1)).toBeNull();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('keeps state at exactly 30 minutes', () => {
    saveRun({ guideId: 'invite', stepIndex: 0 }, NOW);
    expect(loadResumableRun(content, '/vendors', NOW + 30 * MIN)).not.toBeNull();
  });

  it('accepts a savedAt up to 30 minutes in the future', () => {
    saveRun({ guideId: 'invite', stepIndex: 0 }, NOW + 30 * MIN);
    expect(loadResumableRun(content, '/vendors', NOW)).not.toBeNull();
  });

  it('drops a savedAt more than 30 minutes in the future', () => {
    saveRun({ guideId: 'invite', stepIndex: 0 }, NOW + 30 * MIN + 1);
    expect(loadResumableRun(content, '/vendors', NOW)).toBeNull();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('drops a guide id that is not in content', () => {
    saveRun({ guideId: 'gone', stepIndex: 0 }, NOW);
    expect(loadResumableRun(content, '/vendors', NOW)).toBeNull();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('drops a stepIndex past the last step', () => {
    saveRun({ guideId: 'invite', stepIndex: 3 }, NOW);
    expect(loadResumableRun(content, '/vendors', NOW)).toBeNull();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('matches against the step own path', () => {
    saveRun({ guideId: 'invite', stepIndex: 2 }, NOW);
    expect(loadResumableRun(content, '/vendors/42', NOW)).not.toBeNull();
  });

  it('matches against the nearest earlier step path when the step has none', () => {
    saveRun({ guideId: 'invite', stepIndex: 1 }, NOW);
    expect(loadResumableRun(content, '/vendors', NOW)).not.toBeNull();
  });

  it('is resumable on any path when no step up to the index has a path', () => {
    saveRun({ guideId: 'free', stepIndex: 1 }, NOW);
    expect(loadResumableRun(content, '/anywhere/at/all', NOW)).not.toBeNull();
  });

  it('drops state on a path mismatch and clears storage', () => {
    saveRun({ guideId: 'invite', stepIndex: 1 }, NOW);
    expect(loadResumableRun(content, '/settings', NOW)).toBeNull();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('resumes on the next page only when the step that lives there was saved', () => {
    // a guide moving from /vendors to /vendors/42 must save step 2 before the page changes
    saveRun({ guideId: 'invite', stepIndex: 2 }, NOW);
    expect(loadResumableRun(content, '/vendors/42', NOW)).toMatchObject({ stepIndex: 2 });
    saveRun({ guideId: 'invite', stepIndex: 1 }, NOW);
    expect(loadResumableRun(content, '/vendors/42', NOW)).toBeNull();
  });

  it('returns null without throwing on corrupt JSON', () => {
    sessionStorage.setItem(KEY, '{not json');
    expect(loadResumableRun(content, '/vendors', NOW)).toBeNull();
  });

  it.each([
    ['null', null],
    ['non-object', 'x'],
    ['guideId not a string', { guideId: 1, stepIndex: 0, savedAt: NOW }],
    ['negative stepIndex', { guideId: 'invite', stepIndex: -1, savedAt: NOW }],
    ['fractional stepIndex', { guideId: 'invite', stepIndex: 0.5, savedAt: NOW }],
    ['string stepIndex', { guideId: 'invite', stepIndex: '0', savedAt: NOW }],
    ['missing savedAt', { guideId: 'invite', stepIndex: 0 }],
    ['non-finite savedAt', { guideId: 'invite', stepIndex: 0, savedAt: null }],
  ])('clears and returns null for a bad stored shape: %s', (_name, value) => {
    stored(value);
    expect(loadResumableRun(content, '/vendors', NOW)).toBeNull();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('does not throw when sessionStorage throws', () => {
    const boom = () => {
      throw new Error('denied');
    };
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(boom);
    expect(() => saveRun({ guideId: 'invite', stepIndex: 0 }, NOW)).not.toThrow();
    expect(() => clearRun()).not.toThrow();
    expect(loadResumableRun(content, '/vendors', NOW)).toBeNull();
  });
});
