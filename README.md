# Workday Autofill

A Chrome extension (Manifest V3) that fills Workday job applications from a profile you enter once. Your data stays on your device, and **the extension never submits anything**: you review each step and click Save and Continue / Submit yourself.

## Install (unpacked)
1. `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → select this folder.
2. Click the extension's toolbar icon to open your profile and fill it in, then click **Save profile**.
3. Open a job on `*.myworkdayjobs.com`, click Apply, and sign in. A blue **Autofill** button appears at the bottom right. Click it on each step.

## What it fills
| Workday step | Fields |
|---|---|
| My Information | How did you hear, previously employed, country, legal name, address, state, postal code, email, phone type, phone number |
| My Experience | Work experience entries (adds rows as needed, including dates and "currently work here"), education entries, skills, LinkedIn, websites (GitHub, personal site) |
| Application Questions | Work authorization, sponsorship, 18+, previous employment (matched by question text) |
| Voluntary Disclosures / Self Identify | Gender, Hispanic/Latino, race, veteran, disability, name, today's date |
| Review | Nothing. It never submits |

After each run, a panel lists what it could not fill. Those fields get an **orange outline**, and fields it filled get a faint green one. Clicking a row in the panel scrolls to that field. Terms and consent checkboxes are always left for you.

Optional: turn on *"Fill each new step automatically"* on the options page. A `MutationObserver` notices when Workday swaps in the next step and fills it. You still click Save and Continue.

## How it handles Workday
- **React inputs:** values are written through the native `HTMLInputElement` value setter, then `input`, `change` and `blur` events are dispatched so React's state updates. Assigning `.value` directly does not update it.
- **Custom dropdowns** (`button[aria-haspopup=listbox]`): the extension clicks to open, waits for `[role=option]`, and picks the best match (exact > prefix > contains). Long virtualised lists like Country use type-ahead.
- **Search prompts** (How did you hear, Skills, School): the extension types, presses Enter, picks the best option, and drills into categories when needed.
- **Date spinbuttons:** native setter first, then falls back to keystrokes.
- **Finding fields:** known `data-automation-id`s and ids (old and new Workday markup) first, then the visible label text, so tenant-specific layouts still mostly work.
- **Multi-step SPA:** a debounced `MutationObserver` on `document.body` re-detects the step (page automation ids, then the active progress-bar step).

## Project layout
```
manifest.json
src/background.js           toolbar icon → options page
src/content/dom.js          site-agnostic helpers: React-safe typing, clicks, matching, highlights
src/content/profile.js      profile schema/defaults + chrome.storage.local (shared with options page)
src/adapters/registry.js    adapter interface + registry
src/adapters/workday.js     Workday adapter: step detection + per-step fillers
src/content/main.js         floating button, report panel, MutationObserver (adapter-agnostic)
src/content/overlay.css
src/options/                profile editor (import/export/delete)
test/e2e.js                 Playwright test: loads the extension against a mock Workday page
```

## Adding Greenhouse, Lever and iCIMS later
The content runtime (`main.js`, `dom.js`, `profile.js`) knows nothing about Workday. Each ATS is one adapter:
```js
WA.registerAdapter({ id, matches(location), detectStep(doc), fillStep(step, profile, report), stepRoot(doc) });
```
To add a site:
1. Create `src/adapters/greenhouse.js` (or `lever.js`, `icims.js`) and register the adapter.
2. Add the file to `content_scripts.js` and the host to `matches` in `manifest.json` (`boards.greenhouse.io`, `job-boards.greenhouse.io`, `jobs.lever.co`, `*.icims.com`).
3. Greenhouse and Lever are single-page forms, so `detectStep` returns one step. Greenhouse uses react-select dropdowns, which work with the same open, wait, click approach. iCIMS renders its form inside an iframe, so its content script needs `"all_frames": true`.
4. Add a fixture and a test case.

The profile schema is ATS-neutral, so it does not need to change.

## Development
```
npm test     # needs Playwright + Chromium installed
```
The test serves `test/fixtures/my-information.html` at a fake `acme.wd1.myworkdayjobs.com` URL with the extension loaded. It checks every field value, the highlighting of an unknown required field, and that Save and Continue was **not** clicked.

## Limitations
- Workday tenants customise their questions, so unusual questions are highlighted for you instead of being guessed.
- Resume upload is not automated, because browsers don't allow extensions to attach local files silently. Upload your resume yourself. Workday's resume parsing may then pre-fill parts of My Experience, and Autofill adds the rest.
- Country and state values must match Workday's wording (e.g. "United States of America").

Privacy: see [PRIVACY.md](PRIVACY.md). Test plan: see [TEST_PLAN.md](TEST_PLAN.md).
