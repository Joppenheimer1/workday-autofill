// Low-level DOM helpers shared by every site adapter (Workday now; Greenhouse,
// Lever, iCIMS later). Nothing here knows about a specific ATS.
(() => {
  const WA = (window.WA = window.WA || {});

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => String(s ?? "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
  }

  async function waitFor(fn, { timeout = 3000, interval = 50 } = {}) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(interval);
    }
    return null;
  }

  // React tracks the last value it saw on the node; setting .value directly is
  // ignored. Calling the prototype setter and then dispatching "input" makes
  // React's onChange fire.
  function setNativeValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    setter.call(el, value);
  }

  async function typeInto(el, value) {
    el.focus();
    el.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
    setNativeValue(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    setNativeValue(el, String(value));
    el.dispatchEvent(new InputEvent("input", { bubbles: true, data: String(value), inputType: "insertText" }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Unidentified" }));
    el.blur();
    el.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
    el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await sleep(30);
    return el.value === String(value);
  }

  function setChecked(el, checked) {
    if (el.checked === checked) return true;
    el.click(); // a click goes through React's handlers; setting .checked does not
    return el.checked === checked;
  }

  // Score how well option text matches any of the wanted values.
  // 3 exact, 2 option starts with wanted, 1 either contains the other.
  function matchScore(optionText, wanted) {
    const o = norm(optionText);
    let best = 0;
    for (const w of [].concat(wanted).map(norm).filter(Boolean)) {
      if (o === w) return 3;
      if (o.startsWith(w)) best = Math.max(best, 2);
      else if (o.includes(w) || (o.length > 2 && w.includes(o))) best = Math.max(best, 1);
    }
    return best;
  }

  // `wanted` may be a preference-ordered list: an exact match for an earlier
  // entry wins over an exact match for a later one.
  function bestOption(options, wanted, textOf = (o) => o.textContent) {
    for (const w of [].concat(wanted)) {
      const exact = options.find((o) => norm(textOf(o)) === norm(w));
      if (exact) return exact;
    }
    let best = null, score = 0;
    for (const o of options) {
      const s = matchScore(textOf(o), wanted);
      if (s > score) { best = o; score = s; }
    }
    return best;
  }

  function click(el) {
    el.scrollIntoView({ block: "center" });
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
      el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    }
    el.click();
  }

  const KEY_CODES = { Enter: 13, Escape: 27, Backspace: 8, Tab: 9, ArrowDown: 40, ArrowUp: 38 };
  function keyEvent(type, key) {
    const keyCode = KEY_CODES[key] ?? (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
    const code = KEY_CODES[key] ? key : /\d/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`;
    const e = new KeyboardEvent(type, { bubbles: true, cancelable: true, key, code, keyCode, which: keyCode, charCode: type === "keypress" ? keyCode : 0 });
    // Some Chrome versions ignore keyCode/which in the init dict; React and Workday read them.
    for (const [k, v] of Object.entries({ keyCode, which: keyCode })) if (e[k] !== v) Object.defineProperty(e, k, { get: () => v });
    return e;
  }
  function pressKey(el, key) {
    for (const type of ["keydown", "keypress", "keyup"]) el.dispatchEvent(keyEvent(type, key));
  }

  // Highlights: unfilled fields get an outline the user can find.
  function markUnfilled(el, reason) {
    if (!el) return;
    el.classList.add("wa-unfilled");
    if (reason) el.setAttribute("data-wa-reason", reason);
  }
  function markFilled(el) {
    if (!el) return;
    el.classList.remove("wa-unfilled");
    el.classList.add("wa-filled");
    el.removeAttribute("data-wa-reason");
  }
  function clearMarks(root = document) {
    root.querySelectorAll(".wa-unfilled,.wa-filled,.wa-kept").forEach((e) => {
      e.classList.remove("wa-unfilled", "wa-filled", "wa-kept");
      e.removeAttribute("data-wa-reason");
    });
  }

  Object.assign(WA, {
    sleep, norm, isVisible, waitFor, setNativeValue, typeInto, setChecked,
    matchScore, bestOption, click, pressKey, keyEvent, markUnfilled, markFilled, clearMarks,
  });
})();
