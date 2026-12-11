import { pathsOverlap } from '../routing/match-path';
import type { Content, Guide, Page, Step } from '../types';

type Item = Page | Guide | Step;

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
        !(step.path !== undefined && hiddenPages.some((page) => pathsOverlap(step.path as string, page.path))),
    );
  });

  return { pages, guides, reasons: content.reasons };
}
