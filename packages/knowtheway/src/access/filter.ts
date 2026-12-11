import { isPattern, matchPath } from '../routing/match-path';
import type { Content, Guide, Page, Step } from '../types';

type Item = Page | Guide | Step;

function pageCoversStep(page: Page, stepPath: string): boolean {
  if (isPattern(stepPath)) return page.path === stepPath;
  return matchPath(page.path, stepPath);
}

export function visibleContent(content: Content, canSee?: (item: Item) => boolean): Content {
  if (!canSee) return content;

  const safe = (item: Item): boolean => {
    try {
      return canSee(item) === true;
    } catch {
      return false;
    }
  };

  const pages = content.pages.filter(safe);
  const hiddenPages = content.pages.filter((page) => !pages.includes(page));

  const guides = content.guides.filter((guide) => {
    if (!safe(guide)) return false;
    return guide.steps.every(
      (step) =>
        safe(step) &&
        !(step.path !== undefined && hiddenPages.some((page) => pageCoversStep(page, step.path as string))),
    );
  });

  return { pages, guides, reasons: content.reasons };
}
