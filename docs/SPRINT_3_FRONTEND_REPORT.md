# Sprint 3 — Native mobile app: report

## 18 December 2026 follow-up — native UI implementation

This follow-up continues commit `170b9d6`. It changes the React Native presentation and routing only; API calls, authentication, consent rules and server behavior are unchanged.

| Area | Source implementation |
|---|---|
| App shell | Phone tab label is shortened to “Ask” while retaining the accessible “AI assistant” name. Search navigation opens Records and focuses its search field. Shared page headings now stack actions below the title on native phone widths. |
| Touch and typography | Shared controls use 44-point targets on iOS and 48-dp targets on Android. If bundled font loading fails, native screens use platform system fonts instead of requesting unavailable font families. |
| Home | On native phone widths, actual report values appear before the assistant and recent-record list. Summary entries now use distinct list keys. Values and statuses remain sourced from the API only. |
| Records and AI assistant | Compact navigation focuses search. The assistant conversation area can shrink further on phone layouts, and Android uses height-based keyboard avoidance. Existing citations and readiness data are unchanged. |
| Updates | Added a screen heading and redesigned settings and update cards around existing server data. Read/unread state, timing and report citations still come from the API. |
| Other patient screens | Auth, Profile, Upload, Timeline, Summaries and Sharing receive the shared native phone heading and platform touch-target sizing. Their existing workflows remain connected to the same API. |

**Changed files:** `frontend/apps/patient/src/nativeFonts.ts`, `theme.ts`, `ui.tsx`, `Shell.tsx`, `Workspace.tsx`, `Home.tsx`, `Records.tsx`, `records.test.tsx`, `Ask.tsx`, `Updates.tsx`, `Auth.tsx`, `Profile.tsx`, `Timeline.tsx`, `Sharing.tsx`, `Upload.tsx`, and this report.

**Checks for this follow-up:** editor diagnostics reported no errors in the changed implementation files. The focused Records search test was added but not run. No typecheck, test suite, native build, emulator run, or device test was run for this follow-up; the owner will run those manually.

## Plain summary
The existing native upload, theme and navigation features were implemented and tested at an earlier checkpoint. The 18 December UI changes are in source, but are not yet tested on a device or by a test suite. The owner confirms the Android SDK, emulator, ADB and KVM are available. No screenshots were taken in this follow-up.

## Native execution status
- The owner reports Android SDK, emulator, ADB and KVM are installed and will handle native execution.
- This report does not claim an Android or iOS run. No device or emulator test was run for this follow-up.

## What was built
| Item | Files | Status |
|---|---|---|
| Camera capture + choose photo (Upload screen, phones only) | `src/platform.ts`, `src/platform.web.ts`, `src/Upload.tsx`, `app.json` (expo-image-picker plugin, no microphone), `package.json` | Logic tested with mocks. **Not tested on real hardware.** |
| Permission handling: granted, denied (can/cannot ask again), limited iOS access, cancel, unavailable | `src/platform.ts`, `src/Upload.tsx` | Tested with mocks |
| Native theme persistence (light/dark/system) in one tiny private file holding only the word `light` or `dark` | `src/themeStore.ts` | Tested with mocked file system. Not tested across a real restart. Web store `themeStore.web.ts` is unchanged. |
| Quality guard for the native theme store | `tests/r8.quality.ts` | Passing |
| Android hardware Back: closes an open record, then returns to Home, then leaves the app | `src/Workspace.tsx` | Code only. **No automated or device test.** |
| Status bar follows light/dark | `App.tsx` | Code only. Not seen on a device. |

New dependency: `expo-image-picker ~58.0.10` (chosen because no camera/photo module existed; it also handles permissions). The photo is still resized and converted to JPEG by the existing code before upload. No edge detection, cropping or enhancement exists and none is claimed.

## Earlier checkpoint test results (not rerun after the 18 December follow-up)
- `npx tsc --noEmit -p apps/patient`: clean (after fixing 3 test typing errors from my first draft).
- `npm run test:mobile`: 9 suites, 101 tests pass (was 91; +10 new in `native.test.tsx` and `nativeUpload.test.tsx`).
- `npm test` (client unit): 18/18.
- `npm run test:r8-quality`: 5/5. Android bundle 2229 KB, iOS 2224 KB export successfully with the new module.
- Patient web browser tests: PW 4/4, dashboard SD 9/9 (Chromium, against the local stack).
- First-run failures this sprint: the first draft of `native.test.tsx` had 3 Upload tests fail (two copies of React from `resetModules`) and 3 type errors. Both were fixed by moving the Upload tests to their own file.
- Not re-run this sprint: contracts, doctor/admin browser suites, Firefox. Nothing they cover was changed.

## Backend gaps (unchanged, still visible)
CBC summary 503, intermittent first-call AI 503, no history-summary list, no bulk values endpoint, no page numbers, no trends, no doctor-access events, no upload progress hook, no client methods for category suggestion.

## Remaining verification / work
- Run the current app on the Android emulator or a real phone. Native UI has not been visually reviewed at 320–1024 logical widths.
- Test TalkBack/VoiceOver, system font scaling, keyboard and permission-denied behavior on device.
- Confirm camera, photo picker, document picker, theme persistence, sharing QR presentation and Android Back on device.
- Category-suggestion integration on upload is not implemented.
- iOS execution still requires a Mac or a real iPhone. No screenshot evidence has been prepared.

## How to test on a phone
1. Start the existing `hw_pixel` emulator.
2. From `frontend/apps/patient`, run `EXPO_PUBLIC_API_URL=http://<LAN-ip>:5000 npx expo run:android`.
3. Check the layouts at narrow phone and tablet widths, search focus, AI keyboard behavior, camera and photo permissions, theme persistence, sharing QR presentation, and Android Back.
