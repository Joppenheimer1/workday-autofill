// Résumé → profile workflow on the real options page with the extension loaded.
// Run: node test/options.e2e.js
const { chromium } = require("playwright");
const assert = require("assert");
const path = require("path");
const fs = require("fs");
const os = require("os");

const EXT = path.resolve(__dirname, "..");
const FIX = path.join(__dirname, "fixtures");

(async () => {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "wa-")), {
    headless: true, channel: "chromium",
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  let [sw] = ctx.serviceWorkers();
  sw ||= await ctx.waitForEvent("serviceworker");
  const id = new URL(sw.url()).host;
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`chrome-extension://${id}/src/options/options.html`);

  const val = (sel) => page.locator(sel).inputValue();
  const entry = (list, i, f) => page.locator(`#${list} .entry`).nth(i).locator(`[data-f="${f}"]`);
  const results = [];
  const step = async (name, fn) => {
    try { await fn(); results.push(["ok  ", name]); } catch (e) { results.push(["FAIL", name + "\n      " + e.message]); }
  };

  // 1–2. Upload PDF, parse
  await page.setInputFiles("#resume-file", path.join(FIX, "resume-a.pdf"));
  await page.waitForFunction(() => /Read \d+ job|Couldn't|No text/.test(document.getElementById("review").textContent), null, { timeout: 15000 });
  const reviewText = await page.locator("#review").textContent();
  console.log("review banner:", reviewText);

  await step("PDF: personal info extracted", async () => {
    assert.strictEqual(await val('[data-k="personal.firstName"]'), "Jordan");
    assert.strictEqual(await val('[data-k="personal.lastName"]'), "Rivera");
    assert.strictEqual(await val('[data-k="personal.email"]'), "jordan.rivera@example.com");
    assert.strictEqual(await val('[data-k="address.state"]'), "Michigan");
    assert.strictEqual(await val('[data-k="links.github"]'), "https://github.com/jrivera-demo");
  });
  await step("PDF: two jobs + two schools in the form", async () => {
    assert.strictEqual(await page.locator("#experience .entry").count(), 2);
    assert.strictEqual(await entry("experience", 0, "company").inputValue(), "Lakeshore Equipment Finance Inc.");
    assert.strictEqual(await entry("experience", 0, "current").isChecked(), true);
    assert.strictEqual(await entry("experience", 1, "endMonth").inputValue(), "2");
    assert.strictEqual(await page.locator("#education .entry").count(), 2);
    assert.strictEqual(await entry("education", 1, "status").inputValue(), "In progress");
  });
  await step("PDF: missing info highlighted, not invented", async () => {
    assert.strictEqual(await val('[data-k="address.line1"]'), "");
    assert.match(await page.locator('[data-k="address.line1"]').getAttribute("class"), /flag/);
    assert.match(await entry("education", 1, "field").getAttribute("class"), /flag/);
  });
  await step("original résumé kept", async () => {
    assert.match(await page.locator("#resume-saved").textContent(), /resume-a\.pdf/);
  });

  // 3. Review & edit: fill flagged fields, reorder, remove, add
  await page.fill('[data-k="address.line1"]', "100 Example St");
  await page.fill('[data-k="address.postalCode"]', "49503");
  await step("editing clears the highlight", async () => {
    assert.doesNotMatch(await page.locator('[data-k="address.line1"]').getAttribute("class") || "", /flag/);
  });
  await page.locator("#experience .entry").nth(1).locator(".up").click();
  await step("reorder entries", async () => assert.strictEqual(await entry("experience", 0, "title").inputValue(), "Credit Analyst"));
  await page.locator("#experience .entry").nth(0).locator(".down").click(); // restore order
  await page.click('.add[data-list="experience"]');
  await entry("experience", 2, "title").fill("Temp");
  await page.locator("#experience .entry").nth(2).locator(".remove").click();
  await step("add + remove entry", async () => assert.strictEqual(await page.locator("#experience .entry").count(), 2));
  await entry("education", 1, "field").fill("Finance");

  // 4. Save; 5. Reload → persisted
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.getElementById("status").textContent === "Saved.");
  await page.reload();
  await page.waitForFunction(() => document.querySelector('[data-k="personal.firstName"]').value === "Jordan");
  await step("profile persists after reload", async () => {
    assert.strictEqual(await val('[data-k="address.line1"]'), "100 Example St");
    assert.strictEqual(await entry("education", 1, "field").inputValue(), "Finance");
    assert.strictEqual(await page.locator("#experience .entry").count(), 2);
    assert.match(await page.locator("#resume-saved").textContent(), /resume-a\.pdf/);
  });
  const stored = await sw.evaluate(() => chrome.storage.local.get(["profile", "resume"]));
  await step("stored in chrome.storage.local, résumé bytes intact", async () => {
    assert.strictEqual(stored.profile.experience[0].startMonth, "3");
    assert.strictEqual(Buffer.from(stored.resume.data, "base64").equals(fs.readFileSync(path.join(FIX, "resume-a.pdf"))), true);
  });

  // DOCX
  await page.setInputFiles("#resume-file", path.join(FIX, "resume-b.docx"));
  await page.waitForFunction(() => /resume-b\.docx/.test(document.getElementById("resume-saved").textContent), null, { timeout: 15000 });
  await step("DOCX: parsed into the form", async () => {
    assert.strictEqual(await val('[data-k="personal.firstName"]'), "Priya");
    assert.strictEqual(await page.locator("#experience .entry").count(), 3);
    assert.strictEqual(await entry("experience", 1, "location").inputValue(), "Remote");
    assert.strictEqual(await entry("education", 0, "degree").inputValue(), "B.S.");
    assert.match(await page.locator("#skills").inputValue(), /Power BI/);
    assert.match(await entry("experience", 2, "startMonth").getAttribute("class"), /flag/);
  });
  await step("DOCX: fields not on résumé keep the user's earlier values", async () => {
    assert.strictEqual(await val('[data-k="address.line1"]'), "100 Example St");
  });
  await step("no page errors", async () => assert.deepStrictEqual(errors, []));

  await page.screenshot({ path: path.join(__dirname, "options-after-docx.png"), fullPage: true });
  await ctx.close();
  for (const [s, n] of results) console.log(s, n);
  if (results.some(([s]) => s === "FAIL")) process.exit(1);
  console.log("\nall options workflow tests passed");
})();
