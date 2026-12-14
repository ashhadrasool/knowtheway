import { NO_REASON_TEXT } from '../disabled/reasons';

/** English defaults for every widget and popover string; hosts translate them through `t`. */
export const UI_STRINGS: Record<string, string> = {
  'ktw.button.label': 'Help',
  'ktw.panel.label': 'Help',
  'ktw.search.label': 'Search help',
  'ktw.search.placeholder': 'Ask how to do something',
  'ktw.search.none': "I couldn't find that.",
  'ktw.voice.start': 'Speak your question',
  'ktw.voice.stop': 'Stop listening',
  'ktw.voice.denied': 'Microphone access is blocked.',
  'ktw.voice.none': "I didn't hear anything.",
  'ktw.voice.error': "Voice input isn't working right now.",
  'ktw.result.page': 'Go to {title}',
  'ktw.why.button': "Why can't I click this?",
  'ktw.history.clear': 'Start over',
  'ktw.why.prompt': 'Click the control you want to know about. Press Esc to cancel.',
  'ktw.why.none': NO_REASON_TEXT,
  'ktw.why.showMe': 'Show me',
  'ktw.step.announce': 'Step {n} of {total}: {text}',
  'ktw.step.missing': "This step isn't available right now",
  'ktw.step.paused': 'The guide is paused.',
  'ktw.step.dismiss': 'Close this first',
  'ktw.step.blocked': "Close what's open on top first",
  'ktw.step.retry': 'Retry',
  'ktw.step.resume': 'Resume',
  'ktw.step.exit': 'Exit',
  'ktw.popover.next': 'Next',
  'ktw.popover.back': 'Back',
  'ktw.popover.exit': 'Exit',
  'ktw.popover.progress': '{n} of {total}',
  'ktw.recorder.title': 'Recording guide',
  'ktw.recorder.stop': 'Stop',
  'ktw.recorder.copy': 'Copy',
  'ktw.recorder.download': 'Download',
};

export type UiText = (key: string, vars?: Record<string, string | number>) => string;

/** Translates a `ktw.*` key with `t`, falling back to English, then fills `{name}` placeholders. */
export function uiText(t: ((key: string) => string) | undefined, key: string, vars: Record<string, string | number> = {}): string {
  const translated = t?.(key);
  // hosts' translators often echo unknown keys; fall back to English then
  const text = translated && translated !== key ? translated : (UI_STRINGS[key] ?? key);
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}
