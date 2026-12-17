# Test Plan: Workday Autofill

Primary live test case: Raymond James, *Equipment Finance Relationship Manager* (R-0014086)
`https://raymondjames.wd1.myworkdayjobs.com/en-US/RaymondJamesCareers/job/Remote-Michigan---United-States/Equipment-Finance-Relationship-Manager_R-0014086/apply/applyManually`

Markup varies between employers, so confirm each phase on at least 3 different Workday tenants.
**Never click Submit while testing.** Stop at Review.

## 0. Automated (`npm test`): run on every change
| Suite | What it proves | Status (v0.7.0) |
|---|---|---|
| `test/parse.test.js` | Two résumé layouts parse correctly. Missing months/addresses are flagged, never invented. | 17/17 pass |
| `test/options.e2e.js` | Real options page with the extension loaded: PDF upload → form filled → missing fields highlighted → edit clears highlight → reorder/add/remove → save → reload persists → résumé bytes stored intact → DOCX upload keeps fields the résumé lacks. No page errors. | 12/12 pass |
| `test/workday.e2e.js` | Mock My Information. Strict mock My Experience: React-style reverting inputs, key-only date spinbuttons, async search that needs keyCode 13 and clears on blur, illegal-character validation, async Add, pre-filled "test" entry. Questions/disclosures mock using Raymond James's question wording | 33/33 pass |

What `workday.e2e.js` checks:
- Old values are kept and reported, then replaced only via **Replace kept values**.
- A second job is added and filled.
- Month/year dates are accepted with no `Invalid Date`.
- A current job ticks the box and skips the To date.
- Two education entries are added.
- An ambiguous school is *not* guessed.
- Degree wording is mapped (Bachelor's Degree, MBA). Field of study, GPA and year-only dates are filled.
- Skills are added.
- The résumé is attached with the same name and size as the saved file.
- Website and LinkedIn are filled.
- Values survive blur.
- With a blank month, the year is **not** typed and the field is reported as missing.
- Save and Continue is never clicked.

The mocks model Workday's markup from public knowledge of it. They are not a copy of Raymond James's page, so the manual phases below are still required.

## Setup
1. `chrome://extensions` → Developer mode → Load unpacked (or reload after updating).
2. Create a Workday candidate account for the tenant (Raymond James requires one).

## Phase 1: Résumé → profile (manual, your real résumé)
| # | Step | Expected |
|---|---|---|
| 1.1 | Options → **Upload résumé** with your PDF | Banner: "Read N jobs, N education entries, N skills". Form filled |
| 1.2 | Look for orange outlines | Only genuinely missing/uncertain fields (street, postal code, months not on the résumé, title/company if swapped) |
| 1.3 | Check each job's title/company/dates against the résumé | Correct. Fix any errors and note them for parser improvements |
| 1.4 | Same with a DOCX export of your résumé | Same results |
| 1.5 | Fill the highlighted fields, reorder if needed, **Save profile** | "Saved." |
| 1.6 | Close and reopen the options page | Everything persists. "Saved: <file>" shown |
| 1.7 | Scanned/image-only PDF | Clear "no text could be read" message. Form unchanged |

## Phase 2: Raymond James My Information
| # | Step | Expected |
|---|---|---|
| 2.1 | Open the posting → Apply Manually → sign in | Button: "Autofill: My Information" |
| 2.2 | Click Autofill | Panel groups results. Name, address, state, phone, email, how-did-you-hear and previous-worker filled and accepted |
| 2.3 | Click **Save and Continue** yourself | No "required"/invalid errors on fields the panel listed as filled |
| 2.4 | Return to this step after an earlier session | Differing remembered values appear under **Kept**. **Replace** overwrites them |

## Phase 3: Raymond James My Experience (the reported failures)
| # | Step | Expected |
|---|---|---|
| 3.1 | Autofill with "attach résumé" on and no file uploaded yet | Résumé attached and Workday shows it as uploaded. Filling starts after Workday finishes parsing it |
| 3.2 | Work experience | One entry per job (Add Another clicked as needed). Values are in the right entry. Old "test" values listed as Kept → **Replace** fixes them |
| 3.3 | Dates | From/To month+year show with no `Invalid Date`. A job without a month in the profile is listed under "Missing from your profile" and left empty |
| 3.4 | Education | Entries added. School found through search, or listed as "no result"/"several matches" for you to pick. Degree and field of study selected. Years filled |
| 3.5 | Skills, LinkedIn, websites | Filled. Skills not in Workday's list are listed by name |
| 3.6 | Click **Save and Continue** | Workday reports no errors on fields the panel listed as filled |
| 3.7 | If anything is wrong | Click **Copy page structure** in the panel and send the text with a description. It contains field ids/labels only, no values |

## Phase 4: Questions & disclosures
| # | Case | Expected |
|---|---|---|
| 4.1 | Authorized to work / sponsorship / 18+ | Answered from profile |
| 4.2 | Employer-specific question | Listed under "Needs you", not guessed |
| 4.3 | Terms/acknowledgement | Never ticked. Listed under "Needs you" |
| 4.4 | Voluntary disclosures with the setting **off** (default) | Nothing answered. Each listed for you |
| 4.5 | With the setting **on** | Your answers (or the employer's decline option) selected |

## Phase 5: Safety & privacy
| # | Case | Expected |
|---|---|---|
| 5.1 | Any step | Never clicks Next, Save and Continue, or Submit |
| 5.2 | DevTools → Network while uploading a résumé on the options page | No requests |
| 5.3 | Non-Workday site | No button, no script |
| 5.4 | Options: Delete profile | Profile **and** saved résumé removed |
| 5.5 | Copy page structure → paste into a text editor | No names, emails, dates or answers you entered |

## Regression log
For every failure, record the tenant (no personal data), the step, the field label and the panel message, plus the **Copy page structure** output. Add a fixture reproducing it before fixing.
