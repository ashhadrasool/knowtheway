import { afterEach, describe, expect, it } from 'vitest';

describe('IIFE entry', () => {
  afterEach(() => {
    delete (globalThis as { KnowTheWay?: unknown }).KnowTheWay;
  });

  it('exposes the facade itself as the KnowTheWay global and registers the element', async () => {
    await import('../src/iife');
    const global = (globalThis as { KnowTheWay?: Record<string, unknown> }).KnowTheWay;
    expect(typeof global?.init).toBe('function');
    expect(typeof global?.routeChanged).toBe('function');
    expect(global).not.toHaveProperty('__setHighlighterForTests');
    expect(customElements.get('know-the-way')).toBeDefined();
  });
});
