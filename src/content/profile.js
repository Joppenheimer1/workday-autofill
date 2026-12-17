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
    education: [],   // { school, schoolAlternatives, degree, field, fieldAlternatives, gpa, startMonth, startYear, endMonth, endYear, status }
                     //   *Alternatives: "A; B; C", tried in order when the main value isn't in the employer's list
    experience: [],  // { title, company, location, current, startMonth, startYear, endMonth, endYear, description }
    skills: [],      // strings
    certifications: [], // strings
    languages: [],   // strings (spoken languages)
    projects: [],    // { name, description }
    workAuth: {
      authorizedUS: "Yes", requireSponsorship: "No", over18: "Yes",
      previouslyEmployed: "No", howHeard: "LinkedIn",
    },
    // Common application questions. Blank means "ask me": never guessed.
    questions: {
      relativesAtCompany: "", militarySpouse: "", currentEmployee: "", nonCompete: "",
      willingToRelocate: "", willingToTravel: "", onsiteOk: "", licenses: "",
      salaryExpectation: "", availability: "", highestEducation: "",
      currentOrFormerEmployee: "", completedBachelors: "", backgroundCheck: "", drugTest: "",
      i9Acknowledge: "", citizenshipStatus: "",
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

  // Settings. Every default is the cautious choice.
  const DEFAULT_SETTINGS = {
    autoFillOnNewStep: false,
    overwriteExisting: false, // keep values already on the page (e.g. Workday's saved data)
    fillDisclosures: false,   // EEO / self-identification answers need explicit opt-in
    attachResume: true,       // attach the saved résumé where the page has an empty upload box
  };
  async function loadSettings() {
    const { settings } = await chrome.storage.local.get("settings");
    return { ...DEFAULT_SETTINGS, ...settings };
  }

  // The original résumé file, kept separately: { name, type, size, data (base64), savedAt }
  async function loadResume() {
    const { resume } = await chrome.storage.local.get("resume");
    return resume || null;
  }

  Object.assign(WA, { DEFAULT_PROFILE, DEFAULT_SETTINGS, loadProfile, saveProfile, loadSettings, loadResume, mergeProfile: merge });
})();
