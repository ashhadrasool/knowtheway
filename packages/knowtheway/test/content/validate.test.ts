import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateContent } from '../../src/content/validate';

type Loose = { id: string; title: string; steps: Record<string, unknown>[] };
type Sample = { pages: unknown[]; guides: Loose[]; reasons: Record<string, unknown>[] };

function sample(): Sample {
  return {
    pages: [{ id: 'vendors', path: '/vendors', title: 'Vendors', keywords: ['suppliers'] }],
    guides: [
      {
        id: 'add-vendor',
        title: 'Add a vendor',
        steps: [
          { path: '/vendors', target: '[data-guide-target="add"]', text: 'Click Add', advanceOn: 'click' },
          { target: '[data-guide-target="name"]', text: 'Enter a name', advanceOn: 'next' },
          { target: '[data-guide-target="save"]', text: 'Save', advanceOn: 'click' },
        ],
      },
    ],
    reasons: [
      { id: 'no-access', text: 'You do not have access', guide: 'add-vendor' },
      { id: 'read-only', text: 'Read-only account' },
    ],
  };
}

describe('validateContent', () => {
  it('accepts a valid sample unchanged', () => {
    const input = sample();
    const { content, errors } = validateContent(input);
    expect(errors).toEqual([]);
    expect(content).toEqual(input);
  });

  it('returns empty content and one error when raw is not an object', () => {
    const { content, errors } = validateContent('nope');
    expect(content).toEqual({ pages: [], guides: [], reasons: [] });
    expect(errors).toHaveLength(1);
  });

  it('drops a duplicate guide id', () => {
    const input = sample();
    input.guides.push({ ...input.guides[0]! });
    const { content, errors } = validateContent(input);
    expect(content.guides).toHaveLength(1);
    expect(errors.some((e) => e.includes('duplicate guide id "add-vendor"'))).toBe(true);
  });

  it('drops a guide with an invalid advanceOn', () => {
    const input = sample();
    input.guides[0]!.steps[1]!.advanceOn = 'hover';
    const { content, errors } = validateContent(input);
    expect(content.guides).toHaveLength(0);
    expect(errors.some((e) => e.includes('add-vendor'))).toBe(true);
  });

  it('accepts advanceOn appear:<id>', () => {
    const input = sample();
    input.guides[0]!.steps[1]!.advanceOn = 'appear:vendor-dialog';
    const { content, errors } = validateContent(input);
    expect(errors).toEqual([]);
    expect(content.guides).toHaveLength(1);
  });

  it('drops a guide whose first step path is a pattern', () => {
    const input = sample();
    input.guides[0]!.steps[0]!.path = '/vendors/:id';
    const { content, errors } = validateContent(input);
    expect(content.guides).toHaveLength(0);
    expect(errors.some((e) => e.includes('first step path is a pattern'))).toBe(true);
  });

  it('accepts a pattern path on a later step', () => {
    const input = sample();
    input.guides[0]!.steps[1]!.path = '/vendors/:id';
    const { content, errors } = validateContent(input);
    expect(errors).toEqual([]);
    expect(content.guides).toHaveLength(1);
  });

  it('keeps a reason but removes an unknown guide reference', () => {
    const input = sample();
    input.reasons[0]!.guide = 'missing';
    const { content, errors } = validateContent(input);
    expect(content.reasons).toHaveLength(2);
    expect(content.reasons[0]).not.toHaveProperty('guide');
    expect(errors.some((e) => e.includes('unknown guide "missing"'))).toBe(true);
  });

  it('keeps optional: true on a step', () => {
    const input = sample();
    input.guides[0]!.steps[0]!.optional = true;
    const { content, errors } = validateContent(input);
    expect(errors).toEqual([]);
    expect(content.guides[0]?.steps[0]?.optional).toBe(true);
  });

  it('drops a guide whose step has a non-boolean optional', () => {
    const input = sample();
    input.guides[0]!.steps[0]!.optional = 'yes';
    const { content, errors } = validateContent(input);
    expect(content.guides).toHaveLength(0);
    expect(errors.some((e) => e.includes('invalid "optional"'))).toBe(true);
  });

  it('drops a guide with zero steps', () => {
    const input = sample();
    input.guides[0]!.steps = [];
    const { content, errors } = validateContent(input);
    expect(content.guides).toHaveLength(0);
    expect(errors.some((e) => e.includes('add-vendor'))).toBe(true);
  });
});

describe('knowtheway.schema.json', () => {
  it('parses and has the expected $id', () => {
    const schema = JSON.parse(readFileSync(resolve(process.cwd(), 'schema/knowtheway.schema.json'), 'utf8'));
    expect(schema.$id).toBe('https://unpkg.com/knowtheway/schema/knowtheway.schema.json');
  });

  it('allows a boolean optional on a step', () => {
    const schema = JSON.parse(readFileSync(resolve(process.cwd(), 'schema/knowtheway.schema.json'), 'utf8'));
    const text = JSON.stringify(schema);
    expect(text).toContain('"optional":{"type":"boolean"');
  });
});
