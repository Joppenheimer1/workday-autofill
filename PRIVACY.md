# Privacy Policy: Workday Autofill

_Last updated: 2026-12-15 (v0.2.0)_

Workday Autofill is free. It has no ads, no accounts, no analytics and no paid tier.

## What it stores
- The profile you enter or import from a résumé: name, contact details, address, education, work history, skills, certifications, languages, projects, links, work-authorization answers and optional self-identification answers.
- A copy of the résumé file you upload, so it can be attached to applications.
- A few settings (auto-fill new steps, replace existing values, attach résumé, answer disclosures).

## Where it is stored
Only in your browser, in `chrome.storage.local`. It is not synced with `chrome.storage.sync` and is never sent to the developer or to any third party. The extension makes no network requests of its own.

## Résumé reading
Your résumé is read **inside your browser**. PDFs are parsed with Mozilla's pdf.js, which ships inside the extension, and DOCX files with built-in browser features. The file and its text are never sent to any server, AI service or API.

## How it is used
When you click **Autofill** on a Workday application page, the extension copies values from your profile into the form fields on that page. The data then goes to the employer only when **you** click Save and Continue or Submit. The extension never submits an application.

## Permissions
- `storage`: to save your profile on your device.
- Access to `*.myworkdayjobs.com` and `*.myworkday.com`: to show the Autofill button and fill fields on those pages. It does not run on any other site.

Voluntary self-identification answers are only filled if you turn that on in settings.

The **Copy page structure** button copies the application form's field names, labels and headings to your clipboard, for you to share in a bug report if you choose. It never includes the values you typed or selected.

## Your control
- Edit your profile at any time on the options page.
- **Delete profile** on the options page erases the profile and the saved résumé. **Remove saved résumé** erases just the file. Uninstalling the extension erases everything.
- **Export JSON** lets you keep your own backup. The file is saved wherever you choose.

## Self-identification (EEO) answers
These are optional. They default to "decline to answer" and are only used to fill the voluntary disclosure questions on application pages.

## Contact
Open an issue in the project repository.
