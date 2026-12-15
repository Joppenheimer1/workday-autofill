# Test Plan: Workday Autofill

Work goes step by step through the Workday flow. Don't start a phase until the previous one passes on at least **3 different real Workday tenants**, because markup varies between employers.

## 0. Automated (every change)
`npm test`: loads the extension in Chromium against `test/fixtures/my-information.html` served on a `*.myworkdayjobs.com` URL.
- [x] Text inputs commit through React-style `input` events (first/last name, address, city, postal, email, phone)
- [x] Custom listbox dropdowns: country, state, phone type
- [x] Search prompt: "How did you hear" (pill appears)
- [x] Radio: previously employed → No
- [x] Unknown required field ("Badge ID") is outlined orange and listed
- [x] "Save and Continue" is **not** clicked

Add a fixture per step as each phase lands (`my-experience.html`, `questions.html`, `self-identify.html`).

## Setup for manual testing
1. Load unpacked. Fill in the profile with test data: one job marked current, one past job, two education entries, three skills, LinkedIn and GitHub links.
2. Use real public postings on `*.myworkdayjobs.com` from several employers. Create a candidate account per tenant (Workday requires one) using an email alias.
3. **Never click Submit while testing.** Stop at the Review step and withdraw or abandon the application.

## Phase 1: My Information (start here)
| # | Case | Expected |
|---|---|---|
| 1.1 | Open Apply → Apply Manually → My Information | Button reads "Autofill: My Information" |
| 1.2 | Click Autofill | Name, address, email, phone filled. Country, state and phone type selected. "How did you hear" pill added. Previous worker = No |
| 1.3 | Click Save and Continue (manually) | No "required field" errors for fields we filled. This confirms React state updated, not only the DOM |
| 1.4 | Change country to Canada in profile and re-run | State list shows provinces. Province is selected or flagged |
| 1.5 | Empty profile | Panel says the profile is empty. Nothing filled |
| 1.6 | Tenant with extra required field (e.g. "Preferred name?") | Field outlined orange and listed in panel |
| 1.7 | Run Autofill twice | Idempotent: no duplicate pills, values unchanged |
| 1.8 | Newer-markup tenant (`id="name--legalName--firstName"`) | Same as 1.2 |

## Phase 2: My Experience
| # | Case | Expected |
|---|---|---|
| 2.1 | 2 jobs in profile, page shows 0 entries | Two "Work Experience" rows added and filled, including From/To dates |
| 2.2 | "Currently work here" job | Checkbox ticked, To date left empty |
| 2.3 | Resume already parsed (rows pre-exist) | Existing rows overwritten in order. No extra rows |
| 2.4 | Education: degree not in Workday list | Degree outlined, school/field still filled |
| 2.5 | Skills: one skill not in Workday list | Panel says "2/3 skills matched" |
| 2.6 | LinkedIn + websites | LinkedIn field filled. GitHub/website added as Website rows |

## Phase 3: Application Questions
| # | Case | Expected |
|---|---|---|
| 3.1 | "Are you legally authorized to work in the US?" (dropdown) | Yes |
| 3.2 | "Will you now or in the future require sponsorship?" (radio) | No |
| 3.3 | Employer-specific question (e.g. "Willing to relocate?") | Not guessed. Outlined and listed |
| 3.4 | Terms/acknowledgement checkbox | Never ticked. Listed as "review and accept yourself" |

## Phase 4: Voluntary Disclosures & Self Identify
| # | Case | Expected |
|---|---|---|
| 4.1 | Defaults (decline) | Each question gets the tenant's decline option, whatever its wording |
| 4.2 | Specific answers set in profile | Matching options selected |
| 4.3 | Disability form (CC-305) | Disability checkbox chosen, name filled, today's date filled |

## Phase 5: Flow & safety
| # | Case | Expected |
|---|---|---|
| 5.1 | Auto-fill-on-new-step **off**, click Save and Continue | Button label updates to the new step. Nothing filled until clicked |
| 5.2 | Auto-fill-on-new-step **on** | Each new step fills about 1s after it appears. Review step is never filled |
| 5.3 | Any step | The extension never clicks Next, Save and Continue, or Submit |
| 5.4 | Non-Workday site | No button, no script (check DevTools Sources) |
| 5.5 | Network (DevTools → Network, filter by extension) | Zero requests made by the extension |
| 5.6 | Options: export → delete → import → save | Profile restored exactly |
| 5.7 | Uninstall/reinstall | Profile gone |

## Regression log
Record tenant URL (no personal data), step, field label, and what happened for every failure, then add a fixture reproducing it before fixing.
