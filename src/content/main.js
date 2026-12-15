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
      <div class="wa-panel-head"><strong>Workday Autofill</strong><button class="wa-x" title="Close">×</button></div>
      <div class="wa-summary"></div>
      <ul class="wa-misses"></ul>
      <p class="wa-note">Review everything, then click Save and Continue / Submit yourself.</p>
    </div>
    <button class="wa-btn" type="button" title="Fill this step from your saved profile">Autofill</button>`;
  document.documentElement.appendChild(host);
  const btn = host.querySelector(".wa-btn");
  const panel = host.querySelector(".wa-panel");
  host.querySelector(".wa-x").onclick = () => (panel.hidden = true);

  function setButton(step) {
    btn.textContent = filling ? "Filling…" : step ? `Autofill: ${stepLabel(step)}` : "Autofill";
    btn.disabled = filling || !step;
  }
  const stepLabel = (s) => ({
    myInformation: "My Information", myExperience: "My Experience", questions: "Questions",
    voluntaryDisclosures: "Disclosures", selfIdentify: "Self Identify", review: "Review", unknown: "this step",
  })[s] || s;

  function showReport(report, step) {
    panel.hidden = false;
    const misses = report.misses;
    panel.querySelector(".wa-summary").textContent =
      step === "review" ? "Review page: nothing to fill. Check your answers and submit when ready."
      : `${report.filled} field${report.filled === 1 ? "" : "s"} filled. ${misses.length ? `${misses.length} need your attention (outlined in orange):` : "Nothing left to fill on this step."}`;
    const ul = panel.querySelector(".wa-misses");
    ul.textContent = "";
    for (const m of misses) {
      const li = document.createElement("li");
      li.textContent = `${m.label || "Field"}: ${m.reason}`;
      li.onclick = () => m.el?.scrollIntoView({ behavior: "smooth", block: "center" });
      ul.appendChild(li);
    }
  }

  // ---------------------------------------------------------------- fill
  function makeReport() {
    const touched = new Set();
    const r = {
      filled: 0, misses: [], touched,
      ok(el, label) { touched.add(el); r.filled++; WA.markFilled(el); },
      miss(el, label, reason) {
        if (touched.has(el) && !el.classList.contains("wa-filled")) return; // already reported
        touched.add(el);
        r.misses.push({ el, label, reason });
        WA.markUnfilled(el, reason);
      },
    };
    return r;
  }

  async function run() {
    if (filling) return;
    const step = adapter.detectStep(document);
    if (!step) return;
    filling = true; setButton(step);
    const report = makeReport();
    try {
      const profile = await WA.loadProfile();
      if (!profile.personal.firstName && !profile.personal.email) {
        panel.hidden = false;
        panel.querySelector(".wa-summary").textContent = "Your profile is empty. Click the extension icon to fill it in first.";
        panel.querySelector(".wa-misses").textContent = "";
        return;
      }
      WA.clearMarks();
      await adapter.fillStep(step, profile, report);
      showReport(report, step);
    } catch (e) {
      console.error("[Workday Autofill]", e);
      panel.hidden = false;
      panel.querySelector(".wa-summary").textContent = "Something went wrong while filling. Fields filled so far are kept.";
    } finally {
      filling = false; setButton(adapter.detectStep(document));
    }
  }
  btn.addEventListener("click", run);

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
