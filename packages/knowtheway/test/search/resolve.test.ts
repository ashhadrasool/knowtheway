import { describe, it, expect, vi, afterEach } from 'vitest';
import { resolveQuestion, DEFAULT_MATCH_THRESHOLD, DEFAULT_MATCH_TIMEOUT_MS } from '../../src/search/resolve';
import type { Candidate } from '../../src/types';

const addVendor: Candidate = { id: 'add-vendor', kind: 'guide', title: 'Add a vendor', keywords: ['supplier'] };
const invoices: Candidate = { id: 'invoices', kind: 'page', title: 'Invoices', keywords: ['billing'] };
const candidates: Candidate[] = [addVendor, invoices];
const threshold = DEFAULT_MATCH_THRESHOLD;

afterEach(() => {
  vi.useRealTimers();
});

describe('resolveQuestion', () => {
  it('exports the defaults', () => {
    expect(DEFAULT_MATCH_THRESHOLD).toBe(0.5);
    expect(DEFAULT_MATCH_TIMEOUT_MS).toBe(8000);
  });

  it('returns why for why questions without calling match', async () => {
    const match = vi.fn();
    expect(await resolveQuestion('Why is Send disabled?', candidates, { match, threshold })).toEqual({ kind: 'why' });
    expect(match).not.toHaveBeenCalled();
  });

  it('uses keyword results when the top score meets the threshold', async () => {
    const match = vi.fn();
    const res = await resolveQuestion('add vendor', candidates, { match, threshold });
    expect(res).toEqual({ kind: 'results', source: 'keyword', results: [addVendor] });
    expect(match).not.toHaveBeenCalled();
  });

  it('limits keyword results to the top 5', async () => {
    const many: Candidate[] = Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, kind: 'guide', title: `Vendor ${i}`, keywords: [] }));
    const res = await resolveQuestion('vendor', many, { threshold });
    expect(res.kind).toBe('results');
    if (res.kind === 'results') expect(res.results.map((c) => c.id)).toEqual(['g0', 'g1', 'g2', 'g3', 'g4']);
  });

  it('asks match when below the threshold and returns the matched candidate', async () => {
    const match = vi.fn().mockResolvedValue('add-vendor');
    const res = await resolveQuestion('onboard a new company', candidates, { match, threshold });
    expect(res).toEqual({ kind: 'results', source: 'match', results: [addVendor] });
    expect(match).toHaveBeenCalledWith('onboard a new company', candidates, { history: [], path: '', visible: [] });
    expect(match.mock.calls[0]?.[1]).toBe(candidates);
  });

  it('returns none with keyword suggestions when match returns an unknown id', async () => {
    const match = vi.fn().mockResolvedValue('invented-id');
    const res = await resolveQuestion('vendor billing thing', candidates, { match, threshold: 0.99 });
    expect(res.kind).toBe('none');
    if (res.kind === 'none') expect(res.suggestions.map((c) => c.id)).toEqual(['add-vendor', 'invoices']);
  });

  it('returns none when match returns null', async () => {
    const match = vi.fn().mockResolvedValue(null);
    const res = await resolveQuestion('onboard a new company', candidates, { match, threshold });
    expect(res).toEqual({ kind: 'none', suggestions: [] });
  });

  it('returns none with keyword suggestions when match rejects', async () => {
    const match = vi.fn().mockRejectedValue(new Error('boom'));
    const res = await resolveQuestion('vendor billing thing', candidates, { match, threshold: 0.99 });
    expect(res.kind).toBe('none');
    if (res.kind === 'none') expect(res.suggestions.map((c) => c.id)).toEqual(['add-vendor', 'invoices']);
  });

  it('returns none when match throws synchronously', async () => {
    const match = vi.fn(() => {
      throw new Error('sync boom');
    });
    const res = await resolveQuestion('onboard a new company', candidates, { match: match as never, threshold });
    expect(res).toEqual({ kind: 'none', suggestions: [] });
  });

  it('gives up after the default timeout when match never resolves', async () => {
    vi.useFakeTimers();
    const match = vi.fn(() => new Promise<string | null>(() => {}));
    const pending = resolveQuestion('onboard a new company', candidates, { match, threshold });
    await vi.advanceTimersByTimeAsync(DEFAULT_MATCH_TIMEOUT_MS - 1);
    let settled = false;
    void pending.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ kind: 'none', suggestions: [] });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('honors a custom matchTimeoutMs', async () => {
    vi.useFakeTimers();
    const match = vi.fn(() => new Promise<string | null>(() => {}));
    const pending = resolveQuestion('onboard a new company', candidates, { match, threshold, matchTimeoutMs: 500 });
    await vi.advanceTimersByTimeAsync(500);
    expect(await pending).toEqual({ kind: 'none', suggestions: [] });
  });

  it('leaves no pending timers after match resolves', async () => {
    vi.useFakeTimers();
    const match = vi.fn().mockResolvedValue('add-vendor');
    const res = await resolveQuestion('onboard a new company', candidates, { match, threshold });
    expect(res.kind).toBe('results');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves no pending timers after match rejects', async () => {
    vi.useFakeTimers();
    const match = vi.fn().mockRejectedValue(new Error('boom'));
    await resolveQuestion('onboard a new company', candidates, { match, threshold });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('returns keyword results below the threshold when no match is provided', async () => {
    const res = await resolveQuestion('vendor billing thing', candidates, { threshold: 0.99 });
    expect(res.kind).toBe('results');
    if (res.kind === 'results') {
      expect(res.source).toBe('keyword');
      expect(res.results.map((c) => c.id)).toEqual(['add-vendor', 'invoices']);
    }
  });

  it('returns none when no match is provided and nothing matches', async () => {
    expect(await resolveQuestion('zzz', candidates, { threshold })).toEqual({ kind: 'none', suggestions: [] });
  });

  describe('with chat context', () => {
    const followUp = { history: [{ question: 'add vendor', shown: ['add-vendor'] }], path: '/vendors', visible: [] };

    it('passes the context to match', async () => {
      const match = vi.fn().mockResolvedValue(null);
      const context = { history: [], path: '/x', visible: [], activeGuide: { id: 'add-vendor', step: 1 } };
      await resolveQuestion('zzz', candidates, { match, threshold, context });
      expect(match).toHaveBeenCalledWith('zzz', candidates, context);
    });

    it('asks match first when there is history, even if keywords are confident', async () => {
      const match = vi.fn().mockResolvedValue('invoices');
      const res = await resolveQuestion('add vendor', candidates, { match, threshold, context: followUp });
      expect(res).toEqual({ kind: 'results', results: [invoices], source: 'match' });
      expect(match).toHaveBeenCalledOnce();
    });

    it('falls back to confident keyword results when the follow-up match returns null', async () => {
      const match = vi.fn().mockResolvedValue(null);
      const res = await resolveQuestion('add vendor', candidates, { match, threshold, context: followUp });
      expect(res).toEqual({ kind: 'results', source: 'keyword', results: [addVendor] });
    });

    it('falls back to weak keyword suggestions when the follow-up match returns an unknown id', async () => {
      const match = vi.fn().mockResolvedValue('nope');
      const res = await resolveQuestion('vendor billing thing', candidates, { match, threshold: 0.99, context: followUp });
      expect(res).toEqual({ kind: 'none', suggestions: [addVendor, invoices] });
      expect(match).toHaveBeenCalledOnce();
    });

    it('never asks match for a why question, even with history', async () => {
      const match = vi.fn();
      expect(await resolveQuestion('Why is Send disabled?', candidates, { match, threshold, context: followUp })).toEqual({ kind: 'why' });
      expect(match).not.toHaveBeenCalled();
    });
  });
});
