import { driver, type Driver } from 'driver.js';
import { allowLinkedPanels } from './linked-panels';

export interface PopoverSpec {
  text: string;
  index: number;
  total: number;
  showNext: boolean;
  showBack: boolean;
  /** Translated button labels and progress text, such as "2 of 3". */
  labels: { next: string; back: string; exit: string; progress: string };
  onNext(): void;
  onBack(): void;
  onExit(): void;
}

export interface Highlighter {
  show(el: HTMLElement, spec: PopoverSpec): void;
  hide(): void;
  /** Redraws the highlight after the control moved. */
  refresh?(): void;
}

/** Highlighter backed by driver.js. The runner owns Escape and step order, so driver.js only draws. */
export function createDriverHighlighter(): Highlighter {
  let instance: Driver | null = null;
  let releasePanels: (() => void) | null = null;

  return {
    show(el, spec) {
      releasePanels?.();
      releasePanels = allowLinkedPanels(el);
      instance ??= driver({
        allowClose: true,
        overlayClickBehavior: 'none',
        allowKeyboardControl: false,
      });
      instance.highlight({
        element: el,
        popover: {
          // driver.js writes description as HTML; pass a placeholder and set plain text on render
          description: ' ',
          showProgress: true,
          progressText: spec.labels.progress,
          showButtons: ['next', 'previous', 'close'],
          disableButtons: [],
          nextBtnText: spec.labels.next,
          prevBtnText: spec.labels.back,
          closeBtnLabel: spec.labels.exit,
          onNextClick: () => spec.onNext(),
          onPrevClick: () => spec.onBack(),
          onCloseClick: () => spec.onExit(),
          onPopoverRender: (popover) => {
            popover.description.textContent = spec.text;
            popover.description.style.display = '';
            // single-element highlights have no tour context, so set button state explicitly
            popover.nextButton.style.display = spec.showNext ? '' : 'none';
            popover.previousButton.style.display = spec.showBack ? '' : 'none';
            popover.nextButton.disabled = false;
            popover.previousButton.disabled = false;
            popover.closeButton.style.display = '';
            popover.footer.style.display = '';
          },
        },
      });
    },
    refresh() {
      instance?.refresh();
    },
    hide() {
      releasePanels?.();
      releasePanels = null;
      instance?.destroy();
      instance = null;
    },
  };
}
