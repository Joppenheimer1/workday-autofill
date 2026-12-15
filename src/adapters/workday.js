// Workday adapter.
//
// Workday renders its apply flow with React. Fields have stable
// `data-automation-id` attributes (older tenants, e.g. "legalNameSection_firstName")
// or stable ids (newer tenants, e.g. "name--legalName--firstName"). We try those
// first and fall back to matching the visible label text, so a tenant that
// renames or reorders fields still mostly works.
(() => {
  const WA = window.WA;
  const { sleep, norm, isVisible, waitFor, typeInto, setChecked, bestOption, click, pressKey, matchScore } = WA;

  // ---------------------------------------------------------------- step detection
  const STEP_PAGES = [
    ["myInformation", '[data-automation-id="applyFlowMyInfoPage"]', /my information|personal information/],
    ["myExperience", '[data-automation-id="applyFlowMyExpPage"]', /my experience|experience/],
    ["questions", '[data-automation-id="applyFlowPrimaryQuestionsPage"],[data-automation-id="applyFlowSecondaryQuestionsPage"]', /application questions|questions/],
    ["voluntaryDisclosures", '[data-automation-id="applyFlowVoluntaryDisclosuresPage"]', /voluntary disclosures?/],
    ["selfIdentify", '[data-automation-id="applyFlowSelfIdentificationPage"]', /self identify|self identification|disability/],
    ["review", '[data-automation-id="applyFlowReviewPage"]', /^review/],
  ];

  function activeStepTitle(doc) {
    const el = doc.querySelector('[data-automation-id="progressBarActiveStep"]') ||
      doc.querySelector('[aria-current="step"]');
    if (el) return norm(el.textContent);
    const h = [...doc.querySelectorAll("h2,h3")].find(isVisible);
    return h ? norm(h.textContent) : "";
  }

  function detectStep(doc = document) {
    for (const [name, sel] of STEP_PAGES) if (doc.querySelector(sel)) return name;
    const title = activeStepTitle(doc);
    for (const [name, , re] of STEP_PAGES) if (re.test(title)) return name;
    // Step pages render a "Save and Continue" / "Next" button.
    if (doc.querySelector('[data-automation-id="pageFooterNextButton"],[data-automation-id="bottom-navigation-next-button"]'))
      return "unknown";
    return null;
  }

  // ---------------------------------------------------------------- field lookup
  // A "field" = the container with the label plus its control.
  function fieldContainers(scope) {
    const set = new Set();
    scope.querySelectorAll('[data-automation-id^="formField-"], [data-automation-id="formField"], fieldset').forEach((c) => set.add(c));
    // Newer tenants: div wrapping a <label for=...>
    scope.querySelectorAll("label[for]").forEach((l) => {
      const c = l.closest('[data-automation-id^="formField"]') || l.parentElement?.parentElement;
      if (c) set.add(c);
    });
    return [...set].filter(isVisible);
  }

  function labelText(container) {
    const l = container.querySelector("legend, label, [data-automation-id='formLabel']");
    return norm((l || container).textContent).replace(/\s*\*\s*$/, "");
  }

  function controlOf(container) {
    const dd = container.querySelector('button[aria-haspopup="listbox"], [data-automation-id$="Dropdown"] button, button[data-automation-id*="dropdown" i]');
    if (dd) return { kind: "dropdown", el: dd };
    const prompt = container.querySelector('[data-automation-id="multiselectInputContainer"] input, input[data-uxi-widget-type="selectinput"], input[placeholder="Search"]');
    if (prompt) return { kind: "prompt", el: prompt };
    const radios = container.querySelectorAll('input[type="radio"]');
    if (radios.length) return { kind: "radio", el: container, radios: [...radios] };
    const checks = container.querySelectorAll('input[type="checkbox"]');
    if (checks.length) return { kind: "checkbox", el: container, checks: [...checks] };
    const sel = container.querySelector("select");
    if (sel) return { kind: "select", el: sel };
    const month = container.querySelector('[data-automation-id="dateSectionMonth-input"]');
    if (month) return { kind: "date", el: container };
    const input = container.querySelector('input:not([type="hidden"]):not([type="file"]), textarea');
    if (input) return { kind: "text", el: input };
    return null;
  }

  // Find by automation id / id first, then by label regex.
  function findField(scope, { ids = [], label }) {
    for (const id of ids) {
      const el = scope.querySelector(`[data-automation-id="${id}"], [id="${id}"], [data-automation-id="formField-${id}"]`);
      if (el && isVisible(el)) {
        const container = el.closest('[data-automation-id^="formField"]') || el.closest("fieldset") || el.parentElement;
        const ctl = el.matches("input,textarea,select") ? { kind: el.type === "checkbox" ? "checkbox" : "text", el, checks: [el] }
          : el.matches("button") ? { kind: "dropdown", el } : controlOf(el);
        if (ctl) return { container, ...ctl };
      }
    }
    if (label) {
      for (const c of fieldContainers(scope)) {
        if (label.test(labelText(c))) {
          const ctl = controlOf(c);
          if (ctl) return { container: c, ...ctl };
        }
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- control fillers
  const listboxOpen = () =>
    [...document.querySelectorAll('[role="listbox"], [data-automation-id="activeListContainer"]')].find(isVisible);
  const visibleOptions = () =>
    [...document.querySelectorAll('[role="option"], [data-automation-id="promptOption"], [data-automation-id="menuItem"]')].filter(isVisible);
  const closePopups = () => pressKey(document.activeElement || document.body, "Escape");

  async function fillDropdown(btn, wanted) {
    if (btn.getAttribute("aria-disabled") === "true" || btn.disabled) return false;
    if (matchScore(btn.textContent, wanted) >= 3) return true; // already set
    click(btn);
    const lb = await waitFor(listboxOpen, { timeout: 2000 });
    if (!lb) return false;
    await waitFor(() => visibleOptions().length, { timeout: 1500 });
    let opt = bestOption(visibleOptions(), wanted);
    if (!opt) {
      // Long lists (country) are virtualised. Workday supports type-ahead.
      const target = [].concat(wanted)[0] || "";
      for (const ch of String(target).slice(0, 6)) { pressKey(lb, ch); await sleep(40); }
      await sleep(250);
      opt = bestOption(visibleOptions(), wanted);
    }
    if (!opt) { closePopups(); return false; }
    click(opt);
    await sleep(250);
    return !listboxOpen() || matchScore(btn.textContent, wanted) > 0;
  }

  // Searchable "prompt" (e.g. How did you hear about us, Skills, School).
  async function fillPrompt(input, wanted, { exact = false } = {}) {
    const term = [].concat(wanted)[0];
    if (!term) return false;
    await typeInto(input, term);
    input.focus();
    pressKey(input, "Enter");
    for (let depth = 0; depth < 3; depth++) {
      await waitFor(() => visibleOptions().length, { timeout: 2500 });
      const opts = visibleOptions();
      const opt = bestOption(opts, wanted);
      if (!opt || (exact && matchScore(opt.textContent, wanted) < 3)) { closePopups(); return false; }
      click(opt.querySelector('input[type="radio"],input[type="checkbox"]') || opt);
      await sleep(400);
      // Category options (with a chevron) open a sub-list; selected leaves close it
      // or show a pill.
      const pill = input.closest('[data-automation-id^="formField"]')?.querySelector('[data-automation-id="selectedItem"], [data-automation-id="DELETE_charm"]');
      if (pill || !listboxOpen()) { closePopups(); return true; }
    }
    closePopups();
    return false;
  }

  function labelFor(input) {
    if (input.id) {
      const l = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
      if (l) return l.textContent;
    }
    return input.closest("label")?.textContent || input.getAttribute("aria-label") || input.parentElement?.textContent || "";
  }

  function fillRadio(radios, wanted) {
    const r = bestOption(radios, wanted, labelFor);
    if (!r) return false;
    return setChecked(r, true);
  }

  async function fillDate(container, month, year) {
    const m = container.querySelector('[data-automation-id="dateSectionMonth-input"]');
    const y = container.querySelector('[data-automation-id="dateSectionYear-input"]');
    let ok = true;
    for (const [el, val] of [[m, month], [y, year]]) {
      if (!el || !val) { if (el) ok = false; continue; }
      // Spinbuttons ignore setter writes on some tenants; type digits as keys.
      if (!(await typeInto(el, String(val).padStart(el === m ? 2 : 4, "0")))) {
        el.focus();
        for (const ch of String(val)) pressKey(el, ch);
      }
    }
    return ok;
  }

  async function fillField(field, value) {
    if (value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length)) return false;
    switch (field.kind) {
      case "text": return typeInto(field.el, value);
      case "dropdown": return fillDropdown(field.el, value);
      case "prompt": return fillPrompt(field.el, value);
      case "radio": return fillRadio(field.radios, value);
      case "select": {
        const o = bestOption([...field.el.options], value);
        if (!o) return false;
        WA.setNativeValue(field.el, o.value);
        field.el.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      }
      case "checkbox": {
        if (typeof value === "boolean") return setChecked(field.checks[0], value);
        const c = bestOption(field.checks, value, labelFor);
        return c ? setChecked(c, true) : false;
      }
      default: return false;
    }
  }

  // Fill a list of {label, ids, value} specs in a scope and report each.
  async function fillSpecs(scope, specs, report) {
    for (const s of specs) {
      const f = findField(scope, s);
      if (!f) continue; // field not on this tenant/step: not an error
      if (s.value === undefined || s.value === "" || s.value === null) {
        report.miss(f.container, s.name, "No value in your profile");
        continue;
      }
      let ok = false;
      try { ok = await fillField(f, s.value); } catch (e) { console.warn("[Workday Autofill]", s.name, e); }
      ok ? report.ok(f.container, s.name) : report.miss(f.container, s.name, "Couldn't match a value");
    }
  }

  // ---------------------------------------------------------------- steps
  async function fillMyInformation(p, report) {
    const scope = document;
    // Country first: it re-renders the address and phone sections.
    await fillSpecs(scope, [
      { name: "Country", ids: ["countryDropdown", "country--country"], label: /^country( region)?$/, value: p.address.country },
    ], report);
    await sleep(600);
    await fillSpecs(scope, [
      { name: "How did you hear", ids: ["sourceDropdown", "source--source"], label: /how did you hear/, value: p.workAuth.howHeard },
      { name: "Previously employed", ids: ["previousWorker", "candidateIsPreviousWorker"], label: /previously (worked|been employed)|former (employee|worker)/, value: p.workAuth.previouslyEmployed },
      { name: "First name", ids: ["legalNameSection_firstName", "name--legalName--firstName"], label: /^(legal )?first name|^given name/, value: p.personal.firstName },
      { name: "Middle name", ids: ["legalNameSection_middleName", "name--legalName--middleName"], label: /^middle name/, value: p.personal.middleName || undefined },
      { name: "Last name", ids: ["legalNameSection_lastName", "name--legalName--lastName"], label: /^(legal )?last name|^family name|^surname/, value: p.personal.lastName },
      { name: "Address line 1", ids: ["addressSection_addressLine1", "address--addressLine1"], label: /^address line 1|^street/, value: p.address.line1 },
      { name: "Address line 2", ids: ["addressSection_addressLine2", "address--addressLine2"], label: /^address line 2/, value: p.address.line2 || undefined },
      { name: "City", ids: ["addressSection_city", "address--city"], label: /^city|^town/, value: p.address.city },
      { name: "State", ids: ["addressSection_countryRegion", "address--countryRegion"], label: /^state|^province|^region/, value: p.address.state },
      { name: "Postal code", ids: ["addressSection_postalCode", "address--postalCode"], label: /postal code|zip/, value: p.address.postalCode },
      { name: "Email", ids: ["email", "emailAddress--emailAddress"], label: /^email/, value: p.personal.email },
      { name: "Phone device type", ids: ["phone-device-type", "phoneNumber--phoneType"], label: /phone device type|phone type/, value: p.personal.phoneType },
      { name: "Phone country code", ids: ["country-phone-code", "phoneNumber--countryPhoneCode"], label: /country phone code/, value: p.personal.phoneCountryCode },
      { name: "Phone number", ids: ["phone-number", "phoneNumber--phoneNumber"], label: /^phone number/, value: p.personal.phone },
    ], report);
  }

  function sectionByHeading(re) {
    // Workday: <div role="group" aria-labelledby="Work-Experience-section"> or a
    // section whose first heading matches.
    const heads = [...document.querySelectorAll("h3, h4, [data-automation-id$='Heading'], legend")].filter(
      (h) => isVisible(h) && re.test(norm(h.textContent)));
    for (const h of heads) {
      const sec = h.closest('[role="group"], section, [data-automation-id$="Section"], fieldset');
      if (sec) return sec;
    }
    return null;
  }

  // Entries inside a repeatable section, e.g. "Work Experience 1", "Work Experience 2".
  function entriesIn(section, re) {
    const heads = [...section.querySelectorAll("h4, h5, [data-automation-id$='Heading'], legend")].filter(
      (h) => isVisible(h) && re.test(norm(h.textContent)));
    return heads.map((h) => h.closest('[role="group"], fieldset, [data-automation-id$="Panel"]') || h.parentElement.parentElement);
  }

  async function ensureEntries(section, entryRe, count) {
    for (let i = 0; i < 15; i++) {
      const have = entriesIn(section, entryRe).length;
      if (have >= count) break;
      const add = [...section.querySelectorAll('button')].filter(isVisible).find((b) =>
        /^add( another)?$/.test(norm(b.textContent)) || b.getAttribute("data-automation-id") === "Add" || b.getAttribute("data-automation-id") === "add-button");
      if (!add) break;
      click(add);
      await waitFor(() => entriesIn(section, entryRe).length > have, { timeout: 2000 });
    }
    return entriesIn(section, entryRe);
  }

  async function fillRepeatable(sectionRe, entryRe, items, specsFor, report, sectionName) {
    if (!items.length) return;
    const sec = sectionByHeading(sectionRe);
    if (!sec) return;
    const entries = await ensureEntries(sec, entryRe, items.length);
    if (entries.length < items.length) report.miss(sec, sectionName, `Only ${entries.length} of ${items.length} entries could be added`);
    for (let i = 0; i < Math.min(entries.length, items.length); i++) {
      await fillSpecs(entries[i], specsFor(items[i]), report);
      const dates = [["From", /^from|start date/, items[i].startMonth, items[i].startYear]];
      if (!items[i].current) dates.push(["To", /^to$|^to |end date/, items[i].endMonth, items[i].endYear]);
      for (const [name, re, m, y] of dates) {
        const f = findField(entries[i], { label: re });
        if (f && f.kind === "date" && (m || y)) {
          (await fillDate(f.container, m, y)) ? report.ok(f.container, name) : report.miss(f.container, name, "Check the date");
        }
      }
    }
  }

  async function fillMyExperience(p, report) {
    await fillRepeatable(/^work experience/, /^work experience \d+/, p.experience, (x) => [
      { name: "Job title", ids: [], label: /^job title/, value: x.title },
      { name: "Company", ids: [], label: /^company/, value: x.company },
      { name: "Location", ids: [], label: /^location/, value: x.location || undefined },
      { name: "Currently work here", ids: [], label: /currently work here/, value: !!x.current },
      { name: "Role description", ids: [], label: /^role description|^description/, value: x.description || undefined },
    ], report, "Work experience");

    await fillRepeatable(/^education/, /^education \d+/, p.education, (e) => [
      { name: "School", ids: [], label: /^school|^university|^institution/, value: e.school },
      { name: "Degree", ids: [], label: /^degree/, value: e.degree },
      { name: "Field of study", ids: [], label: /field of study|^major/, value: e.field || undefined },
      { name: "GPA", ids: [], label: /^(overall result|gpa)/, value: e.gpa || undefined },
    ], report, "Education");

    // Skills: a single multi-select prompt; add each skill.
    const skills = findField(document, { ids: ["skills--skills"], label: /^(type to add )?skills/ });
    if (skills && skills.kind === "prompt" && p.skills.length) {
      let added = 0;
      for (const s of p.skills) if (await fillPrompt(skills.el, s)) added++;
      added === p.skills.length ? report.ok(skills.container, "Skills")
        : report.miss(skills.container, "Skills", `${added}/${p.skills.length} skills matched Workday's list`);
    }

    // Websites + LinkedIn
    await fillSpecs(document, [
      { name: "LinkedIn", ids: ["linkedinQuestion", "socialNetworkAccounts--linkedInAccount"], label: /linkedin/, value: p.links.linkedin || undefined },
    ], report);
    const urls = [p.links.github, p.links.website].filter(Boolean);
    await fillRepeatable(/^websites?/, /^websites? \d+/, urls.map((u) => ({ u })), (w) => [
      { name: "Website URL", ids: [], label: /^url/, value: w.u },
    ], report, "Websites");
  }

  function questionSpecs(p) {
    return [
      { name: "Work authorization", re: /(legally )?authori[sz]ed to work|eligible to work|right to work/, value: p.workAuth.authorizedUS },
      { name: "Sponsorship", re: /sponsor/, value: p.workAuth.requireSponsorship },
      { name: "Age 18+", re: /18 years|age of 18|at least 18/, value: p.workAuth.over18 },
      { name: "Previously employed", re: /previously (worked|been employed)|former employee/, value: p.workAuth.previouslyEmployed },
      { name: "Gender", re: /^gender|^sex\b/, value: p.eeo.gender },
      { name: "Hispanic/Latino", re: /hispanic|latino/, value: p.eeo.hispanic },
      { name: "Race/Ethnicity", re: /race|ethnicit/, value: p.eeo.ethnicity },
      { name: "Veteran status", re: /veteran/, value: p.eeo.veteran },
      { name: "Disability", re: /disability/, value: p.eeo.disability },
    ];
  }

  // Questions/EEO pages: walk every visible field and match its label.
  async function fillQuestionnaire(p, report) {
    const specs = questionSpecs(p);
    for (const c of fieldContainers(document)) {
      const text = labelText(c);
      if (/terms|conditions|i (have read|agree|certify|acknowledge)|consent/.test(text)) {
        report.miss(c, "Agreement", "Please review and accept this yourself");
        continue;
      }
      const spec = specs.find((s) => s.re.test(text));
      const ctl = controlOf(c);
      if (!ctl) continue;
      if (!spec) {
        if (isEmpty(c, ctl)) report.miss(c, text.slice(0, 60), "No matching profile answer");
        continue;
      }
      let ok = false;
      // "Decline" answers are worded differently on every tenant; accept any of them.
      const value = /not (wish|want)|decline|prefer not/i.test(spec.value)
        ? [spec.value, "I do not wish to answer", "I don't wish to answer", "Decline to self identify", "I do not want to answer", "Prefer not to say", "I choose not to disclose"]
        : spec.value;
      try { ok = await fillField({ container: c, ...ctl }, value); } catch (e) { console.warn(e); }
      ok ? report.ok(c, spec.name) : report.miss(c, spec.name, "Couldn't match an option");
    }
    // Self-identify page also asks for name + today's date.
    await fillSpecs(document, [
      { name: "Name", ids: ["name"], label: /^(your )?name$/, value: [p.personal.firstName, p.personal.lastName].filter(Boolean).join(" ") || undefined },
    ], report);
    const today = findField(document, { label: /^(today s )?date$/ });
    if (today && today.kind === "date") {
      const d = new Date();
      const dd = today.container.querySelector('[data-automation-id="dateSectionDay-input"]');
      await fillDate(today.container, d.getMonth() + 1, d.getFullYear());
      if (dd) await typeInto(dd, String(d.getDate()).padStart(2, "0"));
      report.ok(today.container, "Date");
    }
  }

  function isEmpty(container, ctl) {
    switch (ctl.kind) {
      case "text": return !ctl.el.value;
      case "dropdown": return /^select one$|^$/.test(norm(ctl.el.textContent));
      case "radio": return !ctl.radios.some((r) => r.checked);
      default: return false;
    }
  }

  // Any required field still empty after filling gets flagged too.
  function flagRequiredEmpty(report) {
    for (const c of fieldContainers(document)) {
      if (report.touched.has(c)) continue;
      const required = c.querySelector('[aria-required="true"], [required]') || /\*\s*$/.test(c.querySelector("label,legend")?.textContent || "");
      const ctl = controlOf(c);
      if (required && ctl && isEmpty(c, ctl)) report.miss(c, labelText(c).slice(0, 60), "Required, not filled");
    }
  }

  async function fillStep(step, profile, report) {
    switch (step) {
      case "myInformation": await fillMyInformation(profile, report); break;
      case "myExperience": await fillMyExperience(profile, report); break;
      case "questions":
      case "voluntaryDisclosures":
      case "selfIdentify":
      case "unknown": await fillQuestionnaire(profile, report); break;
      case "review": break; // nothing to fill, and we never submit
    }
    flagRequiredEmpty(report);
  }

  WA.registerAdapter({
    id: "workday",
    matches: (loc) => /(^|\.)myworkdayjobs\.com$|(^|\.)myworkday\.com$/.test(loc.hostname),
    detectStep,
    fillStep,
    stepRoot: () => document.body,
    // exposed for tests
    _internal: { findField, controlOf, fieldContainers, labelText },
  });
})();
