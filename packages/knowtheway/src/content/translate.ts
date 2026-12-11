import type { Content } from '../types';

export function translateContent(content: Content, t?: (key: string) => string): Content {
  const tr = t ?? ((key: string) => key);
  const keywords = (list?: string[]) => (list ? { keywords: list.map(tr) } : {});
  return {
    pages: content.pages.map((page) => ({ ...page, title: tr(page.title), ...keywords(page.keywords) })),
    guides: content.guides.map((guide) => ({
      ...guide,
      title: tr(guide.title),
      ...keywords(guide.keywords),
      steps: guide.steps.map((step) => ({ ...step, text: tr(step.text) })),
    })),
    reasons: content.reasons.map((reason) => ({ ...reason, text: tr(reason.text) })),
  };
}
