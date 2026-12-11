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
