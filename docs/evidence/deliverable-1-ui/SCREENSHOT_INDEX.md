# AI Health Wallet: Deliverable 1 UI Screenshot Index

**Captured:** 21 December 2026 · **Branch:** `patient-web-adapter` · **Base commit:** `40c8087` (plus two small visual fixes, listed below, not yet committed)
**Environment:** macOS 27.2, Google Chrome 159 (headless, driven by Playwright 1.64), device scale factor 2 (each image is twice the stated viewport in pixels).
**Total images:** 147 (120 figures plus 27 supplementary full-page captures). Sections 1–6 are the original 118 images, and their figure numbers are unchanged. Sections 7–8 are the 29 proposal-coverage additions.
**Companion documents:** [PROPOSAL_COVERAGE.md](PROPOSAL_COVERAGE.md) (requirement-by-requirement coverage) and [RECOMMENDED_FIGURES.md](RECOMMENDED_FIGURES.md) (the shortlist for the main report).

## Evidence classifications

| Class | Meaning | What it does **not** show |
|---|---|---|
| **E1** | **Desktop UI rendering on synthetic fixtures.** The real application front-end code ran in a desktop browser at 1440 × 1000. Every API response was a synthetic fixture returned by a Playwright route mock. | It is **not** live integration evidence. No backend, database, AI model, OCR engine, email provider or cloud service took part. Summaries, answers, extracted values and statuses are fixture data, not outputs of the AI or OCR pipeline. |
| **E2** | **Responsive web preview on synthetic fixtures**, 390 × 844 browser emulation (touch enabled), same fixtures as E1. | It is **not** a native mobile app screenshot. The patient app is a React Native (Expo) app, and these images show its **Expo web preview**, not an iOS or Android build on a device or emulator. The doctor and admin portals are web apps shown at phone width. |
| **E3** | **Existing automated test evidence** (not a screenshot): saved backend test logs in `docs/evidence/`, run on disposable local databases with synthetic data. Used only in `PROPOSAL_COVERAGE.md` where no UI exists. | It is not UI evidence, and not live or production evidence. |

All people, emails (`@example.invalid`), hospitals, records and values are fictional. No real patient data was used, and no credential or secret appears in any image. Passwords are masked in the UI. The QR code in Figures Figure 103 and Figure 117 encodes a synthetic, non-working share reference. It was produced with the same `qrcode` library and options the backend uses (`errorCorrectionLevel: 'M'`, SVG).

Patient web screens show the application's own footer banner, "Web preview (local development only, not a release or device build)". It was left visible on purpose, because it states the limits of a browser preview.

## Figures

### 1. Patient web application: desktop (1440 × 1000)

| Figure | Caption | Evidence class | File |
|---|---|---|---|
| Figure 1 | Patient web: sign-in screen. | E1 | [`patient/desktop-1440x1000/01-sign-in.png`](patient/desktop-1440x1000/01-sign-in.png) |
| Figure 2 | Patient web: sign-in with synthetic credentials entered (password masked). | E1 | [`patient/desktop-1440x1000/02-sign-in-filled.png`](patient/desktop-1440x1000/02-sign-in-filled.png) |
| Figure 3 | Patient web: registration form with live password requirement checks. | E1 | [`patient/desktop-1440x1000/03-register.png`](patient/desktop-1440x1000/03-register.png) |
| Figure 4 | Patient web: six-digit email verification (OTP) after registration. | E1 | [`patient/desktop-1440x1000/04-verify-email-otp.png`](patient/desktop-1440x1000/04-verify-email-otp.png) |
| Figure 5 | Patient web: six-digit email OTP entered, with resend countdown. | E1 | [`patient/desktop-1440x1000/05-verify-email-otp-filled.png`](patient/desktop-1440x1000/05-verify-email-otp-filled.png) |
| Figure 6 | Patient web: password-recovery six-digit code verification. | E1 | [`patient/desktop-1440x1000/06-recovery-otp.png`](patient/desktop-1440x1000/06-recovery-otp.png) |
| Figure 7 | Patient web: dashboard with records, AI-search status, sharing and timeline overview. | E1 | [`patient/desktop-1440x1000/07-dashboard.png`](patient/desktop-1440x1000/07-dashboard.png) |
| Figure 8 | Patient web: medical records list with category, hospital, date and processing status. | E1 | [`patient/desktop-1440x1000/08-records.png`](patient/desktop-1440x1000/08-records.png) |
| Figure 9 | Patient web: record preview panel beside the records table. | E1 | [`patient/desktop-1440x1000/08b-record-preview.png`](patient/desktop-1440x1000/08b-record-preview.png) |
| Figure 10 | Patient web: full record detail with metadata, processing state and actions. | E1 | [`patient/desktop-1440x1000/09-record-detail.png`](patient/desktop-1440x1000/09-record-detail.png) |
| Figure 11 | Patient web: per-record AI summary with exact reported values and limitations. | E1 | [`patient/desktop-1440x1000/10-record-summary.png`](patient/desktop-1440x1000/10-record-summary.png) |
| Figure 12 | Patient web: complete record detail including summary block. | E1 | [`patient/desktop-1440x1000/10b-record-detail-all.png`](patient/desktop-1440x1000/10b-record-detail-all.png) |
| Figure 13 | Patient web: upload screen (PDF, JPG, JPEG, PNG) with category selection. | E1 | [`patient/desktop-1440x1000/11-upload.png`](patient/desktop-1440x1000/11-upload.png) |
| Figure 14 | Patient web: medical timeline ordered by document date. | E1 | [`patient/desktop-1440x1000/12-timeline.png`](patient/desktop-1440x1000/12-timeline.png) |
| Figure 15 | Patient web: AI history summaries screen. | E1 | [`patient/desktop-1440x1000/13-summaries.png`](patient/desktop-1440x1000/13-summaries.png) |
| Figure 16 | Patient web: history summary built from selected records, with limitations. | E1 | [`patient/desktop-1440x1000/14-history-summary.png`](patient/desktop-1440x1000/14-history-summary.png) |
| Figure 17 | Patient web: RAG records assistant before a question is asked. | E1 | [`patient/desktop-1440x1000/15-ask-empty.png`](patient/desktop-1440x1000/15-ask-empty.png) |
| Figure 18 | Patient web: RAG assistant answer grounded in cited record excerpts. | E1 | [`patient/desktop-1440x1000/16-ask-answer.png`](patient/desktop-1440x1000/16-ask-answer.png) |
| Figure 19 | Patient web: unified health updates (digest) list and settings. | E1 | [`patient/desktop-1440x1000/17-updates.png`](patient/desktop-1440x1000/17-updates.png) |
| Figure 20 | Patient web: consent-based sharing with active, expired and revoked grants. | E1 | [`patient/desktop-1440x1000/18-sharing.png`](patient/desktop-1440x1000/18-sharing.png) |
| Figure 21 | Patient web: profile, guardian and account controls. | E1 | [`patient/desktop-1440x1000/19-profile.png`](patient/desktop-1440x1000/19-profile.png) |
| Figure 22 | Patient web: dashboard in the dark theme. | E1 | [`patient/desktop-1440x1000/20-dashboard-dark.png`](patient/desktop-1440x1000/20-dashboard-dark.png) |

### 2. Doctor portal: desktop (1440 × 1000)

| Figure | Caption | Evidence class | File |
|---|---|---|---|
| Figure 23 | Doctor portal: patient share link entry before any medical data is shown. | E1 | [`doctor/desktop-1440x1000/01-share-entry.png`](doctor/desktop-1440x1000/01-share-entry.png) |
| Figure 24 | Doctor portal: doctor identity step before the email verification code is sent. | E1 | [`doctor/desktop-1440x1000/02-identity.png`](doctor/desktop-1440x1000/02-identity.png) |
| Figure 25 | Doctor portal: six-digit email OTP verification step. | E1 | [`doctor/desktop-1440x1000/03-otp-empty.png`](doctor/desktop-1440x1000/03-otp-empty.png) |
| Figure 26 | Doctor portal: six-digit OTP entered, ready to verify and open the share. | E1 | [`doctor/desktop-1440x1000/04-otp-filled.png`](doctor/desktop-1440x1000/04-otp-filled.png) |
| Figure 27 | Doctor portal: clinical workspace listing only the patient-authorised records. | E1 | [`doctor/desktop-1440x1000/05-records.png`](doctor/desktop-1440x1000/05-records.png) |
| Figure 28 | Doctor portal: authorised record detail with source-linked informational summary and exact reported values. | E1 | [`doctor/desktop-1440x1000/06-record-detail-summary.png`](doctor/desktop-1440x1000/06-record-detail-summary.png) |
| Figure 29 | Doctor portal: exact laboratory values as printed in the shared report, with printed reference ranges. | E1 | [`doctor/desktop-1440x1000/06b-reported-values.png`](doctor/desktop-1440x1000/06b-reported-values.png) |
| Figure 30 | Doctor portal: chronological timeline of the authorised records. | E1 | [`doctor/desktop-1440x1000/07-timeline.png`](doctor/desktop-1440x1000/07-timeline.png) |
| Figure 31 | Doctor portal: history summary built only from the selected shared records. | E1 | [`doctor/desktop-1440x1000/08-history-summary.png`](doctor/desktop-1440x1000/08-history-summary.png) |
| Figure 32 | Doctor portal: grounded question answering over shared evidence with citations. | E1 | [`doctor/desktop-1440x1000/09-ask-records.png`](doctor/desktop-1440x1000/09-ask-records.png) |
| Figure 33 | Doctor portal: clinical workspace in the dark theme. | E1 | [`doctor/desktop-1440x1000/10-records-dark.png`](doctor/desktop-1440x1000/10-records-dark.png) |

### 3. Administrative portal: desktop (1440 × 1000)

| Figure | Caption | Evidence class | File |
|---|---|---|---|
| Figure 34 | Admin portal: administrator sign-in. | E1 | [`admin/desktop-1440x1000/01-sign-in.png`](admin/desktop-1440x1000/01-sign-in.png) |
| Figure 35 | Admin portal: sign-in with synthetic administrator credentials (password masked). | E1 | [`admin/desktop-1440x1000/02-sign-in-filled.png`](admin/desktop-1440x1000/02-sign-in-filled.png) |
| Figure 36 | Admin portal: patient account management (account metadata only, no medical content). | E1 | [`admin/desktop-1440x1000/03-patient-accounts.png`](admin/desktop-1440x1000/03-patient-accounts.png) |
| Figure 37 | Admin portal: patient account detail showing account metadata only, with the suspend control. | E1 | [`admin/desktop-1440x1000/04-patient-detail.png`](admin/desktop-1440x1000/04-patient-detail.png) |
| Figure 38 | Admin portal: document processing job monitoring with state and failure summaries. | E1 | [`admin/desktop-1440x1000/05-processing.png`](admin/desktop-1440x1000/05-processing.png) |
| Figure 39 | Admin portal: processing job detail with guarded retry action. | E1 | [`admin/desktop-1440x1000/06-processing-job-detail.png`](admin/desktop-1440x1000/06-processing-job-detail.png) |
| Figure 40 | Admin portal: guardian invitation status overview. | E1 | [`admin/desktop-1440x1000/07-guardians.png`](admin/desktop-1440x1000/07-guardians.png) |
| Figure 41 | Admin portal: share grant status overview (no record contents). | E1 | [`admin/desktop-1440x1000/08-share-grants.png`](admin/desktop-1440x1000/08-share-grants.png) |
| Figure 42 | Admin portal: email and in-app delivery status. | E1 | [`admin/desktop-1440x1000/09-deliveries.png`](admin/desktop-1440x1000/09-deliveries.png) |
| Figure 43 | Admin portal: governed settings with CFG approval gates. | E1 | [`admin/desktop-1440x1000/10-settings.png`](admin/desktop-1440x1000/10-settings.png) |
| Figure 44 | Admin portal: setting version history and approval decision record. | E1 | [`admin/desktop-1440x1000/11-setting-detail.png`](admin/desktop-1440x1000/11-setting-detail.png) |
| Figure 45 | Admin portal: serious-finding rule registry (pending clinical approval). | E1 | [`admin/desktop-1440x1000/12-serious-rules.png`](admin/desktop-1440x1000/12-serious-rules.png) |
| Figure 46 | Admin portal: system health checks. | E1 | [`admin/desktop-1440x1000/13-system-health.png`](admin/desktop-1440x1000/13-system-health.png) |
| Figure 47 | Admin portal: read-only audit log with its chain integrity check result. | E1 | [`admin/desktop-1440x1000/14-audit-log.png`](admin/desktop-1440x1000/14-audit-log.png) |

### 4. Responsive mobile web: patient application (390 × 844)

| Figure | Caption | Evidence class | File |
|---|---|---|---|
| Figure 48 | Patient web: sign-in screen (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/01-sign-in.png`](patient/mobile-390x844/01-sign-in.png) |
| Figure 49 | Patient web: sign-in with synthetic credentials entered (password masked) (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/02-sign-in-filled.png`](patient/mobile-390x844/02-sign-in-filled.png) |
| Figure 50 | Patient web: registration form with live password requirement checks (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/03-register.png`](patient/mobile-390x844/03-register.png) |
| Figure 51 | Patient web: six-digit email verification (OTP) after registration (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/04-verify-email-otp.png`](patient/mobile-390x844/04-verify-email-otp.png) |
| Figure 52 | Patient web: six-digit email OTP entered, with resend countdown (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/05-verify-email-otp-filled.png`](patient/mobile-390x844/05-verify-email-otp-filled.png) |
| Figure 53 | Patient web: password-recovery six-digit code verification (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/06-recovery-otp.png`](patient/mobile-390x844/06-recovery-otp.png) |
| Figure 54 | Patient web: dashboard with records, AI-search status, sharing and timeline overview (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/07-dashboard.png`](patient/mobile-390x844/07-dashboard.png) |
| Figure 55 | Patient web: medical records list with category, hospital, date and processing status (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/08-records.png`](patient/mobile-390x844/08-records.png) |
| Figure 56 | Patient web: full record detail with metadata, processing state and actions (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/09-record-detail.png`](patient/mobile-390x844/09-record-detail.png) |
| Figure 57 | Patient web: per-record AI summary with exact reported values and limitations (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/10-record-summary.png`](patient/mobile-390x844/10-record-summary.png) |
| Figure 58 | Patient web: complete record detail including summary block (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/10b-record-detail-all.png`](patient/mobile-390x844/10b-record-detail-all.png) |
| Figure 59 | Patient web: upload screen (PDF, JPG, JPEG, PNG) with category selection (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/11-upload.png`](patient/mobile-390x844/11-upload.png) |
| Figure 60 | Patient web: medical timeline ordered by document date (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/12-timeline.png`](patient/mobile-390x844/12-timeline.png) |
| Figure 61 | Patient web: AI history summaries screen (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/13-summaries.png`](patient/mobile-390x844/13-summaries.png) |
| Figure 62 | Patient web: history summary built from selected records, with limitations (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/14-history-summary.png`](patient/mobile-390x844/14-history-summary.png) |
| Figure 63 | Patient web: RAG records assistant before a question is asked (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/15-ask-empty.png`](patient/mobile-390x844/15-ask-empty.png) |
| Figure 64 | Patient web: RAG assistant answer grounded in cited record excerpts (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/16-ask-answer.png`](patient/mobile-390x844/16-ask-answer.png) |
| Figure 65 | Patient web: unified health updates (digest) list and settings (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/17-updates.png`](patient/mobile-390x844/17-updates.png) |
| Figure 66 | Patient web: consent-based sharing with active, expired and revoked grants (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/18-sharing.png`](patient/mobile-390x844/18-sharing.png) |
| Figure 67 | Patient web: profile, guardian and account controls (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/19-profile.png`](patient/mobile-390x844/19-profile.png) |
| Figure 68 | Patient web: dashboard in the dark theme (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/20-dashboard-dark.png`](patient/mobile-390x844/20-dashboard-dark.png) |

### 5. Responsive mobile web: doctor portal (390 × 844)

| Figure | Caption | Evidence class | File |
|---|---|---|---|
| Figure 69 | Doctor portal: patient share link entry before any medical data is shown (responsive web preview at 390 × 844). | E2 | [`doctor/mobile-390x844/01-share-entry.png`](doctor/mobile-390x844/01-share-entry.png) |
| Figure 70 | Doctor portal: doctor identity step before the email verification code is sent (responsive web preview at 390 × 844). | E2 | [`doctor/mobile-390x844/02-identity.png`](doctor/mobile-390x844/02-identity.png) |
| Figure 71 | Doctor portal: six-digit email OTP verification step (responsive web preview at 390 × 844). | E2 | [`doctor/mobile-390x844/03-otp-empty.png`](doctor/mobile-390x844/03-otp-empty.png) |
| Figure 72 | Doctor portal: six-digit OTP entered, ready to verify and open the share (responsive web preview at 390 × 844). | E2 | [`doctor/mobile-390x844/04-otp-filled.png`](doctor/mobile-390x844/04-otp-filled.png) |
| Figure 73 | Doctor portal: clinical workspace listing only the patient-authorised records (responsive web preview at 390 × 844). | E2 | [`doctor/mobile-390x844/05-records.png`](doctor/mobile-390x844/05-records.png) |
| Figure 74 | Doctor portal: authorised record detail with source-linked informational summary and exact reported values (responsive web preview at 390 × 844). | E2 | [`doctor/mobile-390x844/06-record-detail-summary.png`](doctor/mobile-390x844/06-record-detail-summary.png) |
| Figure 75 | Doctor portal: chronological timeline of the authorised records (responsive web preview at 390 × 844). | E2 | [`doctor/mobile-390x844/07-timeline.png`](doctor/mobile-390x844/07-timeline.png) |
| Figure 76 | Doctor portal: history summary built only from the selected shared records (responsive web preview at 390 × 844). | E2 | [`doctor/mobile-390x844/08-history-summary.png`](doctor/mobile-390x844/08-history-summary.png) |
| Figure 77 | Doctor portal: grounded question answering over shared evidence with citations (responsive web preview at 390 × 844). | E2 | [`doctor/mobile-390x844/09-ask-records.png`](doctor/mobile-390x844/09-ask-records.png) |

### 6. Responsive mobile web: administrative portal (390 × 844)

| Figure | Caption | Evidence class | File |
|---|---|---|---|
| Figure 78 | Admin portal: administrator sign-in (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/01-sign-in.png`](admin/mobile-390x844/01-sign-in.png) |
| Figure 79 | Admin portal: sign-in with synthetic administrator credentials (password masked) (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/02-sign-in-filled.png`](admin/mobile-390x844/02-sign-in-filled.png) |
| Figure 80 | Admin portal: patient account management (account metadata only, no medical content) (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/03-patient-accounts.png`](admin/mobile-390x844/03-patient-accounts.png) |
| Figure 81 | Admin portal: patient account detail showing account metadata only, with the suspend control (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/04-patient-detail.png`](admin/mobile-390x844/04-patient-detail.png) |
| Figure 82 | Admin portal: document processing job monitoring with state and failure summaries (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/05-processing.png`](admin/mobile-390x844/05-processing.png) |
| Figure 83 | Admin portal: processing job detail with guarded retry action (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/06-processing-job-detail.png`](admin/mobile-390x844/06-processing-job-detail.png) |
| Figure 84 | Admin portal: guardian invitation status overview (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/07-guardians.png`](admin/mobile-390x844/07-guardians.png) |
| Figure 85 | Admin portal: share grant status overview (no record contents) (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/08-share-grants.png`](admin/mobile-390x844/08-share-grants.png) |
| Figure 86 | Admin portal: email and in-app delivery status (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/09-deliveries.png`](admin/mobile-390x844/09-deliveries.png) |
| Figure 87 | Admin portal: governed settings with CFG approval gates (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/10-settings.png`](admin/mobile-390x844/10-settings.png) |
| Figure 88 | Admin portal: setting version history and approval decision record (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/11-setting-detail.png`](admin/mobile-390x844/11-setting-detail.png) |
| Figure 89 | Admin portal: serious-finding rule registry (pending clinical approval) (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/12-serious-rules.png`](admin/mobile-390x844/12-serious-rules.png) |
| Figure 90 | Admin portal: system health checks (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/13-system-health.png`](admin/mobile-390x844/13-system-health.png) |
| Figure 91 | Admin portal: read-only audit log with its chain integrity check result (responsive web preview at 390 × 844). | E2 | [`admin/mobile-390x844/14-audit-log.png`](admin/mobile-390x844/14-audit-log.png) |

### 7. Proposal-coverage additions: patient web, desktop (1440 × 1000)

| Figure | Caption | Evidence class | File |
|---|---|---|---|
| Figure 92 | Patient web: records searched by hospital name ("Riverside"). | E1 | [`patient/desktop-1440x1000/21-records-search-hospital.png`](patient/desktop-1440x1000/21-records-search-hospital.png) |
| Figure 93 | Patient web: record filter panel with hospital and upload-date range entered. | E1 | [`patient/desktop-1440x1000/22-records-filter-panel.png`](patient/desktop-1440x1000/22-records-filter-panel.png) |
| Figure 94 | Patient web: records filtered by hospital, upload-date range and Lab report category, with removable filter chips. | E1 | [`patient/desktop-1440x1000/23-records-filters-active.png`](patient/desktop-1440x1000/23-records-filters-active.png) |
| Figure 95 | Patient web: scanned PDF selected for upload; the server-side checks to follow are listed beside the form. | E1 | [`patient/desktop-1440x1000/24-upload-file-selected.png`](patient/desktop-1440x1000/24-upload-file-selected.png) |
| Figure 96 | Patient web: upload blocked by input validation until the hospital or lab is entered. | E1 | [`patient/desktop-1440x1000/24b-upload-input-validation.png`](patient/desktop-1440x1000/24b-upload-input-validation.png) |
| Figure 97 | Patient web: after upload, server-confirmed storage, text-extraction (OCR) status and a rules-based category suggestion awaiting the patient's decision. | E1 | [`patient/desktop-1440x1000/25-upload-ocr-validation.png`](patient/desktop-1440x1000/25-upload-ocr-validation.png) |
| Figure 98 | Patient web: extraction status and the document date suggested from extracted text, shown as unconfirmed until the patient checks it. | E1 | [`patient/desktop-1440x1000/26-upload-date-confirmation.png`](patient/desktop-1440x1000/26-upload-date-confirmation.png) |
| Figure 99 | Patient web: patient-reported allergies with category, reaction, severity and status (not clinically verified). | E1 | [`patient/desktop-1440x1000/27-profile-allergies.png`](patient/desktop-1440x1000/27-profile-allergies.png) |
| Figure 100 | Patient web: patient-reported family medical history by relative, condition and age at onset. | E1 | [`patient/desktop-1440x1000/28-profile-family-history.png`](patient/desktop-1440x1000/28-profile-family-history.png) |
| Figure 101 | Patient web: guardian management showing an active guardian and invitation controls. | E1 | [`patient/desktop-1440x1000/29-profile-guardian.png`](patient/desktop-1440x1000/29-profile-guardian.png) |
| Figure 102 | Patient web: restricted-access consent with two selected records, allergies included, QR code method. | E1 | [`patient/desktop-1440x1000/30-share-restricted-setup.png`](patient/desktop-1440x1000/30-share-restricted-setup.png) |
| Figure 103 | Patient web: QR code generated for in-person doctor access to the selected records (synthetic share reference). | E1 | [`patient/desktop-1440x1000/31-share-qr-created.png`](patient/desktop-1440x1000/31-share-qr-created.png) |
| Figure 104 | Patient web: full-access consent option, with the warning that every current record will be shared. | E1 | [`patient/desktop-1440x1000/32-share-full-access-setup.png`](patient/desktop-1440x1000/32-share-full-access-setup.png) |
| Figure 105 | Patient web: unique sharing link created for remote consultation, with copy and revoke controls. | E1 | [`patient/desktop-1440x1000/33-share-link-created.png`](patient/desktop-1440x1000/33-share-link-created.png) |
| Figure 106 | Patient web: health-update settings, including the choice to tell the guardian that an update is waiting (notice only). | E1 | [`patient/desktop-1440x1000/34-updates-guardian-setting.png`](patient/desktop-1440x1000/34-updates-guardian-setting.png) |

### 8. Proposal-coverage additions: patient web, responsive mobile (390 × 844)

| Figure | Caption | Evidence class | File |
|---|---|---|---|
| Figure 107 | Patient web: records searched by hospital name ("Riverside") (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/21-records-search-hospital.png`](patient/mobile-390x844/21-records-search-hospital.png) |
| Figure 108 | Patient web: records filtered by hospital, upload-date range and Lab report category, with removable filter chips (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/23-records-filters-active.png`](patient/mobile-390x844/23-records-filters-active.png) |
| Figure 109 | Patient web: scanned PDF selected for upload; the server-side checks to follow are listed beside the form (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/24-upload-file-selected.png`](patient/mobile-390x844/24-upload-file-selected.png) |
| Figure 110 | Patient web: upload blocked by input validation until the hospital or lab is entered (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/24b-upload-input-validation.png`](patient/mobile-390x844/24b-upload-input-validation.png) |
| Figure 111 | Patient web: after upload, server-confirmed storage, text-extraction (OCR) status and a rules-based category suggestion awaiting the patient's decision (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/25-upload-ocr-validation.png`](patient/mobile-390x844/25-upload-ocr-validation.png) |
| Figure 112 | Patient web: extraction status and the document date suggested from extracted text, shown as unconfirmed until the patient checks it (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/26-upload-date-confirmation.png`](patient/mobile-390x844/26-upload-date-confirmation.png) |
| Figure 113 | Patient web: patient-reported allergies with category, reaction, severity and status (not clinically verified) (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/27-profile-allergies.png`](patient/mobile-390x844/27-profile-allergies.png) |
| Figure 114 | Patient web: patient-reported family medical history by relative, condition and age at onset (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/28-profile-family-history.png`](patient/mobile-390x844/28-profile-family-history.png) |
| Figure 115 | Patient web: guardian management showing an active guardian and invitation controls (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/29-profile-guardian.png`](patient/mobile-390x844/29-profile-guardian.png) |
| Figure 116 | Patient web: restricted-access consent with two selected records, allergies included, QR code method (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/30-share-restricted-setup.png`](patient/mobile-390x844/30-share-restricted-setup.png) |
| Figure 117 | Patient web: QR code generated for in-person doctor access to the selected records (synthetic share reference) (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/31-share-qr-created.png`](patient/mobile-390x844/31-share-qr-created.png) |
| Figure 118 | Patient web: full-access consent option, with the warning that every current record will be shared (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/32-share-full-access-setup.png`](patient/mobile-390x844/32-share-full-access-setup.png) |
| Figure 119 | Patient web: unique sharing link created for remote consultation, with copy and revoke controls (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/33-share-link-created.png`](patient/mobile-390x844/33-share-link-created.png) |
| Figure 120 | Patient web: health-update settings, including the choice to tell the guardian that an update is waiting (notice only) (responsive web preview at 390 × 844). | E2 | [`patient/mobile-390x844/34-updates-guardian-setting.png`](patient/mobile-390x844/34-updates-guardian-setting.png) |

## Supplementary full-page captures

These images show the whole scrolling page at the same width. They are useful as appendix material; the figures above are the viewport-sized versions.

| No. | Caption | Evidence class | File |
|---|---|---|---|
| S1 | Patient web: full dashboard (all sections) (full-page scroll capture). | E1 | [`patient/desktop-1440x1000/07b-dashboard-fullpage.png`](patient/desktop-1440x1000/07b-dashboard-fullpage.png) |
| S2 | Patient web: complete record detail including summary block (full-page scroll capture). | E1 | [`patient/desktop-1440x1000/10b-record-detail-all-fullpage.png`](patient/desktop-1440x1000/10b-record-detail-all-fullpage.png) |
| S3 | Patient web: history summary built from selected records, with limitations (full-page scroll capture). | E1 | [`patient/desktop-1440x1000/14-history-summary-fullpage.png`](patient/desktop-1440x1000/14-history-summary-fullpage.png) |
| S4 | Patient web: RAG assistant answer grounded in cited record excerpts (full-page scroll capture). | E1 | [`patient/desktop-1440x1000/16-ask-answer-fullpage.png`](patient/desktop-1440x1000/16-ask-answer-fullpage.png) |
| S5 | Patient web: profile, guardian and account controls (full-page scroll capture). | E1 | [`patient/desktop-1440x1000/19-profile-fullpage.png`](patient/desktop-1440x1000/19-profile-fullpage.png) |
| S6 | Patient web: registration form with live password requirement checks (full-page scroll capture). | E2 | [`patient/mobile-390x844/03-register-fullpage.png`](patient/mobile-390x844/03-register-fullpage.png) |
| S7 | Patient web: complete record detail including summary block (full-page scroll capture). | E2 | [`patient/mobile-390x844/10b-record-detail-all-fullpage.png`](patient/mobile-390x844/10b-record-detail-all-fullpage.png) |
| S8 | Patient web: upload screen (PDF, JPG, JPEG, PNG) with category selection (full-page scroll capture). | E2 | [`patient/mobile-390x844/11-upload-fullpage.png`](patient/mobile-390x844/11-upload-fullpage.png) |
| S9 | Patient web: medical timeline ordered by document date (full-page scroll capture). | E2 | [`patient/mobile-390x844/12-timeline-fullpage.png`](patient/mobile-390x844/12-timeline-fullpage.png) |
| S10 | Patient web: history summary built from selected records, with limitations (full-page scroll capture). | E2 | [`patient/mobile-390x844/14-history-summary-fullpage.png`](patient/mobile-390x844/14-history-summary-fullpage.png) |
| S11 | Patient web: RAG assistant answer grounded in cited record excerpts (full-page scroll capture). | E2 | [`patient/mobile-390x844/16-ask-answer-fullpage.png`](patient/mobile-390x844/16-ask-answer-fullpage.png) |
| S12 | Patient web: consent-based sharing with active, expired and revoked grants (full-page scroll capture). | E2 | [`patient/mobile-390x844/18-sharing-fullpage.png`](patient/mobile-390x844/18-sharing-fullpage.png) |
| S13 | Patient web: profile, guardian and account controls (full-page scroll capture). | E2 | [`patient/mobile-390x844/19-profile-fullpage.png`](patient/mobile-390x844/19-profile-fullpage.png) |
| S14 | Doctor portal: authorised record detail with summary (full-page scroll capture). | E2 | [`doctor/mobile-390x844/06-record-detail-summary-fullpage.png`](doctor/mobile-390x844/06-record-detail-summary-fullpage.png) |
| S15 | Doctor portal: grounded question answering with citations (full-page scroll capture). | E2 | [`doctor/mobile-390x844/09-ask-records-fullpage.png`](doctor/mobile-390x844/09-ask-records-fullpage.png) |
| S16 | Admin portal: patient account management (account metadata only, no medical content) (full-page scroll capture). | E2 | [`admin/mobile-390x844/03-patient-accounts-fullpage.png`](admin/mobile-390x844/03-patient-accounts-fullpage.png) |
| S17 | Admin portal: patient account detail showing account metadata only, with the suspend control (full-page scroll capture). | E2 | [`admin/mobile-390x844/04-patient-detail-fullpage.png`](admin/mobile-390x844/04-patient-detail-fullpage.png) |
| S18 | Admin portal: document processing job monitoring with state and failure summaries (full-page scroll capture). | E2 | [`admin/mobile-390x844/05-processing-fullpage.png`](admin/mobile-390x844/05-processing-fullpage.png) |
| S19 | Admin portal: processing job detail with guarded retry action (full-page scroll capture). | E2 | [`admin/mobile-390x844/06-processing-job-detail-fullpage.png`](admin/mobile-390x844/06-processing-job-detail-fullpage.png) |
| S20 | Admin portal: guardian invitation status overview (full-page scroll capture). | E2 | [`admin/mobile-390x844/07-guardians-fullpage.png`](admin/mobile-390x844/07-guardians-fullpage.png) |
| S21 | Admin portal: share grant status overview (no record contents) (full-page scroll capture). | E2 | [`admin/mobile-390x844/08-share-grants-fullpage.png`](admin/mobile-390x844/08-share-grants-fullpage.png) |
| S22 | Admin portal: email and in-app delivery status (full-page scroll capture). | E2 | [`admin/mobile-390x844/09-deliveries-fullpage.png`](admin/mobile-390x844/09-deliveries-fullpage.png) |
| S23 | Admin portal: governed settings with CFG approval gates (full-page scroll capture). | E2 | [`admin/mobile-390x844/10-settings-fullpage.png`](admin/mobile-390x844/10-settings-fullpage.png) |
| S24 | Admin portal: setting version history and approval decision record (full-page scroll capture). | E2 | [`admin/mobile-390x844/11-setting-detail-fullpage.png`](admin/mobile-390x844/11-setting-detail-fullpage.png) |
| S25 | Admin portal: serious-finding rule registry (pending clinical approval) (full-page scroll capture). | E2 | [`admin/mobile-390x844/12-serious-rules-fullpage.png`](admin/mobile-390x844/12-serious-rules-fullpage.png) |
| S26 | Admin portal: system health checks (full-page scroll capture). | E2 | [`admin/mobile-390x844/13-system-health-fullpage.png`](admin/mobile-390x844/13-system-health-fullpage.png) |
| S27 | Admin portal: read-only audit log with its chain integrity check result (full-page scroll capture). | E2 | [`admin/mobile-390x844/14-audit-log-fullpage.png`](admin/mobile-390x844/14-audit-log-fullpage.png) |

## How these images were produced

- Patient app: Expo web preview (`npx expo start --web --localhost --port 8081`, with `EXPO_PUBLIC_API_URL=http://127.0.0.1:5000`; nothing listens on that address, because every `/api/v1` call is answered by the mock).
- Doctor and admin portals: their Vite development servers on ports 5173 and 5174.
- Capture scripts: `frontend/tests/screenshots/deliverable1/`.
  - `patient.ts`, `doctor.ts` and `admin.ts` produced sections 1–6.
  - `patient-extra.ts` and `patient-updates-guardian.ts` produced sections 7–8.
  - Shared files: `common.ts`, the fictional `data.ts`, the patient mock `patient-fixture.ts`, and `synthetic-share-qr.svg`.
  - The admin fixture backend is taken at run time from `frontend/tests/admin.browser.ts`, and the doctor fixtures follow `frontend/tests/doctor.browser.ts`.
- Run from `frontend/` with `HW_CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node --import tsx tests/screenshots/deliverable1/<script>.ts`.
- No database migration, AWS resource, email provider, AI key, emulator build or Git push was used.

## Visible UI defects corrected during capture

| Screen | Defect | Fix |
|---|---|---|
| Patient Profile, phone width | The account name was cut off ("Aisha Ra…") and the email broke mid-word, because the "Email verified" badge shared one row with them. | `frontend/apps/patient/src/Profile.tsx`: the header row now wraps, so on narrow screens the badge moves below the name. Desktop layout is unchanged. |
| Doctor portal Ask records, phone width | The question form stayed pinned (`position: sticky`) over the bottom of the screen and covered the grounded answer card. | `frontend/apps/doctor/src/style.css`: at 768 px and below the form scrolls with the page. Desktop layout is unchanged. |

## Known limitations seen in these images (not fixed)

- Admin portal tables at 390 px stack each row's values without column labels (section 6). They are readable, but a labelled card layout would be clearer.
- Summaries, assistant answers, extracted values, category suggestions and suggested dates are fixture text, not model or OCR output.
- The doctor portal does not yet display a patient's consented allergies or family history (see `PROPOSAL_COVERAGE.md`, requirement 16).
