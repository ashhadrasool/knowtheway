import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KnowTheWay } from '../../src/index';
import { __setHighlighterForTests } from '../../src/internal/test-hooks';
import type { Content, KnowTheWayConfig } from '../../src/types';
import {
  CONTENT,
  type FakeHighlighter,
  addTarget,
  ask,
  buttonsByText,
  fakeHighlighter,
  flush,
  message,
  openPanel,
  q,
  resultLabels,
  setPath,
  widget,
} from './fixtures';
import { fireToggle, stubPopoverApi } from '../dom/popover-stub';

let highlighter: FakeHighlighter;
let navigate: ReturnType<typeof vi.fn<(path: string) => void>>;

async function init(extra: Partial<KnowTheWayConfig> = {}, guides: Content = CONTENT) {
  return KnowTheWay.init({ settleMs: 0, guides, navigate, timeoutMs: 50, ...extra });
}

beforeEach(() => {
  document.body.innerHTML = '<know-the-way></know-the-way>';
  sessionStorage.clear();
  localStorage.clear();
  setPath('/');
  highlighter = fakeHighlighter();
  __setHighlighterForTests(highlighter);
  navigate = vi.fn((path: string) => setPath(path));
});

afterEach(() => {
  KnowTheWay.destroy();
  __setHighlighterForTests(null);
});

describe('<know-the-way>', () => {
  it('opens the panel from its button and focuses the search input', async () => {
    await init();
    const launcher = q<HTMLButtonElement>('.ktw-launcher');
    expect(q('.ktw-panel').hidden).toBe(true);
    expect(launcher.disabled).toBe(false);
    expect(launcher.getAttribute('aria-disabled')).toBe('false');

    openPanel();

    expect(q('.ktw-panel').hidden).toBe(false);
    expect(launcher.getAttribute('aria-expanded')).toBe('true');
    expect(widget().activeElement).toBe(q('.ktw-input'));
  });

  it('keeps the panel open on Escape while an IME is composing', async () => {
    await init();
    openPanel();
    q('.ktw-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }));
    expect(q('.ktw-panel').hidden).toBe(false);
  });

  it('closes the panel on Escape and returns focus to the button', async () => {
    await init();
    openPanel();
    q('.ktw-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(q('.ktw-panel').hidden).toBe(true);
    expect(widget().activeElement).toBe(q('.ktw-launcher'));
  });

  it('lists guides by title and pages as "Go to <title>"', async () => {
    await init();
    openPanel();
    await ask('add vendor');
    expect(resultLabels()).toContain('Add a vendor');
    await ask('suppliers');
    expect(resultLabels()).toEqual(['Go to Vendors']);
  });

  it('starts the runner when a guide result is clicked', async () => {
    addTarget('vendor-add-btn');
    await init();
    openPanel();
    await ask('add vendor');
    buttonsByText('Add a vendor')[0]?.click();
    await flush();

    expect(navigate).toHaveBeenCalledWith('/vendors');
    expect(highlighter.shows).toHaveLength(1);
    expect(highlighter.shows[0]?.spec.text).toBe('Click Add to start.');
    expect(q('.ktw-panel').hidden).toBe(true);
  });

  it('navigates when a page result is clicked', async () => {
    await init();
    openPanel();
    await ask('suppliers');
    buttonsByText('Go to Vendors')[0]?.click();
    expect(navigate).toHaveBeenCalledWith('/vendors');
  });

  it('never lists a guide hidden by canSee', async () => {
    await init({ canSee: (item) => !('requires' in item && item.requires === 'vendors.admin') });
    openPanel();
    await ask('remove vendor');
    expect(resultLabels()).not.toContain('Remove a vendor');
  });

  it('announces each step in a polite live region', async () => {
    addTarget('vendor-add-btn');
    await init();
    await KnowTheWay.start('add-vendor');
    const live = q('[aria-live="polite"]');
    expect(live.textContent).toBe('Step 1 of 3: Click Add to start.');
  });

  it('renders content strings as plain text', async () => {
    const title = '<img src=x onerror=alert(1)>';
    const guides: Content = {
      ...CONTENT,
      guides: [{ id: 'xss', title, steps: [{ target: 'x', text: 'x', advanceOn: 'next' }] }],
    };
    await init({}, guides);
    openPanel();
    await ask('img');
    expect(resultLabels()).toEqual([title]);
    expect(widget().querySelector('img')).toBeNull();
  });

  it('uses t for widget strings', async () => {
    const t = (key: string) => (key === 'ktw.search.placeholder' ? 'Fragen Sie' : key);
    await init({ t });
    expect(q<HTMLInputElement>('.ktw-input').placeholder).toBe('Fragen Sie');
    expect(buttonsByText("Why can't I click this?")).toHaveLength(1);
  });

  it('shows "I couldn\'t find that" when nothing matches', async () => {
    await init();
    openPanel();
    await ask('zebra');
    expect(message()).toBe("I couldn't find that.");
    expect(resultLabels()).toEqual([]);
  });

  describe('why mode', () => {
    it('shows the reason and a Show me button that starts its guide', async () => {
      const disabled = addTarget('vendor-add-btn', { 'data-guide-disabled-reason': 'needs-contact' });
      disabled.disabled = true;
      addTarget('contact-add-btn');
      await init();
      openPanel();
      buttonsByText("Why can't I click this?")[0]?.click();
      const hostClick = vi.fn();
      document.addEventListener('click', hostClick);

      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      disabled.dispatchEvent(click);

      expect(click.defaultPrevented).toBe(true);
      expect(hostClick).not.toHaveBeenCalled();
      expect(message()).toBe('Add a primary contact first.');
      buttonsByText('Show me')[0]?.click();
      await flush();
      expect(navigate).toHaveBeenCalledWith('/contacts');
      expect(highlighter.shows[0]?.spec.text).toBe('Click Add contact.');
      document.removeEventListener('click', hostClick);
    });

    it('resolves on pointerdown for disabled controls, which get no click', async () => {
      const disabled = addTarget('vendor-add-btn', { 'data-guide-disabled-reason': 'needs-contact' });
      disabled.disabled = true;
      await init();
      openPanel();
      await ask("why can't I add a vendor");
      disabled.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
      expect(message()).toBe('Add a primary contact first.');
    });

    it('resolves on pointerdown on an element inside a disabled button and leaves why mode', async () => {
      const disabled = addTarget('vendor-add-btn', { 'data-guide-disabled-reason': 'needs-contact' });
      disabled.disabled = true;
      const label = document.createElement('span');
      label.textContent = 'Add';
      disabled.appendChild(label);
      await init();
      openPanel();
      buttonsByText("Why can't I click this?")[0]?.click();

      label.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
      expect(message()).toBe('Add a primary contact first.');
      expect(document.documentElement.classList.contains('ktw-why-mode')).toBe(false);
    });

    it('omits Show me when the reason guide is hidden', async () => {
      const disabled = addTarget('vendor-add-btn', { 'data-guide-disabled-reason': 'needs-contact' });
      await init({ canSee: (item) => !('id' in item && item.id === 'add-contact') });
      openPanel();
      buttonsByText("Why can't I click this?")[0]?.click();
      disabled.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(message()).toBe('Add a primary contact first.');
      expect(buttonsByText('Show me')).toHaveLength(0);
    });

    it('shows the default text for a control without a reason', async () => {
      const plain = addTarget('vendor-save-btn');
      await init();
      openPanel();
      buttonsByText("Why can't I click this?")[0]?.click();
      plain.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(message()).toBe('No reason was provided for this control.');
    });

    it('stays in why mode on Escape while an IME is composing', async () => {
      await init();
      openPanel();
      buttonsByText("Why can't I click this?")[0]?.click();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }));
      expect(document.documentElement.classList.contains('ktw-why-mode')).toBe(true);
    });

    it('is cancelled by Escape and lets the next click through', async () => {
      const plain = addTarget('vendor-save-btn');
      const hostClick = vi.fn();
      plain.addEventListener('click', hostClick);
      await init();
      openPanel();
      buttonsByText("Why can't I click this?")[0]?.click();
      expect(document.documentElement.classList.contains('ktw-why-mode')).toBe(true);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(document.documentElement.classList.contains('ktw-why-mode')).toBe(false);
      plain.click();
      expect(hostClick).toHaveBeenCalledTimes(1);
    });
  });

  describe('runner states', () => {
    it('offers Retry and Exit when a step target is missing', async () => {
      await init({ timeoutMs: 10 });
      await KnowTheWay.start('add-vendor');
      expect(q('.ktw-panel').hidden).toBe(false);
      expect(message()).toBe("This step isn't available right now");

      addTarget('vendor-add-btn');
      buttonsByText('Retry')[0]?.click();
      await flush();
      expect(highlighter.shows).toHaveLength(1);
      expect(buttonsByText('Retry')).toHaveLength(0);
    });

    it('Exit ends the guide from the missing message', async () => {
      await init({ timeoutMs: 10 });
      await KnowTheWay.start('add-vendor');
      buttonsByText('Exit')[0]?.click();
      expect(buttonsByText('Exit')).toHaveLength(0);
      expect(sessionStorage.getItem('ktw:run')).toBeNull();
    });

    it('offers Resume and Exit when the route changes away mid-guide', async () => {
      const target = addTarget('vendor-add-btn');
      await init();
      await KnowTheWay.start('add-vendor');
      target.remove();
      setPath('/contacts');
      KnowTheWay.routeChanged();
      expect(buttonsByText('Resume')).toHaveLength(1);
      expect(buttonsByText('Exit')).toHaveLength(1);

      addTarget('vendor-add-btn');
      buttonsByText('Resume')[0]?.click();
      await flush();
      expect(navigate).toHaveBeenLastCalledWith('/vendors');
      expect(highlighter.shows).toHaveLength(2);
    });

    it('treats popstate as a route change', async () => {
      const target = addTarget('vendor-add-btn');
      await init();
      await KnowTheWay.start('add-vendor');
      target.remove();
      setPath('/contacts');
      window.dispatchEvent(new PopStateEvent('popstate'));
      expect(buttonsByText('Resume')).toHaveLength(1);
    });
  });
});

describe('guide switching and widget Escape', () => {
  const guideActive = () => sessionStorage.getItem('ktw:run') !== null;

  it('announces the second guide after switching, and refresh exits it once hidden', async () => {
    addTarget('vendor-add-btn');
    addTarget('contact-add-btn');
    let hideContacts = false;
    await init({ canSee: (item) => !(hideContacts && 'id' in item && item.id === 'add-contact') });
    await KnowTheWay.start('add-vendor');
    await KnowTheWay.start('add-contact');

    expect(q('[aria-live="polite"]').textContent).toBe('Step 1 of 1: Click Add contact.');
    expect(guideActive()).toBe(true);

    hideContacts = true;
    const hides = vi.mocked(highlighter.hide).mock.calls.length;
    KnowTheWay.refresh();
    expect(guideActive()).toBe(false);
    expect(vi.mocked(highlighter.hide).mock.calls.length).toBeGreaterThan(hides);
  });

  it('Escape in the panel closes it without ending the running guide', async () => {
    addTarget('vendor-add-btn');
    await init();
    await KnowTheWay.start('add-vendor');
    const hides = vi.mocked(highlighter.hide).mock.calls.length;
    openPanel();
    q('.ktw-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));

    expect(q('.ktw-panel').hidden).toBe(true);
    expect(guideActive()).toBe(true);
    expect(vi.mocked(highlighter.hide).mock.calls.length).toBe(hides);
  });

  it('Escape that cancels why mode does not end the running guide', async () => {
    addTarget('vendor-add-btn');
    await init();
    await KnowTheWay.start('add-vendor');
    openPanel();
    buttonsByText("Why can't I click this?")[0]?.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(document.documentElement.classList.contains('ktw-why-mode')).toBe(false);
    expect(guideActive()).toBe(true);
  });

  it('closing the panel from the launcher leaves why mode and lets host clicks through', async () => {
    const plain = addTarget('vendor-save-btn');
    const hostClick = vi.fn();
    plain.addEventListener('click', hostClick);
    await init();
    openPanel();
    buttonsByText("Why can't I click this?")[0]?.click();
    q<HTMLButtonElement>('.ktw-launcher').click();

    expect(q('.ktw-panel').hidden).toBe(true);
    expect(document.documentElement.classList.contains('ktw-why-mode')).toBe(false);
    plain.click();
    expect(hostClick).toHaveBeenCalledTimes(1);
  });
});

describe('top layer', () => {
  let popover: ReturnType<typeof stubPopoverApi>;

  beforeEach(() => {
    popover = stubPopoverApi();
    // re-create the element so connectedCallback runs with the Popover API available
    document.body.innerHTML = '<know-the-way></know-the-way>';
  });

  afterEach(() => {
    popover.restore();
  });

  const host = () => document.querySelector('know-the-way') as HTMLElement;

  it('puts the widget in the top layer when it connects', () => {
    const el = host();
    expect(el.getAttribute('popover')).toBe('manual');
    expect(popover.isOpen(el)).toBe(true);
  });

  it('moves back on top when another popover opens, so it stays clickable above menus', () => {
    const el = host();
    const menu = document.body.appendChild(document.createElement('div'));
    popover.calls.length = 0;

    fireToggle(menu, 'open');
    expect(popover.calls).toEqual(['hide:know-the-way', 'show:know-the-way']);

    popover.calls.length = 0;
    fireToggle(menu, 'closed');
    fireToggle(el, 'open');
    expect(popover.calls).toEqual([]);
  });

  it('stops listening for other popovers once removed', () => {
    const el = host();
    const menu = document.body.appendChild(document.createElement('div'));
    el.remove();
    popover.calls.length = 0;
    fireToggle(menu, 'open');
    expect(popover.calls).toEqual([]);
  });

  it('explains a non-button control marked disabled, as component-library menu items are', async () => {
    await init();
    const item = document.body.appendChild(document.createElement('div'));
    item.setAttribute('disabled', 'true');
    item.setAttribute('data-guide-disabled-reason', 'needs-contact');
    openPanel();
    buttonsByText("Why can't I click this?")[0]?.click();

    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    item.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(message()).toBe('Add a primary contact first.');
  });
});

describe('start over', () => {
  const startOver = () => q<HTMLButtonElement>('.ktw-start-over');

  it('is hidden when there is no history', async () => {
    await init();
    openPanel();
    expect(startOver().hidden).toBe(true);
  });

  it('shows after a search that leaves history', async () => {
    await init();
    openPanel();
    await ask('add a vendor');
    expect(startOver().hidden).toBe(false);
    expect(startOver().textContent).toBe('Start over');
  });

  it('shows on open when history is left from earlier, in any tab', async () => {
    localStorage.setItem('ktw:history', JSON.stringify({ turns: [{ question: 'q', shown: [] }], savedAt: Date.now() }));
    await init();
    openPanel();
    expect(startOver().hidden).toBe(false);
  });

  it('clears history, the box and the results but keeps a paused guide', async () => {
    await init();
    openPanel();
    await ask('add a vendor');
    sessionStorage.setItem('ktw:run', JSON.stringify({ guideId: 'add-vendor', stepIndex: 1, savedAt: Date.now() }));
    startOver().click();
    expect(localStorage.getItem('ktw:history')).toBeNull();
    expect(sessionStorage.getItem('ktw:run')).not.toBeNull();
    expect(q<HTMLInputElement>('.ktw-input').value).toBe('');
    expect(resultLabels()).toEqual([]);
    expect(startOver().hidden).toBe(true);
    expect(widget().activeElement).toBe(q('.ktw-input'));
  });

  it('never shows with history: false', async () => {
    await init({ history: false });
    openPanel();
    await ask('add a vendor');
    expect(startOver().hidden).toBe(true);
  });

  it('translates its label', async () => {
    await init({ t: (key) => (key === 'ktw.history.clear' ? 'Neu beginnen' : key) });
    openPanel();
    await ask('add a vendor');
    expect(startOver().textContent).toBe('Neu beginnen');
  });
});

describe('covered steps', () => {
  function covered(): HTMLElement {
    const page = document.createElement('div');
    page.setAttribute('inert', '');
    page.appendChild(addTarget('vendor-add-btn'));
    document.body.appendChild(page);
    return page;
  }

  it('says to close what is on top, with Exit, when there is no close control', async () => {
    setPath('/vendors');
    covered();
    await init();
    await KnowTheWay.start('add-vendor');
    await flush();
    expect(q('.ktw-panel').hidden).toBe(false);
    expect(message()).toBe("Close what's open on top first");
    expect(buttonsByText('Exit')).toHaveLength(1);
    expect(buttonsByText('Retry')).toHaveLength(0);
  });

  it('leaves focus in the open layer and only announces the message', async () => {
    setPath('/vendors');
    covered();
    const layer = document.createElement('div');
    const field = document.createElement('input');
    layer.appendChild(field);
    document.body.appendChild(layer);
    field.focus();
    await init();
    await KnowTheWay.start('add-vendor');
    await flush();
    expect(document.activeElement).toBe(field);
    expect(q('.ktw-panel').hidden).toBe(false);
    expect(q('.ktw-live').textContent).toBe("Close what's open on top first");
  });

  it('focuses Exit when nothing on the page has focus', async () => {
    setPath('/vendors');
    covered();
    await init();
    await KnowTheWay.start('add-vendor');
    await flush();
    expect(widget().activeElement).toBe(buttonsByText('Exit')[0]);
  });

  it('only announces "Close this first" when a close control is highlighted', async () => {
    setPath('/vendors');
    covered();
    const close = addTarget('panel-close');
    close.setAttribute('data-guide-dismiss', '');
    await init();
    await KnowTheWay.start('add-vendor');
    await flush();
    expect(highlighter.shows[highlighter.shows.length - 1]?.el).toBe(close);
    expect(q('.ktw-panel').hidden).toBe(true);
    expect(q('.ktw-live').textContent).toBe('Close this first');
  });

  it('clears the message once the step shows', async () => {
    setPath('/vendors');
    const page = covered();
    await init();
    await KnowTheWay.start('add-vendor');
    await flush();
    page.removeAttribute('inert');
    await flush();
    expect(q('.ktw-panel').hidden).toBe(true);
    expect(widget().querySelector('.ktw-message-text')).toBeNull();
  });
});

describe('a question in progress', () => {
  const enter = () => q('.ktw-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

  function slowMatch() {
    const answers: ((id: string | null) => void)[] = [];
    const match = vi.fn(() => new Promise<string | null>((resolve) => answers.push(resolve)));
    return { match, answer: (id: string | null) => answers.shift()?.(id) };
  }

  it('ignores Enter until the answer arrives, then takes questions again', async () => {
    const { match, answer } = slowMatch();
    await init({ match, matchTimeoutMs: 5000 });
    openPanel();
    q<HTMLInputElement>('.ktw-input').value = 'something unknown';
    enter();
    await flush();
    enter();
    enter();
    await flush();
    expect(match).toHaveBeenCalledTimes(1);
    expect(q('.ktw-panel').getAttribute('aria-busy')).toBe('true');

    answer('add-vendor');
    await flush();
    expect(q('.ktw-panel').getAttribute('aria-busy')).toBe('false');
    expect(resultLabels()).toEqual(['Add a vendor']);

    enter();
    await flush();
    expect(match).toHaveBeenCalledTimes(2);
  });

  it('drops a question in progress when the app starts again, and takes new ones at once', async () => {
    const first = slowMatch();
    await init({ match: first.match, matchTimeoutMs: 5000 });
    openPanel();
    q<HTMLInputElement>('.ktw-input').value = 'something unknown';
    enter();
    await flush();
    KnowTheWay.destroy();
    const second = slowMatch();
    await init({ match: second.match, matchTimeoutMs: 5000 });
    expect(q('.ktw-panel').getAttribute('aria-busy')).toBe('false');
    openPanel();
    q<HTMLInputElement>('.ktw-input').value = 'something else';
    enter();
    await flush();
    expect(second.match).toHaveBeenCalledTimes(1);
    first.answer('add-vendor');
    await flush();
    expect(resultLabels()).toEqual([]);
  });

  it('clears the panel and drops the question in progress when the app clears the history', async () => {
    const { match, answer } = slowMatch();
    await init({ match, matchTimeoutMs: 5000 });
    openPanel();
    await ask('add a vendor');
    q<HTMLInputElement>('.ktw-input').value = 'something unknown';
    enter();
    await flush();
    KnowTheWay.clearHistory();
    expect(q<HTMLInputElement>('.ktw-input').value).toBe('');
    expect(resultLabels()).toEqual([]);
    expect(q('.ktw-panel').getAttribute('aria-busy')).toBe('false');
    answer('add-vendor');
    await flush();
    expect(resultLabels()).toEqual([]);
  });

  it('takes a new question right after Start over cancels the one in progress', async () => {
    const { match } = slowMatch();
    localStorage.setItem('ktw:history', JSON.stringify({ turns: [{ question: 'q', shown: [] }], savedAt: Date.now() }));
    await init({ match, matchTimeoutMs: 5000 });
    openPanel();
    q<HTMLInputElement>('.ktw-input').value = 'something unknown';
    enter();
    await flush();
    q<HTMLButtonElement>('.ktw-start-over').click();
    expect(q('.ktw-panel').getAttribute('aria-busy')).toBe('false');
    q<HTMLInputElement>('.ktw-input').value = 'add a vendor';
    enter();
    await flush();
    expect(resultLabels()).toContain('Add a vendor');
  });
});

describe('history shared between tabs', () => {
  const startOver = () => q<HTMLButtonElement>('.ktw-start-over');
  const stored = { turns: [{ question: 'q', shown: [] }], savedAt: Date.now() };

  it('shows Start over when another tab adds a question', async () => {
    await init();
    openPanel();
    expect(startOver().hidden).toBe(true);
    localStorage.setItem('ktw:history', JSON.stringify(stored));
    window.dispatchEvent(new StorageEvent('storage', { key: 'ktw:history' }));
    expect(startOver().hidden).toBe(false);
  });

  it('hides Start over when another tab starts over', async () => {
    localStorage.setItem('ktw:history', JSON.stringify(stored));
    await init();
    openPanel();
    expect(startOver().hidden).toBe(false);
    localStorage.removeItem('ktw:history');
    window.dispatchEvent(new StorageEvent('storage', { key: 'ktw:history' }));
    expect(startOver().hidden).toBe(true);
  });
});
