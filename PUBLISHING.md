# Publishing to the Chrome Web Store

## Sharing without the store (free)
The US$5 Chrome Web Store registration is required for every listing, including *Unlisted* and *Private*. Free alternatives:
- **Load unpacked:** share the zip (e.g. as a GitHub Release). Each person unzips it, turns on Developer mode in `chrome://extensions` and clicks *Load unpacked*. They update by unzipping over the folder and clicking reload. Chrome may show a "developer mode extensions" notice at startup.
- **Microsoft Edge Add-ons:** free to publish (Microsoft Partner Center account, no fee), with Public or Hidden visibility. Edge installs from there; Chrome doesn't.
- A self-hosted `.crx` file isn't an option: Chrome on Windows and macOS blocks extensions installed from outside the Web Store.

## 1. Before you start
- **Developer account:** sign in at https://chrome.google.com/webstore/devconsole with the Google account you want listed as publisher. Pay the one-time US$5 registration fee and verify your contact email.
- **Name:** the extension is called **"Autofill for Workday Applications"**. "Workday" is another company's trademark, so the name describes what the extension works with rather than suggesting it's an official product. The description and listing say "Not affiliated with Workday".
- **Test once more** on a couple of real postings with the version you'll upload.

## 2. Build the upload
```bash
npm run package
```
This makes `dist/workday-autofill-<version>.zip` from the last commit, with `manifest.json` at the root and no tests. Bump `version` in `manifest.json` for every new upload.

## 3. Fill in the store listing (Developer Dashboard → New item → upload the zip)
**Short description:** taken from the manifest.

**Detailed description** (edit freely):
> Fill Workday job applications in seconds from a profile you set up once.
>
> • Upload your résumé (PDF or DOCX). It's read on your device and turned into an editable profile.
> • Click Autofill on each application step: personal info, work history, education, skills, common screening questions.
> • Handles Workday's dropdowns, school/major search, month/year dates and "Add Another" sections.
> • Shows exactly what was filled, what needs you, and what it left alone. Never overwrites what's already there without asking.
> • Never submits an application. You review and click Submit yourself.
> • Voluntary disclosure questions (gender, race, veteran, disability) are only answered when you approve it.
> • Private: your profile and résumé stay in your browser. No accounts, no servers, no tracking, no ads.
>
> Not affiliated with or endorsed by Workday, Inc.

**Category:** Productivity (or Workflow & Planning). **Language:** English.

**Graphics:**
- Icon: `icons/icon128.png`.
- Screenshots: at least one, 1280×800 or 640×400. A good set: the profile page after a résumé upload, and a Workday step with the results panel open. Use a test profile, **not your real data**.
- The small promo tile (440×280) is optional.

## 4. Privacy tab
- **Single purpose:** "Fill job application forms on Workday career sites from a profile the user creates."
- **Permission justifications:**
  - `storage`: "Saves the user's profile, settings and résumé file locally on their device."
  - Host access `*.myworkdayjobs.com`, `*.myworkday.com`: "The extension only runs on Workday application pages, to fill the form fields the user asks it to fill."
- **Remote code:** No. Everything, including pdf.js, ships inside the package.
- **Data usage:** tick **Personally identifiable information**, **Personal communications** (email/phone) and **Location** (address). Workday forms need these, and they're handled **locally only**. Then certify all three statements: not sold, not used for unrelated purposes, not used for creditworthiness.
- **Privacy policy URL:** https://github.com/Joppenheimer1/workday-autofill/blob/main/PRIVACY.md (the repository is public, so this works as is).

## 5. Distribution
- **Visibility:** *Public*, or *Unlisted* (only people with the link can install it). Unlisted is a good first step for friends and testers.
- **Regions:** all.
- **Pricing:** free. No payments or in-app purchases.

## 6. Submit
Review usually takes a few days. Extensions that ask for personal data or host permissions sometimes take longer. If it's rejected, the email names the policy. Fix it, bump `version`, rebuild and resubmit.

## Updating later
Bump `version` in `manifest.json` → commit → `npm run package` → Developer Dashboard → *Package* → *Upload new package* → submit. Users get the update automatically. Saved profiles are kept, because the extension ID doesn't change.
