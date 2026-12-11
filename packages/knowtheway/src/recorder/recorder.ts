import { generalizePath } from '../routing/match-path';
import type { Guide, Step } from '../types';

const BADGE_MS = 2000;
const BADGE_TEXT = 'Not labeled';
const BADGE_STYLE =
  'position:fixed;z-index:2147483647;pointer-events:none;padding:2px 8px;border-radius:4px;' +
  'background:#b91c1c;color:#fff;font:12px/1.4 system-ui,sans-serif;';

const isWidget = (node: EventTarget): boolean => node instanceof Element && node.localName === 'know-the-way';

/** Turns clicks on `[data-guide]` elements into guide steps. Never alters or blocks the clicks, and uses no network. */
export class Recorder {
  readonly steps: Step[] = [];
  private active = false;
  private lastPath: string | null = null;
  private readonly badges = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly getPath: () => string,
    private readonly onChange?: () => void,
  ) {}

  start(): void {
    if (this.active) return;
    this.active = true;
    document.addEventListener('click', this.onClick, true);
  }

  stop(): Guide {
    if (this.active) {
      this.active = false;
      document.removeEventListener('click', this.onClick, true);
      for (const [badge, timer] of this.badges) {
        clearTimeout(timer);
        badge.remove();
      }
      this.badges.clear();
    }
    return this.toGuide();
  }

  toGuide(): Guide {
    return { id: 'recorded-guide', title: '', steps: [...this.steps] };
  }

  private readonly onClick = (e: MouseEvent): void => {
    if (e.composedPath().some(isWidget)) return;
    const target = e.target instanceof Element ? e.target.closest('[data-guide]') : null;
    const id = target?.getAttribute('data-guide');
    if (!id) {
      this.showBadge(e.clientX, e.clientY);
      return;
    }
    const path = generalizePath(this.getPath());
    const step: Step = { target: id, text: '', advanceOn: 'click' };
    if (path !== this.lastPath) step.path = path;
    this.lastPath = path;
    this.steps.push(step);
    this.onChange?.();
  };

  private showBadge(x: number, y: number): void {
    const badge = document.createElement('div');
    badge.className = 'ktw-unlabeled';
    badge.textContent = BADGE_TEXT;
    badge.style.cssText = `${BADGE_STYLE}left:${x + 8}px;top:${y + 8}px;`;
    document.body.append(badge);
    this.badges.set(
      badge,
      setTimeout(() => {
        badge.remove();
        this.badges.delete(badge);
      }, BADGE_MS),
    );
  }
}
