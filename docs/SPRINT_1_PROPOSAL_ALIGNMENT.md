# Sprint 1 versus the original FYP proposal and prototype

Date 2026-12-16. Sources read directly in this review: `~/Downloads/FYP_Proposal(final).docx` (all 91 text paragraphs: introduction, related work, problem, aims, domain, scope, methodology, tools; Figure 1 workflow, the Agile cycle figure, the Gantt chart) and `~/Downloads/HealthWallet-UI.zip` (opened from a copy; the archive was not changed; contents: `healthwallet-prototype.html` 140,888 bytes and `README.txt`; the prototype was rendered in headless Chrome and its signed-in Home screen was inspected). The Claude Artifact link was not opened (it needs a signed-in Claude session).

## Aligned with the proposal
* Patient mobile app (React Native) and web interface (proposal says "React.js or Next.js"), doctor web interface, guardian, cloud S3 storage, Node/Express, Python AI services, PostgreSQL, OCR, RAG, LangChain/LangGraph: all consistent with what exists and with the dashboard's data sources.
* Proposal features visible on the Sprint 1 dashboard: stored documents by category and hospital (vault), upload and OCR/processing state (Recent records chips), AI summaries (history summary card), medical timeline (preview), RAG question answering with grounded answers (Records assistant), secure sharing with expiry (sharing panel), search by hospital and date (header search), "will not diagnose or replace professionals" (stated in the assistant panel and footer).
* Figure 1 pipeline (User, Upload and Storage, Document Processing, User-Facing Features, RAG and Agentic layer, Doctor access): the dashboard's Recent records panel mirrors the first three stages with real status.

## Discrepancies and gaps (for your decision)
1. **Web framework wording.** The proposal says React.js or Next.js for the web interface. The patient website is React Native for Web (Expo): React-based, but not a React DOM or Next.js app. The doctor and admin sites are React + Vite. Your supervisor brief says "React.js"; if that must be literal, the patient site needs a separate React DOM app. Not changed in Sprint 1 (justification in the Sprint 1 report).
2. **Admin panel is not in the proposal.** The proposal names patients, guardians and doctors/healthcare staff only. The admin web panel comes from SRS v4.0 / PRD v2.0. Fine as scope growth, but it is not proposal-required.
3. **Lab values, trends, reference ranges.** The prototype's Home shows "Latest lab values", range sliders, a Trends chart and a "What changed this year" summary. Figure 1 also promises "Create Structured Data". The backend returns reports as documents, not structured values, so Sprint 1 deliberately shows none of these (they would be invented). This is a proposal-versus-backend gap, not a design gap.
4. **Guardian features missing from the dashboard.** The proposal sends a copy and summary to the guardian after each upload and an email when a report looks serious. Both are blocked (CFG-06, CFG-07, CFG-11). The dashboard shows no guardian element at all; a notice-only guardian status card could be added later without breaking the blockers.
5. **Symptom-based advice.** The scope paragraph says the AI can "suggest the best opinion or a visiting cycle to a doctor" from symptoms; the introduction says it will not diagnose. The two statements conflict and the feature (D6) is unapproved. The dashboard claims neither.
6. **Allergies and family diseases.** The proposal puts them in the patient profile and on the doctor portal. Sprint 1 does not surface them on the dashboard (they live on Profile). Not verified in this review beyond existing tests.
7. **QR.** The proposal has the doctor scan a QR shown in the patient app. The dashboard sharing panel only shows a QR or link icon per share. QR rendering was not checked this sprint.
8. **Summary persistence.** The proposal says patients "receive" summaries. The dashboard's history summary is session-only, an existing app behaviour.
9. **Not verified in Sprint 1:** hospital/date search flows, camera capture, native Android/iOS, real data.

## Prototype versus Sprint 1
* Kept: forest/emerald identity, Bricolage/Figtree/JetBrains Mono, sidebar groups (Records, Understand, Control), search bar, "Summary from your records", "Access and activity", "Recently added".
* Dropped on purpose: the made-up "15 files · 10 MB of 1 GB" storage meter (no quota exists), the stat-pill row (replaced by a computed sentence and the vault panel), lab-value and trend widgets (no structured data), activity lines such as "Dr. Sana Malik opened your shared link" (the patient app has no such event feed; not verified for the backend).
* Added: Records assistant panel, real two-stage status per record, secure-sharing panel, theme control.
