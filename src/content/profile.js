// Profile schema + storage. Shared by the options page and content scripts.
// The profile lives only in chrome.storage.local (never .sync, never sent anywhere).
(() => {
  const root = typeof window !== "undefined" ? window : globalThis;
  const WA = (root.WA = root.WA || {});

  const DEFAULT_PROFILE = {
    version: 1,
    personal: {
      firstName: "", middleName: "", lastName: "", preferredName: "",
      email: "", phone: "", phoneType: "Mobile", phoneCountryCode: "United States of America (+1)",
    },
    address: { line1: "", line2: "", city: "", state: "", postalCode: "", country: "United States of America" },
    links: { linkedin: "", github: "", website: "" },
    education: [],   // { school, degree, field, gpa, startYear, endYear }
    experience: [],  // { title, company, location, current, startMonth, startYear, endMonth, endYear, description }
    skills: [],      // strings
    workAuth: {
      authorizedUS: "Yes", requireSponsorship: "No", over18: "Yes",
      previouslyEmployed: "No", howHeard: "LinkedIn",
    },
    eeo: {
      gender: "I do not wish to answer", ethnicity: "I do not wish to answer",
      hispanic: "I do not wish to answer", veteran: "I do not wish to answer",
      disability: "I do not want to answer",
    },
  };

  function merge(base, saved) {
    if (Array.isArray(base)) return Array.isArray(saved) ? saved : base;
    if (base && typeof base === "object") {
      const out = {};
      for (const k of Object.keys(base)) out[k] = merge(base[k], saved?.[k]);
      return out;
    }
    return saved ?? base;
  }

  async function loadProfile() {
    const { profile } = await chrome.storage.local.get("profile");
    return merge(DEFAULT_PROFILE, profile || {});
  }
  async function saveProfile(p) {
    await chrome.storage.local.set({ profile: p });
  }

  Object.assign(WA, { DEFAULT_PROFILE, loadProfile, saveProfile, mergeProfile: merge });
})();
