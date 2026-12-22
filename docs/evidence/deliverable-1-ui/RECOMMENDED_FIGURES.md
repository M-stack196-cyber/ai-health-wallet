# Recommended Figures for the Deliverable 1 Report

A shortlist of 33 screenshots for the main report, ordered by the original proposal's requirements: authentication, records, AI features, clinical profile, consent and sharing, guardian, doctor portal, administration, then mobile. All other images in [SCREENSHOT_INDEX.md](SCREENSHOT_INDEX.md) remain available for the appendix.

**Suggested note beneath the figure list or in the methodology section:**

> All figures were captured from the AI Health Wallet front-end applications running locally with synthetic (fictional) data supplied by test fixtures. They demonstrate the user interface and workflows. They are not evidence of live AI, OCR, email or cloud operation. Mobile figures are responsive web previews at 390 × 844 and not native application screenshots. AI-generated content is informational and is not a diagnosis.

| Report figure | Index ref | Evidence | File | Caption |
|---|---|---|---|---|
| Figure 1 | Figure 3 | E1 (synthetic UI) | [`patient/desktop-1440x1000/03-register.png`](patient/desktop-1440x1000/03-register.png) | **Figure 1.** Patient registration form with live password-requirement checks. |
| Figure 2 | Figure 5 | E1 (synthetic UI) | [`patient/desktop-1440x1000/05-verify-email-otp-filled.png`](patient/desktop-1440x1000/05-verify-email-otp-filled.png) | **Figure 2.** Six-digit email OTP verification completing patient registration. |
| Figure 3 | Figure 7 | E1 (synthetic UI) | [`patient/desktop-1440x1000/07-dashboard.png`](patient/desktop-1440x1000/07-dashboard.png) | **Figure 3.** Patient dashboard summarising records, AI-search readiness, secure sharing and the records assistant. |
| Figure 4 | Figure 21 | E1 (synthetic UI) | [`patient/desktop-1440x1000/19-profile.png`](patient/desktop-1440x1000/19-profile.png) | **Figure 4.** Patient profile management with personal details and clinical-profile sections. |
| Figure 5 | Figure 95 | E1 (synthetic UI) | [`patient/desktop-1440x1000/24-upload-file-selected.png`](patient/desktop-1440x1000/24-upload-file-selected.png) | **Figure 5.** Uploading a scanned medical report (PDF, JPG, JPEG or PNG) with category and source details. |
| Figure 6 | Figure 97 | E1 (synthetic UI) | [`patient/desktop-1440x1000/25-upload-ocr-validation.png`](patient/desktop-1440x1000/25-upload-ocr-validation.png) | **Figure 6.** Post-upload validation: server-confirmed storage, text-extraction (OCR) status and a rules-based category suggestion the patient must confirm. |
| Figure 7 | Figure 8 | E1 (synthetic UI) | [`patient/desktop-1440x1000/08-records.png`](patient/desktop-1440x1000/08-records.png) | **Figure 7.** Categorised medical records with hospital, dates and per-record extraction and AI-search status. |
| Figure 8 | Figure 92 | E1 (synthetic UI) | [`patient/desktop-1440x1000/21-records-search-hospital.png`](patient/desktop-1440x1000/21-records-search-hospital.png) | **Figure 8.** Searching medical records by hospital name. |
| Figure 9 | Figure 94 | E1 (synthetic UI) | [`patient/desktop-1440x1000/23-records-filters-active.png`](patient/desktop-1440x1000/23-records-filters-active.png) | **Figure 9.** Filtering records by hospital, upload-date range and category, with removable filter chips. |
| Figure 10 | Figure 10 | E1 (synthetic UI) | [`patient/desktop-1440x1000/09-record-detail.png`](patient/desktop-1440x1000/09-record-detail.png) | **Figure 10.** Record detail showing the original document, processing stages and AI-search readiness. |
| Figure 11 | Figure 11 | E1 (synthetic UI) | [`patient/desktop-1440x1000/10-record-summary.png`](patient/desktop-1440x1000/10-record-summary.png) | **Figure 11.** Individual report summary with exact values quoted from the report and their source positions. |
| Figure 12 | Figure 16 | E1 (synthetic UI) | [`patient/desktop-1440x1000/14-history-summary.png`](patient/desktop-1440x1000/14-history-summary.png) | **Figure 12.** Longitudinal medical history summary built only from the patient's selected reports, with stated limits. |
| Figure 13 | Figure 14 | E1 (synthetic UI) | [`patient/desktop-1440x1000/12-timeline.png`](patient/desktop-1440x1000/12-timeline.png) | **Figure 13.** Chronological medical timeline with values printed in more than one record. |
| Figure 14 | Figure 18 | E1 (synthetic UI) | [`patient/desktop-1440x1000/16-ask-answer.png`](patient/desktop-1440x1000/16-ask-answer.png) | **Figure 14.** Patient records assistant (RAG) answering a factual question with citations to the source reports. |
| Figure 15 | Figure 99 | E1 (synthetic UI) | [`patient/desktop-1440x1000/27-profile-allergies.png`](patient/desktop-1440x1000/27-profile-allergies.png) | **Figure 15.** Patient-reported allergies with category, reaction, severity and status. |
| Figure 16 | Figure 100 | E1 (synthetic UI) | [`patient/desktop-1440x1000/28-profile-family-history.png`](patient/desktop-1440x1000/28-profile-family-history.png) | **Figure 16.** Patient-reported family medical history by relative and age at onset. |
| Figure 17 | Figure 102 | E1 (synthetic UI) | [`patient/desktop-1440x1000/30-share-restricted-setup.png`](patient/desktop-1440x1000/30-share-restricted-setup.png) | **Figure 17.** Restricted-access consent: selected records, separate allergy consent and QR-code delivery. |
| Figure 18 | Figure 103 | E1 (synthetic UI) | [`patient/desktop-1440x1000/31-share-qr-created.png`](patient/desktop-1440x1000/31-share-qr-created.png) | **Figure 18.** QR code generated for in-person doctor access to the selected records. |
| Figure 19 | Figure 104 | E1 (synthetic UI) | [`patient/desktop-1440x1000/32-share-full-access-setup.png`](patient/desktop-1440x1000/32-share-full-access-setup.png) | **Figure 19.** Full-access consent option with an explicit warning about its scope. |
| Figure 20 | Figure 105 | E1 (synthetic UI) | [`patient/desktop-1440x1000/33-share-link-created.png`](patient/desktop-1440x1000/33-share-link-created.png) | **Figure 20.** Unique, time-limited sharing link created for remote consultation. |
| Figure 21 | Figure 101 | E1 (synthetic UI) | [`patient/desktop-1440x1000/29-profile-guardian.png`](patient/desktop-1440x1000/29-profile-guardian.png) | **Figure 21.** Guardian management, stating that a guardian gains no automatic access to records. |
| Figure 22 | Figure 106 | E1 (synthetic UI) | [`patient/desktop-1440x1000/34-updates-guardian-setting.png`](patient/desktop-1440x1000/34-updates-guardian-setting.png) | **Figure 22.** Health-update settings, including a notice-only guardian notification. |
| Figure 23 | Figure 23 | E1 (synthetic UI) | [`doctor/desktop-1440x1000/01-share-entry.png`](doctor/desktop-1440x1000/01-share-entry.png) | **Figure 23.** Doctor portal entry from a patient share link or QR reference, before any medical data is shown. |
| Figure 24 | Figure 26 | E1 (synthetic UI) | [`doctor/desktop-1440x1000/04-otp-filled.png`](doctor/desktop-1440x1000/04-otp-filled.png) | **Figure 24.** Doctor email OTP verification required before opening shared records. |
| Figure 25 | Figure 27 | E1 (synthetic UI) | [`doctor/desktop-1440x1000/05-records.png`](doctor/desktop-1440x1000/05-records.png) | **Figure 25.** Doctor clinical workspace showing only authorised records and the remaining access time. |
| Figure 26 | Figure 28 | E1 (synthetic UI) | [`doctor/desktop-1440x1000/06-record-detail-summary.png`](doctor/desktop-1440x1000/06-record-detail-summary.png) | **Figure 26.** Doctor view of an authorised record with its informational summary. |
| Figure 27 | Figure 32 | E1 (synthetic UI) | [`doctor/desktop-1440x1000/09-ask-records.png`](doctor/desktop-1440x1000/09-ask-records.png) | **Figure 27.** Doctor question answering limited to authorised evidence, with citations and clinical boundaries. |
| Figure 28 | Figure 36 | E1 (synthetic UI) | [`admin/desktop-1440x1000/03-patient-accounts.png`](admin/desktop-1440x1000/03-patient-accounts.png) | **Figure 28.** Administrative portal: patient account management limited to account metadata. |
| Figure 29 | Figure 45 | E1 (synthetic UI) | [`admin/desktop-1440x1000/12-serious-rules.png`](admin/desktop-1440x1000/12-serious-rules.png) | **Figure 29.** Serious-finding rule registry marked not clinically approved (alerts pending clinical approval). |
| Figure 30 | Figure 54 | E2 (responsive web preview) | [`patient/mobile-390x844/07-dashboard.png`](patient/mobile-390x844/07-dashboard.png) | **Figure 30.** Patient dashboard on a 390 × 844 responsive web preview. |
| Figure 31 | Figure 64 | E2 (responsive web preview) | [`patient/mobile-390x844/16-ask-answer.png`](patient/mobile-390x844/16-ask-answer.png) | **Figure 31.** Records assistant on a 390 × 844 responsive web preview. |
| Figure 32 | Figure 117 | E2 (responsive web preview) | [`patient/mobile-390x844/31-share-qr-created.png`](patient/mobile-390x844/31-share-qr-created.png) | **Figure 32.** QR share creation on a 390 × 844 responsive web preview. |
| Figure 33 | Figure 77 | E2 (responsive web preview) | [`doctor/mobile-390x844/09-ask-records.png`](doctor/mobile-390x844/09-ask-records.png) | **Figure 33.** Doctor question answering on a 390 × 844 responsive web preview. |

## Appendix candidates

- Dark-theme views: patient and doctor (`20-dashboard-dark`, `10-records-dark`).
- Remaining admin sections: processing, guardians, share grants, deliveries, settings, system health, audit log.
- Mobile versions of the other patient and doctor screens.
- Supplementary full-page captures (S-numbers in the index).
