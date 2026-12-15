import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KnowTheWay } from '../../src/index';
import { Recorder } from '../../src/recorder/recorder';
import { __setHighlighterForTests } from '../../src/internal/test-hooks';
import { CONTENT, addTarget, fakeHighlighter, flush, q, setPath, widget } from '../widget/fixtures';

let warn: ReturnType<typeof vi.spyOn>;
const recorders: Recorder[] = [];
const urlDefined: ('createObjectURL' | 'revokeObjectURL')[] = [];

function spyUrl(name: 'createObjectURL' | 'revokeObjectURL', impl: () => string | undefined) {
  if (!(name in URL)) {
    Object.defineProperty(URL, name, { value: () => undefined, configurable: true, writable: true });
    urlDefined.push(name);
  }
  return vi.spyOn(URL, name as 'createObjectURL').mockImplementation(impl as () => string);
}

function newRecorder(): Recorder {
  const recorder = new Recorder(() => location.pathname);
  recorders.push(recorder);
  return recorder;
}

beforeEach(() => {
  document.body.innerHTML = '';
  sessionStorage.clear();
  localStorage.clear();
  setPath('/');
  __setHighlighterForTests(fakeHighlighter());
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const name of urlDefined.splice(0)) delete (URL as unknown as Record<string, unknown>)[name];
  for (const recorder of recorders.splice(0)) recorder.stop();
  KnowTheWay.destroy();
  __setHighlighterForTests(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  warn.mockRestore();
});

describe('Recorder', () => {
  it('records a step per labeled click with generalized paths', () => {
    const add = addTarget('vendor-add-btn');
    const save = addTarget('vendor-save-btn');
    const recorder = newRecorder();
    recorder.start();
    setPath('/vendors');
    add.click();
    setPath('/vendors/new');
    save.click();
    expect(recorder.stop()).toEqual({
      id: 'recorded-guide',
      title: '',
      steps: [
        { path: '/vendors', target: 'vendor-add-btn', text: '', advanceOn: 'click' },
        { path: '/vendors/new', target: 'vendor-save-btn', text: '', advanceOn: 'click' },
      ],
    });
  });

  it('generalizes ids in the path', () => {
    const edit = addTarget('vendor-edit-btn');
    const recorder = newRecorder();
    recorder.start();
    setPath('/vendors/42/edit');
    edit.click();
    expect(recorder.steps[0]?.path).toBe('/vendors/:id/edit');
  });

  it('omits the path when it equals the previous step', () => {
    const a = addTarget('a-btn');
    const b = addTarget('b-btn');
    const recorder = newRecorder();
    recorder.start();
    setPath('/vendors');
    a.click();
    b.click();
    expect(recorder.steps[1]).toEqual({ target: 'b-btn', text: '', advanceOn: 'click' });
  });

  it('records clicks on children of a labeled element', () => {
    const btn = addTarget('vendor-add-btn');
    const icon = document.createElement('span');
    btn.append(icon);
    const recorder = newRecorder();
    recorder.start();
    icon.click();
    expect(recorder.steps.map((s) => s.target)).toEqual(['vendor-add-btn']);
  });

  it('adds no step for an unlabeled click and shows a badge for 2 seconds', () => {
    vi.useFakeTimers();
    const plain = document.createElement('button');
    document.body.append(plain);
    const recorder = newRecorder();
    recorder.start();
    plain.click();
    expect(recorder.steps).toEqual([]);
    const badge = document.querySelector('.ktw-unlabeled');
    expect(badge?.textContent).toBe('Not labeled');
    vi.advanceTimersByTime(2000);
    expect(document.querySelector('.ktw-unlabeled')).toBeNull();
  });

  it('does not block the click or stop its propagation', () => {
    const btn = addTarget('vendor-add-btn');
    const bubble = vi.fn((e: Event) => expect(e.defaultPrevented).toBe(false));
    btn.addEventListener('click', bubble);
    newRecorder().start();
    btn.click();
    expect(bubble).toHaveBeenCalledOnce();
  });

  it('stops listening after stop and clears badges', () => {
    const btn = addTarget('vendor-add-btn');
    const plain = document.createElement('button');
    document.body.append(plain);
    const recorder = newRecorder();
    recorder.start();
    plain.click();
    recorder.stop();
    btn.click();
    expect(recorder.steps).toEqual([]);
    expect(document.querySelector('.ktw-unlabeled')).toBeNull();
  });

  it('starting twice does not duplicate steps', () => {
    const btn = addTarget('vendor-add-btn');
    const recorder = newRecorder();
    recorder.start();
    recorder.start();
    btn.click();
    expect(recorder.steps).toHaveLength(1);
  });
});

describe('KnowTheWay.record', () => {
  it('throws when recording is not allowed', async () => {
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    expect(() => KnowTheWay.record()).toThrow('Recording is disabled');
  });

  it('throws before init', () => {
    expect(() => KnowTheWay.record()).toThrow('Recording is disabled');
  });

  it('starts recording from ?ktw-record=1 when allowed', async () => {
    document.body.append(document.createElement('know-the-way'));
    setPath('/vendors?ktw-record=1');
    const btn = addTarget('vendor-add-btn');
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, allowRecord: true });
    btn.click();
    expect(q('.ktw-recorder-json').textContent).toContain('vendor-add-btn');
  });

  it('ignores ?ktw-record=1 when not allowed', async () => {
    document.body.append(document.createElement('know-the-way'));
    setPath('/vendors?ktw-record=1');
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT });
    expect(widget().querySelector('.ktw-recorder')).toBeNull();
  });

  it('shows a panel with the JSON and stops from it', async () => {
    document.body.append(document.createElement('know-the-way'));
    const btn = addTarget('vendor-add-btn');
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, allowRecord: true });
    KnowTheWay.record();
    KnowTheWay.record();
    expect(widget().querySelectorAll('.ktw-recorder')).toHaveLength(1);
    setPath('/vendors');
    btn.click();
    const parsed = JSON.parse(q('.ktw-recorder-json').textContent ?? '');
    expect(parsed.steps).toEqual([{ path: '/vendors', target: 'vendor-add-btn', text: '', advanceOn: 'click' }]);
    q<HTMLButtonElement>('.ktw-recorder-stop').click();
    btn.click();
    expect(JSON.parse(q('.ktw-recorder-json').textContent ?? '').steps).toHaveLength(1);
    expect(q<HTMLButtonElement>('.ktw-recorder-stop').disabled).toBe(true);
  });

  it('ignores clicks inside the widget', async () => {
    document.body.append(document.createElement('know-the-way'));
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, allowRecord: true });
    KnowTheWay.record();
    q<HTMLButtonElement>('.ktw-launcher').click();
    expect(document.querySelector('.ktw-unlabeled')).toBeNull();
    expect(JSON.parse(q('.ktw-recorder-json').textContent ?? '').steps).toEqual([]);
  });

  it('copies the JSON to the clipboard', async () => {
    document.body.append(document.createElement('know-the-way'));
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, allowRecord: true });
    KnowTheWay.record();
    q<HTMLButtonElement>('.ktw-recorder-copy').click();
    expect(writeText).toHaveBeenCalledWith(q('.ktw-recorder-json').textContent);
  });

  it('copy does nothing without a clipboard', async () => {
    document.body.append(document.createElement('know-the-way'));
    vi.stubGlobal('navigator', {});
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, allowRecord: true });
    KnowTheWay.record();
    expect(() => q<HTMLButtonElement>('.ktw-recorder-copy').click()).not.toThrow();
  });

  it('downloads recorded-guide.json and revokes the URL', async () => {
    document.body.append(document.createElement('know-the-way'));
    const create = spyUrl('createObjectURL', () => 'blob:test');
    const revoke = spyUrl('revokeObjectURL', () => undefined);
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, allowRecord: true });
    KnowTheWay.record();
    q<HTMLButtonElement>('.ktw-recorder-download').click();
    expect(names).toEqual(['recorded-guide.json']);
    expect(create).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith('blob:test');
    expect(document.querySelector('a[download]')).toBeNull();
    expect(widget().querySelector('a[download]')).toBeNull();
    click.mockRestore();
  });

  it('keeps the download click away from the recorder and host page listeners', async () => {
    document.body.append(document.createElement('know-the-way'));
    spyUrl('createObjectURL', () => 'blob:test');
    spyUrl('revokeObjectURL', () => undefined);
    const host = document.querySelector('know-the-way');
    const seen: boolean[] = [];
    const onDocClick = (e: Event) => seen.push(e.composedPath().includes(host as Element));
    document.addEventListener('click', onDocClick);
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, allowRecord: true });
    KnowTheWay.record();
    widget().addEventListener('click', (e) => e.preventDefault());
    q<HTMLButtonElement>('.ktw-recorder-download').click();
    document.removeEventListener('click', onDocClick);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(Boolean)).toBe(true);
    expect(document.querySelector('.ktw-unlabeled')).toBeNull();
    expect(JSON.parse(q('.ktw-recorder-json').textContent ?? '').steps).toEqual([]);
  });

  it('stops recording and removes the panel on destroy', async () => {
    document.body.append(document.createElement('know-the-way'));
    const btn = addTarget('vendor-add-btn');
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, allowRecord: true });
    KnowTheWay.record();
    const root = widget();
    KnowTheWay.destroy();
    btn.click();
    expect(root.querySelector('.ktw-recorder')).toBeNull();
    expect(document.querySelector('.ktw-unlabeled')).toBeNull();
  });

  it('re-init stops a running recording', async () => {
    document.body.append(document.createElement('know-the-way'));
    const btn = addTarget('vendor-add-btn');
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, allowRecord: true });
    KnowTheWay.record();
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, allowRecord: true });
    btn.click();
    expect(widget().querySelector('.ktw-recorder')).toBeNull();
  });

  it('makes no network requests while recording', async () => {
    document.body.append(document.createElement('know-the-way'));
    const fetchSpy = vi.fn();
    const xhrSpy = vi.spyOn(XMLHttpRequest.prototype, 'open');
    vi.stubGlobal('fetch', fetchSpy);
    const btn = addTarget('vendor-add-btn');
    await KnowTheWay.init({ settleMs: 0, guides: CONTENT, allowRecord: true });
    KnowTheWay.record();
    btn.click();
    q<HTMLButtonElement>('.ktw-recorder-stop').click();
    await flush();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    xhrSpy.mockRestore();
  });
});
