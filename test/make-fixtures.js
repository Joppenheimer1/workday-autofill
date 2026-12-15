// Generates synthetic résumé fixtures (fake people, fake companies):
//   test/fixtures/resume-a.pdf   classic layout, rendered by Chromium
//   test/fixtures/resume-b.docx  different layout, real Word XML, deflate-compressed
// Run: node test/make-fixtures.js
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { chromium } = require("playwright");

const OUT = path.join(__dirname, "fixtures");

const HTML_A = `<!DOCTYPE html><html><head><style>
body{font:11pt Arial;margin:40px} h1{margin:0;font-size:20pt} h2{font-size:12pt;border-bottom:1px solid #000;margin:14px 0 4px}
.row{display:flex;justify-content:space-between} ul{margin:2px 0 6px 18px;padding:0}
</style></head><body>
<h1>Jordan A. Rivera</h1>
<div>Grand Rapids, MI | jordan.rivera@example.com | (616) 555-0142</div>
<div>linkedin.com/in/jordan-rivera-demo | github.com/jrivera-demo</div>
<h2>Professional Experience</h2>
<div class="row"><b>Senior Relationship Manager</b><span>March 2021 – Present</span></div>
<div class="row"><i>Lakeshore Equipment Finance Inc.</i><span>Detroit, MI</span></div>
<ul><li>Managed a $120M portfolio of equipment leases for mid-market clients.</li><li>Grew new originations 18% year over year.</li></ul>
<div class="row"><b>Credit Analyst</b><span>June 2017 – February 2021</span></div>
<div class="row"><i>Great Lakes Bank</i><span>Lansing, MI</span></div>
<ul><li>Underwrote commercial loans up to $5M.</li></ul>
<h2>Education</h2>
<div class="row"><b>University of Michigan</b><span>Sep 2013 – May 2017</span></div>
<div>Bachelor of Business Administration in Finance, GPA: 3.6</div>
<div class="row"><b>Western Michigan University</b><span>Expected May 2027</span></div>
<div>Master of Business Administration</div>
<h2>Skills</h2>
<div>Credit Analysis, Equipment Leasing, Salesforce, Excel, SQL</div>
<h2>Certifications</h2>
<ul><li>Certified Lease &amp; Finance Professional (CLFP)</li></ul>
<h2>Languages</h2>
<div>English, Spanish</div>
</body></html>`;

// Layout B: dates on the same line as "Title | Company", year-only education.
const PARAS_B = [
  "PRIYA N. SHAH",
  "priya.shah@example.org\t+1 312-555-0199\tChicago, IL",
  "https://www.linkedin.com/in/priya-shah-demo",
  "SUMMARY",
  "Data analyst with six years of experience.",
  "EXPERIENCE",
  "Data Analyst | Northwind Analytics LLC | Chicago, IL\tJan 2022 - Current",
  "• Built forecasting dashboards used by 40 account teams.",
  "• Automated weekly reporting in Python.",
  "Junior Analyst | Contoso Retail Group | Remote\t08/2019 - 12/2021",
  "• Maintained SQL pipelines for sales reporting.",
  "Intern, Fabrikam Capital\t2018 - 2019",
  "EDUCATION",
  "Northwestern University\t2014 - 2018",
  "B.S. in Statistics",
  "TECHNICAL SKILLS",
  "Languages: Python, R, SQL",
  "Tools: Tableau; Power BI",
  "PROJECTS",
  "Transit Delay Predictor | Python, scikit-learn",
  "• Predicted bus delays from public GTFS feeds.",
];

function docxXml(paras) {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const runs = (p) => p.split("\t").map((t) => `<w:r><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`).join("<w:r><w:tab/></w:r>");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras.map((p) => `<w:p>${runs(p)}</w:p>`).join("")}</w:body></w:document>`;
}

// Minimal ZIP writer (deflate), enough for a valid .docx.
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function zip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content), comp = zlib.deflateRawSync(data), nameB = Buffer.from(name), crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameB.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameB.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, nameB, comp); centrals.push(ch, nameB);
    offset += 30 + nameB.length + comp.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(HTML_A);
  await page.pdf({ path: path.join(OUT, "resume-a.pdf"), format: "Letter" });
  await browser.close();

  fs.writeFileSync(path.join(OUT, "resume-b.docx"), zip({
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": docxXml(PARAS_B),
  }));
  fs.writeFileSync(path.join(OUT, "resume-b.txt"), PARAS_B.join("\n"));
  console.log("wrote resume-a.pdf, resume-b.docx, resume-b.txt");
})();
