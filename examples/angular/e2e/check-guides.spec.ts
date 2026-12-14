import { expect, test } from '@playwright/test';
import { checkGuides } from 'knowtheway/testing';
import type { Content } from 'knowtheway';

const BASE_URL = 'http://localhost:4300';
const TIMEOUT_MS = 3000;

test('every guide of the example content reaches its targets', async ({ page }) => {
  const results = await checkGuides(page, '/knowtheway.json', { baseURL: BASE_URL, timeoutMs: TIMEOUT_MS });

  expect(results).toEqual([
    { guideId: 'add-vendor', ok: true },
    { guideId: 'add-contact', ok: true },
  ]);
});

test('reports the failing step and the missing target without stopping other guides', async ({ page }) => {
  test.setTimeout(15_000);
  const content = (await (await page.request.get(`${BASE_URL}/knowtheway.json`)).json()) as Content;
  const broken: Content = structuredClone(content);
  const step = broken.guides.find((g) => g.id === 'add-vendor')?.steps[1];
  if (!step) throw new Error('example content changed: add-vendor step 1 is missing');
  step.target = 'does-not-exist';

  const results = await checkGuides(page, broken, { baseURL: BASE_URL, timeoutMs: TIMEOUT_MS });

  expect(results).toEqual([
    { guideId: 'add-vendor', ok: false, failedStep: 1, missingTarget: 'does-not-exist' },
    { guideId: 'add-contact', ok: true },
  ]);
});

test('skips an optional step when the next target is already visible, and checks it otherwise', async ({ page }) => {
  test.setTimeout(15_000);
  const content: Content = {
    pages: [],
    reasons: [],
    guides: [
      {
        id: 'skipped',
        title: 'Skipped',
        steps: [
          { path: '/vendors', target: 'not-here', text: 'Open the tab', advanceOn: 'click', optional: true },
          { target: 'vendor-add-btn', text: 'Click Add vendor', advanceOn: 'click', testSkipClick: true },
        ],
      },
      {
        id: 'walked',
        title: 'Walked',
        steps: [
          { path: '/vendors', target: 'vendor-add-btn', text: 'Click Add vendor', advanceOn: 'click', optional: true },
          { target: 'vendor-name-input', text: 'Type the name', advanceOn: 'next' },
        ],
      },
      {
        id: 'neither',
        title: 'Neither',
        steps: [
          { path: '/vendors', target: 'not-here', text: 'Open the tab', advanceOn: 'click', optional: true },
          { target: 'also-not-here', text: 'Click it', advanceOn: 'click' },
        ],
      },
    ],
  };

  const results = await checkGuides(page, content, { baseURL: BASE_URL, timeoutMs: TIMEOUT_MS });

  expect(results).toEqual([
    { guideId: 'skipped', ok: true },
    { guideId: 'walked', ok: true },
    { guideId: 'neither', ok: false, failedStep: 0, missingTarget: 'not-here' },
  ]);
});
