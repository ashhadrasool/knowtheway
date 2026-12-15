import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Highlighter, PopoverSpec } from '../../src/engine/highlighter';
import { loadResumableRun } from '../../src/engine/run-store';
import { LAYER_CHECK_MS } from '../../src/engine/layer-observer';
import { GuideRunner, type RunnerEvent } from '../../src/engine/runner';
import type { Guide } from '../../src/types';

function makeTarget(id: string, tag = 'button'): HTMLElement {
  const el = document.createElement(tag);
  el.setAttribute('data-guide', id);
  // jsdom has no layout, so report a box for every element
  el.getClientRects = () => [{}] as unknown as DOMRectList;
  el.scrollIntoView = vi.fn();
  return el;
}

function addTarget(id: string): HTMLElement {
  const el = makeTarget(id);
  document.body.appendChild(el);
  return el;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const addVendor: Guide = {
  id: 'add-vendor',
  title: 'Add a vendor',
  steps: [
    { path: '/vendors', target: 'add-vendor', text: 'Click Add vendor', advanceOn: 'click' },
    { target: 'vendor-name', text: 'Type the vendor name', advanceOn: 'next' },
    { target: 'vendor-save', text: 'Save the vendor', advanceOn: 'click' },
  ],
};

const otherGuide: Guide = {
  id: 'invite-user',
  title: 'Invite a user',
  steps: [{ target: 'invite', text: 'Click Invite', advanceOn: 'next' }],
};

function setup(initialPath = '/', timeoutMs = 50, settle: { busy?: string; settleMs?: number } = {}) {
  let path = initialPath;
  const events: RunnerEvent[] = [];
  const shows: { el: HTMLElement; spec: PopoverSpec }[] = [];
  const highlighter: Highlighter & { hides: number; refresh: ReturnType<typeof vi.fn<() => void>> } = {
    hides: 0,
    refresh: vi.fn<() => void>(),
    show: vi.fn((el: HTMLElement, spec: PopoverSpec) => {
      shows.push({ el, spec });
    }),
    hide: vi.fn(() => {
      highlighter.hides++;
    }),
  };
  const navigate = vi.fn((to: string) => {
    path = to;
  });
  const runner = new GuideRunner({
    highlighter,
    navigate,
    getPath: () => path,
    timeoutMs,
    ...settle,
    onEvent: (e) => events.push(e),
  });
  const lastSpec = () => {
    const last = shows[shows.length - 1];
    if (!last) throw new Error('nothing shown');
    return last.spec;
  };
  return { runner, events, shows, highlighter, navigate, lastSpec, setPath: (p: string) => (path = p) };
}

describe('GuideRunner', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('runs a click, next, click guide to done', async () => {
    const t = setup('/');
    const add = addTarget('add-vendor');
    addTarget('vendor-name');
    const save = addTarget('vendor-save');

    await t.runner.start(addVendor);
    expect(t.navigate).toHaveBeenCalledWith('/vendors');
    expect(t.shows[0]?.el).toBe(add);
    expect(t.shows[0]?.spec).toMatchObject({ text: 'Click Add vendor', index: 0, total: 3, showNext: false, showBack: false });
    expect(add.scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
    expect(t.events).toEqual([{ type: 'step', guideId: 'add-vendor', index: 0 }]);
    expect(t.runner.active).toEqual({ guideId: 'add-vendor', index: 0 });

    add.click();
    await flush();
    expect(t.lastSpec()).toMatchObject({ index: 1, showNext: true, showBack: true });

    await t.runner.next();
    expect(t.shows[2]?.el).toBe(save);
    expect(t.lastSpec()).toMatchObject({ index: 2, showNext: false });

    save.click();
    await flush();
    expect(t.events[t.events.length - 1]).toEqual({ type: 'done', guideId: 'add-vendor' });
    expect(t.highlighter.hide).toHaveBeenCalled();
    expect(t.runner.active).toBeNull();
    expect(sessionStorage.getItem('ktw:run')).toBeNull();
  });

  it('does not navigate when already on the step path', async () => {
    const t = setup('/vendors');
    addTarget('add-vendor');
    await t.runner.start(addVendor);
    expect(t.navigate).not.toHaveBeenCalled();
    expect(t.shows).toHaveLength(1);
  });

  it('never navigates to a pattern path', async () => {
    const t = setup('/');
    addTarget('edit');
    const guide: Guide = {
      id: 'edit-vendor',
      title: 'Edit',
      steps: [{ path: '/vendors/:id', target: 'edit', text: 'Edit', advanceOn: 'next' }],
    };
    await t.runner.start(guide);
    expect(t.navigate).not.toHaveBeenCalled();
    expect(t.shows).toHaveLength(1);
  });

  it('emits missing on timeout and shows the target on retry', async () => {
    const t = setup('/vendors', 50);
    await t.runner.start(addVendor);
    expect(t.events).toEqual([{ type: 'missing', guideId: 'add-vendor', index: 0 }]);
    expect(t.highlighter.hide).toHaveBeenCalled();
    expect(t.highlighter.show).not.toHaveBeenCalled();

    const add = addTarget('add-vendor');
    await t.runner.retry();
    expect(t.shows[0]?.el).toBe(add);
    expect(t.events[1]).toEqual({ type: 'step', guideId: 'add-vendor', index: 0 });
  });

  it('advances an appear step when the element appears', async () => {
    const t = setup('/vendors', 1000);
    addTarget('add-vendor');
    addTarget('vendor-name');
    const guide: Guide = {
      id: 'open-dialog',
      title: 'Open',
      steps: [
        { target: 'add-vendor', text: 'Open the dialog', advanceOn: 'appear:vendor-dialog' },
        { target: 'vendor-name', text: 'Name', advanceOn: 'next' },
      ],
    };
    await t.runner.start(guide);
    expect(t.lastSpec()).toMatchObject({ index: 0, showNext: false });

    addTarget('vendor-dialog');
    await flush();
    await flush();
    expect(t.lastSpec()).toMatchObject({ index: 1 });
    expect(t.runner.active).toEqual({ guideId: 'open-dialog', index: 1 });
  });

  it('exits on Escape and clears the saved run', async () => {
    const t = setup('/vendors');
    addTarget('add-vendor');
    await t.runner.start(addVendor);
    expect(sessionStorage.getItem('ktw:run')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(t.events[t.events.length - 1]).toEqual({ type: 'exit', guideId: 'add-vendor' });
    expect(sessionStorage.getItem('ktw:run')).toBeNull();
    expect(t.runner.active).toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(t.events.filter((e) => e.type === 'exit')).toHaveLength(1);
  });

  it('ignores Escape while an IME is composing', async () => {
    const t = setup('/vendors');
    addTarget('add-vendor');
    await t.runner.start(addVendor);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true }));
    expect(t.runner.active).toEqual({ guideId: 'add-vendor', index: 0 });
    expect(t.events.map((e) => e.type)).toEqual(['step']);
  });

  it('exits the active guide before starting another', async () => {
    const t = setup('/vendors');
    addTarget('add-vendor');
    addTarget('invite');
    await t.runner.start(addVendor);
    await t.runner.start(otherGuide);
    expect(t.events).toEqual([
      { type: 'step', guideId: 'add-vendor', index: 0 },
      { type: 'exit', guideId: 'add-vendor' },
      { type: 'step', guideId: 'invite-user', index: 0 },
    ]);
  });

  it('pauses when the user leaves the route and resumes by navigating back', async () => {
    const t = setup('/vendors');
    addTarget('add-vendor');
    const name = addTarget('vendor-name');
    await t.runner.start(addVendor);
    await t.runner.next();
    expect(t.runner.active).toEqual({ guideId: 'add-vendor', index: 1 });

    name.remove();
    t.setPath('/settings');
    t.runner.onRouteChange('/settings');
    expect(t.events[t.events.length - 1]).toEqual({ type: 'paused', guideId: 'add-vendor', index: 1 });
    expect(t.highlighter.hide).toHaveBeenCalled();

    document.body.appendChild(name);
    await t.runner.resume();
    expect(t.navigate).toHaveBeenLastCalledWith('/vendors');
    expect(t.shows[t.shows.length - 1]?.el).toBe(name);
    expect(t.events[t.events.length - 1]).toEqual({ type: 'step', guideId: 'add-vendor', index: 1 });
  });

  it('does not pause when the target is still visible', async () => {
    const t = setup('/vendors');
    addTarget('add-vendor');
    await t.runner.start(addVendor);
    t.runner.onRouteChange('/vendors?tab=2');
    expect(t.events.map((e) => e.type)).toEqual(['step']);
  });

  it('saves the run after a step shows', async () => {
    const t = setup('/vendors');
    const add = addTarget('add-vendor');
    addTarget('vendor-name');
    await t.runner.start(addVendor);
    add.click();
    await flush();
    const saved = JSON.parse(sessionStorage.getItem('ktw:run') ?? 'null');
    expect(saved).toMatchObject({ guideId: 'add-vendor', stepIndex: 1 });
  });

  it('ignores a pending target wait after exit', async () => {
    const t = setup('/vendors', 1000);
    const started = t.runner.start(addVendor);
    t.runner.exit();
    addTarget('add-vendor');
    await started;
    await flush();
    expect(t.highlighter.show).not.toHaveBeenCalled();
    expect(t.events).toEqual([{ type: 'exit', guideId: 'add-vendor' }]);
  });

  it('ignores a pending navigate after exit', async () => {
    const t = setup('/');
    addTarget('add-vendor');
    let finish: () => void = () => {};
    t.navigate.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)) as unknown as void);
    const started = t.runner.start(addVendor);
    t.runner.exit();
    finish();
    await started;
    expect(t.highlighter.show).not.toHaveBeenCalled();
    expect(t.events.map((e) => e.type)).toEqual(['exit']);
  });

  it('advances exactly one step on a double click', async () => {
    const t = setup('/vendors', 1000);
    const add = addTarget('add-vendor');
    const guide: Guide = {
      ...addVendor,
      steps: [addVendor.steps[0]!, { target: 'later', text: 'Later', advanceOn: 'next' }, addVendor.steps[2]!],
    };
    await t.runner.start(guide);
    add.click();
    add.click();
    await flush();
    expect(t.runner.active).toEqual({ guideId: 'add-vendor', index: 1 });
    addTarget('later');
    await flush();
    expect(t.runner.active).toEqual({ guideId: 'add-vendor', index: 1 });
    expect(t.events.filter((e) => e.type === 'step').map((e) => (e as { index: number }).index)).toEqual([0, 1]);
  });

  it('ignores stale popover buttons from an earlier step', async () => {
    const t = setup('/vendors', 1000);
    addTarget('add-vendor');
    const guide: Guide = {
      id: 'g',
      title: 'G',
      steps: [
        { target: 'add-vendor', text: 'A', advanceOn: 'next' },
        { target: 'later', text: 'B', advanceOn: 'next' },
        { target: 'add-vendor', text: 'C', advanceOn: 'next' },
      ],
    };
    await t.runner.start(guide);
    const first = t.lastSpec();
    first.onNext();
    first.onNext();
    await flush();
    expect(t.runner.active).toEqual({ guideId: 'g', index: 1 });
  });

  it('back is a no-op on step 0 and goes back from step 1', async () => {
    const t = setup('/vendors');
    addTarget('add-vendor');
    addTarget('vendor-name');
    await t.runner.start(addVendor);
    await t.runner.back();
    expect(t.shows).toHaveLength(1);
    await t.runner.next();
    await t.runner.back();
    expect(t.runner.active).toEqual({ guideId: 'add-vendor', index: 0 });
    expect(t.lastSpec()).toMatchObject({ index: 0, showBack: false });
  });

  it('removes the target click listener on exit', async () => {
    const t = setup('/vendors');
    const add = addTarget('add-vendor');
    await t.runner.start(addVendor);
    t.runner.exit();
    add.click();
    await flush();
    expect(t.highlighter.show).toHaveBeenCalledTimes(1);
    expect(t.runner.active).toBeNull();
  });

  it('stops watching for an appear target after exit', async () => {
    const t = setup('/vendors', 1000);
    addTarget('add-vendor');
    const guide: Guide = {
      id: 'open-dialog',
      title: 'Open',
      steps: [
        { target: 'add-vendor', text: 'Open', advanceOn: 'appear:vendor-dialog' },
        { target: 'add-vendor', text: 'Again', advanceOn: 'next' },
      ],
    };
    await t.runner.start(guide);
    t.runner.exit();
    addTarget('vendor-dialog');
    await wait(5);
    expect(t.highlighter.show).toHaveBeenCalledTimes(1);
  });

  it('hides the old popover and keeps its Exit working while the next target loads', async () => {
    const t = setup('/vendors', 1000);
    const add = addTarget('add-vendor');
    await t.runner.start(addVendor);
    const step0 = t.lastSpec();
    const hidesBefore = t.highlighter.hides;

    add.click();
    await flush();
    expect(t.runner.active).toEqual({ guideId: 'add-vendor', index: 1 });
    expect(t.highlighter.hides).toBe(hidesBefore + 1);
    expect(sessionStorage.getItem('ktw:run')).not.toBeNull();

    step0.onExit();
    expect(t.events[t.events.length - 1]).toEqual({ type: 'exit', guideId: 'add-vendor' });
    expect(sessionStorage.getItem('ktw:run')).toBeNull();
    expect(t.runner.active).toBeNull();

    addTarget('vendor-name');
    await flush();
    expect(t.highlighter.show).toHaveBeenCalledTimes(1);
  });

  it('does not pause when a click step\'s own router navigation finishes before the click advances', async () => {
    const t = setup('/vendors', 1000);
    const add = addTarget('add-vendor');
    const guide: Guide = {
      ...addVendor,
      steps: [addVendor.steps[0]!, { ...addVendor.steps[1]!, path: '/vendors/new' }, addVendor.steps[2]!],
    };
    await t.runner.start(guide);

    add.click();
    // the host router navigates during the click and the old view is gone
    add.remove();
    t.setPath('/vendors/new');
    t.runner.onRouteChange('/vendors/new');
    expect(t.navigate).not.toHaveBeenCalled();
    expect(t.events.map((e) => e.type)).toEqual(['step']);

    await flush();
    const name = addTarget('vendor-name');
    await flush();
    expect(t.events.map((e) => e.type)).toEqual(['step', 'step']);
    expect(t.shows[t.shows.length - 1]?.el).toBe(name);
    expect(t.navigate).not.toHaveBeenCalled();
  });

  it('does not advance a click step when the guide exits before the deferred advance', async () => {
    const t = setup('/vendors', 1000);
    const add = addTarget('add-vendor');
    addTarget('vendor-name');
    await t.runner.start(addVendor);

    add.click();
    t.runner.exit();
    await flush();
    await flush();
    expect(t.runner.active).toBeNull();
    expect(t.events.map((e) => e.type)).toEqual(['step', 'exit']);
    expect(t.highlighter.show).toHaveBeenCalledTimes(1);
  });

  it('does not pause on the route change caused by a click step', async () => {
    const t = setup('/vendors', 1000);
    const add = addTarget('add-vendor');
    await t.runner.start(addVendor);

    add.click();
    t.setPath('/vendors/new');
    t.runner.onRouteChange('/vendors/new');
    expect(t.events.map((e) => e.type)).toEqual(['step']);

    const name = addTarget('vendor-name');
    await flush();
    expect(t.events.map((e) => e.type)).toEqual(['step', 'step']);
    expect(t.shows[t.shows.length - 1]?.el).toBe(name);
    expect(t.navigate).not.toHaveBeenCalled();
  });

  it('exit from the popover clears the run', async () => {
    const t = setup('/vendors');
    addTarget('add-vendor');
    await t.runner.start(addVendor);
    t.lastSpec().onExit();
    expect(t.events[t.events.length - 1]).toEqual({ type: 'exit', guideId: 'add-vendor' });
    expect(sessionStorage.getItem('ktw:run')).toBeNull();
  });
  it('builds English popover labels by default', async () => {
    const t = setup('/vendors');
    addTarget('add-vendor');
    await t.runner.start(addVendor);
    expect(t.lastSpec().labels).toEqual({ next: 'Next', back: 'Back', exit: 'Exit', progress: '1 of 3' });
  });

  describe('multi-page resume', () => {
    const twoPages: Guide = {
      id: 'two-pages',
      title: 'Two pages',
      steps: [
        { path: '/a', target: 'on-a', text: 'On A', advanceOn: 'next' },
        { path: '/b', target: 'on-b', text: 'On B', advanceOn: 'next' },
      ],
    };
    const linkGuide: Guide = {
      id: 'link',
      title: 'Link',
      steps: [
        { path: '/a', target: 'go-b', text: 'Open B', advanceOn: 'click' },
        { path: '/b', target: 'on-b', text: 'On B', advanceOn: 'next' },
      ],
    };
    const content = { pages: [], reasons: [], guides: [twoPages, linkGuide] };

    it('saves the next step before navigating on Next, so the new page resumes it', async () => {
      const t = setup('/a');
      addTarget('on-a');
      let savedAtNavigate: unknown;
      // a full page load: the document unloads during navigate, so nothing after it runs
      t.navigate.mockImplementation(() => {
        savedAtNavigate = JSON.parse(sessionStorage.getItem('ktw:run') ?? 'null');
        return new Promise<void>(() => undefined) as unknown as void;
      });
      await t.runner.start(twoPages);

      void t.runner.next();
      expect(t.navigate).toHaveBeenCalledWith('/b');
      expect(savedAtNavigate).toMatchObject({ guideId: 'two-pages', stepIndex: 1 });
      expect(loadResumableRun(content, '/b')).toMatchObject({ guideId: 'two-pages', stepIndex: 1 });
    });

    it('saves the next step when a click step is clicked, so the page the link opens resumes it', async () => {
      const t = setup('/a', 1000);
      const link = addTarget('go-b');
      await t.runner.start(linkGuide);

      link.click();
      // the browser follows the link before the deferred advance runs
      expect(JSON.parse(sessionStorage.getItem('ktw:run') ?? 'null')).toMatchObject({ guideId: 'link', stepIndex: 1 });
      expect(loadResumableRun(content, '/b')).toMatchObject({ guideId: 'link', stepIndex: 1 });
      t.runner.exit();
    });

    it('clears the saved run when the last click step is clicked', async () => {
      const t = setup('/vendors', 1000);
      addTarget('add-vendor');
      addTarget('vendor-name');
      const save = addTarget('vendor-save');
      await t.runner.start(addVendor, 2);
      expect(sessionStorage.getItem('ktw:run')).not.toBeNull();
      save.click();
      expect(sessionStorage.getItem('ktw:run')).toBeNull();
    });
  });
});

describe('GuideRunner with a covering layer', () => {
  const single: Guide = { id: 'single', title: 'Single', steps: [{ target: 'save', text: 'Click Save', advanceOn: 'click' }] };

  function coveredPage(): { page: HTMLElement; target: HTMLElement } {
    const page = document.createElement('div');
    page.setAttribute('inert', '');
    const target = makeTarget('save');
    page.appendChild(target);
    document.body.appendChild(page);
    return { page, target };
  }

  function overlay(): { panel: HTMLElement; close: HTMLElement } {
    const panel = document.createElement('div');
    const close = makeTarget('panel-close');
    close.setAttribute('data-guide-dismiss', '');
    panel.appendChild(close);
    document.body.appendChild(panel);
    return { panel, close };
  }

  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    localStorage.clear();
  });

  it('highlights the close control with "Close this first" and no Next', async () => {
    coveredPage();
    const { close } = overlay();
    const { runner, events, shows, lastSpec } = setup();
    await runner.start(single);
    expect(shows[shows.length - 1]?.el).toBe(close);
    expect(lastSpec().text).toBe('Close this first');
    expect(lastSpec().showNext).toBe(false);
    expect(events[events.length - 1]).toEqual({ type: 'blocked', guideId: 'single', index: 0, dismiss: true });
  });

  it('shows the step as soon as the layer is closed', async () => {
    const { page, target } = coveredPage();
    const { panel } = overlay();
    const { runner, events, shows } = setup();
    await runner.start(single);
    panel.remove();
    page.removeAttribute('inert');
    await flush();
    expect(shows[shows.length - 1]?.el).toBe(target);
    expect(events[events.length - 1]).toEqual({ type: 'step', guideId: 'single', index: 0 });
  });

  it('reports the step as missing when its control goes away while blocked, without a route change', async () => {
    const { target } = coveredPage();
    const { panel } = overlay();
    const { runner, events } = setup();
    await runner.start(single);
    panel.remove();
    target.remove();
    await wait(120);
    expect(events[events.length - 1]).toEqual({ type: 'missing', guideId: 'single', index: 0 });
  });

  it('shows the step when its control comes back after going away while blocked', async () => {
    const { page, target } = coveredPage();
    const { panel } = overlay();
    const { runner, events, shows } = setup('/', 200);
    await runner.start(single);
    target.remove();
    await flush();
    panel.remove();
    page.removeAttribute('inert');
    page.appendChild(target);
    await wait(20);
    expect(shows[shows.length - 1]?.el).toBe(target);
    expect(events[events.length - 1]).toEqual({ type: 'step', guideId: 'single', index: 0 });
  });

  it('shows the step when the layer closes in the middle of constant page changes', async () => {
    const { page, target } = coveredPage();
    const { panel } = overlay();
    const ticker = document.createElement('div');
    document.body.appendChild(ticker);
    const { runner, events, shows } = setup();
    await runner.start(single);
    let n = 0;
    const animation = setInterval(() => (ticker.style.width = `${n++}px`), 5);
    await wait(30);
    panel.remove();
    page.removeAttribute('inert');
    await wait(LAYER_CHECK_MS + 30);
    clearInterval(animation);
    expect(shows[shows.length - 1]?.el).toBe(target);
    expect(events[events.length - 1]).toEqual({ type: 'step', guideId: 'single', index: 0 });
  });

  it('reports blocked without a dismiss control and hides the highlight', async () => {
    coveredPage();
    const { runner, events, highlighter } = setup();
    await runner.start(single);
    expect(highlighter.show).not.toHaveBeenCalled();
    expect(events[events.length - 1]).toEqual({ type: 'blocked', guideId: 'single', index: 0, dismiss: false });
  });

  it('moves the highlight to a newer close control, such as a confirmation on top', async () => {
    coveredPage();
    const first = overlay();
    const { runner, shows } = setup();
    await runner.start(single);
    first.panel.setAttribute('inert', '');
    const confirm = overlay();
    await flush();
    expect(shows[shows.length - 1]?.el).toBe(confirm.close);
  });

  it('falls back to the blocked message when the close control gets covered', async () => {
    coveredPage();
    const { panel } = overlay();
    const { runner, events, highlighter } = setup();
    await runner.start(single);
    const hides = highlighter.hides;
    panel.setAttribute('inert', '');
    await flush();
    expect(highlighter.hides).toBeGreaterThan(hides);
    expect(events[events.length - 1]).toEqual({ type: 'blocked', guideId: 'single', index: 0, dismiss: false });
  });

  it('lets Escape close the layer without exiting the guide while blocked', async () => {
    coveredPage();
    overlay();
    const { runner, events } = setup();
    await runner.start(single);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(events.some((e) => e.type === 'exit')).toBe(false);
    expect(runner.active).toEqual({ guideId: 'single', index: 0 });
  });

  it('still exits on Escape once the step is shown', async () => {
    const { page } = coveredPage();
    const { runner, events } = setup();
    await runner.start(single);
    page.removeAttribute('inert');
    await flush();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(events[events.length - 1]).toEqual({ type: 'exit', guideId: 'single' });
  });

  it('stops watching after exit while blocked', async () => {
    const { page } = coveredPage();
    overlay();
    const { runner, highlighter } = setup();
    await runner.start(single);
    runner.exit();
    const shown = vi.mocked(highlighter.show).mock.calls.length;
    page.removeAttribute('inert');
    await flush();
    expect(vi.mocked(highlighter.show).mock.calls.length).toBe(shown);
  });

  it('still reports a target that is not there at all as missing', async () => {
    const { runner, events } = setup('/', 20);
    await runner.start(single);
    expect(events[events.length - 1]).toEqual({ type: 'missing', guideId: 'single', index: 0 });
  });
});

describe('GuideRunner with optional steps', () => {
  const removeTag: Guide = {
    id: 'remove-tag',
    title: 'Remove a tag',
    steps: [
      { path: '/vendors', target: 'list-tab', text: 'Open the List tab', advanceOn: 'click', optional: true },
      { target: 'row-menu', text: 'Open the row menu', advanceOn: 'click' },
      { target: 'remove-tag', text: 'Click Remove tag', advanceOn: 'click' },
    ],
  };

  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    localStorage.clear();
  });

  it('skips an optional step when the next step\'s control is already usable', async () => {
    const t = setup('/vendors');
    addTarget('list-tab');
    const menu = addTarget('row-menu');
    await t.runner.start(removeTag);
    expect(t.runner.active).toEqual({ guideId: 'remove-tag', index: 1 });
    expect(t.shows.map((s) => s.el)).toEqual([menu]);
    expect(t.events).toEqual([{ type: 'step', guideId: 'remove-tag', index: 1 }]);
  });

  it('shows an optional step when the next control is not there, and advances on its click', async () => {
    const t = setup('/vendors', 1000);
    const tab = addTarget('list-tab');
    await t.runner.start(removeTag);
    expect(t.lastSpec()).toMatchObject({ index: 0 });
    expect(t.shows[0]?.el).toBe(tab);

    const menu = addTarget('row-menu');
    tab.click();
    await flush();
    await flush();
    expect(t.runner.active).toEqual({ guideId: 'remove-tag', index: 1 });
    expect(t.shows[t.shows.length - 1]?.el).toBe(menu);
  });

  it('moves on from a shown optional step as soon as the next control becomes usable', async () => {
    const t = setup('/vendors', 1000);
    addTarget('list-tab');
    await t.runner.start(removeTag);
    expect(t.runner.active).toEqual({ guideId: 'remove-tag', index: 0 });

    addTarget('row-menu');
    await flush();
    await flush();
    expect(t.runner.active).toEqual({ guideId: 'remove-tag', index: 1 });
  });

  it('does not skip when the next control is covered by a layer', async () => {
    const t = setup('/vendors', 1000);
    const tab = addTarget('list-tab');
    const covered = document.createElement('div');
    covered.setAttribute('inert', '');
    covered.appendChild(makeTarget('row-menu'));
    document.body.appendChild(covered);
    await t.runner.start(removeTag);
    expect(t.runner.active).toEqual({ guideId: 'remove-tag', index: 0 });
    expect(t.shows[0]?.el).toBe(tab);
  });

  it('navigates to the optional step\'s path before deciding to skip it', async () => {
    const t = setup('/dashboard', 1000);
    t.navigate.mockImplementation((to: string) => {
      t.setPath(to);
      addTarget('list-tab');
      addTarget('row-menu');
    });
    await t.runner.start(removeTag);
    expect(t.navigate).toHaveBeenCalledWith('/vendors');
    expect(t.runner.active).toEqual({ guideId: 'remove-tag', index: 1 });
    expect(t.events).toEqual([{ type: 'step', guideId: 'remove-tag', index: 1 }]);
  });

  it('skips an optional step whose own control never shows when the next one appears', async () => {
    const t = setup('/vendors', 1000);
    const started = t.runner.start(removeTag);
    await wait(20);
    addTarget('row-menu');
    await started;
    expect(t.runner.active).toEqual({ guideId: 'remove-tag', index: 1 });
    expect(t.events).toEqual([{ type: 'step', guideId: 'remove-tag', index: 1 }]);
  });

  it('reports the optional step as missing when neither control shows', async () => {
    const t = setup('/vendors', 30);
    await t.runner.start(removeTag);
    expect(t.events).toEqual([{ type: 'missing', guideId: 'remove-tag', index: 0 }]);
  });

  it('shows an optional last step, since there is nothing to skip to', async () => {
    const t = setup('/vendors');
    const done = addTarget('done');
    const guide: Guide = { id: 'g', title: 'G', steps: [{ target: 'done', text: 'Done', advanceOn: 'next', optional: true }] };
    await t.runner.start(guide);
    expect(t.shows[0]?.el).toBe(done);
  });

  it('back passes over an optional step that would be skipped', async () => {
    const t = setup('/vendors');
    addTarget('open');
    addTarget('list-tab');
    addTarget('row-menu');
    const guide: Guide = {
      id: 'g',
      title: 'G',
      steps: [
        { target: 'open', text: 'Open', advanceOn: 'next' },
        { target: 'list-tab', text: 'Open the List tab', advanceOn: 'click', optional: true },
        { target: 'row-menu', text: 'Open the row menu', advanceOn: 'next' },
      ],
    };
    await t.runner.start(guide);
    await t.runner.next();
    expect(t.runner.active).toEqual({ guideId: 'g', index: 2 });
    await t.runner.back();
    expect(t.runner.active).toEqual({ guideId: 'g', index: 0 });
  });

  it('back stays put when the only earlier step would be skipped', async () => {
    const t = setup('/vendors');
    addTarget('list-tab');
    addTarget('row-menu');
    await t.runner.start(removeTag);
    expect(t.lastSpec().showBack).toBe(false);
    const shown = t.shows.length;
    await t.runner.back();
    expect(t.runner.active).toEqual({ guideId: 'remove-tag', index: 1 });
    expect(t.shows).toHaveLength(shown);
  });

  describe('settling', () => {
    const oneStep: Guide = {
      id: 'one',
      title: 'One step',
      steps: [{ target: 'filter', text: 'Pick a filter', advanceOn: 'next' }],
    };

    function spinner(): HTMLElement {
      const el = document.createElement('div');
      el.className = 'spinner';
      el.getClientRects = () => [{}] as unknown as DOMRectList;
      document.body.appendChild(el);
      return el;
    }

    it('waits for loading indicators to go before showing a step', async () => {
      const t = setup('/', 2000, { busy: '.spinner', settleMs: 20 });
      addTarget('filter');
      const loading = spinner();
      void t.runner.start(oneStep);
      await wait(150);
      expect(t.shows).toHaveLength(0);
      loading.remove();
      await wait(150);
      expect(t.shows).toHaveLength(1);
      expect(t.events).toContainEqual({ type: 'step', guideId: 'one', index: 0 });
    });

    it('redraws the highlight when the control moves', async () => {
      const t = setup('/', 2000);
      const el = addTarget('filter');
      const box = { y: 0 };
      el.getBoundingClientRect = () => ({ x: 0, y: box.y, width: 10, height: 10 }) as DOMRect;
      await t.runner.start(oneStep);
      expect(t.shows).toHaveLength(1);
      t.highlighter.refresh.mockClear();
      box.y = 300;
      await wait(400);
      expect(t.highlighter.refresh).toHaveBeenCalled();
      expect(t.shows).toHaveLength(1);
    });

    it('shows the step on the new control when the page replaces it', async () => {
      const t = setup('/', 2000);
      const first = addTarget('filter');
      await t.runner.start(oneStep);
      first.remove();
      const second = addTarget('filter');
      await wait(400);
      expect(t.shows.map((s) => s.el)).toEqual([first, second]);
      expect(t.events.filter((e) => e.type === 'missing')).toHaveLength(0);
    });

    it('does not show the step again when the click that advances it removes the control', async () => {
      const t = setup('/', 2000);
      const add = addTarget('add-vendor');
      addTarget('vendor-name');
      addTarget('vendor-save');
      await t.runner.start(addVendor);
      add.click();
      add.remove();
      await wait(400);
      expect(t.shows.map((s) => s.spec.index)).toEqual([0, 1]);
    });

    it('advances when the user clicks the control while the page settles', async () => {
      const t = setup('/', 2000, { settleMs: 200 });
      const add = addTarget('add-vendor');
      void t.runner.start(addVendor);
      await wait(20);
      expect(t.shows).toHaveLength(0);
      add.click();
      add.remove();
      addTarget('vendor-name');
      await wait(400);
      expect(t.shows.map((s) => s.spec.index)).toEqual([1]);
      expect(t.events.filter((e) => e.type === 'missing')).toHaveLength(0);
      expect(loadResumableRun({ pages: [], guides: [addVendor], reasons: [] }, '/vendors')).toMatchObject({ guideId: 'add-vendor', stepIndex: 1 });
    });

    it('advances when the appear target shows up while the page settles', async () => {
      const guide: Guide = {
        id: 'open-dialog',
        title: 'Open the dialog',
        steps: [
          { target: 'open', text: 'Open it', advanceOn: 'appear:dialog' },
          { target: 'dialog-save', text: 'Save', advanceOn: 'next' },
        ],
      };
      const t = setup('/', 2000, { settleMs: 200 });
      addTarget('open');
      void t.runner.start(guide);
      await wait(20);
      addTarget('dialog');
      addTarget('dialog-save');
      await wait(400);
      expect(t.shows.map((s) => s.spec.index)).toEqual([1]);
    });

    it('does not skip a step whose appear target was already on screen when it began', async () => {
      const guide: Guide = {
        id: 'open-dialog',
        title: 'Open the dialog',
        steps: [
          { target: 'open', text: 'Open it', advanceOn: 'appear:dialog' },
          { target: 'dialog-save', text: 'Save', advanceOn: 'next' },
        ],
      };
      const t = setup('/', 2000, { settleMs: 200 });
      addTarget('open');
      addTarget('dialog');
      void t.runner.start(guide);
      await wait(20);
      addTarget('dialog-save');
      await wait(400);
      expect(t.shows.map((s) => s.spec.index)[0]).toBe(0);
    });

    it('does not advance on a click elsewhere while the page settles', async () => {
      const t = setup('/', 2000, { settleMs: 200 });
      addTarget('add-vendor');
      const other = addTarget('other');
      void t.runner.start(addVendor);
      await wait(20);
      other.click();
      await wait(400);
      expect(t.shows.map((s) => s.spec.index)).toEqual([0]);
    });

    it('hides the previous popover while the next step waits for the page to settle', async () => {
      const t = setup('/', 2000, { busy: '.spinner', settleMs: 20 });
      const tab = addTarget('add-vendor');
      addTarget('vendor-name');
      addTarget('vendor-save');
      await t.runner.start(addVendor);
      t.setPath('/vendors');
      const loading = spinner();
      const hidesBefore = t.highlighter.hides;
      tab.click();
      await wait(150);
      expect(t.highlighter.hides).toBeGreaterThan(hidesBefore);
      expect(t.shows).toHaveLength(1);
      loading.remove();
      await wait(150);
      expect(t.shows.map((s) => s.spec.index)).toEqual([0, 1]);
    });

    it('keeps the popover between steps when nothing needs to settle', async () => {
      const t = setup('/', 2000);
      const add = addTarget('add-vendor');
      addTarget('vendor-name');
      await t.runner.start(addVendor);
      const hidesBefore = t.highlighter.hides;
      add.click();
      await wait(50);
      expect(t.shows.map((s) => s.spec.index)).toEqual([0, 1]);
      expect(t.highlighter.hides).toBe(hidesBefore);
    });

    it('stops watching the control after exit', async () => {
      const t = setup('/', 2000);
      const el = addTarget('filter');
      await t.runner.start(oneStep);
      t.runner.exit();
      el.remove();
      addTarget('filter');
      await wait(400);
      expect(t.shows).toHaveLength(1);
    });
  });
});
