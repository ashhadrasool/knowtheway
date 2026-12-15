import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KnowTheWay } from '../../src/index';
import { __setHighlighterForTests } from '../../src/internal/test-hooks';
import type { KnowTheWayConfig } from '../../src/types';
import { CONTENT, fakeHighlighter, flush, openPanel, q, resultLabels, setPath, widget } from './fixtures';
import { installSpeech } from './speech-stub';

let speech: ReturnType<typeof installSpeech> | null = null;

async function init(extra: Partial<KnowTheWayConfig> = {}) {
  await KnowTheWay.init({ settleMs: 0, guides: CONTENT, navigate: () => undefined, ...extra });
}

const mic = () => q<HTMLButtonElement>('.ktw-mic');
const input = () => q<HTMLInputElement>('.ktw-input');
const messageText = () => widget().querySelector('.ktw-message-text')?.textContent ?? null;
const rec = () => {
  const r = speech?.last();
  if (!r) throw new Error('no recognizer started');
  return r;
};

beforeEach(() => {
  document.body.innerHTML = '<know-the-way></know-the-way>';
  document.documentElement.lang = '';
  sessionStorage.clear();
  localStorage.clear();
  setPath('/');
  __setHighlighterForTests(fakeHighlighter());
});

afterEach(() => {
  KnowTheWay.destroy();
  __setHighlighterForTests(null);
  speech?.uninstall();
  speech = null;
});

describe('voice input', () => {
  it('hides the mic where the browser has no speech recognition', async () => {
    await init();
    expect(mic().hidden).toBe(true);
  });

  it('shows the mic by default when speech recognition exists', async () => {
    speech = installSpeech();
    await init();
    expect(mic().hidden).toBe(false);
    expect(mic().getAttribute('aria-label')).toBe('Speak your question');
    expect(mic().getAttribute('aria-pressed')).toBe('false');
    expect(speech.all).toHaveLength(0);
  });

  it('hides the mic when voice is false', async () => {
    speech = installSpeech();
    await init({ voice: false });
    expect(mic().hidden).toBe(true);
  });

  it('starts one recognizer in the page language on a tap', async () => {
    speech = installSpeech();
    document.documentElement.lang = 'de';
    await init();
    openPanel();
    mic().click();

    expect(speech.all).toHaveLength(1);
    expect(rec().started).toBe(true);
    expect(rec().lang).toBe('de');
    expect(rec().continuous).toBe(false);
    expect(rec().interimResults).toBe(true);
    expect(mic().getAttribute('aria-pressed')).toBe('true');
    expect(mic().getAttribute('aria-label')).toBe('Stop listening');
  });

  it('falls back to the browser language when the page has none', async () => {
    speech = installSpeech();
    await init();
    openPanel();
    mic().click();
    expect(rec().lang).toBe(navigator.language);
  });

  it('fills the box while speaking and searches on the final result', async () => {
    speech = installSpeech();
    await init();
    openPanel();
    mic().click();

    rec().say('add a ven', false);
    expect(input().value).toBe('add a ven');
    expect(resultLabels()).toEqual([]);

    rec().say('add a vendor', true);
    await flush();
    expect(input().value).toBe('add a vendor');
    expect(resultLabels()).toContain('Add a vendor');
    expect(mic().getAttribute('aria-pressed')).toBe('false');
  });

  it('opens why mode for a spoken why question', async () => {
    speech = installSpeech();
    await init();
    openPanel();
    mic().click();
    rec().say("why can't I click this", true);
    await flush();
    expect(messageText()).toBe('Click the control you want to know about. Press Esc to cancel.');
  });

  it('cancels without searching when the mic is tapped again', async () => {
    speech = installSpeech();
    await init();
    openPanel();
    mic().click();
    const first = rec();
    mic().click();

    expect(first.aborted).toBe(true);
    expect(mic().getAttribute('aria-pressed')).toBe('false');
    expect(messageText()).toBeNull();
    first.say('add a vendor', true);
    await flush();
    expect(resultLabels()).toEqual([]);
  });

  it('cancels when the panel closes', async () => {
    speech = installSpeech();
    await init();
    openPanel();
    mic().click();
    const first = rec();
    q<HTMLButtonElement>('.ktw-launcher').click();

    expect(first.aborted).toBe(true);
    first.say('add a vendor', true);
    await flush();
    expect(resultLabels()).toEqual([]);
  });

  it('cancels when the instance is destroyed', async () => {
    speech = installSpeech();
    await init();
    openPanel();
    mic().click();
    const first = rec();
    KnowTheWay.destroy();
    expect(first.aborted).toBe(true);
  });

  it.each([
    ['not-allowed', 'Microphone access is blocked.'],
    ['service-not-allowed', 'Microphone access is blocked.'],
    ['no-speech', "I didn't hear anything."],
    ['network', "Voice input isn't working right now."],
    ['aborted', null],
  ])('shows the right message for a %s error', async (code, text) => {
    speech = installSpeech();
    await init();
    openPanel();
    mic().click();
    rec().fail(code);
    rec().end();

    expect(messageText()).toBe(text);
    expect(mic().getAttribute('aria-pressed')).toBe('false');
    mic().click();
    expect(speech.all).toHaveLength(2);
  });

  it('ignores a blank final result', async () => {
    speech = installSpeech();
    await init();
    openPanel();
    mic().click();
    rec().say('   ', true);
    await flush();
    expect(resultLabels()).toEqual([]);
    expect(messageText()).toBeNull();
    expect(mic().getAttribute('aria-pressed')).toBe('false');
  });

  it('goes idle when listening ends without a result', async () => {
    speech = installSpeech();
    await init();
    openPanel();
    mic().click();
    rec().end();
    expect(mic().getAttribute('aria-pressed')).toBe('false');
  });

  it('shows an error when the recognizer refuses to start', async () => {
    speech = installSpeech();
    const w = window as unknown as { webkitSpeechRecognition: new () => { start(): void } };
    const Base = w.webkitSpeechRecognition;
    w.webkitSpeechRecognition = class extends Base {
      start(): void {
        throw new Error('already started');
      }
    };
    await init();
    openPanel();
    mic().click();
    expect(messageText()).toBe("Voice input isn't working right now.");
    expect(mic().getAttribute('aria-pressed')).toBe('false');
  });
});
