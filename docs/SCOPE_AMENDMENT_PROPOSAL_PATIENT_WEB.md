# Proposed scope amendment: patient responsive web application

Status: **PROPOSAL ONLY. NOT APPROVED.** Written 2026-12-09. No SRS, PRD, CFG register or tracker row was changed. Nothing here is a clinical, privacy or security approval.

Written for: the project owner and supervisor, who must approve or reject it.

## 1. What is being asked

The owner wants four final interfaces:

1. Patient responsive web app (new).
2. Patient native mobile app, Android and iOS (already in scope).
3. Doctor responsive web app (in scope, but today it is a desktop-first web app).
4. Administrator responsive web panel (same note as the doctor app).

The approved documents say the patient app is React Native only and that a patient web app is a non-goal unless separately approved. So (1) needs a formal approval first. Items (3) and (4) only need a "responsive" quality requirement added.

## 2. Requirements affected

Line numbers refer to a plain-text extract of the .docx files and are only a pointer. Use the IDs.

### SRS v4.0

| ID / place | What it says today | Effect of the expansion |
|---|---|---|
| FR-034 | "The system shall provide a React Native patient mobile interface." | Keep. Add a sibling requirement for the patient web interface. |
| FR-004 | Patients upload documents "using the mobile application". | Wording must also allow the web app. |
| FR-026 | The "patient application" shows a QR code for doctor sharing. | Works as written, but test it on web too. |
| NFR-08 | Names "React Native mobile, React/Next web" as interoperating. | Already mentions web. Clarify that "web" includes the patient web app. |
| NFR-03 | Usability and accessibility, with "mobile/web usability checks" in the test plan. | Needs a stated target for web and for responsive layouts. CFG-10 (numeric targets) is still open. |
| Section 2 / DEC-02 (technology) | Patient React Native; doctor and admin React + Vite. | Add the patient web technology choice. |
| Sections on platform scope (the lines "The patient application remains React Native", the mobile scope paragraph, and the note that patient processing and share status appear "through the mobile application") | Mobile only. | Reword to "patient mobile and patient web". |
| Out-of-scope paragraph | The baseline does not include a patient web app. | Move patient web from out of scope to in scope. |
| CFG-13 | "Patient-facing web access... no additional patient web interface unless separately approved." | This is the approval gate. It is OPEN in `docs/CFG_REGISTER.md`. |
| Acceptance (AT-13, V-22, V-23, V-25 to V-30) and the completion criterion ("patient mobile, doctor web, Admin Dashboard...") | Name mobile and doctor web only. | Add patient web to the end-to-end tests and to the completion list. |

### PRD v2.0

| ID / place | What it says today | Effect |
|---|---|---|
| Section 2.2, non-goals | "New patient web application unless separately approved." | Remove or amend only after approval. |
| Section 1 overview and Section 3 constraints | "a React Native patient app, React + Vite doctor/admin web interfaces". | Add patient web. |
| M11 title and M11-001 to M11-011 | "Patient React Native Mobile Application". M11-011 says "No additional patient web application is in scope unless separately approved." | Keep M11 as the mobile module. M11-011 is superseded. Add a new module, or a new M11 sub-section, for patient web (suggested IDs below). |
| CFG-13 | Same as the SRS. | Same gate. |
| M12 (doctor web) and M13 (admin) | Web apps, no responsive requirement. | Add a responsive-layout requirement. This is a quality change, not a scope change. |
| Tracker, M11 row | 6 implemented, 4 partial, 1 blocked. | Do not change until approved. Patient web rows would start as MISSING or PARTIAL. |

### Suggested new requirement text (for approval, not yet added anywhere)

- PW-001: The system shall provide a responsive patient web interface that offers the same approved patient workflows as M11 (identity, records, upload, timeline, summaries, record questions, sharing, guardian, updates), using the same backend and the same authorization checks.
- PW-002: The web interface shall keep the existing security model: no tokens in browser storage unless a security review approves a design, no medical content in analytics, and no new backend permissions.
- PW-003: The web interface shall be usable at 360 px to 1440 px wide, with accessibility targets to be set under CFG-10.
- PW-004: Doctor and admin web interfaces shall be usable at tablet width and above, and readable on phones for read-only tasks (the exact level needs a decision).
- PW-005: A shared design system shall be used by all four interfaces, with platform-specific layouts.

## 3. Is the Expo web adapter a good base for the patient website?

I read the adapter and ran it. I did **not** run a production web build, a load test, other browsers, or an accessibility audit.

**What I observed**
- It works. All 23 patient screens rendered in Chrome at six sizes with no console errors. A browser test file already exists (`frontend/tests/patient.web.browser.ts`).
- It is small: one entry file, a 326-line web platform file, and four shims (alert, file system, screen capture, share). Native builds are not affected (`metro.config.js` only redirects on the web platform).
- It reuses all patient screens and the shared API package. That avoids rebuilding the app.

**What I found as gaps (from the code and the adapter's own notice text)**
1. **Sessions end on reload.** The refresh credential is kept in memory only, so a page reload signs the person out. A real website normally needs a persistent session. Doing that safely likely means an httpOnly-cookie design and backend changes. That is a security design decision, and I have not designed or reviewed it.
2. **No screen-capture protection in a browser.** The native app asks for it. The adapter says plainly it is not available.
3. **Downloaded originals leave app control** once the browser saves them.
4. **Only Chrome was tested.** Safari and Firefox are untested.
5. **Single-page app with no server rendering.** That is fine for a signed-in app. A public marketing or landing site would need something else.
6. **The adapter is marked "development aid" everywhere**, including a notice banner text and tracker lines. Those statements would need updating after approval.
7. **Backend origin handling.** The local stack sets one `FRONTEND_ORIGIN`. I did not check whether the deployed backend supports a patient web origin as well as the doctor origin. Needs checking.
8. **Visual quality.** The audit screenshots show a functional but plain layout, with a few rough spots. A premium result needs design work, not just the adapter.

**My assessment (opinion, not a test result):** the adapter is a reasonable *foundation* for a patient web app. It should be kept and extended, not rebuilt, if the team accepts Expo web's limits. The real work is the session design, responsive layouts, accessibility and cross-browser testing. If the supervisor wants a marketing-grade website or strong SEO, Expo web alone is not enough, and a separate public site would be needed.

## 4. Governance steps I recommend

1. Supervisor decides on CFG-13 in writing. Only then is patient web a release target.
2. Owner and supervisor approve (or edit) the requirement text in section 2. Then the SRS and PRD get a new version note. They are not edited silently.
3. Add the new rows to the tracker with status MISSING, and keep CFG-13 OPEN until step 1 is done.
4. A security review of the web session design (point 1 above) before any persistent-login code is written.

I have not done steps 2 to 4. Per the project rules, I will not mark CFG-13 resolved myself.

## 5. Feasibility and timeline, stated honestly

Today is 2026-12-09. Deadlines: Dec 20 (backend and AI on AWS), Jan 2 (all four interfaces), Jan 3 (final submission).

- **Design is a dependency.** Frontend work starts only after the external design concepts are approved. Every day that approval slips is taken from the 23-day window to Jan 2, and Dec 9 to Dec 20 is also the backend window.
- **Four interfaces in about two weeks** (after approval) is a large amount of work for one student. Reusing the existing apps is the only realistic route. A full rebuild would not fit.
- **Native mobile needs devices.** This machine has no Android SDK, emulator or phone attached, and iOS builds need Apple tooling and an account. Native acceptance is already BLOCKED in the tracker for this reason. Without a device or emulator, "native mobile premium UI" cannot be verified, only the web emulation.
- **The AWS statement** (R10, owner says AWS live in Nov 2026) is not reflected in the tracker. I did not check live resources. Hosting for a patient web build is not something I have confirmed exists.
- **Approvals still open** (CFG-01 to CFG-18, with none approved) may limit what can be called "production-level" for real patients. They do not block a synthetic-data demo.
- **Risk to the dates:** CFG-13 approval, the web session design, device availability and design approval timing. If any slips, the Jan 2 date is at risk first for patient mobile (device testing) and patient web (session security).

## 6. What I need from you

I did not start any backend or AI work in this turn, because the message said "continue the current phase" without naming it. The last phase I saw you run was the Phase 3 benchmark, which I have not touched. Tell me which phase, or which tracker item, to continue.
