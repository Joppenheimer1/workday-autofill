// Résumé upload: extract text locally, parse, fill the form for review, and
// keep the original file in chrome.storage.local for attaching to applications.
import { extractText } from "../resume/extract.js";

const MAX_BYTES = 5 * 1024 * 1024;
const input = document.getElementById("resume-file");
const review = document.getElementById("review");
const savedEl = document.getElementById("resume-saved");
const removeBtn = document.getElementById("resume-remove");

function showSavedResume(r) {
  savedEl.textContent = r ? `Saved: ${r.name} (${Math.round(r.size / 1024)} KB)` : "No résumé saved.";
  removeBtn.hidden = !r;
}
window.WAOptions.showSavedResume = showSavedResume;

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function showReview(msg, isError = false) {
  review.hidden = false;
  review.classList.toggle("error", isError);
  review.textContent = msg;
}

input.addEventListener("change", async () => {
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  if (file.size > MAX_BYTES) return showReview("That file is over 5 MB. Please use a smaller PDF or DOCX.", true);
  showReview(`Reading ${file.name}…`);
  try {
    const text = await extractText(file);
    if (text.replace(/\s/g, "").length < 50) {
      return showReview("No text could be read from this file. If it's a scanned image, export it as a text PDF or DOCX and try again.", true);
    }
    const parsed = window.WA.parseResume(text);
    const flagged = window.WAOptions.applyParsed(parsed);
    const r = { name: file.name, type: file.type || (file.name.endsWith(".pdf") ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
      size: file.size, data: toBase64(await file.arrayBuffer()), savedAt: new Date().toISOString() };
    await chrome.storage.local.set({ resume: r });
    showSavedResume(r);
    const p = parsed.profile;
    showReview(`Read ${p.experience.length} job${p.experience.length === 1 ? "" : "s"}, ${p.education.length} education ` +
      `entr${p.education.length === 1 ? "y" : "ies"} and ${p.skills.length} skills. ` +
      (flagged ? `${flagged} field${flagged === 1 ? " is" : "s are"} outlined in orange: missing or worth checking. ` : "") +
      "Review everything, then click Save profile.");
    document.dispatchEvent(new CustomEvent("wa-resume-parsed", { detail: { flagged } }));
  } catch (e) {
    console.error(e);
    showReview(`Couldn't read this résumé: ${e.message}`, true);
  }
});

removeBtn.onclick = async () => {
  await chrome.storage.local.remove("resume");
  showSavedResume(null);
};

chrome.storage.local.get("resume").then(({ resume }) => showSavedResume(resume));
