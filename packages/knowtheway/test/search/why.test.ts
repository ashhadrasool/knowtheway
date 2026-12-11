import { describe, it, expect } from 'vitest';
import { isWhyQuestion, DEFAULT_WHY_PHRASES } from '../../src/search/why';

describe('isWhyQuestion', () => {
  it('detects default phrases', () => {
    expect(isWhyQuestion('Why is Send disabled?')).toBe(true);
    expect(isWhyQuestion('how do I add a vendor')).toBe(false);
  });
  it('uses custom phrases instead of defaults', () => {
    expect(isWhyQuestion('Pourquoi ce bouton', ['pourquoi'])).toBe(true);
    expect(isWhyQuestion('why is', ['pourquoi'])).toBe(false);
  });
  it('exposes the default list', () => {
    expect(DEFAULT_WHY_PHRASES).toEqual(['why is', 'why can\'t i', 'why cant i', 'why is it disabled', 'greyed out', 'grayed out', 'disabled']);
  });
});
