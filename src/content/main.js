// Floating button, fill report, and step watcher. Site-agnostic: everything
// site-specific comes from the adapter. This script never clicks Next,
// Save and Continue, or Submit.
(() => {
  const WA = window.WA;
  const adapter = WA.findAdapter();
  if (!adapter || window.__waLoaded) return;
  window.__waLoaded = true;

  let filling = false;
  let lastStep = null;
  let settings = { autoFillOnNewStep: false };

  // ---------------------------------------------------------------- UI
  const host = document.createElement("div");
  host.id = "wa-root";
  host.innerHTML = `
    <div class="wa-panel" hidden>
      <div class="wa-panel-head"><strong>Autofill for Workday Applications</strong><button class="wa-x" title="Close">×</button></div>
      <div class="wa-summary"></div>
      <div class="wa-groups"></div>
      <div class="wa-actions"><button class="wa-replace" type="button" hidden></button><button class="wa-disclose" type="button" hidden></button><button class="wa-diag" type="button" title="Copies field ids, labels and headings only: no values you typed">Copy page structure</button></div>
      <p class="wa-note">Review everything, then click Save and Continue / Submit yourself.</p>
    </div>
    <button class="wa-btn" type="button" title="Fill this step from your saved profile">Autofill</button>`;
  document.documentElement.appendChild(host);
  const btn = host.querySelector(".wa-btn");
  const panel = host.querySelector(".wa-panel");
  host.querySelector(".wa-x").onclick = () => (panel.hidden = true);
  const replaceBtn = host.querySelector(".wa-replace");
  replaceBtn.onclick = () => run({ overwriteExisting: true });
  const discloseBtn = host.querySelector(".wa-disclose");
  // One-off approval: answers this step's disclosure questions with the saved answers.
  discloseBtn.onclick = () => run({ fillDisclosures: true });
  host.querySelector(".wa-diag").onclick = async (e) => {
    await navigator.clipboard.writeText(structureDump());
    e.target.textContent = "Copied (no personal values)";
  };

  // Structure of the current step for bug reports: ids, automation ids, roles,
  // labels and headings. Input values, selected options and uploaded file names
  // are never included.
  function structureDump() {
    const out = [`step: ${adapter.detectStep(document)}`, `host: ${location.hostname}`];
    const root = document.querySelector('[data-automation-id^="applyFlow"]') || document.body;
    for (const el of root.querySelectorAll("[data-automation-id], [id], [role], label, legend, h1, h2, h3, h4, h5, input, button, textarea, select")) {
      if (el.closest("#wa-root") || !WA.isVisible(el)) continue;
      const bits = [el.tagName.toLowerCase()];
      for (const a of ["data-automation-id", "id", "role", "type", "aria-haspopup", "aria-labelledby", "aria-required", "aria-invalid", "placeholder"]) {
        const v = el.getAttribute(a);
        if (v) bits.push(`${a}=${v.slice(0, 80)}`);
      }
      const textLike = /^(label|legend|h\d)$/i.test(el.tagName) || el.getAttribute("data-automation-id") === "errorMessage";
      if (textLike) bits.push(`text="${el.textContent.trim().slice(0, 80)}"`);
      if (el.tagName === "BUTTON" && !el.getAttribute("aria-haspopup")) bits.push(`text="${el.textContent.trim().slice(0, 40)}"`);
      out.push(bits.join(" "));
    }
    return out.join("\n");
  }

  function setButton(step) {
    btn.textContent = filling ? "Filling…" : step ? `Autofill: ${stepLabel(step)}` : "Autofill";
    btn.disabled = filling || !step;
    // Only shown on application steps (not on job listings or candidate home).
    host.hidden = !step && !filling;
    placeBelowHeader();
  }

  // Top right, just below the site's header bar (its height varies by employer).
  function placeBelowHeader() {
    const header = [...document.querySelectorAll('header, [data-automation-id="header"], [data-automation-id*="Header" i], [role="banner"]')]
      .filter((h) => !host.contains(h) && WA.isVisible(h))
      .map((h) => h.getBoundingClientRect())
      .filter((r) => r.top <= 5 && r.height > 20 && r.height < 200 && r.width > window.innerWidth / 2)
      .sort((a, b) => b.bottom - a.bottom)[0];
    host.style.top = `${Math.round((header ? header.bottom : 84) + 12)}px`;
  }
  window.addEventListener("resize", placeBelowHeader);
  const stepLabel = (s) => ({
    myInformation: "My Information", myExperience: "My Experience", questions: "Questions",
    voluntaryDisclosures: "Disclosures", selfIdentify: "Self Identify", review: "Review", unknown: "this step",
  })[s] || s;

  const GROUPS = [
    ["invalid", "Validation errors"],
    ["fail", "Couldn't complete"],
    ["missing", "Missing from your profile"],
    ["manual", "Needs you"],
    ["disclosure", "Voluntary disclosures (your approval needed)"],
    ["kept", "Kept existing values"],
    ["ok", "Filled and accepted"],
  ];

  function showReport(report, step) {
    panel.hidden = false;
    const groups = panel.querySelector(".wa-groups");
    groups.textContent = "";
    if (step === "review") {
      panel.querySelector(".wa-summary").textContent = "Review page: nothing to fill. Check your answers and submit when ready.";
      replaceBtn.hidden = true;
      return;
    }
    const ok = report.byKind("ok").length;
    const problems = report.items.size - ok - report.byKind("kept").length;
    panel.querySelector(".wa-summary").textContent =
      `${ok} field${ok === 1 ? "" : "s"} filled and accepted by the page. ` +
      (problems ? `${problems} need${problems === 1 ? "s" : ""} attention (orange outline).` : "Nothing else needs attention on this step.");
    for (const [kind, title] of GROUPS) {
      const list = report.byKind(kind);
      if (!list.length) continue;
      const h = document.createElement("div");
      h.className = `wa-group wa-g-${kind}`;
      h.innerHTML = `<span></span> <span class="wa-count"></span>`;
      h.firstChild.textContent = title;
      h.lastChild.textContent = `(${list.length})`;
      groups.appendChild(h);
      if (kind === "ok") continue; // successes are counted, not listed
      const ul = document.createElement("ul");
      ul.className = "wa-misses";
      for (const m of list) {
        const li = document.createElement("li");
        li.textContent = `${m.label || "Field"} `;
        if (m.reason) { const sm = document.createElement("small"); sm.textContent = `· ${m.reason}`; li.appendChild(sm); }
        li.onclick = () => m.el?.scrollIntoView({ behavior: "smooth", block: "center" });
        if (m.choices?.length && m.choose) li.appendChild(choiceButtons(m, report, step));
        if (m.action) li.appendChild(actionButton(m, report, step));
        ul.appendChild(li);
      }
      groups.appendChild(ul);
    }
    const kept = report.byKind("kept").length;
    replaceBtn.hidden = !kept;
    replaceBtn.textContent = `Replace ${kept} kept value${kept === 1 ? "" : "s"} with my profile`;
    const disc = report.byKind("disclosure").length;
    discloseBtn.hidden = !disc;
    discloseBtn.textContent = `Answer ${disc} disclosure${disc === 1 ? "" : "s"} with my saved answers`;
  }

  // Buttons for "several close matches": clicking one selects it on the page
  // and saves it on the profile entry, so the next application picks it itself.
  function choiceButtons(m, report, step) {
    const box = document.createElement("div");
    box.className = "wa-choices";
    for (const c of m.choices) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = c;
      b.onclick = async (e) => {
        e.stopPropagation();
        box.querySelectorAll("button").forEach((x) => (x.disabled = true));
        const res = await m.choose(c);
        if (res.status === "ok") {
          if (m.remember) await remember(m.remember, c);
          report.add(m.el, m.label, "ok", `Chosen: ${c}`, { force: true });
          WA.markFilled?.(m.el);
        } else box.querySelectorAll("button").forEach((x) => (x.disabled = false));
        showReport(report, step);
      };
      box.appendChild(b);
    }
    return box;
  }

  // A one-off fix the user triggers from the panel (e.g. delete duplicate links).
  function actionButton(m, report, step) {
    const box = document.createElement("div");
    box.className = "wa-choices";
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = m.action.label;
    b.onclick = async (e) => {
      e.stopPropagation();
      b.disabled = true;
      const ok = await m.action.run();
      if (ok) report.add(m.el, m.label, "ok", "Duplicates deleted", { force: true });
      else { b.disabled = false; b.textContent = `${m.action.label} (didn't finish: check the page)`; }
      showReport(report, step);
    };
    box.appendChild(b);
    return box;
  }

  // Prepend `value` to the profile's alternatives at `path` (e.g. "education.0.schoolAlternatives").
  async function remember(path, value) {
    const profile = await WA.loadProfile();
    const keys = path.split(".");
    const obj = keys.slice(0, -1).reduce((o, k) => o?.[k], profile);
    if (!obj) return;
    const last = keys.at(-1);
    const list = String(obj[last] || "").split(";").map((x) => x.trim()).filter((x) => x && x !== value);
    obj[last] = [value, ...list].join("; ");
    await WA.saveProfile(profile);
  }

  // ---------------------------------------------------------------- fill
  async function run(override = {}) {
    if (filling) return;
    const step = adapter.detectStep(document);
    if (!step) return;
    filling = true; setButton(step);
    const report = WA.fill.makeReport();
    try {
      const [profile, saved, resume] = await Promise.all([WA.loadProfile(), WA.loadSettings(), WA.loadResume()]);
      if (!profile.personal.firstName && !profile.personal.email) {
        panel.hidden = false;
        panel.querySelector(".wa-summary").textContent = "Your profile is empty. Click the extension icon to set it up (you can upload your résumé there).";
        panel.querySelector(".wa-groups").textContent = "";
        return;
      }
      WA.clearMarks();
      await adapter.fillStep(step, profile, report, { settings: { ...saved, ...override }, resume,
        progress: (t) => { btn.textContent = `Filling… ${t}`; } });
      showReport(report, step);
    } catch (e) {
      console.error("[Workday Autofill]", e);
      panel.hidden = false;
      panel.querySelector(".wa-summary").textContent = "Something went wrong while filling. Fields filled so far are kept; see the outlines.";
    } finally {
      filling = false; setButton(adapter.detectStep(document));
    }
  }
  btn.addEventListener("click", () => run());

  // ---------------------------------------------------------------- step watcher
  // Workday is a single-page app: steps swap in without a page load. Watch the
  // DOM (debounced) and react when the detected step changes.
  let timer = null;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (filling) return;
      const step = adapter.detectStep(document);
      setButton(step);
      if (step !== lastStep) {
        lastStep = step;
        panel.hidden = true;
        if (step && step !== "review" && settings.autoFillOnNewStep) setTimeout(run, 800);
      }
    }, 400);
  });
  observer.observe(adapter.stepRoot(document), { childList: true, subtree: true });

  chrome.storage.local.get("settings").then(({ settings: s }) => { settings = { ...settings, ...s }; });
  chrome.storage.onChanged.addListener((c) => { if (c.settings) settings = { ...settings, ...c.settings.newValue }; });

  lastStep = adapter.detectStep(document);
  setButton(lastStep);
})();
