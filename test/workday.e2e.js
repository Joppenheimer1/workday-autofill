// Loads the unpacked extension in Chromium, serves mock Workday steps on a
// *.myworkdayjobs.com URL, runs Autofill and checks what the *page* accepted.
// Run: node test/workday.e2e.js
const { chromium } = require("playwright");
const assert = require("assert");
const path = require("path");
const fs = require("fs");
const os = require("os");

const EXT = path.resolve(__dirname, "..");
const FIX = path.join(__dirname, "fixtures");
const BASE = "https://acme.wd1.myworkdayjobs.com/en-US/careers/job/Engineer_R1/apply/applyManually";

// The profile the résumé workflow produces for resume-a.pdf (see options.e2e.js), plus the
// fields a résumé doesn't have.
const PROFILE = {
  personal: { firstName: "Jordan", middleName: "A", lastName: "Rivera", email: "jordan.rivera@example.com", phone: "6165550142", phoneType: "Mobile" },
  address: { line1: "100 Example St", city: "Grand Rapids", state: "Michigan", postalCode: "49503", country: "United States of America" },
  links: { linkedin: "https://linkedin.com/in/jordan-rivera-demo", github: "https://github.com/jrivera-demo", website: "linkedin.com/in/jordan-rivera-demo" },
  experience: [
    { title: "Senior Relationship Manager", company: "Lakeshore Equipment Finance Inc.", location: "Detroit, MI", current: true, startMonth: "3", startYear: "2021", endMonth: "", endYear: "", description: "Managed a $120M portfolio." },
    { title: "Credit Analyst", company: "Great Lakes Bank", location: "Lansing, MI", current: false, startMonth: "6", startYear: "2017", endMonth: "2", endYear: "2021", description: "\uf0b7 Underwrote \"middle-market\" loans [up to $5M] {C&I}\n• Cut review time <30 days> using a C:\\ macro" },
  ],
  education: [
    { school: "University of Michigan", degree: "Bachelor of Business Administration", field: "Finance", gpa: "3.6", startMonth: "9", startYear: "2013", endMonth: "5", endYear: "2017", status: "Completed" },
    { school: "Western Michigan University", degree: "Master of Business Administration", field: "Financial Engineering", fieldAlternatives: "Applied Mathematics; Mathematics", gpa: "", startMonth: "", startYear: "", endMonth: "5", endYear: "2027", status: "In progress" },
  ],
  skills: ["Credit Analysis", "Equipment Leasing", "Salesforce", "Excel", "SQL"],
  workAuth: { howHeard: "LinkedIn", previouslyEmployed: "No" },
};
const RESUME = { name: "resume-a.pdf", type: "application/pdf", size: fs.statSync(path.join(FIX, "resume-a.pdf")).size,
  data: fs.readFileSync(path.join(FIX, "resume-a.pdf")).toString("base64"), savedAt: new Date().toISOString() };

const results = [];
async function check(name, fn) {
  try { await fn(); results.push(["ok  ", name]); } catch (e) { results.push(["FAIL", `${name}\n      ${e.message.split("\n").slice(0, 14).join("\n      ")}`]); }
}

(async () => {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "wa-")), {
    headless: true, channel: "chromium",
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  await ctx.route("https://*.myworkdayjobs.com/**", (r) => {
    const step = new URL(r.request().url()).searchParams.get("step") || "my-information";
    r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(FIX, `${step}.html`)) });
  });
  let [sw] = ctx.serviceWorkers();
  sw ||= await ctx.waitForEvent("serviceworker");
  const setStore = (o) => sw.evaluate((o) => chrome.storage.local.set(o), o);

  async function autofill(page, which = ".wa-btn") {
    await page.locator(`#wa-root ${which}`).click();
    await page.waitForFunction(() => {
      const b = document.querySelector("#wa-root .wa-btn");
      return b && !b.disabled && !b.textContent.includes("Filling");
    }, null, { timeout: 90000 });
  }
  const groups = (page) => page.evaluate(() => [...document.querySelectorAll("#wa-root .wa-group")].map((g) => g.textContent.trim()));
  const listed = (page) => page.evaluate(() => [...document.querySelectorAll("#wa-root .wa-misses li")].map((l) => l.textContent.trim()));

  // ---------------------------------------------------------------- My Information
  await setStore({ profile: PROFILE, resume: RESUME, settings: {} });
  {
    const page = await ctx.newPage();
    await page.goto(BASE);
    await page.locator("#wa-root .wa-btn").waitFor();
    await autofill(page);
    const r = await page.evaluate(() => {
      const v = (id) => document.querySelector(`[data-automation-id="${id}"]`);
      return {
        firstName: v("legalNameSection_firstName").dataset.committed, city: v("addressSection_city").dataset.committed,
        phone: v("phone-number").dataset.committed, country: v("countryDropdown").textContent, state: v("addressSection_countryRegion").textContent,
        phoneType: v("phone-device-type").textContent, source: document.querySelector('[data-automation-id="selectedItem"]')?.textContent,
        prevNo: document.getElementById("prevN").checked,
        badge: document.querySelector('[data-automation-id="formField-extension"]').className, next: !!window.__nextClicked,
      };
    });
    await check("My Information: text, dropdowns, prompt, radio accepted", () => assert.deepStrictEqual(
      [r.firstName, r.city, r.phone, r.country, r.state, r.phoneType, r.source, r.prevNo],
      ["Jordan", "Grand Rapids", "6165550142", "United States of America", "Michigan", "Mobile", "LinkedIn", true]));
    await check("My Information: unknown required field flagged", () => assert.match(r.badge, /wa-unfilled/));
    await check("My Information: never clicks Save and Continue", () => assert.strictEqual(r.next, false));
    console.log("My Information panel:", await groups(page));
    await page.close();
  }

  // ---------------------------------------------------------------- My Experience
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + "?step=my-experience");
  await page.locator("#wa-root .wa-btn").waitFor();
  await autofill(page);
  const v = (id) => page.locator(`[id="${id}"]`).inputValue();
  const now = (id) => page.locator(`[id="${id}"]`).getAttribute("aria-valuenow");
  const pill = (id) => page.evaluate((id) => [...document.getElementById(id).closest("[data-automation-id=multiselectInputContainer]").querySelectorAll(".pill")].map((p) => p.textContent), id);
  const g1 = await groups(page), l1 = await listed(page);
  console.log("My Experience panel:", g1, "\n  ", l1.join("\n   "));

  await check("existing 'test' values are kept, not overwritten, and reported", async () => {
    assert.strictEqual(await v("workExperience-1--jobTitle"), "test");
    assert.ok(l1.some((l) => /Work Experience 1: Job title.*Kept existing "test"/.test(l)));
  });
  await check("second job added with Add Another and filled", async () => {
    assert.strictEqual(await v("workExperience-2--jobTitle"), "Credit Analyst");
    assert.strictEqual(await v("workExperience-2--companyName"), "Great Lakes Bank");
    assert.strictEqual(await v("workExperience-2--roleDescription"),
      "Underwrote 'middle-market' loans (up to $5M) (C&I)\nCut review time 30 days using a C:/ macro");
  });
  await check("segmented dates accepted (keys only widget), no Invalid Date", async () => {
    assert.deepStrictEqual([await now("workExperience-2--startDate-dateSectionMonth-input"), await now("workExperience-2--startDate-dateSectionYear-input"),
      await now("workExperience-2--endDate-dateSectionMonth-input"), await now("workExperience-2--endDate-dateSectionYear-input")], ["6", "2017", "2", "2021"]);
    assert.deepStrictEqual([await now("workExperience-1--startDate-dateSectionMonth-input"), await now("workExperience-1--startDate-dateSectionYear-input")], ["3", "2021"]);
    const errs = await page.evaluate(() => [...document.querySelectorAll('[data-automation-id="errorMessage"]')].filter((e) => !e.hidden).map((e) => e.textContent));
    assert.deepStrictEqual(errs, []);
  });
  await check("current job: checkbox ticked, To date skipped", async () =>
    assert.strictEqual(await page.locator('[id="workExperience-1--currentlyWorkHere"]').isChecked(), true));
  await check("two education entries added; ambiguous school NOT guessed", async () => {
    assert.deepStrictEqual(await pill("education-1--schoolName"), []);
    assert.ok(l1.some((l) => /Education 1: School.*Several close matches/.test(l)), "ambiguity reported");
    assert.deepStrictEqual(await pill("education-2--schoolName"), ["Western Michigan University"]);
  });
  await check("degree mapped to Workday wording; field, GPA, year-only dates", async () => {
    assert.strictEqual(await page.locator('[id="education-1--degree"]').textContent(), "Bachelor's Degree");
    assert.strictEqual(await page.locator('[id="education-2--degree"]').textContent(), "MBA");
    assert.deepStrictEqual(await pill("education-1--fieldOfStudy"), ["Finance"]);
    assert.strictEqual(await v("education-1--gradeAverage"), "3.6");
    assert.deepStrictEqual([await now("education-1--firstYearAttended-dateSectionYear-input"), await now("education-1--lastYearAttended-dateSectionYear-input"),
      await now("education-2--lastYearAttended-dateSectionYear-input")], ["2013", "2017", "2027"]);
  });
  await check("a correct first search is not repeated (selection shown as plain text)", async () => {
    const n = await page.evaluate(() => window.__searches);
    assert.strictEqual(n.schools, 2, JSON.stringify(n)); // 1 for Western Michigan + 1 for the ambiguous Michigan search
  });
  await check("résumé 'loading' status not mistaken for an error", async () =>
    assert.ok(!l1.some((l) => /Résumé/.test(l)), l1.join(" | ")));
  await check("year boxes that expand 2-digit years get the full year (the '2020' bug)", async () => {
    assert.deepStrictEqual([await v("education-1--firstYearAttended-dateSectionYear-input"), await v("education-2--lastYearAttended-dateSectionYear-input")], ["2013", "2027"]);
  });
  await check("slow-to-show major: no backup search once the field populated", async () => {
    const n = await page.evaluate(() => window.__searches);
    // Finance (1) + Financial Engineering, not in the list (1) + Applied Mathematics (1). Mathematics never searched.
    assert.strictEqual(n.fields, 3, JSON.stringify(n));
    assert.deepStrictEqual(await pill("education-1--fieldOfStudy"), ["Finance"]);
  });
  await check("major not in the list: first listed alternative used", async () =>
    assert.deepStrictEqual(await pill("education-2--fieldOfStudy"), ["Applied Mathematics"]));
  await check("close school matches offered as buttons; picking one selects it and saves it on the profile", async () => {
    const btns = page.locator("#wa-root li", { hasText: "Education 1: School" }).locator(".wa-choices button");
    assert.deepStrictEqual(await btns.allTextContents(), ["University of Michigan - Ann Arbor", "University of Michigan - Dearborn"]);
    await btns.first().click();
    await page.waitForFunction(() => ![...document.querySelectorAll("#wa-root li")].some((li) => /Education 1: School/.test(li.textContent) && li.querySelector(".wa-choices")), null, { timeout: 20000 });
    assert.deepStrictEqual(await pill("education-1--schoolName"), ["University of Michigan - Ann Arbor"]);
    const saved = await sw.evaluate(() => chrome.storage.local.get("profile"));
    assert.strictEqual(saved.profile.education[0].schoolAlternatives, "University of Michigan - Ann Arbor");
  });
  await check("skills added from the search list", async () =>
    assert.deepStrictEqual(await pill("skills--skills"), ["Credit Analysis", "Equipment Leasing", "Salesforce", "Excel", "SQL"]));
  await check("résumé attached: same name and size as the saved file", async () => {
    const up = await page.evaluate(() => window.__uploaded);
    assert.deepStrictEqual(up, { name: "resume-a.pdf", size: RESUME.size, type: "application/pdf" });
  });
  await check("website + LinkedIn", async () => {
    assert.strictEqual(await v("webAddress-3--url"), "https://github.com/jrivera-demo");
    assert.strictEqual(await page.locator('[id^="webAddress-"][id$="--url"]').count(), 3, "LinkedIn not added again");
    assert.ok(l1.some((l) => /Websites.*2 entries repeat a link/.test(l)), "duplicates pointed out: " + l1.join(" | "));
  });
  await check("'Delete duplicate links' removes the repeated LinkedIn entries, keeps GitHub", async () => {
    await page.locator("#wa-root .wa-choices button", { hasText: "Delete 2 duplicate links" }).click();
    await page.waitForFunction(() => document.querySelectorAll('[id^="webAddress-"][id$="--url"]').length === 1, null, { timeout: 15000 });
    assert.strictEqual(await v("webAddress-3--url"), "https://github.com/jrivera-demo");
    assert.strictEqual(await v("socialNetworkAccounts--linkedInAccount"), "https://linkedin.com/in/jordan-rivera-demo");
  });
  await check("values stick after blur (React-style revert didn't undo them)", async () => {
    await page.locator('[id="workExperience-2--jobTitle"]').focus();
    await page.locator('[id="socialNetworkAccounts--linkedInAccount"]').focus();
    await page.locator("body").click();
    assert.strictEqual(await v("workExperience-2--jobTitle"), "Credit Analyst");
  });

  // Replace kept values (user authorises it from the panel)
  await autofill(page, ".wa-replace");
  await check("'Replace kept values' overwrites the old test data", async () => {
    assert.strictEqual(await v("workExperience-1--jobTitle"), "Senior Relationship Manager");
    assert.strictEqual(await v("workExperience-1--companyName"), "Lakeshore Equipment Finance Inc.");
    assert.strictEqual(await page.locator("#experience, .entries[data-kind=workExperience] > [role=group]").count(), 2);
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll("[data-automation-id=file-upload-item]").length), 1, "résumé not uploaded twice");
  });
  await check("never clicks Save and Continue; no page errors", async () => {
    assert.strictEqual(await page.evaluate(() => !!window.__nextClicked), false);
    assert.deepStrictEqual(errors, []);
  });
  await page.screenshot({ path: path.join(__dirname, "last-run.png"), fullPage: true });
  await page.close();

  // ---------------------------------------------------------------- month missing in profile
  const noMonth = structuredClone(PROFILE);
  noMonth.experience[1].endMonth = "";
  await setStore({ profile: noMonth });
  {
    const p2 = await ctx.newPage();
    await p2.goto(BASE + "?step=my-experience");
    await p2.locator("#wa-root .wa-btn").waitFor();
    await autofill(p2);
    const l = await listed(p2);
    await check("missing month: year NOT typed alone, reported as missing (the /2026 bug)", async () => {
      assert.strictEqual(await p2.locator('[id="workExperience-2--endDate-dateSectionYear-input"]').getAttribute("aria-valuenow"), null);
      assert.ok(l.some((x) => /Work Experience 2: To.*No month in your profile/.test(x)), l.join(" | "));
      const errs = await p2.evaluate(() => [...document.querySelectorAll('[data-automation-id="errorMessage"]')].filter((e) => !e.hidden).map((e) => e.textContent));
      assert.deepStrictEqual(errs, []);
    });
    await p2.close();
  }

  // ---------------------------------------------------------------- Questions + disclosures
  await setStore({ profile: { ...PROFILE, eeo: { veteran: "I am not a protected veteran" }, questions: { relativesAtCompany: "No", militarySpouse: "No", currentEmployee: "No",
    salaryExpectation: "$95,000 base + bonus, negotiable",
    completedBachelors: "Yes", backgroundCheck: "Yes", i9Acknowledge: "Yes", citizenshipStatus: "U.S. Citizen", currentOrFormerEmployee: "No" } } });
  {
    const q = await ctx.newPage();
    await q.goto(BASE + "?step=questions");
    await q.locator("#wa-root .wa-btn").waitFor();
    await autofill(q);
    const txt = (id) => q.locator(`[id="${id}"]`).textContent();
    const lq = await listed(q);
    await check("screening questions answered from profile (incl. new common questions)", async () => {
      assert.deepStrictEqual([await txt("age"), await txt("auth"), await txt("spons"), await txt("rel"), await txt("mil"), await txt("cur")],
        ["Yes", "Yes", "No", "No", "No", "No"]);
      assert.strictEqual(await q.locator("#comp").inputValue(), "$95,000 base + bonus, negotiable");
      assert.deepStrictEqual([await txt("bach"), await txt("bg"), await txt("i9"), await txt("cit"), await txt("pwc")], ["Yes", "Yes", "Yes", "U.S. Citizen", "No"]);
    });
    await check("unknown question left for the user", async () => assert.ok(lq.some((l) => /favourite colour.*No matching profile answer/.test(l)), lq.join(" | ")));
    await check("Name and Date filled (not treated as disclosures); employee id left alone", async () => {
      assert.strictEqual(await q.locator("#siName").inputValue(), "Jordan Rivera");
      const d = new Date();
      assert.deepStrictEqual(await q.evaluate(() => [...document.querySelectorAll("[data-automation-id^=dateSection]")].map((i) => i.getAttribute("aria-valuenow"))),
        [String(d.getMonth() + 1), String(d.getDate()), String(d.getFullYear())]);
      assert.strictEqual(await q.locator("#empId").inputValue(), "");
    });
    await check("disclosures not answered without approval; approve button offered", async () => {
      assert.deepStrictEqual([await txt("hisp"), await txt("race"), await txt("gender"), await txt("vet")], ["Select One", "Select One", "Select One", "Select One"]);
      assert.match(await q.locator("#wa-root .wa-disclose").textContent(), /Answer 5 disclosures/);
    });
    await autofill(q, ".wa-disclose");
    await check("after approval: employer's own 'decline' wording chosen", async () => {
      assert.deepStrictEqual([await txt("hisp"), await txt("race"), await txt("gender"), await txt("vet")],
        ["I do not wish to answer", "I do not wish to answer. (United States of America)", "I do not wish to answer", "I AM NOT A VETERAN"]);
      assert.strictEqual(await q.locator("#d3").isChecked(), true);
    });
    await check("terms checkbox never ticked; Save and Continue never clicked", async () => {
      assert.strictEqual(await q.locator("#agree").isChecked(), false);
      assert.strictEqual(await q.evaluate(() => !!window.__nextClicked), false);
    });
    await check("one outline per question (no nested double boxes)", async () => {
      const nested = await q.evaluate(() => [...document.querySelectorAll(".wa-filled,.wa-unfilled,.wa-kept")]
        .filter((e) => e.parentElement.closest(".wa-filled,.wa-unfilled,.wa-kept")).length);
      assert.strictEqual(nested, 0);
    });
    await q.close();
  }

  // ---------------------------------------------------------------- school as a plain text box
  await setStore({ profile: { ...PROFILE, education: [{ ...PROFILE.education[0], school: "Columbia University",
    schoolAlternatives: "Columbia University in the City of New York" }] } });
  {
    const e = await ctx.newPage();
    await e.goto(BASE + "?step=education-text");
    await e.locator("#wa-root .wa-btn").waitFor();
    await autofill(e);
    await check("school as a text box: your school's name once (not the list joined)", async () =>
      assert.strictEqual(await e.locator('[id="education-1--schoolName"]').inputValue(), "Columbia University"));
    await check("Autofill button sits top right, below the header", async () => {
      const b = await e.locator("#wa-root .wa-btn").boundingBox();
      const vw = e.viewportSize().width;
      assert.ok(b.x + b.width > vw - 40 && b.y >= 80 && b.y < 140, JSON.stringify(b));
    });
    await e.evaluate(() => { document.querySelector('[data-automation-id="applyFlowMyExpPage"]').remove(); });
    await check("button hidden on pages without an application step", async () => {
      await e.waitForFunction(() => document.getElementById("wa-root").hidden, null, { timeout: 5000 });
    });
    await e.close();
  }

  await ctx.close();
  for (const [s, n] of results) console.log(s, n);
  if (results.some(([s]) => s === "FAIL")) process.exit(1);
  console.log("\nall Workday autofill tests passed");
})();
