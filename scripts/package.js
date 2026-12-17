// Builds the Chrome Web Store upload: dist/workday-autofill-<version>.zip with
// manifest.json at the root and only what the extension needs (no tests/docs).
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
const { version } = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
fs.mkdirSync(path.join(root, "dist"), { recursive: true });
const out = path.join("dist", `workday-autofill-${version}.zip`);
execFileSync("git", ["archive", "--format=zip", "-o", out, "HEAD", "manifest.json", "src", "vendor", "icons", "PRIVACY.md"], { cwd: root, stdio: "inherit" });
console.log(`wrote ${out} (from the last commit; commit first if you changed files)`);
