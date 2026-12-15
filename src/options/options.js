(() => {
  const WA = window.WA;
  const form = document.getElementById("form");
  const status = document.getElementById("status");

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
    node.querySelector(".remove").onclick = () => node.remove();
    document.getElementById(list).appendChild(node);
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
    for (const list of ["experience", "education"]) {
      document.getElementById(list).textContent = "";
      p[list].forEach((d) => addEntry(list, d));
    }
    document.getElementById("skills").value = p.skills.join("\n");
  }

  function collect() {
    const p = structuredClone(WA.DEFAULT_PROFILE);
    form.querySelectorAll("[data-k]").forEach((el) => set(p, el.dataset.k, el.value.trim()));
    p.experience = readEntries("experience");
    p.education = readEntries("education");
    p.skills = document.getElementById("skills").value.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
    return p;
  }

  const flash = (msg) => { status.textContent = msg; setTimeout(() => (status.textContent = ""), 2500); };

  document.querySelectorAll(".add").forEach((b) => (b.onclick = () => addEntry(b.dataset.list)));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    await WA.saveProfile(collect());
    await chrome.storage.local.set({ settings: { autoFillOnNewStep: document.getElementById("autoFillOnNewStep").checked } });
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
    if (!confirm("Delete your saved profile from this browser?")) return;
    await chrome.storage.local.remove("profile");
    render(WA.DEFAULT_PROFILE);
    flash("Deleted.");
  };

  (async () => {
    render(await WA.loadProfile());
    const { settings } = await chrome.storage.local.get("settings");
    document.getElementById("autoFillOnNewStep").checked = !!settings?.autoFillOnNewStep;
  })();
})();
