export type {
  AdvanceOn,
  Step,
  Page,
  Guide,
  Reason,
  Content,
  Candidate,
  KnowTheWayConfig,
} from './types';

declare const __KTW_VERSION__: string | undefined;

export const VERSION: string =
  typeof __KTW_VERSION__ === 'string' ? __KTW_VERSION__ : '0.0.0';
