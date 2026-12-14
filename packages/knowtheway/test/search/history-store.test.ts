import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendTurn, clearHistory, loadHistory, markOutcome, markPicked } from '../../src/search/history-store';

const KEY = 'ktw:history';
const MIN = 60 * 1000;

describe('history store', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  it('keeps the history where every tab of the site can read it', () => {
    appendTurn('q', ['g'], 1000);
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}').turns).toEqual([{ question: 'q', shown: ['g'] }]);
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('returns an empty history when nothing is stored', () => {
    expect(loadHistory()).toEqual([]);
  });

  it('appends turns oldest first and keeps the last 10', () => {
    for (let i = 0; i < 12; i++) appendTurn(`q${i}`, [`g${i}`], 1000);
    const turns = loadHistory(1000);
    expect(turns).toHaveLength(10);
    expect(turns[0]).toEqual({ question: 'q2', shown: ['g2'] });
    expect(turns[9]?.question).toBe('q11');
  });

  it('trims questions and cuts them to 500 characters', () => {
    appendTurn(`  ${'a'.repeat(600)}  `, [], 1000);
    expect(loadHistory(1000)[0]?.question).toBe('a'.repeat(500));
  });

  it('expires 30 minutes after the last change', () => {
    appendTurn('q', [], 0);
    expect(loadHistory(30 * MIN)).toHaveLength(1);
    expect(loadHistory(30 * MIN + 1)).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('allows the same 30 minutes when the clock moved backwards', () => {
    appendTurn('q', [], 30 * MIN);
    expect(loadHistory(0)).toHaveLength(1);
    expect(loadHistory(-1)).toEqual([]);
  });

  it('drops malformed data and removes the key', () => {
    localStorage.setItem(KEY, '{"turns":[{"question":1}],"savedAt":0}');
    expect(loadHistory(0)).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
    localStorage.setItem(KEY, '{"turns":[{"question":"q","shown":[],"outcome":"maybe"}],"savedAt":0}');
    expect(loadHistory(0)).toEqual([]);
    localStorage.setItem(KEY, 'not json');
    expect(loadHistory(0)).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('marks a pick on the latest turn that showed it', () => {
    appendTurn('a', ['x', 'y'], 0);
    appendTurn('b', ['y'], 0);
    markPicked('x', 0);
    expect(loadHistory(0).map((t) => t.picked)).toEqual(['x', undefined]);
  });

  it('clears an earlier outcome when the same turn is picked again', () => {
    appendTurn('a', ['g'], 0);
    markPicked('g', 0);
    markOutcome('g', 'stopped', 0);
    markPicked('g', 0);
    expect(loadHistory(0)[0]).toEqual({ question: 'a', shown: ['g'], picked: 'g' });
  });

  it('marks the outcome on the latest open pick only', () => {
    appendTurn('a', ['g'], 0);
    markPicked('g', 0);
    markOutcome('g', 'stopped', 0);
    appendTurn('b', ['g'], 0);
    markPicked('g', 0);
    markOutcome('g', 'finished', 0);
    markOutcome('g', 'stopped', 0);
    expect(loadHistory(0).map((t) => t.outcome)).toEqual(['stopped', 'finished']);
  });

  it('refreshes the expiry window on every change', () => {
    appendTurn('a', ['g'], 0);
    markPicked('g', 20 * MIN);
    expect(loadHistory(45 * MIN)).toHaveLength(1);
  });

  it('keeps working when storage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => appendTurn('q', [], 0)).not.toThrow();
    expect(() => markPicked('q', 0)).not.toThrow();
    expect(loadHistory(0)).toEqual([]);
  });

  it('keeps working when reading storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(loadHistory(0)).toEqual([]);
    expect(() => clearHistory()).not.toThrow();
  });

  it('clears the history', () => {
    appendTurn('q', [], 0);
    clearHistory();
    expect(loadHistory(0)).toEqual([]);
  });
});
