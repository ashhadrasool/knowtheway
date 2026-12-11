import type { Highlighter } from '../engine/highlighter';

let highlighterOverride: Highlighter | null = null;

/** Replaces the driver.js highlighter in tests. Pass null to restore it. Not part of the public entry. */
export function __setHighlighterForTests(highlighter: Highlighter | null): void {
  highlighterOverride = highlighter;
}

export function highlighterForTests(): Highlighter | null {
  return highlighterOverride;
}
