# Chapter 5 Final GUI Figures: Index

18 numbered figures: 13 for the patient mobile application and 5 for the doctor web portal. Every figure is built from real screens of the implemented apps, using synthetic demonstration data only.

Panels are read left to right, then top to bottom: (a), (b), (c), (d). Panel letters are listed here; they are not drawn on the images. The source files are in `../deliverable-1-ui/`. That 147-screenshot collection is unchanged.

## Evidence classes

- **E1: desktop synthetic UI.** The doctor web portal at 1440×1000, rendered in a browser with synthetic fixture data.
- **E2: responsive mobile web preview.** The patient app (Expo / React Native) rendered for the web at 390×844, a phone-sized portrait viewport, with synthetic fixture data. These are **not** screenshots from a native Android or iOS device.

All images are captured at 2× pixel density. Patient figures share one panel size (780×1688 px) and doctor figures share another (2880×2000 px). No browser chrome or device frame was added.

## Patient mobile application (E2)

| Figure | File | Panels (source screen) |
|---|---|---|
| 5.1 Patient Registration | `Figure_5_01_Patient_Registration.png` | (a) registration form, synthetic details (`03-register`) |
| 5.2 Patient Sign-in | `Figure_5_02_Patient_Sign_In.png` | (a) sign-in, password masked (`02-sign-in-filled`) |
| 5.3 Email OTP Verification | `Figure_5_03_Email_OTP.png` | (a) empty six-digit code (`04`); (b) code entered, resend countdown (`05`) |
| 5.4 Patient Dashboard | `Figure_5_04_Patient_Dashboard.png` | (a) dashboard with bottom navigation (`07-dashboard`) |
| 5.5 Medical Document Upload | `Figure_5_05_Medical_Document_Upload.png` | (a) choose file and category (`11-upload`); (b) scanned PDF selected (`24`) |
| 5.6 OCR Processing and Record Validation | `Figure_5_06_OCR_Processing_and_Record_Validation.png` | (a) input validation blocks upload (`24b`); (b) server-confirmed upload and category suggestion (`25`); (c) text-extraction and AI-search status, suggested date for confirmation (`26`) |
| 5.7 Medical Records Library | `Figure_5_07_Medical_Records_Library.png` | (a) records list (`08`); (b) record detail and processing state (`09`) |
| 5.8 Medical Record Search and Filtering | `Figure_5_08_Record_Search_and_Filtering.png` | (a) search by hospital (`21`); (b) hospital, date and category filters active (`23`) |
| 5.9 AI-Assisted Medical Summary | `Figure_5_09_AI_Medical_Summary.png` | (a) per-record summary with exact printed values (`10`); (b) history summary status (`14`); (c) history summary sections per report (new capture\*) |
| 5.10 Chronological Medical Timeline | `Figure_5_10_Medical_Timeline.png` | (a) timeline by document date (`12`) |
| 5.11 RAG-Based Health Assistant | `Figure_5_11_RAG_Health_Assistant.png` | (a) assistant before a question (`15`); (b) grounded answer with cited source (new capture\*) |
| 5.12 Profile, Allergies, Family Diseases and Guardian | `Figure_5_12_Profile_Allergies_Family_Guardian.png` | (a) profile (`19`); (b) allergies (`27`); (c) family history (`28`); (d) guardian management (`29`) |
| 5.13 Consent-Based Sharing | `Figure_5_13_Consent_Based_Sharing.png` | (a) restricted access: 2 selected records, QR code (`30`); (b) QR code created (`31`); (c) full access: all records (`32`); (d) unique link created (`33`) |

\* The two new captures were taken on 2026-12-21 with the same synthetic fixture, using `frontend/tests/screenshots/deliverable1/chapter5-patient-mobile.ts`. They were needed because the patient app scrolls inside its own container, so the existing captures cut off the answer and the summary sections. They exist only inside these figures and were not added to the 147-screenshot collection.

## Doctor web portal (E1)

| Figure | File | Panels (source screen) |
|---|---|---|
| 5.14 Secure Doctor Access | `Figure_5_14_Secure_Doctor_Access.png` | (a) share link entry (`01`); (b) doctor identity step (`02`) |
| 5.15 Doctor Email OTP Verification | `Figure_5_15_Doctor_Email_OTP.png` | (a) six-digit code entered (`04-otp-filled`) |
| 5.16 Clinical Workspace and Authorized Medical Records | `Figure_5_16_Clinical_Workspace_Authorized_Records.png` | (a) authorized records list (`05`); (b) authorized record detail (`06`) |
| 5.17 Medical Timeline and AI Summary | `Figure_5_17_Doctor_Timeline_and_AI_Summary.png` | (a) timeline (`07`); (b) source-linked summaries with exact values (`08`) |
| 5.18 Doctor RAG-Based Assistant | `Figure_5_18_Doctor_RAG_Assistant.png` | (a) answer grounded in cited shared evidence (`09`) |

## Known limitations

1. **Not native.** Patient figures are a responsive web preview of the mobile app, not native device screenshots. The footer "Web preview, local development only" is kept on purpose.
2. **Synthetic fixtures, not live integration.** All data comes from browser route mocks. No backend, database, email provider, OCR engine or AI model ran. AI outputs are labelled "synthetic-offline".
3. **Email OTP.** No real email was sent. The codes shown are fixture values.
4. **OCR.** Figure 5.6 shows the status screens the app displays. It does not show OCR running on a real document.
5. **QR code and link.** These are generated in the backend's format but point to a synthetic share that does not work.
6. **Allergies and family history.** These are shown on the patient side only (5.12, and the consent choice in 5.13c). The doctor portal does not yet display them, so no doctor figure claims it.
7. **Guardian.** Figure 5.12d shows guardian management. Guardian email notification is not shown: no real email provider has been verified.
8. **Medical limits.** Notices such as "Informational only. Not a diagnosis or treatment advice" and "Answers come only from records you uploaded" are kept visible.
