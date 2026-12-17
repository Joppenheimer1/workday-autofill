# Changelog

## 0.7.2
- Autofill button moved to the top right, just below the site's header (measured per employer, so it doesn't cover the logo).
- The button is hidden on pages without an application step (job listings, candidate home).

## 0.7.1
- Renamed to **Autofill for Workday Applications** for the Chrome Web Store (trademark-safe name). Saved profiles are unaffected.

## 0.7.0
- **More screening questions** in *Common questions*: current *or former* employee, completed a bachelor's degree, background check, drug screening, Form I-9 / employment eligibility acknowledgement, citizenship / immigration status (wording from PIMCO's application).
- **School as a plain text box** (some tenants, e.g. PIMCO): types your school's name once. Previously the name and its alternatives were joined, e.g. "Columbia…, Columbia University".
- **Faster skills:** one search per skill and a short wait for each pick.
- The Autofill button and results panel are now in the **top-left corner**.
- Icons, a packaging script (`npm run package`) and **PUBLISHING.md** for the Chrome Web Store.

## 0.6.1
- **Backup searches only when the field is still empty.** Previously a correct first pick (e.g. your major) could go unrecognised if Workday took more than 2.5 s to show it, or showed it in an unfamiliar form, and the next alternative was searched. Now the field is checked after every pick (waiting up to ~8 s) and before every backup search. Any new selection or visible value stops the search. Confirmed with a slow-selection mock: 0.6.0 searched 4 times, 0.6.1 searches 3.
- Skills: progress on the button ("Filling… Skills 5/30") and a shorter wait between searches.

## 0.6.0: Fifth Raymond James test

| Report | Cause | Fix |
|---|---|---|
| Education years show 2020 (wanted 2025 / 2021) | The year was typed digit by digit, and Workday's year box expands a 2-digit year as you type: "2","0" → **2020**, then the remaining digits are ignored. | Each date part is entered whole first. Key-by-key typing is only a fallback when the page rejects that. Both are judged after the field loses focus. |
| Skills (and interests) appended to the last job's description, projects listed as jobs | "LANGUAGE AND IT SKILLS" and the projects heading weren't recognised as section headings. | Headings are recognised by keyword (skills, projects, education, experience, certifications, awards/interests…) when a line looks like a heading. Lines that look like a job title or company are never treated as headings. "Interests:" lines aren't skills. |
| Websites: three copies of LinkedIn | The duplicates come from Workday's own résumé parsing. The extension's per-entry lookup didn't find them, so it neither recognised nor flagged them. | Every link in the Websites section is read directly. Links already there aren't added again, and the panel offers **Delete N duplicate links** (uses each entry's Delete button). |

## 0.5.0: Fourth Raymond James test

| Report | Cause | Fix |
|---|---|---|
| School searched again after the first search already picked it | The selected school wasn't recognised: the extension only knew one kind of "selected item" markup, so it thought the pick failed and tried the next name. | A selection counts when a known selected-item element appears **or** the field visibly shows the chosen text. A correct first pick ends the search. |
| Résumé: "…pdf loading" under Couldn't complete | Workday's upload status message was read as an error, and checked before the upload finished. | Waits (up to 60 s) for "Successfully Uploaded" or for the status to clear. Only real field errors count. |
| Degree: "No option matching 'Bachelor of Science, 3.98/4 Jan 2025 / Coursework…'" | The parser took the whole line as the degree (a later "Minor in …" was read as "Degree in Field"). Also, "Bachelor's" ≠ "Bachelors" in matching. | Degree stops at the first comma or "/". The fill also trims saved degrees the same way. Apostrophes are ignored in matching. "3.98/4" GPAs are read. |
| Same link in Websites three times | Workday's own résumé parsing had already added it, and the extension added more. | Links already on the page (ignoring https, www., /in/, trailing slash) aren't added again. Empty entries are used first. Existing duplicates are listed for you to delete. |
| Education "From: Date wasn't accepted" | Not determined yet. | The message now shows what the page holds next to what was typed, to pin it down. |

## 0.4.0: Third Raymond James test

| Report | Cause | Fix |
|---|---|---|
| School search fails when there are many results (Columbia), works with one (Baruch) | Several equally close results were refused, which is right, but left you nothing to act on. | Close matches are shown as buttons in the panel. Clicking one selects it **and saves it on that education entry**, so later applications pick it automatically. Each entry can also list *other names for this school*, tried first. |
| Major not in the employer's list | Only one value was tried. | Each education entry has *alternative majors* ("Applied Mathematics; Mathematics"), tried in order. |
| Veteran: no option matching "I am not a protected veteran" | Raymond James words it "I AM NOT A VETERAN". | Equivalent wordings for each veteran answer. |
| Role descriptions broken mid-sentence | Each line of the PDF became its own line. | Wrapped lines are rejoined into whole bullets, both when a résumé is read and when filling, so profiles saved earlier are fixed too. |

## 0.3.0: Fixes from the second Raymond James test

| Symptom on the live page | Root cause | Fix |
|---|---|---|
| School or University still empty ("required and must have a value") | Two problems the 0.2.0 mock was too lenient to catch: (1) Enter was sent without `keyCode 13`, which Workday's handler checks; (2) the query was typed with the general text filler, which blurs the field, and Workday prompts clear their query on blur. The mock now behaves the same way, and the tests failed until this was fixed. | Real key codes on all synthetic key events. Search text is typed with focus kept, then Enter, then the fresh results are picked. Also fixes skills and "how did you hear". |
| Role Description: "Contains illegal characters < > [ ] \" { } \\" | Descriptions copied from the résumé contained those characters, plus symbol-font bullet glyphs (U+F0B7 etc.) from PDFs. | Workday text values are cleaned (`"` → `'`, brackets/braces → parentheses, `\` → `/`, `<` `>` removed, bullet glyphs dropped). The parser also strips private-use bullet glyphs. |
| Name and Date on the disability form left empty | They were wrongly grouped with disclosure questions. | Always filled from the profile and today's date. Employee ID is left alone. |
| Disclosures needed a trip to settings | Approval was only possible through the settings page. | The panel offers **Answer N disclosures with my saved answers**, a one-off approval for that step. "What is your gender?" is now recognised, and more "decline" wordings are accepted. |
| Double outlines around some questions | Nested field containers were both outlined. | Only the innermost container is used. |

### Added
- More screening questions, answered from a new **Common questions** profile section: relatives at the company, current employee, military spouse, non-compete, relocation, travel, on-site/hybrid, licenses (e.g. FINRA), salary expectations, availability, highest education. Each defaults to "Ask me", so nothing is answered until you set it.

## 0.2.0: Fixes from testing on Raymond James's Workday portal, plus résumé import

### Root causes found
Each cause below was confirmed by running the 0.1.0 code against the strict mock in `test/fixtures/my-experience.html`, unless noted.

| Symptom | Root cause | Fix |
|---|---|---|
| `Invalid Date: /2026` | `fillDate` skipped an empty month but still typed the year. Month was an easy-to-miss optional box in the profile. **Reproduced** (`Invalid Date: /2021`). | Segmented dates are filled all-or-nothing. A missing month is listed as "No month in your profile". Digits go in as key events (spinbuttons ignore value writes), and the page's own error message is read back. |
| Education dates empty | Workday uses year-only `firstYearAttended`/`lastYearAttended` fields. The old code only handled month+year pairs with "From/To" labels. **Reproduced.** | The date filler handles any combination of month/day/year segments. |
| Degree not selected | No mapping from résumé wording to Workday's list ("Master of Business Administration" → "MBA"). **Reproduced.** | Degree synonyms, with exact matches tried in preference order. |
| School / field search unreliable | `fillPrompt` accepted any visible option, including stale ones from a previous list, and picked the first partial match. | The filler waits for *new* results and for the list to stop changing, requires a strong match, refuses to guess between ties ("University of Michigan" → Ann Arbor *or* Dearborn), and verifies the selected pill. |
| Work experience showed old "test" values | **Not reproduced on the mock.** There, the old code found the entries and overwrote the test values. On the real page the likely cause is that the section/entry lookup failed. The old code then returned *silently*, leaving values Workday had remembered from an earlier session. Entry scoping could also cover more than one entry. | Entries are scoped by `aria-labelledby` or by the largest ancestor holding exactly one entry heading. A missing section is reported, not skipped. Existing values are kept and listed (never silently overwritten), with a one-click **Replace kept values**. **Copy page structure** in the panel exports the field layout without values, so the real cause can be pinned down. |
| Résumé not uploaded | Not implemented. | The saved résumé is attached to Workday's empty upload field (`DataTransfer`). The upload is confirmed by Workday's uploaded-file item. |
| "Filled" reported for values the page rejected | Success meant "DOM value assigned". | Every filler verifies the page kept the value (re-read after the React re-render, pill present, `aria-valuenow`, no field error). A post-fill pass demotes fields that now show validation errors. |

### Added
- **Résumé → profile** (PDF via vendored pdf.js, DOCX via a built-in zip reader). Runs locally with no network. Extracts contact details, links, location, jobs, education (degree, field, GPA, dates, completion status), skills, certifications, languages and projects. Nothing is invented: missing or uncertain fields are left blank and outlined for review.
- Profile editor: review highlights, reorder entries, education months/status, certifications, languages, projects.
- The original résumé is kept in `chrome.storage.local` for attaching to applications.
- Settings (all off by default except résumé attach): replace existing values; answer voluntary disclosures.
- Grouped results panel: validation errors / couldn't complete / missing from profile / needs you / kept / filled.

### Changed
- Voluntary disclosure (EEO, disability, veteran) questions are **no longer answered by default**. Allow it in settings.
- Generic fill-and-verify code moved to `src/content/fill.js`, so other platforms' adapters can reuse it.
