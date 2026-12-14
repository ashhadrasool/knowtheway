import type { Page as BrowserPage } from '@playwright/test';
import { visibleContent } from '../src/access/filter';
import { validateContent } from '../src/content/validate';
import { isPattern, matchPath } from '../src/routing/match-path';
import type { Content, Guide, Page, Step } from '../src/types';
import { appPathOf, appUrl, checkerBasePath } from './urls';

export interface CheckGuidesOptions {
  baseURL?: string;
  /**
   * Path the app is served under, such as '/app'. Step paths and a content path starting with '/' are
   * joined to it, and page URLs are matched with it removed. Default: the path part of `baseURL`.
   */
  basePath?: string;
  /** How long to wait for each target to become visible. Default 10000. */
  timeoutMs?: number;
  canSee?: (item: Page | Guide | Step) => boolean;
  /** Called once before any guide is checked. */
  login?: (page: BrowserPage) => Promise<void>;
  /** Also click every `click` step (including `testSkipClick` ones) and fill `next` steps from `inputs`. */
  clickThrough?: boolean;
  /** guideId -> step index (0-based) -> text typed into that step's target. */
  inputs?: Record<string, Record<number, string>>;
}

export interface GuideCheckResult {
  guideId: string;
  ok: boolean;
  /** 0-based index of the step that failed. */
  failedStep?: number;
  missingTarget?: string;
  /** Set when the content itself could not be loaded or is invalid. */
  error?: string;
}

const DEFAULT_TIMEOUT_MS = 10000;
const CONTENT_GUIDE_ID = '(content)';

const selectorFor = (target: string): string => `[data-guide="${target.replace(/["\\]/g, '\\$&')}"]`;

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

class StepFailure extends Error {
  constructor(readonly target: string) {
    super(`target "${target}" did not become visible`);
  }
}

async function loadContent(
  page: BrowserPage,
  content: Content | string,
  base: string,
  baseURL?: string,
): Promise<{ content?: Content; errors: string[] }> {
  let raw: unknown = content;
  if (typeof content === 'string') {
    try {
      const response = await page.request.get(appUrl(content, base, baseURL));
      if (!response.ok()) return { errors: [`could not load content from "${content}": HTTP ${response.status()}`] };
      raw = await response.json();
    } catch (err) {
      return { errors: [`could not load content from "${content}": ${errorText(err)}`] };
    }
  }
  const validated = validateContent(raw);
  return validated.errors.length > 0 ? { errors: validated.errors } : { content: validated.content, errors: [] };
}

class GuideChecker {
  constructor(
    private readonly page: BrowserPage,
    private readonly opts: CheckGuidesOptions,
    private readonly base: string,
  ) {}

  private get timeout(): number {
    return this.opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  private async goTo(path: string): Promise<void> {
    await this.page.goto(appUrl(path, this.base, this.opts.baseURL), { timeout: this.timeout });
  }

  private onPath(pattern: string): boolean {
    return matchPath(pattern, appPathOf(this.page.url(), this.base));
  }

  /** Pattern paths are never navigated to; they must be reached by an earlier click. */
  private async ensurePath(step: Step): Promise<void> {
    if (step.path === undefined || isPattern(step.path) || this.onPath(step.path)) return;
    await this.goTo(step.path);
  }

  private async visible(target: string) {
    const element = this.page.locator(selectorFor(target)).filter({ visible: true }).first();
    try {
      await element.waitFor({ state: 'visible', timeout: this.timeout });
    } catch {
      throw new StepFailure(target);
    }
    return element;
  }

  /** For an optional step: true when the next step's target shows first, so the step is skipped. */
  private async nextShowsFirst(step: Step, next: Step): Promise<boolean> {
    const own = this.page.locator(selectorFor(step.target)).filter({ visible: true });
    const after = this.page.locator(selectorFor(next.target)).filter({ visible: true });
    try {
      await own.or(after).first().waitFor({ state: 'visible', timeout: this.timeout });
    } catch {
      throw new StepFailure(step.target);
    }
    return (await after.count()) > 0;
  }

  private async click(target: string): Promise<void> {
    const element = await this.visible(target);
    try {
      await element.click({ timeout: this.timeout });
    } catch {
      throw new StepFailure(target);
    }
  }

  private async advance(guide: Guide, index: number, step: Step): Promise<boolean> {
    const { clickThrough, inputs } = this.opts;
    if (step.advanceOn === 'next') {
      const text = clickThrough ? inputs?.[guide.id]?.[index] : undefined;
      if (text !== undefined) await (await this.visible(step.target)).fill(text, { timeout: this.timeout });
      return true;
    }
    if (step.testSkipClick && !clickThrough) return false;
    await this.click(step.target);
    if (step.advanceOn.startsWith('appear:')) await this.visible(step.advanceOn.slice('appear:'.length));
    return true;
  }

  async check(guide: Guide): Promise<GuideCheckResult> {
    let index = 0;
    try {
      const first = guide.steps[0];
      if (first?.path !== undefined && !isPattern(first.path)) await this.goTo(first.path);
      for (; index < guide.steps.length; index++) {
        const step = guide.steps[index] as Step;
        await this.ensurePath(step);
        const next = guide.steps[index + 1];
        if (step.optional && next && (await this.nextShowsFirst(step, next))) continue;
        await this.visible(step.target);
        const isLast = index === guide.steps.length - 1;
        if (isLast && !this.opts.clickThrough) break;
        if (!(await this.advance(guide, index, step))) break;
      }
      return { guideId: guide.id, ok: true };
    } catch (err) {
      const failedTarget = err instanceof StepFailure ? err.target : guide.steps[index]?.target;
      const result: GuideCheckResult = { guideId: guide.id, ok: false, failedStep: index };
      if (failedTarget !== undefined) result.missingTarget = failedTarget;
      if (!(err instanceof StepFailure)) result.error = errorText(err);
      return result;
    }
  }
}

/**
 * Walks every guide the user can see in a real browser and checks that each step's target
 * becomes visible. Each guide is independent: a failure never stops the others.
 */
export async function checkGuides(
  page: BrowserPage,
  content: Content | string,
  opts: CheckGuidesOptions = {},
): Promise<GuideCheckResult[]> {
  const base = checkerBasePath(opts.baseURL, opts.basePath);
  const loaded = await loadContent(page, content, base, opts.baseURL);
  if (!loaded.content) {
    return loaded.errors.map((error) => ({ guideId: CONTENT_GUIDE_ID, ok: false, error }));
  }
  const guides = visibleContent(loaded.content, opts.canSee).guides;

  if (opts.login) await opts.login(page);

  const checker = new GuideChecker(page, opts, base);
  const results: GuideCheckResult[] = [];
  for (const guide of guides) results.push(await checker.check(guide));
  return results;
}
