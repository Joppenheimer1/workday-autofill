// Workday adapter.
//
// Workday's apply flow is a React SPA. Fields carry stable `data-automation-id`s
// (older tenants, e.g. "legalNameSection_firstName") or ids (newer tenants,
// e.g. "name--legalName--firstName", "workExperience-2--jobTitle"). We use those
// first, then visible label text, always scoped to the right section/entry.
(() => {
  const WA = window.WA;
  const F = WA.fill;
  const { sleep, norm, isVisible, waitFor, matchScore, click, pressKey } = WA;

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
    const el = doc.querySelector('[data-automation-id="progressBarActiveStep"]') || doc.querySelector('[aria-current="step"]');
    if (el) return norm(el.textContent);
    const h = [...doc.querySelectorAll("h2,h3")].find(isVisible);
    return h ? norm(h.textContent) : "";
  }

  function detectStep(doc = document) {
    for (const [name, sel] of STEP_PAGES) if (doc.querySelector(sel)) return name;
    const title = activeStepTitle(doc);
    for (const [name, , re] of STEP_PAGES) if (re.test(title)) return name;
    if (doc.querySelector('[data-automation-id="pageFooterNextButton"],[data-automation-id="bottom-navigation-next-button"]')) return "unknown";
    return null;
  }

  // ---------------------------------------------------------------- field lookup
  function fieldContainers(scope) {
    const set = new Set();
    scope.querySelectorAll('[data-automation-id^="formField-"], [data-automation-id="formField"], fieldset').forEach((c) => set.add(c));
    scope.querySelectorAll("label[for]").forEach((l) => {
      const c = l.closest('[data-automation-id^="formField"]') || l.parentElement?.parentElement;
      if (c) set.add(c);
    });
    // Keep the innermost container only, so one question gets one outline.
    const list = [...set].filter(isVisible);
    return list.filter((c) => !list.some((o) => o !== c && c.contains(o)));
  }

  function labelText(container) {
    const l = container.querySelector("legend, label, [data-automation-id='formLabel']");
    return norm((l || container).textContent).replace(/\s*\*\s*$/, "");
  }

  const containerOf = (el) =>
    el.closest('[data-automation-id^="formField"]') || el.closest("fieldset") || el.closest('[role="group"]') || el.parentElement;

  function controlOf(container) {
    const dd = container.querySelector('button[aria-haspopup="listbox"], [data-automation-id$="Dropdown"] button, button[data-automation-id*="dropdown" i]');
    if (dd) return { kind: "dropdown", el: dd };
    const prompt = container.querySelector('[data-automation-id="multiselectInputContainer"] input, input[data-uxi-widget-type="selectinput"], input[placeholder="Search"]');
    if (prompt) return { kind: "prompt", el: prompt };
    if (container.querySelector('[data-automation-id^="dateSection"]')) return { kind: "date", el: container };
    const radios = container.querySelectorAll('input[type="radio"]');
    if (radios.length) return { kind: "radio", el: container, radios: [...radios] };
    const checks = container.querySelectorAll('input[type="checkbox"]');
    if (checks.length) return { kind: "checkbox", el: checks[0], checks: [...checks] };
    const file = container.querySelector('input[type="file"]');
    if (file) return { kind: "file", el: file };
    const sel = container.querySelector("select");
    if (sel) return { kind: "select", el: sel };
    const input = container.querySelector('input:not([type="hidden"]), textarea');
    if (input) return { kind: "text", el: input };
    return null;
  }

  // ids: exact data-automation-id / id values; idSuffix: "--jobTitle" style suffixes
  // (newer tenants number ids per entry); label: regex on the visible label.
  function findField(scope, { ids = [], idSuffix = [], label }) {
    const candidates = [
      ...ids.map((id) => `[data-automation-id="${id}"], [id="${id}"], [data-automation-id="formField-${id}"]`),
      ...idSuffix.map((s) => `[id$="${s}"], [data-automation-id$="${s}"]`),
    ];
    for (const sel of candidates) {
      const el = [...scope.querySelectorAll(sel)].find(isVisible);
      if (!el) continue;
      const container = el.matches('[data-automation-id^="formField-"]') ? el : containerOf(el);
      const ctl = el.matches("input[type=checkbox]") ? { kind: "checkbox", el, checks: [el] }
        : el.matches("input,textarea") && !el.closest('[data-automation-id="multiselectInputContainer"]') && !el.matches('[data-automation-id^="dateSection"]') ? { kind: "text", el }
        : el.matches("button") ? { kind: "dropdown", el }
        : controlOf(container);
      if (ctl) return { container, ...ctl };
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

  // ---------------------------------------------------------------- Workday widgets
  const PILL_SEL = '[data-automation-id="selectedItem"], [data-automation-id="selectedItemList"] li, [data-automation-id="DELETE_charm"], [data-automation-id="promptSelectionLabel"], [data-automation-id="promptAriaInstruction"] ~ * [data-automation-id="menuItem"]';
  const pills = (container) =>
    [...container.querySelectorAll(PILL_SEL)].filter((p) => isVisible(p) && !p.closest('[role="listbox"], [data-automation-id="activeListContainer"]'))
      .map((p) => p.textContent.trim()).filter(Boolean);

  // What the field visibly shows, minus its label, the search box and any open list.
  function shownText(container) {
    const c = container.cloneNode(true);
    c.querySelectorAll('label, legend, input, textarea, [role="listbox"], [data-automation-id="activeListContainer"], [data-automation-id="errorMessage"]').forEach((x) => x.remove());
    return norm(c.textContent);
  }
  // Is `text` selected in this prompt field? Pills when we recognise them,
  // otherwise the field's visible text (Workday's selection markup varies).
  const isSelected = (container, text) =>
    pills(container).some((p) => matchScore(p, text) >= 2) || (norm(text).length > 2 && shownText(container).includes(norm(text)));

  // Search prompt (school, field of study, skills, "how did you hear"):
  // type → Enter → wait for fresh results → pick the best → verify a pill appears.
  async function prompt(input, container, wanted, { overwrite = false, minScore = 2, multi = false } = {}) {
    const terms = [].concat(wanted).filter(Boolean);
    if (!terms.length) return { status: "fail", detail: "Nothing to search for" };
    const have = pills(container);
    const already = terms.find((t) => isSelected(container, t));
    if (already) return { status: "ok", detail: "already set" };
    if (have.length && !multi && !overwrite) return { status: "kept", existing: have.join(", ") };
    if (have.length && !multi && overwrite) {
      for (const x of container.querySelectorAll('[data-automation-id="DELETE_charm"], [aria-label^="Delete" i], [aria-label^="Remove" i]')) click(x);
      await waitFor(() => !pills(container).length, { timeout: 1500 });
    }
    // "Populated" = the field shows something it didn't before we started:
    // a new selected item, or new visible text (however this tenant renders
    // it). Once that happens we stop: backup terms are only for a field that
    // is still empty.
    const baseline = { pills: pills(container).length, text: shownText(container) };
    const populated = () => pills(container).length > baseline.pills ||
      (!multi && shownText(container) !== baseline.text && shownText(container).length > 0);
    const done = () => ({ status: "ok", detail: pills(container).at(-1) || "selected" });

    // Try each term in order (e.g. your major, then the alternatives you saved);
    // for each, the full text and then its first words.
    const candidates = [];
    for (const term of terms) {
      for (const query of multi ? [term] : [...new Set([term, term.split(/\s+/).slice(0, 3).join(" ")])]) {
        if (populated()) return done();
        const res = await searchAndPick(input, container, query, term, terms, minScore, populated, multi);
        if (res.status === "ok") return res;
        if (populated()) return done();
        for (const c of res.candidates || []) if (!candidates.includes(c)) candidates.push(c);
        if (res.candidates?.length) break; // got close matches for this term; try the next term
      }
    }
    if (candidates.length) {
      return { status: "fail", detail: `Several close matches for "${terms[0]}": pick one below`, choices: candidates.slice(0, 8) };
    }
    return { status: "fail", detail: `No search result matching ${terms.map((t) => `"${t}"`).join(" or ")}: choose it manually` };
  }

  // One search: type the query, press Enter, pick an exact match for any term,
  // or a single strong match for `term`. Several equally close results are
  // returned as candidates instead of being guessed.
  async function searchAndPick(input, container, query, term, terms, minScore, populated = () => false, multi = false) {
    await F.closePopups();
    const stale = new Set(F.visibleOptions());
    const before = pills(container).length;
    await F.typeSearch(input, query);
    pressKey(input, "Enter");
    for (let depth = 0; depth < 3; depth++) {
      const opts = (await F.freshOptions(stale, 5000)).filter((o) => !/^no items|no results/i.test(o.textContent.trim()));
      if (!opts.length) break;
      const exact = WA.bestOption(opts, terms);
      let best = exact && matchScore(exact.textContent, terms) === 3 ? exact : null;
      if (!best) {
        let score = 0;
        for (const o of opts) { const sc = matchScore(o.textContent, term); if (sc > score) { best = o; score = sc; } }
        if (!best || score < minScore) break;
        const ties = opts.filter((o) => matchScore(o.textContent, term) === score);
        if (ties.length > 1) {
          await F.closePopups();
          return { status: "fail", candidates: ties.map((o) => o.textContent.trim()) };
        }
      }
      opts.forEach((o) => stale.add(o));
      const chosen = best.textContent.trim();
      click(best.querySelector('input[type="radio"],input[type="checkbox"]') || best);
      // Give the page time to show the choice; any sign the field populated counts.
      const picked = () => pills(container).length > before || isSelected(container, chosen) || populated();
      let done = await waitFor(picked, { timeout: multi ? 2500 : 6000 });
      if (!done && !multi) { await F.settle(container, { quiet: 300, max: 2000 }); done = picked(); }
      if (done) { await F.closePopups(); return { status: "ok", detail: chosen }; }
      // A category was opened instead of a leaf: loop and pick inside it.
    }
    await F.closePopups();
    return { status: "fail" };
  }

  // Segmented date (month / day / year spinbuttons). Never types a year without
  // the month when the field has a month segment: that is what produced
  // "Invalid Date: /2026".
  async function date(container, { month, year, day }, { overwrite = false } = {}) {
    const seg = (n) => container.querySelector(`[data-automation-id="dateSection${n}-input"]`);
    const parts = [["Month", seg("Month"), month, 2], ["Day", seg("Day"), day, 2], ["Year", seg("Year"), year, 4]].filter((p) => p[1]);
    if (!parts.length) return { status: "fail", detail: "No date inputs" };
    const missing = parts.filter((p) => !p[2]).map((p) => p[0].toLowerCase());
    if (missing.length) return { status: "missing", detail: `No ${missing.join("/")} in your profile` };
    const valueOf = (el) => el.getAttribute("aria-valuenow") || el.value;
    const existing = parts.map((p) => valueOf(p[1])).filter(Boolean);
    const wanted = parts.map((p) => String(+p[2]));
    if (existing.length === parts.length && parts.every((p, i) => +valueOf(p[1]) === +wanted[i])) return { status: "ok", detail: "already set" };
    if (existing.length && !overwrite) return { status: "kept", existing: parts.map((p) => valueOf(p[1]) || "?").join("/") };
    // Each segment: first enter the whole value at once. Typing digit by digit
    // breaks year fields that expand a 2-digit year ("20" → "2020") on the fly.
    // Only if the page rejects that, clear and type key by key (for spinbuttons
    // that ignore anything but key presses). Always judged after blur.
    const accepted = (el, v) => +valueOf(el) === +v;
    const leave = async (el) => {
      el.blur();
      el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      await F.settle(container, { quiet: 150, max: 1500 });
    };
    const focusSeg = (el) => {
      const display = container.querySelector(`[data-automation-id="${el.dataset.automationId.replace("-input", "-display")}"]`);
      click(display && isVisible(display) ? display : el);
      el.focus();
    };
    for (const [, el, v, width] of parts) {
      const text = String(v).padStart(width, "0");
      focusSeg(el);
      WA.setNativeValue(el, text);
      el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      await leave(el);
      if (accepted(el, v)) continue;
      focusSeg(el);
      el.select?.();
      pressKey(el, "Backspace");
      if (el.value) { WA.setNativeValue(el, ""); el.dispatchEvent(new Event("input", { bubbles: true })); }
      await F.typeKeys(el, text);
      el.dispatchEvent(new Event("change", { bubbles: true }));
      await leave(el);
    }
    const ok = parts.every((p, i) => +valueOf(p[1]) === +wanted[i]);
    const err = F.fieldError(container);
    if (err) return { status: "fail", detail: err };
    const shows = parts.map((p) => valueOf(p[1]) || "empty").join("/");
    return ok ? { status: "ok" } : { status: "fail", detail: `Date wasn't accepted: page shows ${shows}, wanted ${wanted.join("/")}` };
  }

  // Workday rejects < > [ ] " { } \ in text fields ("Contains illegal characters").
  // Also drop bullet glyphs that PDFs carry (including private-use symbol-font
  // characters such as U+F0B7).
  function workdayText(v) {
    const s = String(v);
    return (s.includes("\n") && WA.reflow ? WA.reflow(s) : s)
      .replace(/[\uE000-\uF8FF]/g, "")
      .replace(/^[ \t]*[•●▪◦‣■□►▸➢➤✓✔○·*–-][ \t]*/gm, "")
      .replace(/[“”"]/g, "'").replace(/[[{]/g, "(").replace(/[\]}]/g, ")").replace(/\\/g, "/").replace(/[<>]/g, "")
      .replace(/[ \t]+\n/g, "\n").trim();
  }

  async function fillField(f, value, ctx, opts = {}) {
    const o = { overwrite: ctx.settings.overwriteExisting, ...opts };
    switch (f.kind) {
      case "text": return F.text(f.el, workdayText(Array.isArray(value) ? (o.textValue ?? value[0]) : value), o);
      case "dropdown": return F.listbox(f.el, value, o);
      case "prompt": return prompt(f.el, f.container, value, o);
      case "radio": return F.radio(f.radios, value, o);
      case "select": return F.nativeSelect(f.el, value, o);
      case "checkbox":
        if (typeof value === "boolean") return F.checkbox(f.el, value);
        { const c = WA.bestOption(f.checks, value, F.labelFor); return c ? F.checkbox(c, true) : { status: "fail", detail: "No matching option" }; }
      case "date": return date(f.container, value, o);
      default: return { status: "fail", detail: `Unsupported field type ${f.kind}` };
    }
  }

  const empty = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length);

  async function fillSpecs(scope, specs, report, ctx) {
    for (const s of specs) {
      const f = findField(scope, s);
      if (!f) continue; // not on this tenant / step
      const blank = empty(s.value) || (typeof s.value === "object" && !Array.isArray(s.value) && Object.values(s.value).every(empty));
      if (blank && s.optional) continue;
      if (blank) {
        report.missing(f.container, s.name);
        continue;
      }
      let res;
      try { res = await fillField(f, s.value, ctx, s.opts); } catch (e) { console.warn("[Workday Autofill]", s.name, e); res = { status: "fail", detail: "Error while filling" }; }
      if (res.status === "missing") report.missing(f.container, s.name, res.detail);
      else {
        if (res.choices && f.kind === "prompt") {
          res.choose = (text) => prompt(f.el, f.container, text, { minScore: 3, overwrite: true });
          res.remember = s.remember;
        }
        report.result(f.container, s.name, res);
      }
    }
  }

  // ---------------------------------------------------------------- My Information
  async function fillMyInformation(p, report, ctx) {
    // Country first: it re-renders the address and phone sections.
    await fillSpecs(document, [
      { name: "Country", ids: ["countryDropdown", "country--country"], label: /^country( region)?$/, value: p.address.country },
    ], report, ctx);
    await F.settle(document.body, { quiet: 300, max: 3000 });
    await fillSpecs(document, [
      { name: "How did you hear", ids: ["sourceDropdown", "source--source"], label: /how did you hear/, value: p.workAuth.howHeard },
      { name: "Previously employed", ids: ["previousWorker", "candidateIsPreviousWorker"], label: /previously (worked|been employed)|former (employee|worker)/, value: p.workAuth.previouslyEmployed },
      { name: "First name", ids: ["legalNameSection_firstName", "name--legalName--firstName"], label: /^(legal )?first name|^given name/, value: p.personal.firstName },
      { name: "Middle name", ids: ["legalNameSection_middleName", "name--legalName--middleName"], label: /^middle name/, value: p.personal.middleName, optional: true },
      { name: "Last name", ids: ["legalNameSection_lastName", "name--legalName--lastName"], label: /^(legal )?last name|^family name|^surname/, value: p.personal.lastName },
      { name: "Address line 1", ids: ["addressSection_addressLine1", "address--addressLine1"], label: /^address line 1|^street/, value: p.address.line1 },
      { name: "Address line 2", ids: ["addressSection_addressLine2", "address--addressLine2"], label: /^address line 2/, value: p.address.line2, optional: true },
      { name: "City", ids: ["addressSection_city", "address--city"], label: /^city|^town/, value: p.address.city },
      { name: "State", ids: ["addressSection_countryRegion", "address--countryRegion"], label: /^state|^province|^region/, value: p.address.state },
      { name: "Postal code", ids: ["addressSection_postalCode", "address--postalCode"], label: /postal code|zip/, value: p.address.postalCode },
      { name: "Email", ids: ["email", "emailAddress--emailAddress"], label: /^email/, value: p.personal.email },
      { name: "Phone device type", ids: ["phone-device-type", "phoneNumber--phoneType"], label: /phone device type|phone type/, value: p.personal.phoneType },
      { name: "Phone country code", ids: ["country-phone-code", "phoneNumber--countryPhoneCode"], label: /country phone code/, value: p.personal.phoneCountryCode },
      { name: "Phone number", ids: ["phone-number", "phoneNumber--phoneNumber"], label: /^phone number/, value: p.personal.phone },
    ], report, ctx);
  }

  // ---------------------------------------------------------------- repeatable sections
  const HEADING_SEL = "h2, h3, h4, h5, legend, [role='heading'], [data-automation-id$='Heading'], [data-automation-id$='-title']";

  function sectionRoot(re) {
    const heads = [...document.querySelectorAll(HEADING_SEL)].filter((h) => isVisible(h) && re.test(norm(h.textContent)));
    for (const h of heads) {
      // Prefer the group the heading labels; else climb to the nearest section-like container.
      const byLabel = h.id && document.querySelector(`[aria-labelledby~="${CSS.escape(h.id)}"]`);
      const sec = byLabel || h.closest('[role="group"], section, fieldset, [data-automation-id$="Section"]');
      if (sec && sec !== document.body) return sec;
    }
    return null;
  }

  // Entry scopes ("Work Experience 1", "Work Experience 2", ...). The scope for
  // each entry is the largest ancestor of its heading that contains no other
  // entry heading, so fields can never leak into a neighbouring entry.
  function entryScopes(section, entryRe) {
    const heads = [...section.querySelectorAll(HEADING_SEL)].filter((h) => isVisible(h) && entryRe.test(norm(h.textContent)));
    return heads.map((h) => {
      const labelled = h.id && section.querySelector(`[aria-labelledby~="${CSS.escape(h.id)}"]`);
      if (labelled) return labelled;
      let s = h;
      while (s.parentElement && s.parentElement !== section &&
        [...s.parentElement.querySelectorAll(HEADING_SEL)].filter((x) => entryRe.test(norm(x.textContent))).length === 1) s = s.parentElement;
      return s;
    });
  }

  function addButton(section) {
    const btns = [...section.querySelectorAll("button")].filter(isVisible);
    // The section-level Add button is the last one that isn't inside an entry's own controls.
    return btns.reverse().find((b) => /^add( another)?$/.test(norm(b.textContent)) ||
      ["Add", "add-button", "addAnother"].includes(b.getAttribute("data-automation-id")));
  }

  async function ensureEntries(section, entryRe, count) {
    let scopes = entryScopes(section, entryRe);
    while (scopes.length < count) {
      const btn = addButton(section);
      if (!btn) break;
      const have = scopes.length;
      click(btn);
      // Wait for the new entry's heading and its inputs to render.
      const grew = await waitFor(() => {
        const s = entryScopes(section, entryRe);
        return s.length > have && s.at(-1).querySelector("input, textarea, button") ? s : null;
      }, { timeout: 5000 });
      if (!grew) break;
      await F.settle(grew.at(-1), { quiet: 200, max: 2000 });
      scopes = grew;
    }
    return scopes;
  }

  async function fillRepeatable({ name, sectionRe, entryRe, items, specsFor }, report, ctx) {
    if (!items.length) return;
    const sec = sectionRoot(sectionRe);
    if (!sec) { report.manual(null, name, `Couldn't find the ${name} section on this page`); return; }
    const scopes = await ensureEntries(sec, entryRe, items.length);
    if (scopes.length < items.length) report.fail(sec, name, `Only ${scopes.length} of ${items.length} entries could be added`);
    for (let i = 0; i < Math.min(scopes.length, items.length); i++) {
      await fillSpecs(scopes[i], specsFor(items[i], i).map((s) => ({ ...s, name: `${name} ${i + 1}: ${s.name}` })), report, ctx);
    }
    for (let i = items.length; i < scopes.length; i++) {
      report.manual(scopes[i], `${name} ${i + 1}`, "This entry isn't in your profile: check it or delete it");
    }
  }

  // "Applied Mathematics; Mathematics" → ["Applied Mathematics", "Mathematics"]
  const alternatives = (v) => String(v || "").split(/[;,\n]/).map((x) => x.trim()).filter(Boolean);

  // Workday degree lists use their own wording.
  function degreeChoices(raw) {
    const deg = String(raw).split(/[,|;(]|\s\d/)[0].trim(); // "Bachelor of Science, 3.98/4 ..." → "Bachelor of Science"
    const d = norm(deg);
    const out = [deg];
    if (/\bmba\b|master of business/.test(d)) out.push("MBA", "Master of Business Administration", "Master's Degree", "Masters Degree", "Master's");
    else if (/master|^m ?(s|a|sc|eng|ed|fa)\b/.test(d)) out.push("Master's Degree", "Masters Degree", "Master's", "Master");
    else if (/bachelor|^b ?(s|a|sc|eng|fa|ba)\b/.test(d)) out.push("Bachelor's Degree", "Bachelor's", "Bachelor", /science/.test(d) || /^b ?s/.test(d) ? "BS" : "BA", "Undergraduate Degree");
    else if (/ph ?d|doctor/.test(d)) out.push("Doctorate", "Doctoral Degree", "Ph.D.", "PhD");
    else if (/associate|^a ?(a|s)\b/.test(d)) out.push("Associate's Degree", "Associate Degree", "Associates Degree");
    else if (/high school|ged/.test(d)) out.push("High School Diploma", "High School or equivalent", "GED");
    return out;
  }

  async function fillMyExperience(p, report, ctx) {
    await attachResume(report, ctx);

    await fillRepeatable({
      name: "Work Experience", sectionRe: /^work experience$/, entryRe: /^work experience \d+$/, items: p.experience,
      specsFor: (x) => [
        { name: "Job title", idSuffix: ["--jobTitle"], label: /^job title/, value: x.title },
        { name: "Company", idSuffix: ["--companyName"], label: /^company/, value: x.company },
        { name: "Location", idSuffix: ["--location"], label: /^location/, value: x.location, optional: true },
        { name: "I currently work here", idSuffix: ["--currentlyWorkHere"], label: /currently work here/, value: !!x.current },
        { name: "From", idSuffix: ["--startDate"], label: /^from|^start date/, value: { month: x.startMonth, year: x.startYear } },
        ...(x.current ? [] : [{ name: "To", idSuffix: ["--endDate"], label: /^to$|^to |^end date/, value: { month: x.endMonth, year: x.endYear } }]),
        { name: "Role description", idSuffix: ["--roleDescription"], label: /^role description|^description/, value: x.description, optional: true },
      ],
    }, report, ctx);

    await fillRepeatable({
      name: "Education", sectionRe: /^education$/, entryRe: /^education \d+$/, items: p.education,
      specsFor: (e, i) => [
        { name: "School", idSuffix: ["--schoolName", "--school"], label: /^(school|university|institution)/,
          value: e.school ? [...alternatives(e.schoolAlternatives), e.school] : "", remember: `education.${i}.schoolAlternatives`,
          opts: { textValue: e.school } }, // a plain text box gets just your school's name
        { name: "Degree", idSuffix: ["--degree"], label: /^degree$/, value: e.degree ? degreeChoices(e.degree) : "" },
        { name: "Field of study", idSuffix: ["--fieldOfStudy"], label: /field of study|^major/,
          value: [e.field, ...alternatives(e.fieldAlternatives)].filter(Boolean), optional: true, remember: `education.${i}.fieldAlternatives` },
        { name: "GPA", idSuffix: ["--gradeAverage"], label: /^(overall result|gpa|grade average)/, value: e.gpa, optional: true },
        { name: "From", idSuffix: ["--firstYearAttended"], label: /^from|first year attended/, value: { month: e.startMonth, year: e.startYear }, optional: !e.startYear },
        { name: "To (actual or expected)", idSuffix: ["--lastYearAttended"], label: /^to|last year attended/, value: { month: e.endMonth, year: e.endYear } },
      ],
    }, report, ctx);

    // Skills: one multi-select prompt; add each skill that isn't there yet.
    const skills = findField(document, { idSuffix: ["--skills"], ids: ["skills--skills"], label: /^(type to add )?skills/ });
    if (skills && skills.kind === "prompt" && p.skills.length) {
      const missed = [];
      let n = 0;
      for (const s of p.skills) {
        ctx.progress?.(`Skills ${++n}/${p.skills.length}`);
        const r = await prompt(skills.el, skills.container, s, { multi: true, minScore: 3 });
        if (r.status !== "ok") missed.push(s);
      }
      if (missed.length) report.fail(skills.container, "Skills", `Not in Workday's list: ${missed.join(", ")}`);
      else report.ok(skills.container, "Skills");
    } else if (skills && !p.skills.length) report.missing(skills.container, "Skills");

    await fillSpecs(document, [
      { name: "LinkedIn", ids: ["linkedinQuestion", "socialNetworkAccounts--linkedInAccount"], label: /linkedin/, value: p.links.linkedin, optional: true },
    ], report, ctx);
    await fillWebsites(p, report, ctx);
  }

  // Same link? Ignore protocol, www., "/in/", trailing slash and case.
  const urlKey = (u) => String(u || "").toLowerCase().trim().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/in\//, "/").replace(/\/+$/, "");

  // Websites: Workday's own résumé parsing often adds entries already, so only
  // add links that aren't on the page yet. Every input in the section is read
  // directly (no reliance on per-entry markup). Duplicate entries can be
  // deleted from the panel with one click.
  async function fillWebsites(p, report, ctx) {
    const sec = sectionRoot(/^websites?$/);
    if (!sec) return;
    const entryRe = /^websites? \d+$/;
    const linkedInField = findField(document, { ids: ["linkedinQuestion", "socialNetworkAccounts--linkedInAccount"], label: /linkedin/ });
    const urlInputs = () => [...sec.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])')].filter(isVisible);
    const seen = new Map();
    if (linkedInField?.el?.value) seen.set(urlKey(linkedInField.el.value), linkedInField.el);
    const dupes = [];
    for (const inp of urlInputs()) {
      if (!inp.value.trim()) continue;
      const k = urlKey(inp.value);
      if (seen.has(k)) dupes.push(inp); else seen.set(k, inp);
    }
    if (dupes.length) {
      const scopes = entryScopes(sec, entryRe);
      const deleteButtons = dupes.map((inp) => {
        const scope = scopes.find((sc) => sc.contains(inp)) || inp.closest('[role="group"]');
        return scope && [...scope.querySelectorAll("button")].find((b) => /^delete$|^remove$/.test(norm(b.textContent)) ||
          /delete/i.test(b.getAttribute("data-automation-id") || "") || /^(delete|remove)/i.test(b.getAttribute("aria-label") || ""));
      });
      const action = deleteButtons.every(Boolean) ? {
        label: `Delete ${dupes.length} duplicate link${dupes.length === 1 ? "" : "s"}`,
        run: async () => {
          // Delete from the last entry up so earlier entries keep their positions.
          for (const b of deleteButtons.reverse()) {
            click(b);
            await F.settle(sec, { quiet: 250, max: 3000 });
            const confirm = [...document.querySelectorAll('[role="dialog"] button, [data-automation-id*="ok" i]')].find((x) => isVisible(x) && /^(ok|delete|yes|confirm)$/.test(norm(x.textContent)));
            if (confirm) { click(confirm); await F.settle(sec, { quiet: 250, max: 3000 }); }
          }
          const left = new Set(); let dup = 0;
          for (const inp of urlInputs()) { const k = urlKey(inp.value); if (!k) continue; if (left.has(k)) dup++; left.add(k); }
          return dup === 0;
        },
      } : null;
      report.add(sec, "Websites", "manual", `${dupes.length} entr${dupes.length === 1 ? "y repeats" : "ies repeat"} a link already listed${action ? "" : ": delete the extras"}`, { action });
    }

    const wanted = [p.links.github, p.links.website, ...(linkedInField ? [] : [p.links.linkedin])]
      .filter(Boolean).filter((u, i, a) => a.findIndex((x) => urlKey(x) === urlKey(u)) === i);
    const toAdd = wanted.filter((u) => !seen.has(urlKey(u)));
    if (!toAdd.length) return;
    for (const u of toAdd) {
      let empty = urlInputs().find((i) => !i.value.trim());
      if (!empty) {
        const have = entryScopes(sec, entryRe).length;
        await ensureEntries(sec, entryRe, have + 1);
        empty = urlInputs().find((i) => !i.value.trim());
      }
      if (!empty) { report.fail(sec, `Website ${u}`, "Couldn't add an entry for it"); continue; }
      report.result(containerOf(empty), `Website: ${u}`, await F.text(empty, u, { overwrite: false }));
    }
  }

  // ---------------------------------------------------------------- résumé upload
  async function attachResume(report, ctx) {
    const inputs = [...document.querySelectorAll('input[type="file"]')];
    const input = inputs.find((i) => i.getAttribute("data-automation-id") === "file-upload-input-ref") ||
      inputs.find((i) => /resume|cv/i.test((containerOf(i)?.textContent || "") + (i.closest("section,[role=group]")?.textContent || "")));
    if (!input) return;
    const box = input.closest('[data-automation-id^="formField"]') || input.closest('[role="group"], section') || input.parentElement;
    const uploaded = () => [...box.querySelectorAll('[data-automation-id="file-upload-item"], [data-automation-id="file-upload-successful"]')].filter(isVisible);
    if (uploaded().length) { report.add(box, "Résumé", "ok", "Already uploaded"); return; }
    if (!ctx.settings.attachResume) { report.manual(box, "Résumé", "Upload your résumé (automatic attach is off)"); return; }
    if (!ctx.resume) { report.manual(box, "Résumé", "No résumé saved: upload one on the profile page or here"); return; }
    await F.attachFile(input, ctx.resume);
    // Workday shows "<name> loading" in a status/alert region while uploading:
    // wait for that to finish rather than reading it as an error.
    const done = () => /successfully uploaded/i.test(box.textContent) ||
      (uploaded().length && !/\b(loading|uploading)\b/i.test(box.textContent));
    const ok = await waitFor(done, { timeout: 60000, interval: 250 });
    const errEl = [...box.querySelectorAll('[data-automation-id="errorMessage"]')].find((e) => isVisible(e) && e.textContent.trim());
    const err = errEl?.textContent.trim();
    if (ok && !err) {
      report.add(box, "Résumé", "ok", `Attached ${ctx.resume.name}`);
      // Workday may parse the résumé and add entries: let that finish first.
      await F.settle(document.body, { quiet: 800, max: 15000 });
    } else report.fail(box, "Résumé", err || "Upload wasn't confirmed: attach it manually");
  }

  // ---------------------------------------------------------------- questions / disclosures
  const DISCLOSURE = /gender|\bsex\b|hispanic|latino|\brace\b|ethnic|veteran|disabilit|sexual orientation|transgender|pronoun/;

  // Matched against the question's label text (normalised: lowercase, no punctuation).
  // `company` questions mention the employer, so they're matched loosely.
  function questionSpecs(p) {
    const q = p.questions || {};
    return [
      { name: "Age 18+", re: /18 years|age of 18|at least 18|over 18/, value: p.workAuth.over18 },
      { name: "Sponsorship", re: /sponsor/, value: p.workAuth.requireSponsorship },
      { name: "Work authorization", re: /authori[sz]ed to work|eligible to work|right to work|legally (able|permitted) to work/, value: p.workAuth.authorizedUS },
      { name: "Relatives at company", re: /relative|family member|familial|household relationship|related to (anyone|an employee)/, value: q.relativesAtCompany },
      { name: "Military spouse", re: /military spouse|spouse of (a )?(military|service member)/, value: q.militarySpouse },
      { name: "Current or former employee", re: /current or former\b.*\b(employee|worker|associate)|former or current\b/, value: q.currentOrFormerEmployee },
      { name: "Completed bachelor's degree", re: /(completed|have|hold|earned|obtained) (a |an )?bachelor/, value: q.completedBachelors },
      { name: "Background check", re: /background (check|screen|investigation)/, value: q.backgroundCheck },
      { name: "Drug screening", re: /drug (test|screen)/, value: q.drugTest },
      { name: "Employment eligibility (I-9)", re: /form i 9|i 9 requirement|verification of (the applicant s )?identity and employment/, value: q.i9Acknowledge },
      { name: "Citizenship / immigration status", re: /american citizen|u s citizen|us citizen|citizen(ship)? status|lawful permanent resident|immigration status|refugee|asylee/, value: q.citizenshipStatus },
      { name: "Current employee", re: /(are you|currently) (a )?current(ly)? (employee|employed)|current employee of|currently employed (by|with|at) (the company|us|raymond|this)/, value: q.currentEmployee },
      { name: "Previously employed", re: /previously (worked|been employed)|former employee|ever (worked|been employed) (for|by|at)/, value: p.workAuth.previouslyEmployed },
      { name: "Non-compete", re: /non ?compete|non ?solicit|restrictive covenant/, value: q.nonCompete },
      { name: "Willing to relocate", re: /relocat/, value: q.willingToRelocate },
      { name: "Willing to travel", re: /willing(ness)? to travel|travel requirement|able to travel/, value: q.willingToTravel },
      { name: "Work arrangement", re: /(on ?site|in office|hybrid|in the office).*(willing|able|comfortable)|(willing|able|comfortable).*(on ?site|in office|hybrid)/, value: q.onsiteOk },
      { name: "Licenses", re: /finra|series (6|7|63|65|66)|securities licen|licen[cs]es? (do you|held)|hold any licen/, value: q.licenses },
      { name: "Salary expectations", re: /salary|compensation|pay expectation|desired pay|expected pay/, value: q.salaryExpectation },
      { name: "Start date", re: /when can you start|available to start|start date|earliest (start|available)|notice period/, value: q.availability },
      { name: "Highest education", re: /highest (level of )?(education|degree)/, value: q.highestEducation },
      { name: "Gender", re: /gender|\bsex\b/, value: p.eeo.gender, disclosure: true },
      { name: "Hispanic/Latino", re: /hispanic|latino/, value: p.eeo.hispanic, disclosure: true },
      { name: "Race/Ethnicity", re: /\brace\b|ethnicit/, value: p.eeo.ethnicity, disclosure: true },
      { name: "Veteran status", re: /veteran/, value: veteranChoices(p.eeo.veteran), disclosure: true },
      { name: "Disability", re: /disabilit/, value: p.eeo.disability, disclosure: true },
    ];
  }

  // Employers word veteran answers very differently ("I am not a protected
  // veteran" vs "I AM NOT A VETERAN"); offer the equivalent wordings.
  function veteranChoices(v) {
    const n = norm(v);
    if (/not a (protected )?veteran/.test(n)) return [v, "I am not a veteran", "I am not a protected veteran", "Not a veteran", "No"];
    if (/protected veteran/.test(n)) return [v, "I identify as one or more of the classifications of protected veterans", "Identify as one or more of the classifications of protected veterans", "I am a protected veteran"];
    if (/just not a protected|veteran but not/.test(n)) return [v, "Identify as a veteran, just not a protected veteran", "I am a veteran, but not a protected veteran"];
    return v;
  }

  const DECLINE = ["I do not wish to answer", "I don't wish to answer", "I do not want to answer", "I don't want to answer",
    "Decline to self identify", "Decline to Self-Identify", "I choose not to disclose", "Prefer not to say", "I prefer not to answer", "Decline to answer",
    "I do not wish to self-identify", "I don't wish to self-identify", "I do not wish to self identify"];

  async function fillQuestionnaire(p, report, ctx) {
    const specs = questionSpecs(p);
    for (const c of fieldContainers(document)) {
      const text = labelText(c);
      const ctl = controlOf(c);
      if (!ctl) continue;
      if (/terms|conditions|i (have read|agree|certify|acknowledge)|consent|attest/.test(text) && ctl.kind === "checkbox") {
        report.manual(c, "Agreement", "Review and accept this yourself");
        continue;
      }
      // Not disclosures: always filled from the profile.
      if (/^(your )?(full |legal )?name$/.test(text)) {
        report.result(c, "Name", await fillField({ container: c, ...ctl }, [p.personal.firstName, p.personal.lastName].filter(Boolean).join(" "), ctx));
        continue;
      }
      if (/^(today s )?date$/.test(text) && ctl.kind === "date") {
        const d = new Date();
        report.result(c, "Date", await date(c, { month: d.getMonth() + 1, day: d.getDate(), year: d.getFullYear() }, { overwrite: false }));
        continue;
      }
      if (/employee id/.test(text)) continue; // only for current employees; optional
      const spec = specs.find((s) => s.re.test(text)) || (DISCLOSURE.test(text) ? { name: text.slice(0, 50), disclosure: true } : null);
      if (!spec) {
        if (isEmpty(ctl)) report.manual(c, text.slice(0, 60), "No matching profile answer");
        continue;
      }
      if (spec.disclosure && !ctx.settings.fillDisclosures) {
        report.add(c, spec.name, "disclosure", "Voluntary disclosure: approve below to use your saved answer");
        continue;
      }
      if (empty(spec.value)) { report.missing(c, spec.name, "Not in your profile (Common questions)"); continue; }
      const value = /not (wish|want)|decline|prefer not/i.test(spec.value) ? [spec.value, ...DECLINE] : spec.value;
      let res;
      try { res = await fillField({ container: c, ...ctl }, value, ctx); } catch (e) { console.warn(e); res = { status: "fail" }; }
      report.result(c, spec.name, res);
    }
  }

  function isEmpty(ctl) {
    switch (ctl.kind) {
      case "text": return !ctl.el.value;
      case "dropdown": return /^select one$|^$/.test(norm(ctl.el.textContent));
      case "radio": return !ctl.radios.some((r) => r.checked);
      case "prompt": return !pills(containerOf(ctl.el)).length;
      default: return false;
    }
  }

  // Required fields still empty after filling.
  function flagRequiredEmpty(report) {
    for (const c of fieldContainers(document)) {
      if (report.touched(c)) continue;
      const required = c.querySelector('[aria-required="true"], [required]') || /\*\s*$/.test(c.querySelector("label,legend")?.textContent || "");
      const ctl = controlOf(c);
      if (required && ctl && isEmpty(ctl)) report.manual(c, labelText(c).slice(0, 60), "Required, not filled");
    }
  }

  async function fillStep(step, profile, report, ctx) {
    switch (step) {
      case "myInformation": await fillMyInformation(profile, report, ctx); break;
      case "myExperience": await fillMyExperience(profile, report, ctx); break;
      case "questions":
      case "voluntaryDisclosures":
      case "selfIdentify":
      case "unknown": await fillQuestionnaire(profile, report, ctx); break;
      case "review": return; // nothing to fill, and we never submit
    }
    await F.recheck(report, fieldContainers(document));
    flagRequiredEmpty(report);
  }

  WA.registerAdapter({
    id: "workday",
    matches: (loc) => /(^|\.)myworkdayjobs\.com$|(^|\.)myworkday\.com$/.test(loc.hostname),
    detectStep,
    fillStep,
    stepRoot: () => document.body,
    _internal: { findField, controlOf, fieldContainers, labelText, entryScopes, sectionRoot, degreeChoices },
  });
})();
