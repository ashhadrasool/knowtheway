import { expect, test, type Page } from '@playwright/test';

const guide = (id: string) => `[data-guide="${id}"]`;
const HIGHLIGHT = /driver-active-element/;

async function openApp(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await expect(page.locator('.ktw-launcher')).toBeEnabled();
}

async function ask(page: Page, question: string): Promise<void> {
  const input = page.locator('.ktw-input');
  if (!(await input.isVisible())) await page.locator('.ktw-launcher').click();
  await input.fill(question);
  await input.press('Enter');
}

const result = (page: Page, label: string) => page.locator('.ktw-results').getByRole('button', { name: label, exact: true });

test('runs the add-vendor guide without reloading the page', async ({ page }) => {
  await openApp(page, '/');
  await page.evaluate(() => ((window as unknown as { __ktwMarker: string }).__ktwMarker = 'alive'));

  await ask(page, 'add vendor');
  await result(page, 'Add a vendor').click();

  const addButton = page.locator(guide('vendor-add-btn'));
  await expect(page).toHaveURL(/\/vendors$/);
  await expect(addButton).toHaveClass(HIGHLIGHT);
  await addButton.click();

  const nameInput = page.locator(guide('vendor-name-input'));
  await expect(page).toHaveURL(/\/vendors\/new$/);
  await expect(nameInput).toHaveClass(HIGHLIGHT);
  await nameInput.fill('Harbor Light Paper');
  await page.locator('.driver-popover-next-btn').click();

  const saveButton = page.locator(guide('vendor-save-btn'));
  await expect(saveButton).toHaveClass(HIGHLIGHT);
  await saveButton.click();

  await expect(page).toHaveURL(/\/vendors$/);
  await expect(page.locator(guide('vendor-row'), { hasText: 'Harbor Light Paper' })).toBeVisible();
  await expect(page.locator('.driver-popover')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __ktwMarker?: string }).__ktwMarker)).toBe('alive');
});

test('shows the match hook result for a question keywords cannot answer', async ({ page }) => {
  await openApp(page);
  await ask(page, 'supplier');
  await expect(page.locator('.ktw-results button')).toHaveText(['Add a vendor']);
});

test('hides Settings from a viewer', async ({ page }) => {
  await openApp(page);
  await ask(page, 'settings');
  await expect(result(page, 'Go to Settings')).toHaveCount(1);

  await page.locator('.ktw-launcher').click();
  await page.locator(guide('role-select')).selectOption('viewer');
  await ask(page, 'settings');
  await expect(page.locator('.ktw-message-text')).toBeVisible();
  await expect(result(page, 'Go to Settings')).toHaveCount(0);
});

test('explains the disabled Send report button and shows how to fix it', async ({ page }) => {
  await openApp(page, '/vendors/1');
  const sendReport = page.locator(guide('vendor-send-report-btn'));
  await expect(sendReport).toBeDisabled();

  await page.locator('.ktw-launcher').click();
  await page.locator('.ktw-why').click();
  await sendReport.click({ force: true });

  await expect(page.locator('.ktw-message-text')).toHaveText('Add a primary contact first.');
  await page.locator('.ktw-message button', { hasText: 'Show me' }).click();

  await expect(page).toHaveURL(/\/vendors$/);
  await expect(page.locator(guide('vendor-row')).first()).toHaveClass(HIGHLIGHT);
});

test('resumes the guide at the name step after a refresh on the form', async ({ page }) => {
  await openApp(page);
  await ask(page, 'add vendor');
  await result(page, 'Add a vendor').click();
  await page.locator(guide('vendor-add-btn')).click();
  await expect(page.locator(guide('vendor-name-input'))).toHaveClass(HIGHLIGHT);

  await page.reload();

  await expect(page).toHaveURL(/\/vendors\/new$/);
  await expect(page.locator(guide('vendor-name-input'))).toHaveClass(HIGHLIGHT);
  await expect(page.locator('.driver-popover-description')).toHaveText('Type the vendor name.');
});

test('shows the reason tooltip when hovering the disabled Send report button', async ({ page }) => {
  await openApp(page, '/vendors/1');
  await page.locator(guide('vendor-send-report-btn')).hover({ force: true });
  await expect(page.locator('.ktw-tooltip')).toHaveText('Add a primary contact first.');
});

test('lets the keyboard reach the guide popover buttons', async ({ page }) => {
  await openApp(page);
  await ask(page, 'add vendor');
  await result(page, 'Add a vendor').click();
  await expect(page.locator(guide('vendor-add-btn'))).toHaveClass(HIGHLIGHT);

  await page.keyboard.press('Tab');
  const focused = await page.evaluate(() => {
    const el = document.activeElement;
    return { tag: el?.tagName ?? '', inPopover: !!el?.closest('.driver-popover') };
  });
  expect(focused).toEqual({ tag: 'BUTTON', inPopover: true });
});

test('exits a running guide on Escape', async ({ page }) => {
  await openApp(page);
  await ask(page, 'add vendor');
  await result(page, 'Add a vendor').click();
  await expect(page.locator(guide('vendor-add-btn'))).toHaveClass(HIGHLIGHT);
  await expect(page.locator('.driver-overlay')).toHaveCount(1);

  await page.keyboard.press('Escape');

  await expect(page.locator('.driver-overlay')).toHaveCount(0);
  await expect(page.locator('.driver-popover')).toHaveCount(0);
  await expect(page.locator(guide('vendor-add-btn'))).not.toHaveClass(HIGHLIGHT);
});

test('turns a spoken question into a search', async ({ page }) => {
  // Real recognition needs a microphone and a speech service; this one hears "add vendor" as soon as it starts.
  await page.addInitScript(() => {
    class ScriptedRecognition {
      lang = '';
      continuous = true;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start(): void {
        setTimeout(() => {
          const result = Object.assign([{ transcript: 'add vendor' }], { isFinal: true });
          this.onresult?.({ resultIndex: 0, results: [result] });
          this.onend?.();
        }, 50);
      }
      abort(): void {
        this.onend?.();
      }
    }
    // Chrome has both names and the widget prefers the standard one
    Object.assign(window, { SpeechRecognition: ScriptedRecognition, webkitSpeechRecognition: ScriptedRecognition });
  });
  await openApp(page);
  await page.locator('.ktw-launcher').click();

  const mic = page.getByRole('button', { name: 'Speak your question' });
  await expect(mic).toBeVisible();
  await mic.click();

  await expect(page.locator('.ktw-input')).toHaveValue('add vendor');
  await expect(result(page, 'Add a vendor')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Speak your question' })).toHaveAttribute('aria-pressed', 'false');
});

test('answers a follow-up from the previous question', async ({ page }) => {
  await openApp(page);
  await ask(page, 'supplier');
  await result(page, 'Add a vendor').click();
  await expect(page.locator(guide('vendor-add-btn'))).toHaveClass(HIGHLIGHT);
  await page.keyboard.press('Escape');
  await expect(page.locator('.driver-popover')).toHaveCount(0);

  await ask(page, 'show me that again');
  await expect(page.locator('.ktw-results button')).toHaveText(['Add a vendor']);
  await expect(page.locator('.ktw-start-over')).toBeVisible();

  await page.locator('.ktw-start-over').click();
  await expect(page.locator('.ktw-start-over')).toBeHidden();
  await expect(page.locator('.ktw-results button')).toHaveCount(0);
});

test('going back to a step behind the dialog guides the user to close it', async ({ page }) => {
  await openApp(page);
  await ask(page, 'vendor contact');
  await result(page, 'Add a primary contact').click();
  await page.locator(guide('vendor-row')).first().click();
  await page.locator(guide('vendor-contact-btn')).click();
  await expect(page.locator(guide('contact-save-btn'))).toHaveClass(HIGHLIGHT);

  await page.locator('.driver-popover-prev-btn').click();

  const cancel = page.locator('[data-guide-dismiss]');
  await expect(cancel).toHaveClass(HIGHLIGHT);
  await expect(page.locator('.driver-popover-description')).toHaveText('Close this first');
  await expect(page.locator(guide('vendor-contact-btn'))).not.toHaveClass(HIGHLIGHT);

  await cancel.click();
  await expect(page.locator(guide('vendor-contact-btn'))).toHaveClass(HIGHLIGHT);
  await expect(page.locator('.driver-popover-description')).toHaveText('Click Add contact.');
});

test('keeps the guide running when the Escape that closes a layer is pressed while blocked', async ({ page }) => {
  await openApp(page);
  await ask(page, 'vendor contact');
  await result(page, 'Add a primary contact').click();
  await page.locator(guide('vendor-row')).first().click();
  await page.locator(guide('vendor-contact-btn')).click();
  await expect(page.locator(guide('contact-save-btn'))).toHaveClass(HIGHLIGHT);
  await page.locator('.driver-popover-prev-btn').click();
  await expect(page.locator('[data-guide-dismiss]')).toHaveClass(HIGHLIGHT);

  await page.evaluate(() => {
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') document.querySelector('[inert]')?.removeAttribute('inert');
      },
      true,
    );
  });
  await page.keyboard.press('Escape');

  await expect(page.locator(guide('contact-save-btn'))).toHaveClass(HIGHLIGHT);
  await expect(page.locator('.driver-popover')).toHaveCount(1);
});

test('answers a follow-up in another tab from a question asked in the first', async ({ context, page }) => {
  await openApp(page);
  await ask(page, 'supplier');
  await result(page, 'Add a vendor').click();
  await expect(page.locator(guide('vendor-add-btn'))).toHaveClass(HIGHLIGHT);
  await page.keyboard.press('Escape');

  const second = await context.newPage();
  await openApp(second);
  await ask(second, 'show me that again');
  await expect(second.locator('.ktw-results button')).toHaveText(['Add a vendor']);

  await second.locator('.ktw-start-over').click();
  await page.locator('.ktw-launcher').click();
  await expect(page.locator('.ktw-start-over')).toBeHidden();
});

test('drags the widget to the top left, opens the panel inside the window there and keeps the place after a reload', async ({ page }) => {
  await openApp(page);
  const launcher = page.locator('.ktw-launcher');
  const start = await launcher.boundingBox();
  if (!start) throw new Error('launcher has no box');

  await page.mouse.move(start.x + 24, start.y + 24);
  await page.mouse.down();
  await page.mouse.move(200, 150, { steps: 8 });
  await page.mouse.up();

  const moved = await launcher.boundingBox();
  expect(moved?.x).toBeCloseTo(176, 0);
  expect(moved?.y).toBeCloseTo(126, 0);
  await expect(page.locator('.ktw-panel')).toBeHidden();

  await launcher.click();
  const panel = await page.locator('.ktw-panel').boundingBox();
  const viewport = page.viewportSize();
  if (!panel || !viewport || !moved) throw new Error('missing boxes');
  expect(panel.y).toBeGreaterThan(moved.y);
  expect(panel.x).toBeCloseTo(moved.x, 0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(viewport.width);
  expect(panel.y + panel.height).toBeLessThanOrEqual(viewport.height);

  await page.reload();
  await expect(launcher).toBeEnabled();
  const after = await launcher.boundingBox();
  expect(after?.x).toBeCloseTo(176, 0);
  expect(after?.y).toBeCloseTo(126, 0);
});
