// Platform-independent fill + verify engine. Adapters (Workday now; Greenhouse,
// Lever, iCIMS later) find fields and call these. Every filler returns a result
// that says whether the *page accepted* the value, not just whether we wrote it:
//   { status: "ok" | "kept" | "fail", detail?, existing? }
(() => {
  const WA = window.WA;
  const { sleep, norm, isVisible, waitFor, typeInto, setChecked, bestOption, matchScore, click, pressKey } = WA;

  // Wait until the DOM under `root` has been quiet for `quiet` ms (or `max` passes).
  function settle(root = document.body, { quiet = 250, max = 4000 } = {}) {
    return new Promise((resolve) => {
      let t = setTimeout(done, quiet);
      const hard = setTimeout(done, max);
      const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(done, quiet); });
      mo.observe(root, { childList: true, subtree: true, attributes: true, characterData: true });
      function done() { mo.disconnect(); clearTimeout(t); clearTimeout(hard); resolve(); }
    });
  }

  // Visible validation message inside a field container, if any.
  const ERROR_SEL = '[data-automation-id="errorMessage"], [data-automation-id="inputError"], [role="alert"], .error-message, [id$="-error"]';
  function fieldError(container) {
    if (!container) return "";
    const msg = [...container.querySelectorAll(ERROR_SEL)].find((e) => isVisible(e) && e.textContent.trim());
    if (msg) return msg.textContent.trim();
    const bad = container.querySelector('[aria-invalid="true"]');
    return bad && isVisible(bad) ? "Marked invalid" : "";
  }

  const same = (a, b) => norm(a) === norm(b);

  // ---------------------------------------------------------------- text
  async function text(el, value, { overwrite = false } = {}) {
    const want = String(value);
    const existing = el.value;
    if (existing && same(existing, want)) return { status: "ok", detail: "already set" };
    if (existing && !overwrite) return { status: "kept", existing };
    await typeInto(el, want);
    await sleep(60); // let a controlled input re-render; a rejected value is reverted here
    if (el.value !== want) {
      // Fallback for inputs that only react to key events.
      el.focus();
      WA.setNativeValue(el, "");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      await typeKeys(el, want);
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.blur();
      el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      await sleep(60);
    }
    return el.value === want ? { status: "ok" } : { status: "fail", detail: "The page didn't keep the value" };
  }

  // Type characters one by one as real key events. If the widget handles the
  // key itself (value changes on keydown) we don't also write the value.
  async function typeKeys(el, str) {
    el.focus();
    for (const ch of String(str)) {
      const before = el.value;
      const notCancelled = el.dispatchEvent(WA.keyEvent("keydown", ch));
      el.dispatchEvent(WA.keyEvent("keypress", ch));
      if (notCancelled && el.value === before) {
        el.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, data: ch, inputType: "insertText" }));
        WA.setNativeValue(el, before + ch);
        el.dispatchEvent(new InputEvent("input", { bubbles: true, data: ch, inputType: "insertText" }));
      }
      el.dispatchEvent(WA.keyEvent("keyup", ch));
      await sleep(15);
    }
  }

  // Type into a search box and keep focus on it: search prompts clear their
  // query when they lose focus, so no blur here.
  async function typeSearch(el, term) {
    el.focus();
    el.click();
    WA.setNativeValue(el, "");
    el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
    WA.setNativeValue(el, term);
    el.dispatchEvent(new InputEvent("input", { bubbles: true, data: term, inputType: "insertText" }));
    el.dispatchEvent(WA.keyEvent("keyup", term.slice(-1) || "a"));
    await sleep(80);
    if (el.value !== term) { WA.setNativeValue(el, ""); await typeKeys(el, term); }
    return el.value === term;
  }

  // ---------------------------------------------------------------- choice controls
  function labelFor(input) {
    if (input.id) {
      const l = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
      if (l) return l.textContent;
    }
    return input.closest("label")?.textContent || input.getAttribute("aria-label") || input.parentElement?.textContent || "";
  }

  function radio(radios, wanted, { overwrite = false } = {}) {
    const checked = radios.find((r) => r.checked);
    const target = bestOption(radios, wanted, labelFor);
    if (!target) return { status: "fail", detail: "No matching option" };
    if (checked && checked !== target && !overwrite) return { status: "kept", existing: labelFor(checked).trim() };
    setChecked(target, true);
    return target.checked ? { status: "ok" } : { status: "fail", detail: "Option didn't stay selected" };
  }

  function checkbox(el, want) {
    setChecked(el, !!want);
    return el.checked === !!want ? { status: "ok" } : { status: "fail", detail: "Checkbox didn't change" };
  }

  function nativeSelect(sel, wanted, { overwrite = false } = {}) {
    const o = bestOption([...sel.options].filter((x) => x.value), wanted);
    if (!o) return { status: "fail", detail: "No matching option" };
    if (sel.value && sel.value !== o.value && !overwrite) return { status: "kept", existing: sel.selectedOptions[0]?.textContent };
    WA.setNativeValue(sel, o.value);
    sel.dispatchEvent(new Event("input", { bubbles: true }));
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    return sel.value === o.value ? { status: "ok" } : { status: "fail", detail: "Selection didn't stick" };
  }

  // ---------------------------------------------------------------- popup lists
  const LIST_SEL = '[role="listbox"], [data-automation-id="activeListContainer"]';
  const OPTION_SEL = '[role="option"], [data-automation-id="promptOption"], [data-automation-id="menuItem"]';
  const openLists = () => [...document.querySelectorAll(LIST_SEL)].filter(isVisible);
  const visibleOptions = () => [...document.querySelectorAll(OPTION_SEL)].filter(isVisible);

  async function closePopups() {
    if (!openLists().length) return;
    pressKey(document.activeElement || document.body, "Escape");
    await waitFor(() => !openLists().length, { timeout: 800 });
  }

  // Wait for options that weren't on screen before `stale` was taken, then for
  // the list to stop changing (async search results arrive in batches).
  async function freshOptions(stale, timeout = 4000) {
    const got = await waitFor(() => {
      const o = visibleOptions().filter((x) => !stale.has(x));
      return o.length ? o : null;
    }, { timeout });
    if (!got) return [];
    let prev = -1, opts = got;
    for (let i = 0; i < 10 && opts.length !== prev; i++) {
      prev = opts.length;
      await sleep(150);
      opts = visibleOptions().filter((x) => !stale.has(x));
    }
    return opts;
  }

  // A button that opens a listbox (Workday "Select One", react-select, etc.).
  async function listbox(btn, wanted, { overwrite = false, current = (b) => b.textContent, placeholder = /^(select one|select|choose|)$/i } = {}) {
    if (btn.getAttribute("aria-disabled") === "true" || btn.disabled) return { status: "fail", detail: "Field is disabled" };
    const cur = current(btn).trim();
    if (matchScore(cur, wanted) >= 3) return { status: "ok", detail: "already set" };
    if (cur && !placeholder.test(cur) && !overwrite) return { status: "kept", existing: cur };
    await closePopups();
    const stale = new Set(visibleOptions());
    click(btn);
    let opts = await freshOptions(stale, 3000);
    if (!opts.length) return { status: "fail", detail: "List didn't open" };
    let opt = bestOption(opts, wanted);
    if (!opt) {
      // Long virtualised lists: type-ahead to scroll the wanted option into view.
      const lb = openLists()[0] || btn;
      for (const ch of String([].concat(wanted)[0] || "").slice(0, 8)) { pressKey(lb, ch); await sleep(40); }
      await sleep(300);
      opt = bestOption(visibleOptions(), wanted);
    }
    if (!opt) { await closePopups(); return { status: "fail", detail: `No option matching "${[].concat(wanted)[0]}"` }; }
    const chosen = opt.textContent.trim();
    click(opt);
    await waitFor(() => matchScore(current(btn), chosen) >= 3, { timeout: 1500 });
    await closePopups();
    return matchScore(current(btn), chosen) >= 3 ? { status: "ok", detail: chosen } : { status: "fail", detail: "Selection didn't stick" };
  }

  // Attach a stored file to an <input type=file>. Browsers allow this from a
  // content script via DataTransfer; the user still sees and can remove it.
  async function attachFile(input, stored) {
    const bytes = Uint8Array.from(atob(stored.data), (c) => c.charCodeAt(0));
    const file = new File([bytes], stored.name, { type: stored.type, lastModified: Date.parse(stored.savedAt) || Date.now() });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return input.files.length === 1;
  }

  // ---------------------------------------------------------------- report
  // Categories shown to the user. `ok` entries are re-checked for validation
  // errors after the page settles (see recheck).
  function makeReport() {
    const items = new Map(); // container -> {el,label,kind,reason}
    const r = {
      items,
      add(el, label, kind, reason = "", extra = {}) {
        const key = el || {};
        const prev = items.get(key);
        // Don't let a later, weaker result hide an earlier problem for the same field.
        const rank = { ok: 0, kept: 1, missing: 2, manual: 2, disclosure: 2, fail: 3, invalid: 4 };
        if (prev && rank[prev.kind] > rank[kind] && !extra.force) return;
        items.set(key, { el, label, kind, reason, ...extra });
        if (!el) return;
        el.classList.remove("wa-filled", "wa-unfilled", "wa-kept");
        el.classList.add(kind === "ok" ? "wa-filled" : kind === "kept" ? "wa-kept" : "wa-unfilled");
        if (reason) el.setAttribute("data-wa-reason", reason);
      },
      result(el, label, res) {
        if (res.status === "ok") r.add(el, label, "ok", res.detail === "already set" ? "Already correct" : "");
        else if (res.status === "kept") r.add(el, label, "kept", `Kept existing "${String(res.existing).slice(0, 40)}"`);
        else r.add(el, label, "fail", res.detail || "Couldn't fill", { choices: res.choices, choose: res.choose, remember: res.remember, action: res.action });
      },
      ok: (el, label) => r.add(el, label, "ok"),
      fail: (el, label, reason) => r.add(el, label, "fail", reason),
      missing: (el, label, reason = "Not in your profile") => r.add(el, label, "missing", reason),
      manual: (el, label, reason) => r.add(el, label, "manual", reason),
      touched: (el) => items.has(el),
      byKind(kind) { return [...items.values()].filter((i) => i.kind === kind); },
    };
    return r;
  }

  // After filling, let the page validate, then demote any "ok" field that now
  // shows an error, and collect errors on fields we didn't touch.
  async function recheck(report, containers) {
    await settle(document.body, { quiet: 300, max: 3000 });
    for (const { el, label, kind } of [...report.items.values()]) {
      if (!el || kind !== "ok") continue;
      const err = fieldError(el);
      if (err) report.add(el, label, "invalid", err);
    }
    for (const c of containers) {
      if (report.touched(c)) continue;
      const err = fieldError(c);
      if (err) report.add(c, WA.norm(c.querySelector("label,legend")?.textContent || "Field").slice(0, 50), "invalid", err);
    }
  }

  WA.fill = { settle, fieldError, text, typeKeys, typeSearch, radio, checkbox, nativeSelect, listbox, attachFile, closePopups,
    freshOptions, visibleOptions, openLists, labelFor, makeReport, recheck, same };
})();
