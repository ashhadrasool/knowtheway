import { driver, type Driver } from 'driver.js';

export interface PopoverSpec {
  text: string;
  index: number;
  total: number;
  showNext: boolean;
  showBack: boolean;
  onNext(): void;
  onBack(): void;
  onExit(): void;
}

export interface Highlighter {
  show(el: HTMLElement, spec: PopoverSpec): void;
  hide(): void;
}

/** Highlighter backed by driver.js. The runner owns Escape and step order, so driver.js only draws. */
export function createDriverHighlighter(): Highlighter {
  let instance: Driver | null = null;

  return {
    show(el, spec) {
      instance ??= driver({
        allowClose: true,
        overlayClickBehavior: 'none',
        allowKeyboardControl: false,
      });
      instance.highlight({
        element: el,
        popover: {
          description: spec.text,
          showProgress: true,
          progressText: `${spec.index + 1} of ${spec.total}`,
          showButtons: ['next', 'previous', 'close'],
          disableButtons: [],
          nextBtnText: 'Next',
          prevBtnText: 'Back',
          closeBtnLabel: 'Exit',
          onNextClick: () => spec.onNext(),
          onPrevClick: () => spec.onBack(),
          onCloseClick: () => spec.onExit(),
          onPopoverRender: (popover) => {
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
    hide() {
      instance?.destroy();
      instance = null;
    },
  };
}
