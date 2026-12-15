# KnowTheWay

A drop-in help widget for web apps. A user types "how do I add a vendor?", and KnowTheWay takes them to the right page and highlights each control they need, one step at a time. It also explains why a disabled control is disabled.

It is free, MIT licensed and self-hosted. It never holds an AI key and never sends page content anywhere. Built on [driver.js](https://driverjs.com).

![Demo: asking how to add a vendor, following the guide, and asking why a button is disabled](https://raw.githubusercontent.com/ashhadrasool/knowtheway/main/docs/assets/demo.gif)

[Live demo](https://ashhadrasool.github.io/knowtheway/) (a fake app called Acme Vendors).

## Quickstart (Angular, about 5 minutes)

### 1. Install

```bash
npm install knowtheway
```

### 2. Add the widget

Allow the custom element and place it once, for example in the root component:

```ts
import { CUSTOM_ELEMENTS_SCHEMA, Component } from '@angular/core';

@Component({
  selector: 'app-root',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './app.html',
})
export class App {}
```

```html
<know-the-way></know-the-way>
```

### 3. Start it with the app

This initializer loads the content file, uses the Angular router for navigation, keeps guides in step with route changes and refreshes when the user's role changes:

```ts
import { DestroyRef, effect, inject, provideAppInitializer } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { KnowTheWay } from 'knowtheway';

export function provideKnowTheWay() {
  return provideAppInitializer(() => {
    const router = inject(Router);
    const roles = inject(RoleService); // your own permission source

    void KnowTheWay.init({
      guides: 'knowtheway.json',
      navigate: (path) => router.navigateByUrl(path),
      canSee: (item) => roles.can(item.requires),
      allowRecord: !environment.production,
    });

    // required: tells a running guide that the route changed
    const navigations = router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) KnowTheWay.routeChanged();
    });

    // re-filters guides and pages whenever the role changes
    effect(() => {
      roles.role();
      KnowTheWay.refresh();
    });

    inject(DestroyRef).onDestroy(() => {
      navigations.unsubscribe();
      KnowTheWay.destroy();
    });
  });
}
```

Register it in `app.config.ts`: `providers: [provideRouter(routes), provideKnowTheWay()]`.

`KnowTheWay.routeChanged()` must be called from your router on every navigation (Angular: on `NavigationEnd`). Browser back and forward (`popstate`) are handled automatically.

### 4. Label the controls

Put a stable `data-guide` id on every element a guide can point at. Use ids, not text or CSS classes, so translation and restyling do not break guides.

```html
<a class="button" routerLink="/vendors/new" data-guide="vendor-add-btn">Add vendor</a>
<input data-guide="vendor-name-input" />
<button data-guide="vendor-save-btn">Save</button>
```

### 5. Write the content file

Serve a JSON file (here `public/knowtheway.json`). The `$schema` line gives you editor validation and autocomplete; its path is relative to the content file's location (here `public/`, so it goes up one level to reach `node_modules`).

```json
{
  "$schema": "../node_modules/knowtheway/schema/knowtheway.schema.json",
  "pages": [
    { "id": "vendors", "path": "/vendors", "title": "Vendors",
      "keywords": ["suppliers", "partners"], "requires": "vendors.view" }
  ],
  "guides": [
    { "id": "add-vendor", "title": "Add a vendor",
      "keywords": ["new vendor", "create vendor"], "requires": "vendors.edit",
      "steps": [
        { "path": "/vendors", "target": "vendor-add-btn",
          "text": "Click Add vendor to start.", "advanceOn": "click" },
        { "path": "/vendors/new", "target": "vendor-name-input",
          "text": "Type the vendor name.", "advanceOn": "next" },
        { "path": "/vendors/new", "target": "vendor-save-btn",
          "text": "Click Save.", "advanceOn": "click", "testSkipClick": true }
      ] }
  ],
  "reasons": [
    { "id": "needs-contact", "text": "Add a primary contact first.", "guide": "add-contact" },
    { "id": "no-access", "text": "You don't have access." }
  ]
}
```

Run the app, click the `?` button and ask for "add vendor".

The `guides` URL above is relative (`knowtheway.json`) so it also works when your app is served under a base href.

## Use without a framework

Add the script tag. The global `KnowTheWay` is the same object the npm package exports.

```html
<script src="https://cdn.jsdelivr.net/npm/knowtheway"></script>
<know-the-way></know-the-way>
<script>
  KnowTheWay.init({ guides: '/knowtheway.json' });
</script>
```

Without a `navigate` function, KnowTheWay uses `location.assign(path)`. That is right for multi-page sites: the running guide is saved in `sessionStorage` and resumes on the next page.

## API

| Method | What it does |
| --- | --- |
| `KnowTheWay.init(config)` | Loads the content and connects `<know-the-way>`. Never throws. Returns `Promise<{ errors: string[] }>` with content problems, also logged with a `[knowtheway]` prefix. |
| `KnowTheWay.refresh()` | Re-runs translation and permission filtering without refetching. Call it after a language or permission change. A running guide the user can no longer see is exited. |
| `KnowTheWay.start(guideId)` | Starts a guide. Resolves `false` if it is unknown or not visible to the user. |
| `KnowTheWay.routeChanged()` | Call from your router after each navigation. |
| `KnowTheWay.record()` | Starts the recorder. Throws unless `allowRecord` is `true`. |
| `KnowTheWay.clearHistory()` | Forgets the recent questions in every tab, see [Chat history](#chat-history). Call it on sign-out. |
| `KnowTheWay.destroy()` | Removes the widget connection, listeners and styles, and exits any running guide. |

## Config

All fields except `guides` are optional.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `guides` | `string \| Content` | none (required) | URL of the content JSON, or the content object itself. |
| `navigate` | `(path) => void \| Promise` | `location.assign(path)` | How to move to a page without reloading a single-page app. Pass your router. |
| `canSee` | `(item) => boolean` | everything visible | Called with each page, guide and step. Return `false` to hide it. |
| `match` | `(question, candidates, context) => Promise<string \| null>` | none | Optional AI picker, see [AI matching](#ai-matching). |
| `history` | `boolean` | `true` | Remembers recent questions across the site's tabs and passes them to `match`, see [Chat history](#chat-history). |
| `t` | `(key) => string` | content shown as written | Translate keys, see [Text and translation](#text-and-translation). |
| `whyPhrases` | `string[]` | English phrases such as "why is", "why can't I", "greyed out", "disabled" | Phrases that switch the widget to "Why can't I click this?" mode. Pass your own for other languages. |
| `basePath` | `string` | detected from `<base href>`, else none | Path the app is served under, such as `/app`. |
| `allowRecord` | `boolean` | `false` | Allows the recorder. Use for development only. |
| `voice` | `boolean` | `true` | Shows a mic button in the search box, see [Voice input](#voice-input). |
| `movable` | `boolean` | `true` | Lets the user move the widget, see [Moving the widget](#moving-the-widget). |
| `timeoutMs` | `number` | `10000` | How long to wait for a step's element before showing "This step isn't available right now". |
| `busy` | `string` | `'[aria-busy="true"]'` | CSS selector for your app's loading indicators (spinners, progress bars). A step waits while one is on screen, so it does not point at a half-loaded page. After `timeoutMs` the step shows anyway. |
| `settleMs` | `number` | `300` | How long a step's element must stay in the same place before the step shows, so tables and lists can finish loading first. `0` shows it as soon as it appears. |
| `matchThreshold` | `number` | `0.5` | Keyword score below which `match` is asked. |
| `matchTimeoutMs` | `number` | `8000` | How long to wait for `match` before treating it as no answer. |

Theme the widget and the guide popups with CSS custom properties on `:root`: `--ktw-accent`, `--ktw-radius`, `--ktw-font`.

## Content format

- **pages**: `id`, `path`, `title`, and optional `keywords` and `requires`. Pages appear in search as "Go to ...".
- **guides**: `id`, `title`, `steps`, and optional `keywords` and `requires`.
- **steps**: `target` (a `data-guide` id), `text`, `advanceOn`, and optional `path`, `requires`, `testSkipClick` and `optional`.
- **reasons**: `id`, `text`, and an optional `guide` id that powers a "Show me" button.

`advanceOn` is one of:

- `click`: the user clicks the target.
- `next`: the user presses Next (use for typing steps).
- `appear:<id>`: wait until another `data-guide` element appears, for example a dialog.

`path` on a step means "be on this route first"; the engine calls `navigate` if needed. Paths can be patterns: `:name` matches one segment (`/vendors/:id/edit`) and a trailing `/*` matches the rest. Query strings and hashes are ignored.

Pattern-path pages (for example `/vendors/:id`) are not offered in search because the engine cannot navigate to them. Reach them with a click step, such as "Click any vendor" with `advanceOn: "click"` on a labeled row, then continue with a step whose `path` is the pattern.

A step without `path` stays on the current page. A guide whose first step has a pattern path is dropped with a logged error, because nothing could get the user there. `requires` is an opaque string you define. KnowTheWay never interprets it, it only hands the object to `canSee`. A guide is hidden if `canSee` rejects the guide, any of its steps, or any page whose path matches a step's path.

`testSkipClick: true` marks a step the test helper must never click (Save, Delete, Send).

`optional: true` marks a step the user may already be past, such as "Click the List tab" when the list may already be open. When the guide reaches it, KnowTheWay skips it if the next step's control is already usable. While it is shown, the guide moves on as soon as the next control becomes usable, however the user got there. Back passes over it the same way, and is hidden when there is no earlier step to go back to. A last step is never skipped, and a control covered by an open layer does not count as usable.

Guide, reason and title text is plain text, never HTML. Markup is shown literally.

Paths in the content file are app-relative. If your app is served under a base path (for example `/app/`), KnowTheWay detects it from `<base href>` and strips it before matching, and adds it back when it navigates without a `navigate` function. Your `navigate` function always receives the app-relative path (`/vendors`), which is what routers expect. Set `basePath` in the config to override the detection.

Hash-based routing (`/#/vendors`) is not supported in v1. KnowTheWay reads the current route from `location.pathname` and there is no config option to read it from somewhere else, so with a hash router every page looks like `/`. A `navigate` function only changes how KnowTheWay moves between pages, not how it reads the current one. Use path-based (HTML5 history) routing.

### Text and translation

If `t` is not supplied, content strings are shown as written. If `t` is supplied, every human-readable content string is a key passed to `t`: page and guide `title`, each `keywords` entry, step `text` and reason `text`. Search, the candidates sent to `match` and the display all use the translated strings. Widget labels also go through `t` (keys start with `ktw.`) and fall back to English when `t` returns the key unchanged. Call `KnowTheWay.refresh()` after the language changes.

The step popover uses `ktw.popover.next` ("Next"), `ktw.popover.back` ("Back"), `ktw.popover.exit` ("Exit", the close button's label) and `ktw.popover.progress` ("{n} of {total}"). `{n}` and `{total}` are filled in after translation, so keep them in your translated text. The other widget keys are `ktw.button.label`, `ktw.panel.label`, `ktw.search.label`, `ktw.search.placeholder`, `ktw.search.none`, `ktw.result.page` ("Go to {title}"), `ktw.why.button`, `ktw.why.prompt`, `ktw.why.none`, `ktw.why.showMe`, `ktw.step.announce` ("Step {n} of {total}: {text}"), `ktw.step.missing`, `ktw.step.paused`, `ktw.step.retry`, `ktw.step.resume`, `ktw.step.exit`, `ktw.step.dismiss` ("Close this first"), `ktw.step.blocked` ("Close what's open on top first"), `ktw.recorder.title`, `ktw.recorder.stop`, `ktw.recorder.copy` and `ktw.recorder.download`.

## Disabled reasons

On a disabled control, set `data-guide-disabled-reason="<reasonId>"` and remove it when the control is enabled:

```html
<button disabled data-guide="send-report-btn" data-guide-disabled-reason="needs-contact">Send report</button>
```

- Hovering or focusing the control shows the reason text as a tooltip.
- In the widget, "Why can't I click this?" (or a question like "why is this greyed out") lets the user click the control and see the reason. If the reason has a `guide`, a "Show me" button starts it.
- A control with no reason shows "No reason was provided for this control."
- The attribute can sit on the control or on any element around it, and hovering or clicking something inside the control (an icon or a label `<span>`) counts as the control.
- Some component libraries set `pointer-events: none` on disabled buttons, so the button never sees the pointer. With Angular Material, use its disabled-interactive option (`[disabledInteractive]="true"`) so the button stays hoverable while disabled. Otherwise put `data-guide-disabled-reason` on a wrapper element around the button.
- Menus and dialogs that open as native popovers (Angular Material 22 does) cover the page with a backdrop in the browser's top layer. The widget and the reason tooltip put themselves in the top layer too, and move back on top whenever another popover opens, so you can open a menu, click `?`, choose "Why can't I click this?" and click a disabled item inside the menu. Disabled items that are not buttons work too, as long as they carry `data-guide-disabled-reason`.

## Overlays

A step only highlights a control the user can actually reach. A control does not count when it is hidden, inside an element with the `inert` attribute, under a top-level element with `aria-hidden="true"`, or outside an open modal `<dialog>`. Most dialog and drawer libraries already set one of these on the page behind them (Angular Material sets `inert` on the drawer content while a drawer is open). If yours does not, set `inert` on the page content yourself while the overlay is open.

Keep `<know-the-way>` outside anything that becomes `inert` or `aria-hidden` while an overlay is open. Otherwise its Exit button cannot be clicked and screen readers do not hear its messages. A direct child of `<body>` is safest. A control that is `inert` for another reason (an inactive tab panel or carousel slide) also counts as covered, so a step pointing at it waits until it becomes active.

When a step's control is covered, the guide waits for the user to close the overlay instead of highlighting something behind it:

- Mark the overlay's close button with `data-guide-dismiss`. The step then highlights that button with "Close this first". When several are reachable, the last one in the page wins, which is usually the topmost overlay. Put it only on close controls of overlays, not on toasts or banners.
- With no `data-guide-dismiss` button, the widget shows "Close what's open on top first" with an Exit button. Screen readers hear it, but focus stays where it is, so the overlay's own keys and focus trap keep working. Exit gets focus only when nothing on the page has it.
- When the overlay closes, the step continues on its own. Escape does not exit the guide while it waits, so it can close the overlay.

```html
<button type="button" data-guide-dismiss (click)="close()">Cancel</button>
```

## Recorder

Writing steps by hand is slow, so record them. Allow it in development only:

```ts
KnowTheWay.init({ guides: 'knowtheway.json', allowRecord: true });
```

Then either call `KnowTheWay.record()` in the browser console, or open any page with `?ktw-record=1`. Click through the task. Each click on a `[data-guide]` element becomes a step. ID-like path segments (digits, UUIDs, long hex) are turned into `:id`. A click on an unlabeled element shows a "Not labeled" badge so you know to add a `data-guide`. Stop to see the guide JSON, then copy or download it, write the step texts and paste it into your content file. Nothing is sent over the network.

## AI matching

Keyword search runs locally on titles and keywords. If the best score is below `matchThreshold` and you pass `match`, KnowTheWay calls it with the question, the list of guides and pages the user is allowed to see, and a `context` with the conversation so far:

```ts
KnowTheWay.init({
  guides: 'knowtheway.json',
  match: async (question, candidates, context) => {
    const res = await fetch('/api/help-match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, candidates, context }),
    });
    return (await res.json()).id ?? null;
  },
});
```

`candidates` is `{ id, kind, title, keywords }[]`. `context` is `{ history, path, visible, activeGuide? }`: the recent questions from any tab of the site (see [Chat history](#chat-history)), the current app path, the `data-guide` ids the user can reach right now (up to 50; controls behind an open dialog or drawer are left out, see [Overlays](#overlays)), and the guide running now with its 0-based `step`. Return one of the candidate ids, or `null`. Any id that is not in the list is ignored, so the AI can never send a user somewhere you did not declare. If `match` rejects, throws or is slower than `matchTimeoutMs`, the widget falls back to keyword results.

Your backend owns the AI provider, the API key, the prompt, rate limiting and logging. The package never sees a key. A reference prompt:

```text
You help users find the right page or guide in a web app.
Below is a list of options (id, title, keywords) and a user question.
Pick the single best id from this list for the user's question, or reply null. Reply with the id only.
```

### Chat history

So that follow-ups such as "and how do I delete it?" work, the widget remembers recent questions and passes them to `match` as `context.history`, oldest first. Each entry is `{ question, shown, picked?, outcome? }`: the question, the ids the widget showed, the id the user opened, and for a guide whether it ran to the end (`finished`) or was closed early (`stopped`).

- It lives in the browser's `localStorage`, shared by every tab of your site, so a question asked in one tab is context for a follow-up in another. It keeps the last 10 questions, each cut to 500 characters. History older than 30 minutes since its last change is ignored, and deleted the next time a page with the widget loads or reads it; with `history: false` any stored history is deleted when the widget starts. Nothing is stored on a server by the widget.
- Because it outlives the tab, call `KnowTheWay.clearHistory()` when the user signs out, so the next person on the same browser does not see their questions.
- It is sent to your `match` function with each question, so your backend sees the user's recent questions. Treat it like the question itself.
- Once there is history, a question goes to `match` first, even when keyword search alone would be confident, because a follow-up needs the earlier questions to make sense. If `match` returns nothing usable, the keyword results show as usual.
- A **Start over** button in the panel clears it in every tab. A paused guide is kept.
- The widget answers one question at a time: pressing Enter again while an answer is on its way does nothing, and the panel is marked `aria-busy` until it arrives. Start over cancels the question in progress in that tab.
- Pass `history: false` to turn it off: nothing is stored and `context.history` is always empty.

A backend for a chat model can use it like this:

1. Put the fixed instructions and the candidate list first, so your provider's prompt caching can reuse them across questions.
2. Add each earlier turn as a user message with its question, followed by an assistant message with the title of what the user opened, or "no pick".
3. Add the new question last, with the current path and running guide if they help.
4. Accept the answer only if it is one of the candidate ids; otherwise return `null`.

## Voice input

Where the browser supports speech recognition, the search box has a mic button. Tapping it listens for one question. The words fill the box as the user speaks, and the widget searches them when the user stops, the same as pressing Enter. Tapping the mic again, or closing the panel, cancels.

- The mic only listens after a tap. It never starts by itself.
- It uses the browser's built-in Web Speech API. There is no API key and no extra cost. A spoken question only reaches your `match` hook in the same cases a typed one would.
- Chrome and Edge send the audio to Google, and Safari sends it to Apple, to turn it into text. If that does not fit your privacy rules, pass `voice: false` to hide the button.
- Firefox has no speech recognition, so the button does not show there.
- The language is the page's `<html lang>`, else the browser's language.
- Its text uses the keys `ktw.voice.start`, `ktw.voice.stop`, `ktw.voice.denied`, `ktw.voice.none` and `ktw.voice.error`, which you can translate through `t`.

## Moving the widget

The user can drag the widget's button to any place on the screen, so it never covers a control they need.

- A short press still opens the panel. Only a move of a few pixels or more counts as a drag.
- With the keyboard, focus the button and press Alt with an arrow key.
- The place is saved in `localStorage` under `ktw:position` and is shared by all tabs of the site. It is kept inside the window when the window gets smaller.
- The panel opens toward the side with more room.
- Pass `movable: false` to keep the widget where your page puts it. A saved place is then ignored.

## Testing your guides

A Playwright helper catches a renamed or removed `data-guide` label in your CI before users hit a broken guide. Playwright is an optional peer dependency of this entry point only.

```ts
import { test, expect } from '@playwright/test';
import { checkGuides } from 'knowtheway/testing';

test('every guide can be reached', async ({ page }) => {
  const results = await checkGuides(page, '/knowtheway.json', {
    baseURL: 'http://localhost:4200',
    login: async (p) => { /* sign in as a test user */ },
  });
  expect(results.length).toBeGreaterThan(0);
  expect(results.filter((r) => !r.ok)).toEqual([]);
});
```

Always assert that `results` is non-empty as well as that every result is `ok`. An empty array means nothing was checked (for example, the test user can see no guides), and `[].every(...)` passes.

- It checks every guide the test user can see (use `canSee` to match that user), one result per guide: `{ guideId, ok, failedStep?, missingTarget?, error? }`. A failure in one guide never stops the others.
- Default "reach" mode walks each guide and checks that every target becomes visible. It clicks every `click` step except the last one, and for `appear:` steps waits for the element to appear. For an `optional` step it waits for that step's target or the next one, and skips the step when the next one shows first. It never clicks a step marked `testSkipClick`; it stops that guide there with a pass.
- `clickThrough: true` clicks every `click` step and fills `next` steps from `inputs[guideId][stepIndex]`. This creates real records, so use it only against disposable test environments.
- `login` runs once before any check. The helper never stores credentials.
- If your app is served under a base path, it is taken from the path part of `baseURL` (`https://host/app/` means `/app`), or set it with the `basePath` option. Step paths and a content path starting with `/` are joined to it, and page URLs are matched with it removed, so content paths stay app-relative.
- For each guide it navigates (`page.goto`) to the first step's `path` when that path is fixed, and to later fixed paths only when the page is not already there. A pattern path is never navigated to; an earlier click step must get there. This is a full page load, so a guide that relies on in-memory state set earlier in the session can fail in the test and still work for a real user.
- A content problem (bad URL, invalid JSON) is returned as a single result with `guideId: "(content)"`.

## Development

```bash
npm ci
npm run build -w knowtheway
npm test
npx playwright install chromium
npx playwright test -c examples/angular
```

`examples/angular` is the demo app and end-to-end test bed. The package is a single file with driver.js included, under 32 KB gzipped (checked in CI).

## License

MIT. See [LICENSE](LICENSE).
