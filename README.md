# Autofill for Workday Applications

A free Chrome extension that fills out Workday job applications for you, from a profile you set up once by uploading your résumé.

- **Saves time:** fills personal info, work history, education, skills and common screening questions on each step.
- **Private:** your profile and résumé stay in your browser. Nothing is sent to any server. No account, no tracking, no ads.
- **You stay in control:** it never clicks Submit. It shows what it filled, what it left for you, and it doesn't overwrite answers already on the page unless you say so.

Works on job sites hosted by Workday (addresses like `company.wd1.myworkdayjobs.com`), in Google Chrome, Microsoft Edge, Brave and other Chromium browsers.
*Not affiliated with or endorsed by Workday, Inc.*

---

## Install (about 2 minutes)

The extension isn't in the Chrome Web Store yet, so it's installed from this download. Chrome calls this "loading an unpacked extension".

1. **Download** the latest version: **[⬇ Download ZIP](https://github.com/Joppenheimer1/workday-autofill/archive/refs/heads/main.zip)**
   (or on this page: green **Code** button → **Download ZIP**).
2. **Unzip** it. Double-click the file on Mac, or right-click → *Extract All* on Windows. You'll get a folder named `workday-autofill-main`.
   Move that folder somewhere permanent, like your Documents folder. **Chrome uses the folder directly, so don't delete it afterwards.**
3. In Chrome, open a new tab and go to **`chrome://extensions`**. (Edge: `edge://extensions`, Brave: `brave://extensions`.)
4. Turn on **Developer mode** with the switch in the top-right corner. (Edge: in the left sidebar.)
5. Click **Load unpacked** and select the `workday-autofill-main` folder: the one that contains `manifest.json`.
6. The extension appears in the list. Click the **puzzle-piece icon** in the toolbar and **pin** "Autofill for Workday Applications" so its icon is always visible.

> Chrome may show a notice about "developer mode extensions" when it starts. That's normal for extensions installed this way. Click away or *Cancel*: the extension keeps working.

## Set up your profile (once)

1. Click the extension's icon in the toolbar. Your profile page opens.
2. Click **Upload résumé** and choose your résumé as a **PDF or Word (.docx)** file. It's read on your computer, not uploaded anywhere.
3. Check the form. Fields **outlined in orange** are missing or worth a second look: usually your street address, postal code, and any job months the résumé doesn't show.
4. Optional but worth it:
   - **Education → Other names for this school / Alternative majors:** e.g. "Applied Mathematics; Mathematics". These are tried when your exact school or major isn't in an employer's list.
   - **Common questions:** your answers to sponsorship, relocation, background check, salary expectations and so on. Anything left on "Ask me" is left for you to answer.
   - **Voluntary self-identification:** these are only used when you approve it on the page.
5. Click **Save profile**. Your profile is reused for every application; there's no need to upload again.

## Apply for a job

1. Open a job on a Workday site, click **Apply** → **Apply Manually**, and sign in or create the employer's Workday account.
2. On each step, click the blue **Autofill** button at the **top right, just below the site's header**. It only appears on application steps.
3. A panel shows the results:
   - **Filled and accepted:** done.
   - **Needs you / Couldn't complete / Missing from your profile:** outlined in orange on the page. Click an item to jump to it.
   - **Several close matches** (e.g. a university with many campuses): click the right one. It's remembered for next time.
   - **Kept existing values:** answers already on the page are left alone. Click **Replace … with my profile** if you want yours.
   - **Voluntary disclosures:** click **Answer … with my saved answers** to approve, or answer them yourself.
<img src="docs/panel.png" alt="Results panel: filled fields, close matches to pick from, duplicate links to delete, kept values" width="380">

4. Review the page, then click **Save and Continue** yourself. On the last step you review and **Submit** yourself.

## Update to a new version

Download the ZIP again (step 1 above) and unzip it **over your existing folder**, replacing the files. Then go to `chrome://extensions` and click the **↻ reload** icon on the extension. Your saved profile is kept.

(Don't *Remove* the extension to update: that deletes your saved profile.)

## Uninstall

`chrome://extensions` → **Remove** on the extension. This also deletes your saved profile and résumé from the browser. Then delete the folder.

## Troubleshooting

| Problem | Fix |
|---|---|
| No Autofill button on the page | Make sure the address contains `myworkdayjobs.com` or `myworkday.com`. Reload the page. Check the extension is turned on in `chrome://extensions`. |
| "Load unpacked" says *manifest file is missing* | You selected the wrong folder. Choose the folder that directly contains `manifest.json` (sometimes one level down after unzipping). |
| A field is wrong or keeps failing | Click **Copy page structure** in the panel. It copies the form's layout without anything you typed. [Open an issue](https://github.com/Joppenheimer1/workday-autofill/issues) and paste it in with a short description. |
| Résumé read badly | Unusual layouts (columns, tables, scanned images) parse less well. Fix the fields on the profile page and save. You only do this once. |
| Skills take a while | Each skill needs its own search in the employer's list. The button shows progress ("Skills 5/30"). |

## Privacy

Everything stays on your device in Chrome's extension storage: the profile, the résumé file, the settings. The extension makes no network requests of its own and has no analytics. It only runs on Workday job sites. Details: [PRIVACY.md](PRIVACY.md).

---

# For developers

## What it fills
| Workday step | Fields |
|---|---|
| My Information | How did you hear, previously employed, country, legal name, address, state, postal code, email, phone type, phone number |
| My Experience | Attaches your saved résumé. Adds and fills work experience entries (title, company, location, currently work here, month/year dates, description) and education entries (school search, degree, field of study search, GPA, years). Skills, LinkedIn, websites |
| Application Questions | Work authorization, sponsorship, 18+, previous/current employment, relatives at the company, military spouse, non-compete, relocation, travel, on-site, licenses, salary expectations, availability, highest education (matched by question text, from the profile's *Common questions*; unanswered ones are left for you) |
| Voluntary Disclosures / Self Identify | Name and today's date always. Gender, Hispanic/Latino, race, veteran and disability **only after you approve**: either the panel's *Answer disclosures* button (that step only) or the setting |
| Review | Nothing. It never submits |

After each run, a panel groups the results:
- **Validation errors:** the page shows an error on the field.
- **Couldn't complete:** e.g. no matching option, or several equally good matches.
- **Missing from your profile.**
- **Needs you:** agreements, disclosures, questions it doesn't recognise, required fields left empty.
- **Kept existing values:** values already on the page that differ from your profile.
- **Filled and accepted:** counted, not listed.

"Filled" means the page *kept* the value. The value is re-read after React re-renders, the selected item is checked, and no field error may be showing. Problem fields get an orange outline, kept ones a dashed blue one, and filled ones a faint green one. Click a row to scroll to its field.

**Existing values are never overwritten silently.** Workday often restores data from an earlier session. If any was kept, the panel offers **Replace N kept values with my profile**. You can also turn on overwriting in settings.

**Copy page structure** copies the step's field ids, labels and headings (no values you typed) so you can report a page the extension doesn't handle.

Optional: turn on *"Fill each new step automatically"* on the options page. A `MutationObserver` notices when Workday swaps in the next step and fills it. You still click Save and Continue.

## How it handles Workday
- **React inputs:** values are written through the native `HTMLInputElement` value setter, then `input`, `change` and `blur` events are dispatched so React's state updates. Assigning `.value` directly does not update it.
- **Custom dropdowns** (`button[aria-haspopup=listbox]`): the extension clicks to open, waits for *newly shown* `[role=option]`s, and picks by preference (exact, in the order of the candidates; then prefix; then contains). Long virtualised lists use type-ahead. Degrees are mapped to Workday wording ("B.S." → "Bachelor's Degree", "Master of Business Administration" → "MBA").
- **Search prompts** (school, field of study, skills, how did you hear): the extension types, presses Enter, waits for fresh results to stop changing, picks a strong match, and drills into categories when needed. It refuses to guess between tied matches. Success is confirmed by the selected pill.
- **Segmented dates:** digits are sent as key events to each month/day/year spinbutton. Success is confirmed by `aria-valuenow` and the absence of the field's error message. A year is never typed without its month (that produced `Invalid Date: /2026`).
- **Repeatable sections:** the extension clicks Add / Add Another until there are enough entries, waits for each new entry's inputs to render, and scopes each entry by `aria-labelledby` or by its heading, so values can't leak into a neighbouring entry.
- **Résumé:** the saved file is attached to Workday's empty upload input through `DataTransfer`. Success is confirmed by Workday's uploaded-file item. After that, the extension waits for Workday's own résumé parsing to settle before filling.
- **Finding fields:** known `data-automation-id`s and ids (old and new Workday markup) first, then the visible label text, so tenant-specific layouts still mostly work.
- **Multi-step SPA:** a debounced `MutationObserver` on `document.body` re-detects the step (page automation ids, then the active progress-bar step).

## Project layout
```
manifest.json
src/background.js           toolbar icon → options page
src/content/dom.js          site-agnostic helpers: React-safe typing, clicks, matching, highlights
src/content/fill.js         site-agnostic fill + verify engine (text, select, listbox, radio, checkbox, file) and the results report
src/content/profile.js      profile schema/defaults, settings, saved résumé (chrome.storage.local)
src/resume/parse.js         résumé text → profile + review flags (pure function, unit-tested)
src/resume/extract.js       PDF (pdf.js) / DOCX (zip + DecompressionStream) → text, in the browser
vendor/pdfjs/               Mozilla pdf.js 4.10.38, unmodified (Apache-2.0)
src/adapters/registry.js    adapter interface + registry
src/adapters/workday.js     Workday adapter: step detection + per-step fillers
src/content/main.js         floating button, report panel, MutationObserver (adapter-agnostic)
src/content/overlay.css
src/options/                profile editor: résumé upload, review highlights, reorder, import/export/delete
test/                       parser unit tests, options-page and Workday end-to-end tests, synthetic fixtures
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
npm test            # parser unit tests + two Playwright suites (needs Playwright + Chromium)
npm run fixtures    # regenerate the synthetic résumé PDF/DOCX
```
- `test/parse.test.js`: parser on two résumé layouts (fake people).
- `test/options.e2e.js`: on the real options page with the extension loaded: upload PDF, review highlights, edit, reorder, save, reload, check persistence and the stored file bytes, then upload DOCX.
- `test/workday.e2e.js`: mock Workday steps served at a fake `*.myworkdayjobs.com` URL. The My Experience mock is deliberately strict:
  - text inputs revert unless React-style input events fire
  - date spinbuttons accept key presses only
  - search results arrive asynchronously
  - entries render after Add
  - entry 1 holds old "test" data
  
  The test checks what the page accepted, the kept/replace flow, the résumé attachment, and that a missing month never produces `Invalid Date`.

The mocks are modelled on Workday's markup, not copied from Raymond James's page. That page needs a sign-in, so it has to be checked by hand (see TEST_PLAN.md).

## Limitations
- Workday tenants customise their questions, so unusual questions are highlighted for you instead of being guessed.
- Résumé parsing is heuristic. Unusual layouts (multi-column, tables, text in images, scanned PDFs) may need more manual edits; the review highlights show where. Scanned PDFs have no text and are rejected with a message.
- A school or skill that isn't in the employer's Workday list is reported, not substituted with "Other".
- Country and state values must match Workday's wording (e.g. "United States of America"). The parser expands US state abbreviations.
- Tested against mocks only, not yet against a live Workday tenant (see TEST_PLAN.md, Phase 2).

Not affiliated with or endorsed by Workday, Inc.

Publishing to the Chrome Web Store: see [PUBLISHING.md](PUBLISHING.md).

Privacy: see [PRIVACY.md](PRIVACY.md). Test plan: see [TEST_PLAN.md](TEST_PLAN.md).
