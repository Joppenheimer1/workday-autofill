// Unit tests for the résumé parser on synthetic fixtures. Run: node test/parse.test.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { parseResume } = require("../src/resume/parse.js");
const read = (f) => fs.readFileSync(path.join(__dirname, "fixtures", f), "utf8");

let failed = 0;
function check(name, fn) {
  try { fn(); console.log("ok  ", name); } catch (e) { failed++; console.log("FAIL", name, "\n     ", e.message); }
}

// Layout A: text as pdf.js extracts it from resume-a.pdf
const A = parseResume(read("resume-a.txt"));
check("A personal", () => assert.deepStrictEqual(
  [A.profile.personal.firstName, A.profile.personal.middleName, A.profile.personal.lastName, A.profile.personal.email, A.profile.personal.phone],
  ["Jordan", "A", "Rivera", "jordan.rivera@example.com", "6165550142"]));
check("A location + links", () => {
  assert.strictEqual(A.profile.address.city, "Grand Rapids");
  assert.strictEqual(A.profile.address.state, "Michigan");
  assert.strictEqual(A.profile.links.linkedin, "https://linkedin.com/in/jordan-rivera-demo");
  assert.strictEqual(A.profile.links.github, "https://github.com/jrivera-demo");
});
check("A two jobs, company/location below the title line", () => {
  const [j1, j2] = A.profile.experience;
  assert.strictEqual(A.profile.experience.length, 2);
  assert.deepStrictEqual([j1.title, j1.company, j1.location, j1.current, j1.startMonth, j1.startYear],
    ["Senior Relationship Manager", "Lakeshore Equipment Finance Inc.", "Detroit, MI", true, "3", "2021"]);
  assert.deepStrictEqual([j2.title, j2.company, j2.startMonth, j2.startYear, j2.endMonth, j2.endYear],
    ["Credit Analyst", "Great Lakes Bank", "6", "2017", "2", "2021"]);
  assert.match(j1.description, /^Managed a \$120M portfolio/);
  assert.doesNotMatch(j1.description, /Lakeshore/);
});
check("A education with GPA and expected degree", () => {
  const [e1, e2] = A.profile.education;
  assert.deepStrictEqual([e1.school, e1.degree, e1.field, e1.gpa, e1.startYear, e1.endYear, e1.status],
    ["University of Michigan", "Bachelor of Business Administration", "Finance", "3.6", "2013", "2017", "Completed"]);
  assert.deepStrictEqual([e2.school, e2.degree, e2.endMonth, e2.endYear, e2.status],
    ["Western Michigan University", "Master of Business Administration", "5", "2027", "In progress"]);
  assert.ok(A.flags["education.1.field"], "missing field of study is flagged, not invented");
});
check("A skills, certifications, languages", () => {
  assert.deepStrictEqual(A.profile.skills, ["Credit Analysis", "Equipment Leasing", "Salesforce", "Excel", "SQL"]);
  assert.deepStrictEqual(A.profile.certifications, ["Certified Lease & Finance Professional (CLFP)"]);
  assert.deepStrictEqual(A.profile.languages, ["English", "Spanish"]);
});

// Layout B: same text as resume-b.docx
const B = parseResume(read("resume-b.txt"));
check("B personal (all-caps name, +1 phone)", () => assert.deepStrictEqual(
  [B.profile.personal.firstName, B.profile.personal.lastName, B.profile.personal.phone, B.profile.address.city],
  ["Priya", "Shah", "3125550199", "Chicago"]));
check("B three jobs, inline 'Title | Company | Location'", () => {
  const ex = B.profile.experience;
  assert.strictEqual(ex.length, 3);
  assert.deepStrictEqual([ex[0].title, ex[0].company, ex[0].current], ["Data Analyst", "Northwind Analytics LLC", true]);
  assert.deepStrictEqual([ex[1].location, ex[1].startMonth, ex[1].endMonth, ex[1].endYear], ["Remote", "8", "12", "2021"]);
  assert.deepStrictEqual([ex[2].title, ex[2].company], ["Intern", "Fabrikam Capital"]);
});
check("B never invents missing months", () => {
  assert.strictEqual(B.profile.experience[2].startMonth, "");
  assert.ok(B.flags["experience.2.startMonth"]);
  assert.ok(B.flags["experience.2.endMonth"]);
});
check("B education + labelled skill lists + project", () => {
  const e = B.profile.education[0];
  assert.deepStrictEqual([e.school, e.degree, e.field, e.startYear, e.endYear], ["Northwestern University", "B.S.", "Statistics", "2014", "2018"]);
  assert.deepStrictEqual(B.profile.skills, ["Python", "R", "SQL", "Tableau", "Power BI"]);
  assert.strictEqual(B.profile.projects[0].name, "Transit Delay Predictor");
});
check("street address and postal code always flagged, never guessed", () => {
  for (const r of [A, B]) { assert.ok(r.flags["address.line1"]); assert.strictEqual(r.profile.address.line1, undefined); }
});
check("PDF symbol-font bullets (private-use glyphs) are stripped from descriptions", () => {
  const r = parseResume("Sam Lee\nsam@example.com\nExperience\nAnalyst | Acme Corp\tJan 2020 - Present\n\uf0b7 Built models\n\uf0a7 Ran reports");
  assert.strictEqual(r.profile.experience[0].description, "Built models\nRan reports");
});
check("PDF-wrapped description lines are rejoined into whole bullets", () => {
  const { reflow } = require("../src/resume/parse.js");
  const wrapped = [
    "Revamped enterprise infrastructure by contributing to backend and frontend upgrades, minimizing operational processing time by",
    "25% boosting efficiency for all applicable users.",
    "Optimized backend C# code for Bloomberg data by eliminating redundancies, reducing code complexity by 50%.",
    "Implemented frontend AngularJS upgrades and bug fixes to revamp asset servicing functionality for managing re-orgs and trade",
    "assignments for investment infrastructure.",
  ];
  assert.strictEqual(reflow(wrapped),
    "Revamped enterprise infrastructure by contributing to backend and frontend upgrades, minimizing operational processing time by 25% boosting efficiency for all applicable users.\n" +
    "Optimized backend C# code for Bloomberg data by eliminating redundancies, reducing code complexity by 50%.\n" +
    "Implemented frontend AngularJS upgrades and bug fixes to revamp asset servicing functionality for managing re-orgs and trade assignments for investment infrastructure.");
  // Short bullets without periods stay separate.
  assert.strictEqual(reflow(["• Led team of 5", "• Built ETL pipeline", "• Python, SQL"]), "Led team of 5\nBuilt ETL pipeline\nPython, SQL");
});
check("degree line with GPA/coursework: degree and GPA split out", () => {
  const e = parseResume("Jo Doe\njo@x.com\nEducation\nBaruch College, CUNY\tNew York, NY\nBachelor of Science, 3.98/4 Jan 2025 | Coursework: Python, C++ | Minor in Economics").profile.education[0];
  assert.deepStrictEqual([e.school, e.degree, e.gpa, e.endYear], ["Baruch College, CUNY", "Bachelor of Science", "3.98", "2025"]);
});
check("heading variants: skills and projects don't leak into the last job", () => {
  const r = parseResume([
    "Jo Doe", "jo@x.com", "EXPERIENCE",
    "Intern | Acme Corp\tMay 2025 - Aug 2025", "Built models for pricing.",
    "QUANTITATIVE PROJECTS",
    "Monte Carlo Pricing for Vanilla and Exotic Options\tMar 2024 - Mar 2024", "Simulated paths.",
    "LANGUAGE AND IT SKILLS",
    "Programming: Python, C++", "Other Technical: Excel, PowerPoint",
    "Interests: crypto, baking",
  ].join("\n"));
  assert.strictEqual(r.profile.experience.length, 1);
  assert.strictEqual(r.profile.experience[0].description, "Built models for pricing.");
  assert.strictEqual(r.profile.projects[0].name, "Monte Carlo Pricing for Vanilla and Exotic Options");
  assert.ok(r.profile.skills.includes("Python") && r.profile.skills.includes("Excel"), r.profile.skills.join(","));
  assert.ok(!r.profile.skills.includes("baking"), "interests are not skills");
  // Lines that are a company or job title are never taken as headings.
  const r2 = parseResume("Jo Doe\njo@x.com\nExperience\nTechnology Analyst\tJan 2020 - Present\nAcme Technologies\tNew York, NY\nDid things.");
  assert.deepStrictEqual([r2.profile.experience[0].title, r2.profile.experience[0].company], ["Technology Analyst", "Acme Technologies"]);
});
check("empty input", () => {
  const r = parseResume("");
  assert.strictEqual(r.profile.experience.length, 0);
  assert.ok(r.flags["personal.email"] && r.flags.experience);
});

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log("\nall parser tests passed");
