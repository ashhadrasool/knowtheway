import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KnowTheWay } from '../src/index';
import { __setHighlighterForTests } from '../src/internal/test-hooks';
import type { Page, Guide, Step } from '../src/types';
import {
  CONTENT,
  type FakeHighlighter,
  addTarget,
  ask,
  fakeHighlighter,
  flush,
  openPanel,
  q,
  resultLabels,
  setPath,
  widget,
} from './widget/fixtures';

let highlighter: FakeHighlighter;
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  document.body.innerHTML = '';
  sessionStorage.clear();
  localStorage.clear();
  setPath('/');
  highlighter = fakeHighlighter();
  __setHighlighterForTests(highlighter);
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  KnowTheWay.destroy();
  __setHighlighterForTests(null);
  vi.unstubAllGlobals();
  warn.mockRestore();
});

const launcher = () => q<HTMLButtonElement>('.ktw-launcher');

describe('KnowTheWay.init', () => {
  it('renders nothing itself and injects one style element', async () => {
    const result = await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    expect(result).toEqual({ errors: [] });
    expect(document.body.children).toHaveLength(0);
    expect(document.querySelectorAll('#ktw-styles')).toHaveLength(1);
    expect(document.getElementById('ktw-styles')?.textContent).toContain('.driver-popover');
    expect(document.getElementById('ktw-styles')?.textContent).toContain('--ktw-accent');
  });

  it('fetches content from a URL', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(CONTENT)));
    vi.stubGlobal('fetch', fetchMock);
    const result = await KnowTheWay.init({ settleMs: 0, guides: '/guides.json', timeoutMs: 10 });
    expect(result.errors).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith('/guides.json');
    expect(await KnowTheWay.start('add-contact')).toBe(true);
  });

  it('resolves with one error and leaves the widget disabled when fetch rejects', async () => {
    document.body.innerHTML = '<know-the-way></know-the-way>';
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));

    const result = await KnowTheWay.init({ settleMs: 0, guides: '/missing.json' });

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('/missing.json');
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[knowtheway\] /));
    expect(launcher().disabled).toBe(true);
    expect(launcher().getAttribute('aria-disabled')).toBe('true');
  });

  it('reports a non-OK response as one error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 404 })));
    const result = await KnowTheWay.init({ settleMs: 0, guides: '/missing.json' });
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('404');
  });

  it('keeps valid guides searchable when one guide is invalid', async () => {
    document.body.innerHTML = '<know-the-way></know-the-way>';
    const raw = { ...CONTENT, guides: [...CONTENT.guides, { id: 'broken', title: 'Broken guide', steps: [] }] };
    const result = await KnowTheWay.init({ settleMs: 0, guides: raw as never });

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('broken');
    expect(warn).toHaveBeenCalledTimes(1);
    openPanel();
    await ask('add vendor');
    expect(resultLabels()).toContain('Add a vendor');
  });

  it('renders a disabled button when the element is in the DOM before init', () => {
    document.body.innerHTML = '<know-the-way></know-the-way>';
    expect(launcher().disabled).toBe(true);
    expect(launcher().getAttribute('aria-disabled')).toBe('true');
    launcher().click();
    expect(q('.ktw-panel').hidden).toBe(true);
  });

  it('enables an element added after init', async () => {
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    document.body.innerHTML = '<know-the-way position="top-left"></know-the-way>';
    expect(launcher().disabled).toBe(false);
  });

  it('resumes a saved run on its matching path', async () => {
    setPath('/vendors');
    addTarget('vendor-name-input');
    sessionStorage.setItem('ktw:run', JSON.stringify({ guideId: 'add-vendor', stepIndex: 1, savedAt: Date.now() }));

    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    await flush();

    expect(highlighter.shows).toHaveLength(1);
    expect(highlighter.shows[0]?.spec.index).toBe(1);
  });

  it('resumes the next step after Next loads a new page', async () => {
    const content = {
      ...CONTENT,
      guides: [
        {
          id: 'two-pages',
          title: 'Two pages',
          steps: [
            { path: '/vendors', target: 'vendor-add-btn', text: 'On vendors', advanceOn: 'next' as const },
            { path: '/contacts', target: 'contact-add-btn', text: 'On contacts', advanceOn: 'next' as const },
          ],
        },
      ],
    };
    setPath('/vendors');
    addTarget('vendor-add-btn');
    // a full page load: the navigation never settles in this document
    const navigate = vi.fn(() => new Promise<void>(() => undefined));
    await KnowTheWay.init({ settleMs: 0, guides: content, navigate });
    await KnowTheWay.start('two-pages');
    highlighter.shows[0]?.spec.onNext();
    expect(navigate).toHaveBeenCalledWith('/contacts');

    // the old document goes away without running any cleanup; only sessionStorage survives
    const stored = sessionStorage.getItem('ktw:run');
    KnowTheWay.destroy();
    document.body.innerHTML = '';
    if (stored !== null) sessionStorage.setItem('ktw:run', stored);
    highlighter.shows.length = 0;

    setPath('/contacts');
    addTarget('contact-add-btn');
    await KnowTheWay.init({ settleMs: 0, guides: content, navigate });
    await flush();

    expect(highlighter.shows).toHaveLength(1);
    expect(highlighter.shows[0]?.spec.index).toBe(1);
  });

  it('destroys the previous instance when called twice', async () => {
    addTarget('vendor-add-btn');
    setPath('/vendors');
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    await KnowTheWay.start('add-vendor');
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    expect(highlighter.hide).toHaveBeenCalled();
    expect(document.querySelectorAll('#ktw-styles')).toHaveLength(1);
  });

  it('defaults navigation to location.assign', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, pathname: '/', assign });
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, timeoutMs: 10 });
    await KnowTheWay.start('add-contact');
    expect(assign).toHaveBeenCalledWith('/contacts');
  });
});

describe('KnowTheWay settling', () => {
  function loading(attrs: Record<string, string>, className = ''): HTMLElement {
    const el = document.createElement('div');
    el.className = className;
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    el.getClientRects = () => [{}] as unknown as DOMRectList;
    document.body.appendChild(el);
    return el;
  }

  it('waits for an aria-busy region by default', async () => {
    setPath('/contacts');
    addTarget('contact-add-btn');
    const table = loading({ 'aria-busy': 'true' });
    await KnowTheWay.init({ guides: CONTENT, settleMs: 20 });
    void KnowTheWay.start('add-contact');
    await new Promise((r) => setTimeout(r, 150));
    expect(highlighter.shows).toHaveLength(0);
    table.setAttribute('aria-busy', 'false');
    await new Promise((r) => setTimeout(r, 150));
    expect(highlighter.shows).toHaveLength(1);
  });

  it('waits for the app\'s own loading indicators when given a busy selector', async () => {
    setPath('/contacts');
    addTarget('contact-add-btn');
    const spinner = loading({}, 'app-spinner');
    await KnowTheWay.init({ guides: CONTENT, busy: '.app-spinner', settleMs: 20 });
    void KnowTheWay.start('add-contact');
    await new Promise((r) => setTimeout(r, 150));
    expect(highlighter.shows).toHaveLength(0);
    spinner.remove();
    await new Promise((r) => setTimeout(r, 150));
    expect(highlighter.shows).toHaveLength(1);
  });
});

describe('KnowTheWay popover labels', () => {
  it('translates popover buttons and progress through t', async () => {
    setPath('/vendors');
    addTarget('vendor-add-btn');
    const german: Record<string, string> = {
      'ktw.popover.next': 'Weiter',
      'ktw.popover.back': 'Zurück',
      'ktw.popover.exit': 'Beenden',
      'ktw.popover.progress': 'Schritt {n} von {total}',
    };
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, t: (key) => german[key] ?? key });
    await KnowTheWay.start('add-vendor');
    expect(highlighter.shows[0]?.spec.labels).toEqual({ next: 'Weiter', back: 'Zurück', exit: 'Beenden', progress: 'Schritt 1 von 3' });
  });

  it('falls back to English when t echoes the key', async () => {
    setPath('/vendors');
    addTarget('vendor-add-btn');
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, t: (key) => key });
    await KnowTheWay.start('add-vendor');
    expect(highlighter.shows[0]?.spec.labels).toEqual({ next: 'Next', back: 'Back', exit: 'Exit', progress: '1 of 3' });
  });
});

describe('KnowTheWay.start', () => {
  it('returns false for an unknown guide', async () => {
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    expect(await KnowTheWay.start('unknown')).toBe(false);
  });

  it('returns false for a guide hidden by canSee', async () => {
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, canSee: (item) => !('requires' in item && item.requires) });
    expect(await KnowTheWay.start('remove-vendor')).toBe(false);
  });

  it('returns false before init', async () => {
    expect(await KnowTheWay.start('add-vendor')).toBe(false);
  });
});

describe('KnowTheWay.refresh', () => {
  it('re-filters and re-translates without refetching, updating open results', async () => {
    document.body.innerHTML = '<know-the-way></know-the-way>';
    let admin = true;
    let prefix = '';
    const canSee = (item: Page | Guide | Step) => admin || !('requires' in item && item.requires);
    const t = (key: string) => `${prefix}${key}`;
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(CONTENT)));
    vi.stubGlobal('fetch', fetchMock);
    await KnowTheWay.init({ settleMs: 0, guides: '/guides.json', canSee, t });
    openPanel();
    await ask('vendor');
    expect(resultLabels()).toContain('Remove a vendor');

    admin = false;
    prefix = '* ';
    KnowTheWay.refresh();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(resultLabels()).not.toContain('Remove a vendor');
    expect(resultLabels()).toContain('* Add a vendor');
    expect(await KnowTheWay.start('remove-vendor')).toBe(false);
  });
});

describe('KnowTheWay.refresh with a running guide', () => {
  it('exits a running guide that is no longer visible', async () => {
    document.body.innerHTML = '<know-the-way></know-the-way>';
    addTarget('vendor-add-btn');
    setPath('/vendors');
    let admin = true;
    const canSee = (item: Page | Guide | Step) => admin || !('requires' in item && item.requires);
    const withRemove = { ...CONTENT, guides: CONTENT.guides.map((g) => (g.id === 'remove-vendor' ? { ...g, steps: [{ ...g.steps[0]!, target: 'vendor-add-btn' }] } : g)) };
    await KnowTheWay.init({ settleMs: 0, guides: withRemove, canSee });
    await KnowTheWay.start('remove-vendor');
    expect(highlighter.shows).toHaveLength(1);
    expect(sessionStorage.getItem('ktw:run')).not.toBeNull();
    const hidesBefore = vi.mocked(highlighter.hide).mock.calls.length;

    admin = false;
    KnowTheWay.refresh();

    expect(vi.mocked(highlighter.hide).mock.calls.length).toBeGreaterThan(hidesBefore);
    expect(sessionStorage.getItem('ktw:run')).toBeNull();
    expect(highlighter.shows).toHaveLength(1);
  });

  it('keeps a running guide that is still visible', async () => {
    addTarget('vendor-add-btn');
    setPath('/vendors');
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    await KnowTheWay.start('add-vendor');
    KnowTheWay.refresh();
    expect(sessionStorage.getItem('ktw:run')).not.toBeNull();
  });
});

describe('KnowTheWay.destroy', () => {
  it('removes styles, tooltips and listeners, exits the runner, and allows init again', async () => {
    document.body.innerHTML = '<know-the-way></know-the-way>';
    const target = addTarget('vendor-add-btn');
    setPath('/vendors');
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    await KnowTheWay.start('add-vendor');

    KnowTheWay.destroy();

    expect(document.getElementById('ktw-styles')).toBeNull();
    expect(highlighter.hide).toHaveBeenCalled();
    expect(sessionStorage.getItem('ktw:run')).toBeNull();
    expect(launcher().disabled).toBe(true);
    const reasonButton = addTarget('vendor-save-btn', { 'data-guide-disabled-reason': 'needs-contact' });
    reasonButton.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
    expect(document.querySelector('.ktw-tooltip')).toBeNull();
    target.remove();
    setPath('/contacts');
    window.dispatchEvent(new PopStateEvent('popstate'));

    const again = await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    expect(again.errors).toEqual([]);
    expect(launcher().disabled).toBe(false);
    expect(document.querySelectorAll('#ktw-styles')).toHaveLength(1);
  });

  it('is safe to call without init', () => {
    expect(() => KnowTheWay.destroy()).not.toThrow();
  });
});

describe('KnowTheWay.record', () => {
  it('throws when recording is not allowed', async () => {
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    expect(() => KnowTheWay.record()).toThrow('Recording is disabled');
  });
});

describe('KnowTheWay under a base path', () => {
  const setBase = (href: string) => {
    const base = document.createElement('base');
    base.href = href;
    document.head.append(base);
  };
  afterEach(() => {
    document.head.querySelectorAll('base').forEach((el) => el.remove());
  });

  it('resumes a saved run using the path relative to <base href>', async () => {
    setBase('/knowtheway/');
    setPath('/knowtheway/vendors/new');
    addTarget('vendor-name-input');
    sessionStorage.setItem('ktw:run', JSON.stringify({ guideId: 'add-vendor', stepIndex: 1, savedAt: Date.now() }));
    const seen: string[] = [];

    await KnowTheWay.init({ settleMs: 0, guides: { ...CONTENT, guides: [{ ...CONTENT.guides[0]!, steps: [
      { path: '/vendors/new', target: 'vendor-add-btn', text: 'a', advanceOn: 'click' },
      { path: '/vendors/new', target: 'vendor-name-input', text: 'b', advanceOn: 'next' },
    ] }] }, navigate: (path) => void seen.push(path) });
    await flush();

    expect(highlighter.shows).toHaveLength(1);
    expect(highlighter.shows[0]?.spec.index).toBe(1);
    expect(seen).toEqual([]);
  });

  it('lets config.basePath override the detected base', async () => {
    setBase('/other/');
    setPath('/knowtheway/vendors');
    addTarget('vendor-name-input');
    sessionStorage.setItem('ktw:run', JSON.stringify({ guideId: 'add-vendor', stepIndex: 1, savedAt: Date.now() }));

    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, basePath: '/knowtheway' });
    await flush();

    expect(highlighter.shows[0]?.spec.index).toBe(1);
  });

  it('builds the default navigation target from the base path', async () => {
    setBase('/knowtheway/');
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, pathname: '/knowtheway/', assign });
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, timeoutMs: 10 });
    await KnowTheWay.start('add-contact');
    expect(assign).toHaveBeenCalledWith('/knowtheway/contacts');
  });

  it('passes app-relative paths to a host navigate function', async () => {
    setBase('/knowtheway/');
    setPath('/knowtheway/');
    const navigate = vi.fn();
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, timeoutMs: 10, navigate });
    await KnowTheWay.start('add-contact');
    expect(navigate).toHaveBeenCalledWith('/contacts');
  });
});

describe('KnowTheWay chat history', () => {
  const stored = () => JSON.parse(localStorage.getItem('ktw:history') ?? '{"turns":[]}').turns as unknown[];
  const pick = async (label: string) => {
    const button = [...widget().querySelectorAll<HTMLButtonElement>('.ktw-results button')].find((b) => b.textContent === label);
    if (!button) throw new Error(`no result ${label}`);
    button.click();
    await flush();
  };

  beforeEach(() => {
    document.body.innerHTML = '<know-the-way></know-the-way>';
    addTarget('contact-add-btn');
    addTarget('vendor-add-btn');
  });

  it('passes earlier questions, the path and the running guide to match', async () => {
    const match = vi.fn().mockResolvedValue(null);
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, match, navigate: setPath });
    openPanel();
    await ask('add a contact');
    expect(match).not.toHaveBeenCalled();
    await pick('Add a contact');
    await ask('and then?');
    const context = match.mock.calls[match.mock.calls.length - 1]?.[2];
    expect(context.history).toEqual([expect.objectContaining({ question: 'add a contact', picked: 'add-contact' })]);
    expect(context.history[0].shown).toContain('add-contact');
    expect(context.activeGuide).toEqual({ id: 'add-contact', step: 0 });
    expect(context.path).toBe('/contacts');
  });

  it('tells match which labeled controls the user can reach', async () => {
    const match = vi.fn().mockResolvedValue(null);
    const covered = document.createElement('div');
    covered.setAttribute('inert', '');
    covered.appendChild(addTarget('behind-drawer'));
    document.body.appendChild(covered);
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, match });
    openPanel();
    await ask('zzz');
    const visible = match.mock.calls[0]?.[2].visible as string[];
    expect(visible).toEqual(expect.arrayContaining(['contact-add-btn', 'vendor-add-btn']));
    expect(visible).not.toContain('behind-drawer');
  });

  it('records a stopped outcome when the guide is exited', async () => {
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    openPanel();
    await ask('add a contact');
    await pick('Add a contact');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(stored()).toEqual([expect.objectContaining({ question: 'add a contact', picked: 'add-contact', outcome: 'stopped' })]);
  });

  it('records a finished outcome for a guide resumed after reload', async () => {
    localStorage.setItem('ktw:history', JSON.stringify({ turns: [{ question: 'add a contact', shown: ['add-contact'], picked: 'add-contact' }], savedAt: Date.now() }));
    sessionStorage.setItem('ktw:run', JSON.stringify({ guideId: 'add-contact', stepIndex: 0, savedAt: Date.now() }));
    setPath('/contacts');
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    await flush();
    document.querySelector<HTMLButtonElement>('[data-guide="contact-add-btn"]')?.click();
    await flush();
    expect(stored()).toEqual([{ question: 'add a contact', shown: ['add-contact'], picked: 'add-contact', outcome: 'finished' }]);
  });

  it('marks the first guide stopped when a second one starts', async () => {
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    openPanel();
    await ask('add a contact');
    await pick('Add a contact');
    await ask('add a vendor');
    await pick('Add a vendor');
    const turns = stored() as { picked?: string; outcome?: string }[];
    expect(turns.map((t) => [t.picked, t.outcome])).toEqual([
      ['add-contact', 'stopped'],
      ['add-vendor', undefined],
    ]);
  });

  it('marks the earlier turn stopped when the running guide is picked again', async () => {
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    openPanel();
    await ask('add a contact');
    await pick('Add a contact');
    await ask('add a contact');
    await pick('Add a contact');
    const turns = stored() as { picked?: string; outcome?: string }[];
    expect(turns.map((t) => [t.picked, t.outcome])).toEqual([
      ['add-contact', 'stopped'],
      ['add-contact', undefined],
    ]);
  });

  it('sends an empty history and stores nothing with history: false', async () => {
    const match = vi.fn().mockResolvedValue(null);
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, match, history: false });
    openPanel();
    await ask('zzz');
    await ask('yyy');
    expect(match.mock.calls[match.mock.calls.length - 1]?.[2].history).toEqual([]);
    expect(localStorage.getItem('ktw:history')).toBeNull();
  });

  it('does not bring back a pending question after Start over', async () => {
    let release: (id: string | null) => void = () => undefined;
    const match = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockImplementationOnce(() => new Promise<string | null>((resolve) => (release = resolve)));
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, match });
    openPanel();
    await ask('zzz first');
    await ask('zzz pending');
    widget().querySelector<HTMLButtonElement>('.ktw-start-over')?.click();
    release(null);
    await flush();
    expect(localStorage.getItem('ktw:history')).toBeNull();
  });

  it('forgets the history in every tab when the app calls clearHistory, such as on sign-out', async () => {
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    openPanel();
    await ask('add a vendor');
    expect(stored()).toHaveLength(1);
    KnowTheWay.clearHistory();
    expect(localStorage.getItem('ktw:history')).toBeNull();
    expect(widget().querySelector<HTMLButtonElement>('.ktw-start-over')?.hidden).toBe(true);
  });

  it('does not store a question that was in progress when the app signed out', async () => {
    let release: (id: string | null) => void = () => undefined;
    const match = vi.fn(() => new Promise<string | null>((resolve) => (release = resolve)));
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, match });
    openPanel();
    await ask('zzz private question');
    KnowTheWay.destroy();
    KnowTheWay.clearHistory();
    release(null);
    await flush();
    expect(localStorage.getItem('ktw:history')).toBeNull();
  });

  it('stores only the newer question when Start over came between two', async () => {
    const releases: ((id: string | null) => void)[] = [];
    const match = vi.fn(() => new Promise<string | null>((resolve) => releases.push(resolve)));
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, match });
    openPanel();
    await ask('zzz first');
    widget().querySelector<HTMLButtonElement>('.ktw-start-over')?.click();
    await ask('zzz second');
    releases[1]?.(null);
    await flush();
    releases[0]?.(null);
    await flush();
    expect((stored() as { question: string }[]).map((t) => t.question)).toEqual(['zzz second']);
  });

  it('deletes expired history when it starts', async () => {
    localStorage.setItem('ktw:history', JSON.stringify({ turns: [{ question: 'old', shown: [] }], savedAt: Date.now() - 31 * 60 * 1000 }));
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    expect(localStorage.getItem('ktw:history')).toBeNull();
  });

  it('deletes stored history when it starts with history: false', async () => {
    localStorage.setItem('ktw:history', JSON.stringify({ turns: [{ question: 'q', shown: [] }], savedAt: Date.now() }));
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, history: false });
    expect(localStorage.getItem('ktw:history')).toBeNull();
  });

  it('clears the stored history even before init', () => {
    localStorage.setItem('ktw:history', JSON.stringify({ turns: [{ question: 'q', shown: [] }], savedAt: Date.now() }));
    KnowTheWay.clearHistory();
    expect(localStorage.getItem('ktw:history')).toBeNull();
  });

  it('records only the first question when a second is entered before the answer', async () => {
    let releaseFirst: (id: string | null) => void = () => undefined;
    const match = vi
      .fn()
      .mockImplementationOnce(() => new Promise<string | null>((resolve) => (releaseFirst = resolve)))
      .mockResolvedValue(null);
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, match });
    openPanel();
    await ask('zzz first');
    await ask('zzz second');
    releaseFirst(null);
    await flush();
    expect((stored() as { question: string }[]).map((t) => t.question)).toEqual(['zzz first']);
    expect(match).toHaveBeenCalledTimes(1);
  });
});
