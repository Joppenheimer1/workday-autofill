// Résumé text → profile. Pure function, no DOM, no network.
//
// parseResume(text) returns { profile, flags } where `profile` has the same
// shape as WA.DEFAULT_PROFILE (only the parts a résumé can supply) and `flags`
// maps a field path (e.g. "experience.1.startMonth") to the reason it needs
// review. Nothing is invented: when a value isn't in the résumé it is left
// blank and flagged.
(() => {
  const root = typeof window !== "undefined" ? window : globalThis;
  const WA = (root.WA = root.WA || {});

  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const MON = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
  const DATE = `(?:${MON}\\s*,?\\s*\\d{4}|\\d{1,2}\\s*/\\s*\\d{4}|(?:19|20)\\d{2})`;
  const END = `(?:${DATE}|present|current|now|today)`;
  const RANGE_RE = new RegExp(`(${DATE})\\s*(?:-|–|—|to|until)\\s*(${END})`, "i");
  const SINGLE_RE = new RegExp(`(expected|anticipated|graduat\\w*|class of)?\\s*:?\\s*(${DATE})`, "i");

  const STATES = {
    AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
    DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
    IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
    MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
    NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
    NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
    RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
    VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  };
  const STATE_NAMES = Object.values(STATES).join("|");

  const SECTIONS = [
    ["experience", /^(professional |work |relevant |employment |career )?(experience|employment( history)?|work history|career history)$/],
    ["education", /^(education|academic background|education (and|&) (training|certifications))$/],
    ["skills", /^((technical|core|key|professional) )?(skills|competencies|technologies)( (and|&) (tools|technologies|competencies|interests))?$|^tools$/],
    ["certifications", /^(certifications?|licen[cs]es?)( (and|&) (licen[cs]es|certifications))?$/],
    ["languages", /^languages?$/],
    ["projects", /^((selected|relevant|personal|academic|key) )?projects$/],
    ["summary", /^((professional|career) )?(summary|profile|objective)$|^about( me)?$/],
    ["other", /^(awards|honors|honors (and|&) awards|volunteer(ing| experience| work)?|publications|interests|activities|leadership|references)$/],
  ];

  const TITLE_WORDS = /\b(engineer|developer|manager|analyst|intern|director|associate|specialist|consultant|lead|coordinator|officer|representative|assistant|scientist|designer|administrator|advisor|adviser|president|vp|architect|technician|accountant|executive|supervisor|head|founder|owner|teacher|instructor|researcher|fellow|clerk|agent|banker|underwriter|planner|strategist|recruiter|editor|writer|nurse|programmer|tester|trainee|apprentice|partner|principal|controller|auditor|broker|cashier|server|volunteer)s?\b/i;
  const COMPANY_WORDS = /\b(inc|llc|ltd|corp|corporation|company|co|group|bank|partners|holdings|technologies|solutions|labs|systems|services|financial|capital|university|college|hospital|agency|associates|consulting|foundation)\b\.?/i;
  const SCHOOL_WORDS = /\b(university|college|institute|school|academy|polytechnic|conservatory)\b/i;
  const DEGREE_RE = /\b(ph\.?\s?d\.?|doctor(ate| of [a-z ]+)?|m\.?b\.?a\.?|master'?s?( of [a-z ]+| degree)?|m\.?\s?(s|a|eng|ed|f\.?a)\.?(?=[\s,|]|$)|bachelor'?s?( of [a-z ]+| degree)?|b\.?\s?(s|a|sc|eng|f\.?a|b\.?a)\.?(?=[\s,|]|$)|associate'?s?( of [a-z ]+| degree)|a\.?\s?(a|s)\.?(?=[\s,|]|$)|high school diploma|ged)/i;
  const BULLET_RE = /^[\s]*[-•*▪◦●‣·–■□►▸➢➤✓✔○]\s*/;
  const SPLIT_RE = /\s*(?:\||•|·|—|–|\t|\s{2,}|\s-\s)\s*/;

  // Rejoin lines that a PDF wrapped mid-sentence into whole bullets, one per line.
  // A line continues the previous one when the previous line has no closing
  // punctuation and either was long (it hit the right margin), ends on a
  // connecting word, or the new line starts in lowercase / with a number.
  const CONNECTOR = /\b(a|an|the|and|or|but|by|of|to|for|with|in|on|at|from|into|via|as|than|while|across|over|per|including|using)$/i;
  function reflow(text) {
    const raw = (Array.isArray(text) ? text : String(text || "").split("\n")).map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim());
    const longest = Math.max(0, ...raw.map((l) => l.replace(BULLET_RE, "").length));
    const out = [];
    let prevLen = 0;
    for (const line of raw) {
      const bullet = BULLET_RE.test(line);
      const t = line.replace(BULLET_RE, "").trim();
      const prev = out[out.length - 1];
      const wrapped = prev !== undefined && !bullet && !/[.!?;:]$/.test(prev) &&
        (prevLen >= longest * 0.75 || CONNECTOR.test(prev) || /^[a-z0-9%$(&]/.test(t));
      if (wrapped) out[out.length - 1] = `${prev} ${t}`;
      else out.push(t);
      prevLen = t.length;
    }
    return out.join("\n");
  }

  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const isBullet = (l) => BULLET_RE.test(l);
  const stripBullet = (l) => l.replace(BULLET_RE, "").trim();

  // Headings by keyword, for the many variants ("LANGUAGE AND IT SKILLS",
  // "PROJECTS & RESEARCH", "Technical Skills and Interests"). Order matters:
  // "project experience" is projects, "language and it skills" is skills.
  const HEADING_KEYWORDS = [
    ["skills", /skill|technolog|competenc|tools?\b|proficienc/],
    ["projects", /project/],
    ["education", /education|academic/],
    ["experience", /experience|employment|work history|career/],
    ["certifications", /certific|licen[cs]/],
    ["languages", /^languages?$/],
    ["other", /award|honou?r|interest|volunteer|leadership|activit|publication|involvement|affiliation|additional|extracurricular|reference/],
  ];
  function headingOf(line) {
    const raw = clean(line).replace(/[:\s]+$/, "");
    const t = raw.toLowerCase();
    if (t.length > 45) return null;
    for (const [name, re] of SECTIONS) if (re.test(t)) return name;
    // Keyword match only for lines that look like headings: ALL CAPS, or a
    // short Title-Case line without digits or sentence punctuation.
    const caps = /[A-Z]/.test(raw) && raw === raw.toUpperCase();
    const titleish = !/[\d.,;|@]/.test(raw) && raw.split(/\s+/).length <= 5 && raw.split(/\s+/).every((w) => /^[A-Z&]|^(and|of|the|in|&)$/.test(w));
    if (!caps && !titleish) return null;
    if (/\d/.test(raw)) return null;
    if (TITLE_WORDS.test(raw) || COMPANY_WORDS.test(raw.replace(/\b(technical|skills?)\b/gi, ""))) return null; // "Technology Analyst", "Acme Technologies"
    for (const [name, re] of HEADING_KEYWORDS) if (re.test(t)) return name;
    return null;
  }

  function parseDate(s) {
    s = clean(s).toLowerCase();
    if (/^(present|current|now|today)$/.test(s)) return { current: true, month: "", year: "" };
    let m = s.match(/^(\d{1,2})\s*\/\s*(\d{4})$/);
    if (m) return { month: String(+m[1]), year: m[2] };
    m = s.match(/^([a-z]+)\.?\s*,?\s*(\d{4})$/);
    if (m) {
      const i = MONTHS.indexOf(m[1].slice(0, 3));
      return { month: i >= 0 ? String(i + 1) : "", year: m[2] };
    }
    m = s.match(/^(\d{4})$/);
    if (m) return { month: "", year: m[1] };
    return { month: "", year: "" };
  }

  function location(seg) {
    const s = clean(seg);
    if (/^(remote|hybrid)\b/i.test(s)) return { text: s };
    let m = s.match(new RegExp(`^([A-Z][A-Za-z .'-]+?),\\s*([A-Z]{2}|${STATE_NAMES})(?:,?\\s*(USA|US|United States))?\\.?$`));
    if (m && (STATES[m[2]] || Object.values(STATES).includes(m[2]))) {
      return { text: s, city: m[1].trim(), state: STATES[m[2]] || m[2] };
    }
    return null;
  }

  // --------------------------------------------------------------- sections
  function splitSections(lines) {
    const out = { header: [] };
    let cur = "header";
    for (const l of lines) {
      const h = headingOf(l);
      if (h) { cur = h; out[cur] = out[cur] || []; continue; }
      out[cur].push(l);
    }
    return out;
  }

  function parseHeader(lines, all, p, flags) {
    const text = all.join("\n");
    const email = text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);
    if (email) p.personal.email = email[0];
    const phone = text.match(/(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/);
    if (phone) p.personal.phone = phone[0].replace(/^\+?1[\s.-]?/, "").replace(/\D/g, "");
    const li = text.match(/(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[\w%-]+\/?/i);
    if (li) p.links.linkedin = "https://" + li[0].replace(/^https?:\/\//i, "").replace(/\/$/, "");
    const gh = text.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[\w-]+\/?/i);
    if (gh) p.links.github = "https://" + gh[0].replace(/^https?:\/\//i, "").replace(/\/$/, "");

    // Name: first header line that looks like 2–4 capitalised words.
    for (const l of lines.slice(0, 4)) {
      const t = clean(l.split(SPLIT_RE)[0]);
      if (/^[A-Za-zÀ-ÿ'.-]+(\s+[A-Za-zÀ-ÿ'.-]+){1,3}$/.test(t) && !/@|\d|resume|curriculum/i.test(t) && !headingOf(t)) {
        const parts = t.split(/\s+/).map((w) => (w === w.toUpperCase() && w.length > 2 ? w[0] + w.slice(1).toLowerCase() : w));
        p.personal.firstName = parts[0];
        p.personal.lastName = parts[parts.length - 1];
        if (parts.length === 3) p.personal.middleName = parts[1].replace(/\.$/, "");
        break;
      }
    }
    for (const l of lines) {
      for (const seg of l.split(/\s*(?:\||•|·|\t|\s{2,})\s*/)) {
        const loc = !/@/.test(seg) && location(seg);
        if (loc && loc.city) { p.address.city = loc.city; p.address.state = loc.state; p.address.country = "United States of America"; break; }
      }
      if (p.address.city) break;
    }
    for (const [path, v] of [["personal.firstName", p.personal.firstName], ["personal.lastName", p.personal.lastName],
      ["personal.email", p.personal.email], ["personal.phone", p.personal.phone], ["address.city", p.address.city]]) {
      if (!v) flags[path] = "Not found in résumé";
    }
    // Street address and postal code are rarely on a résumé; never guessed.
    flags["address.line1"] = flags["address.line1"] || "Not on résumé: please enter";
    flags["address.postalCode"] = flags["address.postalCode"] || "Not on résumé: please enter";
  }

  // Indices of lines that start an entry, given the "anchor" lines (e.g. date lines).
  function entryHeaders(lines, anchors) {
    const starts = [];
    anchors.forEach((a, k) => {
      let s = a;
      const floor = k ? anchors[k - 1] + 1 : 0;
      while (s - 1 >= floor && a - (s - 1) <= 2) {
        const prev = lines[s - 1];
        if (isBullet(prev) || RANGE_RE.test(prev) || prev.length > 90 || /[.;]$/.test(prev)) break;
        s--;
      }
      starts.push(s);
    });
    return starts;
  }

  function parseExperience(lines, p, flags) {
    const anchors = lines.map((l, i) => (RANGE_RE.test(l) && !isBullet(l) ? i : -1)).filter((i) => i >= 0);
    const starts = entryHeaders(lines, anchors);
    anchors.forEach((a, k) => {
      const range = lines[a].match(RANGE_RE);
      const end = k + 1 < anchors.length ? starts[k + 1] : lines.length;
      // Some layouts put "Company   City, ST" on the line(s) below the title/date line.
      let descStart = a + 1;
      while (descStart < end && descStart - a <= 2) {
        const l = lines[descStart];
        if (isBullet(l) || l.length > 90 || /[.;:]$/.test(l) || RANGE_RE.test(l)) break;
        const parts = l.split(SPLIT_RE).map(clean);
        if (!parts.some((s) => location(s) || COMPANY_WORDS.test(s) || TITLE_WORDS.test(s))) break;
        descStart++;
      }
      const headerLines = lines.slice(starts[k], a).concat(lines[a].replace(RANGE_RE, " "), lines.slice(a + 1, descStart));
      const segs = headerLines.flatMap((l) => l.split(SPLIT_RE)).flatMap((s) => s.split(/\s+at\s+|\s+@\s+/)).map(clean)
        .filter((s) => s && !/^[,|]+$/.test(s));
      const e = { title: "", company: "", location: "", current: false, startMonth: "", startYear: "", endMonth: "", endYear: "", description: "" };
      const rest = [];
      for (const s of segs) {
        const loc = location(s);
        if (loc && !e.location) e.location = loc.text;
        else rest.push(s.replace(/,$/, ""));
      }
      // "Title, Company" in one segment
      if (rest.length === 1 && rest[0].includes(",")) {
        const [a1, ...b] = rest[0].split(",");
        rest.splice(0, 1, a1.trim(), b.join(",").trim());
      }
      let uncertain = false;
      const ti = rest.findIndex((s) => TITLE_WORDS.test(s) && !COMPANY_WORDS.test(s));
      const ci = rest.findIndex((s, i) => i !== ti && COMPANY_WORDS.test(s));
      if (ti >= 0) e.title = rest[ti];
      if (ci >= 0) e.company = rest[ci];
      const left = rest.filter((_, i) => i !== ti && i !== ci);
      if (!e.title && left.length) { e.title = left.shift(); uncertain = true; }
      if (!e.company && left.length) { e.company = left.shift(); uncertain = ti < 0; }

      const sd = parseDate(range[1]), ed = parseDate(range[2]);
      e.startMonth = sd.month; e.startYear = sd.year;
      e.current = !!ed.current;
      if (!e.current) { e.endMonth = ed.month; e.endYear = ed.year; }

      e.description = reflow(lines.slice(descStart, end));

      const i = p.experience.length;
      p.experience.push(e);
      if (!e.title) flags[`experience.${i}.title`] = "Not found";
      if (!e.company) flags[`experience.${i}.company`] = "Not found";
      if (uncertain) { flags[`experience.${i}.title`] ||= "Check: title/company may be swapped"; flags[`experience.${i}.company`] ||= "Check: title/company may be swapped"; }
      if (!e.location) flags[`experience.${i}.location`] = "Not found";
      if (!e.startMonth) flags[`experience.${i}.startMonth`] = "Month not on résumé (Workday needs it)";
      if (!e.current && !e.endMonth) flags[`experience.${i}.endMonth`] = "Month not on résumé (Workday needs it)";
      if (!e.description) flags[`experience.${i}.description`] = "No description found";
    });
  }

  function parseEducation(lines, p, flags) {
    const anchors = lines.map((l, i) => (SCHOOL_WORDS.test(l) && !isBullet(l) && !DEGREE_RE.test(l.split(SPLIT_RE)[0]) ? i : -1)).filter((i) => i >= 0);
    // If the degree line comes first and the school second, anchor on the degree line instead.
    const degreeFirst = anchors.length && anchors[0] > 0 && DEGREE_RE.test(lines[anchors[0] - 1]) && !SCHOOL_WORDS.test(lines[anchors[0] - 1]);
    const starts = anchors.map((a) => (degreeFirst ? a - 1 : a));
    const today = new Date();
    starts.forEach((s, k) => {
      const end = k + 1 < starts.length ? starts[k + 1] : Math.min(lines.length, s + 6);
      const block = lines.slice(s, end);
      const text = block.join("  |  ");
      const ed = { school: "", degree: "", field: "", gpa: "", startMonth: "", startYear: "", endMonth: "", endYear: "", status: "" };
      ed.school = clean(lines[anchors[k]].split(SPLIT_RE).find((x) => SCHOOL_WORDS.test(x)) || "").replace(/,\s*[A-Z]{2}$/, "").replace(/,$/, "");
      const dm = text.match(DEGREE_RE);
      if (dm) {
        ed.degree = clean(dm[0]).replace(/,$/, "");
        const after = text.slice(dm.index + dm[0].length);
        const fm = after.match(/^\s*(?:,|in|of|:|-)?\s*(?:in\s+)?([A-Z][A-Za-z &/]+?)(?=\s*(?:\||,|;|\(|GPA|\d|$|\s{2}))/);
        if (fm && !SCHOOL_WORDS.test(fm[1]) && !/^(expected|gpa)/i.test(fm[1])) ed.field = clean(fm[1]);
        // "Bachelor of Science in Finance" keeps "of Science" in degree.
        if (/ of /i.test(ed.degree) && / in /i.test(after.slice(0, 4)) === false) {
          const om = (dm[0] + after).split(/[,|;]/)[0].match(/^(.+?)\s+in\s+([A-Z][A-Za-z &/]+?)(?=\s*(?:\||,|;|\(|GPA|\d|$|\s{2}))/);
          if (om) { ed.degree = clean(om[1]); ed.field = clean(om[2]); }
        }
      }
      const gm = text.match(/\bGPA\b[:\s]*([0-4]\.\d{1,2})|([0-4]\.\d{1,2})\s*\/\s*4(?:\.0+)?\b/i);
      if (gm) ed.gpa = gm[1] || gm[2];
      const rm = text.match(RANGE_RE);
      let expected = /expected|anticipated|candidate/i.test(text);
      if (rm) {
        const a = parseDate(rm[1]), b = parseDate(rm[2]);
        ed.startMonth = a.month; ed.startYear = a.year;
        if (!b.current) { ed.endMonth = b.month; ed.endYear = b.year; } else expected = true;
      } else {
        const sm = text.replace(/GPA[^|]*/i, "").match(SINGLE_RE);
        if (sm) { const d = parseDate(sm[2]); ed.endMonth = d.month; ed.endYear = d.year; if (sm[1] && /expect|anticip/i.test(sm[1])) expected = true; }
      }
      if (ed.endYear) {
        const endDate = new Date(+ed.endYear, (+ed.endMonth || 12) - 1, 28);
        ed.status = expected || endDate > today ? "In progress" : "Completed";
      }
      const i = p.education.length;
      p.education.push(ed);
      for (const f of ["school", "degree", "field"]) if (!ed[f]) flags[`education.${i}.${f}`] = "Not found";
      if (!ed.startYear) flags[`education.${i}.startYear`] = "Start date not on résumé";
      if (!ed.endYear) flags[`education.${i}.endYear`] = "Graduation date not found";
      if (!ed.status) flags[`education.${i}.status`] = "Completion status unclear";
    });
  }

  function splitList(lines) {
    return lines.map(stripBullet)
      .map((l) => l.replace(/^[A-Za-z &/]{2,30}:\s*/, "")) // "Languages: Python, SQL"
      .flatMap((l) => l.split(/\s*[,;|•·]\s*|\t/))
      .map(clean).map((s) => s.replace(/\.$/, ""))
      .filter((s) => s && s.length <= 40);
  }

  function parseProjects(lines, p) {
    let cur = null;
    for (const l of lines) {
      if (!isBullet(l) && l.length < 90 && !/[.]$/.test(l)) {
        cur = { name: clean(l.split(SPLIT_RE)[0]), description: "" };
        const rest = l.split(SPLIT_RE).slice(1).join(" — ");
        if (rest) cur.description = rest;
        p.projects.push(cur);
      } else if (cur) {
        cur.description = [cur.description, stripBullet(l)].filter(Boolean).join("\n");
      }
    }
  }

  function parseResume(text) {
    const lines = String(text || "").replace(/\r/g, "").replace(/[\uE000-\uF8FF]/g, "• ").split("\n").map((l) => l.replace(/ /g, " ").trimEnd()).filter((l) => l.trim());
    const p = {
      personal: { firstName: "", middleName: "", lastName: "", email: "", phone: "" },
      address: { city: "", state: "", country: "" },
      links: { linkedin: "", github: "" },
      experience: [], education: [], skills: [], certifications: [], languages: [], projects: [],
    };
    const flags = {};
    const sec = splitSections(lines.map((l) => l.trim()));
    parseHeader(sec.header, lines, p, flags);
    parseExperience(sec.experience || [], p, flags);
    parseEducation(sec.education || [], p, flags);
    p.skills = [...new Set(splitList((sec.skills || []).filter((l) => !/^\W*(interests?|hobbies|activities)\s*:/i.test(l))))];
    p.certifications = (sec.certifications || []).map(stripBullet).map(clean).filter(Boolean);
    p.languages = [...new Set(splitList(sec.languages || []))];
    parseProjects(sec.projects || [], p);
    if (!p.experience.length) flags["experience"] = "No work experience section with dates was recognised";
    if (!p.education.length) flags["education"] = "No education section was recognised";
    if (!p.skills.length) flags["skills"] = "No skills section was recognised";
    return { profile: p, flags };
  }

  WA.parseResume = parseResume;
  WA.reflow = reflow;
  WA.US_STATES = STATES;
  if (typeof module !== "undefined") module.exports = { parseResume, reflow };
})();
