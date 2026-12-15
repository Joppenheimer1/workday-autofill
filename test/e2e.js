// Loads the unpacked extension in Chromium, serves the mock Workday page on a
// *.myworkdayjobs.com URL, clicks Autofill, and checks the results.
// Run: node test/e2e.js
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");

const EXT = path.resolve(__dirname, "..");
const URL = "https://acme.wd1.myworkdayjobs.com/en-US/careers/job/Engineer_R1/apply/applyManually";

const PROFILE = {
  personal: { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com", phone: "5551234567", phoneType: "Mobile" },
  address: { line1: "1 Analytical Way", city: "Phoenix", state: "Arizona", postalCode: "85001", country: "United States of America" },
  workAuth: { howHeard: "LinkedIn", previouslyEmployed: "No" },
};

(async () => {
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-"));
  const ctx = await chromium.launchPersistentContext(userDir, {
    headless: true,
    channel: "chromium",
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  await ctx.route("https://*.myworkdayjobs.com/**", (r) =>
    r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "fixtures/my-information.html")) }));

  let [sw] = ctx.serviceWorkers();
  sw ||= await ctx.waitForEvent("serviceworker");
  await sw.evaluate((p) => chrome.storage.local.set({ profile: p }), PROFILE);

  const page = await ctx.newPage();
  await page.goto(URL);
  const btn = page.locator("#wa-root .wa-btn");
  await btn.waitFor();
  console.log("button:", await btn.textContent());
  await btn.click();
  await page.waitForFunction(() => !document.querySelector("#wa-root .wa-btn").disabled, null, { timeout: 20000 });

  const r = await page.evaluate(() => {
    const v = (id) => document.querySelector(`[data-automation-id="${id}"]`);
    return {
      firstName: v("legalNameSection_firstName").dataset.committed,
      lastName: v("legalNameSection_lastName").dataset.committed,
      city: v("addressSection_city").dataset.committed,
      postal: v("addressSection_postalCode").dataset.committed,
      email: v("email").dataset.committed,
      phone: v("phone-number").dataset.committed,
      country: v("countryDropdown").textContent,
      state: v("addressSection_countryRegion").textContent,
      phoneType: v("phone-device-type").textContent,
      source: document.querySelector('[data-automation-id="selectedItem"]')?.textContent,
      prevNo: document.getElementById("prevN").checked,
      badgeFlagged: document.querySelector('[data-automation-id="formField-extension"]').classList.contains("wa-unfilled"),
      nextClicked: !!window.__nextClicked,
      summary: document.querySelector("#wa-root .wa-summary").textContent,
    };
  });
  console.log(r);
  const expect = {
    firstName: "Ada", lastName: "Lovelace", city: "Phoenix", postal: "85001", email: "ada@example.com",
    phone: "5551234567", country: "United States of America", state: "Arizona", phoneType: "Mobile",
    source: "LinkedIn", prevNo: true, badgeFlagged: true, nextClicked: false,
  };
  const fails = Object.entries(expect).filter(([k, v]) => r[k] !== v);
  await page.screenshot({ path: path.join(__dirname, "last-run.png"), fullPage: true });
  await ctx.close();
  if (fails.length) { console.error("FAIL", fails.map(([k, v]) => `${k}: want ${v}, got ${r[k]}`)); process.exit(1); }
  console.log("PASS");
})();
