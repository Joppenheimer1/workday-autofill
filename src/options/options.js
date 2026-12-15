(() => {
  const WA = window.WA;
  const form = document.getElementById("form");
  const status = document.getElementById("status");
  const LISTS = ["experience", "education", "projects"];       // repeatable entries
  const TEXT_LISTS = ["skills", "certifications", "languages"]; // textareas of strings
  const SETTINGS = ["autoFillOnNewStep", "overwriteExisting", "attachResume", "fillDisclosures"];

  const get = (o, path) => path.split(".").reduce((a, k) => a?.[k], o);
  const set = (o, path, v) => {
    const ks = path.split(".");
    ks.slice(0, -1).reduce((a, k) => (a[k] ??= {}), o)[ks.at(-1)] = v;
  };

  function addEntry(list, data = {}) {
    const node = document.getElementById(`tpl-${list}`).content.firstElementChild.cloneNode(true);
    node.querySelectorAll("[data-f]").forEach((el) => {
      const v = data[el.dataset.f];
      if (el.type === "checkbox") el.checked = !!v; else el.value = v ?? "";
    });
    node.querySelector(".remove").onclick = () => { node.remove(); markMissing(); };
    node.querySelector(".up").onclick = () => node.previousElementSibling?.before(node);
    node.querySelector(".down").onclick = () => node.nextElementSibling?.after(node);
    document.getElementById(list).appendChild(node);
    return node;
  }

  function readEntries(list) {
    return [...document.querySelectorAll(`#${list} .entry`)].map((n) => {
      const o = {};
      n.querySelectorAll("[data-f]").forEach((el) => (o[el.dataset.f] = el.type === "checkbox" ? el.checked : el.value.trim()));
      return o;
    }).filter((o) => Object.values(o).some((v) => v && v !== false));
  }

  function render(p) {
    form.querySelectorAll("[data-k]").forEach((el) => (el.value = get(p, el.dataset.k) ?? ""));
    for (const list of LISTS) {
      document.getElementById(list).textContent = "";
      (p[list] || []).forEach((d) => addEntry(list, d));
    }
    for (const t of TEXT_LISTS) document.getElementById(t).value = (p[t] || []).join("\n");
    markMissing();
  }

  function collect() {
    const p = structuredClone(WA.DEFAULT_PROFILE);
    form.querySelectorAll("[data-k]").forEach((el) => set(p, el.dataset.k, el.value.trim()));
    for (const list of LISTS) p[list] = readEntries(list);
    p.skills = splitList("skills", /[\n,]/);
    p.certifications = splitList("certifications", /\n/);
    p.languages = splitList("languages", /[\n,]/);
    return p;
  }
  const splitList = (id, re) => document.getElementById(id).value.split(re).map((s) => s.trim()).filter(Boolean);

  // ------------------------------------------------------------ review highlighting
  // Element for a flag path like "personal.email" or "experience.1.startMonth".
  function elementFor(path) {
    const parts = path.split(".");
    if (LISTS.includes(parts[0])) {
      if (parts.length === 1) return document.getElementById(parts[0]);
      const entry = document.querySelectorAll(`#${parts[0]} .entry`)[+parts[1]];
      return entry?.querySelector(`[data-f="${parts[2]}"]`);
    }
    if (TEXT_LISTS.includes(parts[0])) return document.getElementById(parts[0]);
    return form.querySelector(`[data-k="${path}"]`);
  }

  function flag(el, reason) {
    if (!el) return;
    el.classList.add("flag");
    el.title = reason;
    const label = el.closest("label");
    if (label && !label.querySelector(".flag-reason")) {
      const s = document.createElement("span");
      s.className = "flag-reason";
      s.textContent = reason;
      label.appendChild(s);
    }
    // Typing a value clears the highlight.
    el.addEventListener("input", () => unflag(el), { once: true });
  }
  function unflag(el) {
    el.classList.remove("flag");
    el.removeAttribute("title");
    el.closest("label")?.querySelector(".flag-reason")?.remove();
  }

  // Fields Workday always needs: highlight when empty, whatever their source.
  function markMissing() {
    const required = ["personal.firstName", "personal.lastName", "personal.email", "personal.phone",
      "address.line1", "address.city", "address.state", "address.postalCode", "address.country"];
    for (const k of required) {
      const el = form.querySelector(`[data-k="${k}"]`);
      if (el && !el.value.trim() && !el.classList.contains("flag")) flag(el, "Needed by most applications");
    }
    document.querySelectorAll("#experience .entry").forEach((n) => {
      const cur = n.querySelector('[data-f="current"]').checked;
      for (const f of ["title", "company", "startMonth", "startYear", ...(cur ? [] : ["endMonth", "endYear"])]) {
        const el = n.querySelector(`[data-f="${f}"]`);
        if (!el.value.trim() && !el.classList.contains("flag")) flag(el, /Month/.test(f) ? "Workday needs month and year" : "Needed");
      }
    });
  }

  // Merge a parsed résumé into the form. Only non-empty parsed values replace
  // what's there; lists are replaced when the résumé has entries for them.
  function applyParsed({ profile: parsed, flags }) {
    const p = collect();
    const walk = (src, path = []) => {
      for (const [k, v] of Object.entries(src)) {
        if (LISTS.includes(k) || TEXT_LISTS.includes(k)) continue;
        if (v && typeof v === "object") walk(v, [...path, k]);
        else if (v) set(p, [...path, k].join("."), v);
      }
    };
    walk(parsed);
    for (const k of [...LISTS, ...TEXT_LISTS]) if (parsed[k]?.length) p[k] = parsed[k];
    document.querySelectorAll(".flag").forEach(unflag);
    render(p);
    for (const [path, reason] of Object.entries(flags)) flag(elementFor(path), reason);
    markMissing();
    return document.querySelectorAll(".flag").length;
  }

  const flash = (msg) => { status.textContent = msg; setTimeout(() => (status.textContent = ""), 3000); };

  document.querySelectorAll(".add").forEach((b) => (b.onclick = () => { addEntry(b.dataset.list); markMissing(); }));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    await WA.saveProfile(collect());
    const settings = {};
    for (const s of SETTINGS) settings[s] = document.getElementById(s).checked;
    await chrome.storage.local.set({ settings });
    flash("Saved.");
  });

  document.getElementById("export").onclick = () => {
    const blob = new Blob([JSON.stringify(collect(), null, 2)], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "workday-autofill-profile.json" });
    a.click();
    URL.revokeObjectURL(a.href);
  };

  document.getElementById("import").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      render(WA.mergeProfile(WA.DEFAULT_PROFILE, JSON.parse(await file.text())));
      flash("Imported. Click Save to keep it.");
    } catch { flash("That file isn't a valid profile."); }
    e.target.value = "";
  };

  document.getElementById("clear").onclick = async () => {
    if (!confirm("Delete your saved profile and résumé from this browser?")) return;
    await chrome.storage.local.remove(["profile", "resume"]);
    render(WA.DEFAULT_PROFILE);
    window.WAOptions.showSavedResume(null);
    flash("Deleted.");
  };

  window.WAOptions = { applyParsed, collect, flash, showSavedResume: () => {} };

  (async () => {
    render(await WA.loadProfile());
    const settings = await WA.loadSettings();
    for (const s of SETTINGS) document.getElementById(s).checked = !!settings[s];
  })();
})();
