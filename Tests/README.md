# Tests

This directory contains the existing manual test record, historical Lighthouse reports, and automated Playwright end-to-end coverage for ABET capstone evaluation requirement 8(c).

## 🎯 Purpose

Testing helps ensure that the system meets its functional and non-functional requirements and behaves as expected across different scenarios.

## 🧪 Types of Testing

Testing may include:

### Unit Testing

Tests individual functions, components, or modules independently.

### Integration Testing

Tests how multiple components or services work together.

### End-to-End Testing

Tests complete user workflows from beginning to end.

### API Testing

Verifies that backend endpoints behave as expected.

### Database Testing

Verifies relationships, constraints, and data integrity.

### Accessibility Testing

Checks that the website can be used effectively by people with different accessibility needs.

### Usability Testing

Evaluates whether users can understand and navigate the website effectively.

### Responsive Testing

Verifies that the website functions correctly across different screen sizes and devices.

## 📁 Structure

The current test structure is:

```text
Tests/
├── e2e/
├── Performance/
├── reports/
├── README.md
└── Test-Cases.md
```

## Run the automated suite

From the repository root:

```powershell
npm install
npx playwright install chromium
npm run test:e2e
```

`npm run test:e2e` creates a temporary copy of the frontend and Cloudflare Pages Functions, starts Wrangler Pages locally with isolated D1 and KV state, and generates a temporary administrator account and credentials for the run. It does not read repository `.dev.vars` files, contact the production site, use real administrator credentials, or write to GitHub. The temporary runtime is removed after execution.

Playwright creates a timestamped folder under `Tests/reports/ABET8C-<run timestamp>/` containing:

- `case-results.md` — per-test procedure, expected and actual results, status, execution date, and report link.
- `results.json` — machine-readable Playwright results.
- `playwright-report/index.html` — interactive HTML report.

Open the HTML report using the path printed at the end of the run:

```powershell
npx playwright show-report "Tests/reports/ABET8C-<run timestamp>/playwright-report"
```

Each run gets a new directory so prior results are kept. Existing manual records in [Test-Cases.md](./Test-Cases.md) and historical reports under `Performance/` are retained.

## ABET evidence capture

For each evaluation run, retain the timestamped report folder with the per-case result record, JSON results, and HTML report. Open the HTML report and capture screenshots showing the overall totals, representative passed workflows (public navigation, message storage, and admin session lifecycle), every failed or skipped case, and responsive layouts at the tested viewport widths. Keep browser address bars visible where they establish the local test URL; do not capture passwords, session cookies, tokens, or real user data. Store any manually captured screenshots in a sibling `screenshots/` folder inside that run's timestamped report directory, using filenames that include the relevant test ID and viewport (for example, `RESP-HOME-320.png`). Keep each run's report and screenshots together and do not replace older evidence.

## Automated coverage

- Public page loading and homepage navigation to public pages.
- Layout overflow checks at 320, 375, 768, 1024, and 1440 CSS pixels.
- Comment form validation, submission, and retrieval from the local D1-backed admin queue.
- Administrator login with generated valid credentials, invalid credentials, refresh persistence, logout, protected-route authorization, and login rate limiting.
- Comment cooldown rate limiting.
- Photo upload validation and Google Forms URL validation; invalid requests are rejected before any GitHub request or write.
- Keyboard navigation and visible form labels.

## Safeguards and limitations

- The Contact & Admissions page currently links to external forms and does not contain a first-party contact form or submission endpoint. Its requested first-party validation/submission case is recorded as skipped; the homepage comments form is tested separately.
- Successful GitHub-backed form-link saves and photo uploads are not attempted. They require a dedicated test repository and token; the suite verifies safe validation paths without writing any files.
- The D1 message-storage test uses Wrangler's local Cloudflare runtime and an ephemeral D1 database. It verifies the application's D1 binding and read/write flow locally, not the deployed production database.
- The D1 schema used by the local harness is created in the temporary test directory. No production or staging D1 database is required.
- Automated execution is Chromium-only. Additional browser/device certification and manual evidence screenshots remain available as follow-up ABET evidence.

## 📊 Test Documentation

Important test results, known issues, and testing procedures are documented in [Test-Cases.md](./Test-Cases.md) and each timestamped report's `case-results.md`. Historical manual results and Lighthouse reports remain preserved separately.
