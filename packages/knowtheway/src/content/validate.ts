import { isPattern } from '../routing/match-path';
import type { AdvanceOn, Content, Guide, Page, Reason, Step } from '../types';

type Raw = Record<string, unknown>;

function isObject(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isAdvanceOn(value: unknown): value is AdvanceOn {
  return value === 'click' || value === 'next' || (typeof value === 'string' && /^appear:.+/.test(value));
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function label(raw: unknown, kind: string, index: number): string {
  return isObject(raw) && isNonEmptyString(raw.id) ? `${kind} "${raw.id}"` : `${kind} #${index}`;
}

function copyOptional(target: Raw, source: Raw, keys: string[]): string | null {
  for (const key of keys) {
    const value = source[key];
    if (value === undefined) continue;
    if (key === 'keywords' ? !isStringArray(value) : key === 'testSkipClick' || key === 'optional' ? typeof value !== 'boolean' : !isNonEmptyString(value)) {
      return `invalid "${key}"`;
    }
    target[key] = value;
  }
  return null;
}

function parseStep(raw: unknown, index: number): { step?: Step; error?: string } {
  const where = `step ${index + 1}`;
  if (!isObject(raw)) return { error: `${where} is not an object` };
  if (!isNonEmptyString(raw.target)) return { error: `${where} is missing "target"` };
  if (!isNonEmptyString(raw.text)) return { error: `${where} is missing "text"` };
  if (!isAdvanceOn(raw.advanceOn)) return { error: `${where} has invalid advanceOn ${JSON.stringify(raw.advanceOn)}` };
  const step: Raw = { target: raw.target, text: raw.text, advanceOn: raw.advanceOn };
  const bad = copyOptional(step, raw, ['path', 'requires', 'testSkipClick', 'optional']);
  if (bad) return { error: `${where} has ${bad}` };
  return { step: step as unknown as Step };
}

function parseGuide(raw: unknown, index: number, seen: Set<string>): { guide?: Guide; error?: string } {
  const name = label(raw, 'guide', index);
  if (!isObject(raw)) return { error: `${name} is not an object, dropped` };
  if (!isNonEmptyString(raw.id)) return { error: `${name} is missing "id", dropped` };
  if (seen.has(raw.id)) return { error: `duplicate guide id "${raw.id}", dropped` };
  if (!isNonEmptyString(raw.title)) return { error: `${name} is missing "title", dropped` };
  if (!Array.isArray(raw.steps) || raw.steps.length === 0) return { error: `${name} has no steps, dropped` };

  const steps: Step[] = [];
  for (let i = 0; i < raw.steps.length; i++) {
    const parsed = parseStep(raw.steps[i], i);
    if (parsed.error) return { error: `${name}: ${parsed.error}, dropped` };
    steps.push(parsed.step as Step);
  }
  const first = steps[0]?.path;
  if (first !== undefined && isPattern(first)) {
    return { error: `${name}: first step path is a pattern ("${first}"), dropped` };
  }

  const guide: Raw = { id: raw.id, title: raw.title };
  const bad = copyOptional(guide, raw, ['keywords', 'requires']);
  if (bad) return { error: `${name} has ${bad}, dropped` };
  guide.steps = steps;
  return { guide: guide as unknown as Guide };
}

function parsePage(raw: unknown, index: number, seen: Set<string>): { page?: Page; error?: string } {
  const name = label(raw, 'page', index);
  if (!isObject(raw)) return { error: `${name} is not an object, dropped` };
  if (!isNonEmptyString(raw.id)) return { error: `${name} is missing "id", dropped` };
  if (seen.has(raw.id)) return { error: `duplicate page id "${raw.id}", dropped` };
  if (!isNonEmptyString(raw.path)) return { error: `${name} is missing "path", dropped` };
  if (!isNonEmptyString(raw.title)) return { error: `${name} is missing "title", dropped` };
  const page: Raw = { id: raw.id, path: raw.path, title: raw.title };
  const bad = copyOptional(page, raw, ['keywords', 'requires']);
  if (bad) return { error: `${name} has ${bad}, dropped` };
  return { page: page as unknown as Page };
}

function parseReason(raw: unknown, index: number, seen: Set<string>, guideIds: Set<string>, errors: string[]): Reason | null {
  const name = label(raw, 'reason', index);
  if (!isObject(raw)) {
    errors.push(`${name} is not an object, dropped`);
    return null;
  }
  if (!isNonEmptyString(raw.id)) {
    errors.push(`${name} is missing "id", dropped`);
    return null;
  }
  if (seen.has(raw.id)) {
    errors.push(`duplicate reason id "${raw.id}", dropped`);
    return null;
  }
  if (!isNonEmptyString(raw.text)) {
    errors.push(`${name} is missing "text", dropped`);
    return null;
  }
  const reason: Reason = { id: raw.id, text: raw.text };
  if (raw.guide !== undefined) {
    if (typeof raw.guide === 'string' && guideIds.has(raw.guide)) {
      reason.guide = raw.guide;
    } else {
      errors.push(`${name} refers to unknown guide ${JSON.stringify(raw.guide)}, reference removed`);
    }
  }
  return reason;
}

export function validateContent(raw: unknown): { content: Content; errors: string[] } {
  const content: Content = { pages: [], guides: [], reasons: [] };
  const errors: string[] = [];
  if (!isObject(raw)) {
    errors.push('content must be an object with "pages", "guides" and "reasons"');
    return { content, errors };
  }

  for (const key of ['pages', 'guides', 'reasons']) {
    if (raw[key] !== undefined && !Array.isArray(raw[key])) errors.push(`"${key}" must be an array, ignored`);
  }

  const pageIds = new Set<string>();
  listOf(raw.pages).forEach((item, i) => {
    const { page, error } = parsePage(item, i, pageIds);
    if (page) {
      pageIds.add(page.id);
      content.pages.push(page);
    } else if (error) errors.push(error);
  });

  const guideIds = new Set<string>();
  listOf(raw.guides).forEach((item, i) => {
    const { guide, error } = parseGuide(item, i, guideIds);
    if (guide) {
      guideIds.add(guide.id);
      content.guides.push(guide);
    } else if (error) errors.push(error);
  });

  const reasonIds = new Set<string>();
  listOf(raw.reasons).forEach((item, i) => {
    const reason = parseReason(item, i, reasonIds, guideIds, errors);
    if (reason) {
      reasonIds.add(reason.id);
      content.reasons.push(reason);
    }
  });

  return { content, errors };
}
