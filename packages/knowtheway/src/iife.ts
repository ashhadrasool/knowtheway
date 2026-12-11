import { KnowTheWay } from './index';

// Script-tag build: the global is the facade itself, so pages call KnowTheWay.init(...).
(globalThis as { KnowTheWay?: typeof KnowTheWay }).KnowTheWay = KnowTheWay;
