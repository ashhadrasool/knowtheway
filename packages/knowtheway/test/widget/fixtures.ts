import { vi } from 'vitest';
import type { Highlighter, PopoverSpec } from '../../src/engine/highlighter';
import type { Content } from '../../src/types';

export const CONTENT: Content = {
  pages: [
    { id: 'vendors', path: '/vendors', title: 'Vendors', keywords: ['suppliers'] },
    { id: 'contacts', path: '/contacts', title: 'Contacts' },
  ],
  guides: [
    {
      id: 'add-vendor',
      title: 'Add a vendor',
      keywords: ['new vendor'],
      steps: [
        { path: '/vendors', target: 'vendor-add-btn', text: 'Click Add to start.', advanceOn: 'click' },
        { target: 'vendor-name-input', text: 'Type the vendor name.', advanceOn: 'next' },
        { target: 'vendor-save-btn', text: 'Click Save.', advanceOn: 'click' },
      ],
    },
    {
      id: 'add-contact',
      title: 'Add a contact',
      steps: [{ path: '/contacts', target: 'contact-add-btn', text: 'Click Add contact.', advanceOn: 'click' }],
    },
    {
      id: 'remove-vendor',
      title: 'Remove a vendor',
      requires: 'vendors.admin',
      steps: [{ path: '/vendors', target: 'vendor-remove-btn', text: 'Click Remove.', advanceOn: 'click' }],
    },
  ],
  reasons: [{ id: 'needs-contact', text: 'Add a primary contact first.', guide: 'add-contact' }],
};

export type FakeHighlighter = Highlighter & { shows: { el: HTMLElement; spec: PopoverSpec }[] };

export function fakeHighlighter(): FakeHighlighter {
  const shows: { el: HTMLElement; spec: PopoverSpec }[] = [];
  return {
    shows,
    show: vi.fn((el: HTMLElement, spec: PopoverSpec) => {
      shows.push({ el, spec });
    }),
    hide: vi.fn(),
  };
}

/** Adds a labeled element that jsdom reports as visible. */
export function addTarget(id: string, attrs: Record<string, string> = {}): HTMLButtonElement {
  const el = document.createElement('button');
  el.setAttribute('data-guide', id);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.getClientRects = () => [{}] as unknown as DOMRectList;
  el.scrollIntoView = vi.fn();
  document.body.appendChild(el);
  return el;
}

export const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

export function setPath(path: string): void {
  history.pushState({}, '', path);
}

export function widget(): ShadowRoot {
  const el = document.querySelector('know-the-way');
  if (!el?.shadowRoot) throw new Error('widget not rendered');
  return el.shadowRoot;
}

export function q<T extends Element = HTMLElement>(selector: string): T {
  const found = widget().querySelector<T>(selector);
  if (!found) throw new Error(`no ${selector} in widget`);
  return found;
}

export function buttonsByText(text: string): HTMLButtonElement[] {
  return [...widget().querySelectorAll('button')].filter((b) => b.textContent === text);
}

export function openPanel(): void {
  q<HTMLButtonElement>('.ktw-launcher').click();
}

export async function ask(question: string): Promise<void> {
  const input = q<HTMLInputElement>('.ktw-input');
  input.value = question;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await flush();
}

export function resultLabels(): string[] {
  return [...widget().querySelectorAll('.ktw-results button')].map((b) => b.textContent ?? '');
}

export function message(): string {
  return q('.ktw-message-text').textContent ?? '';
}
