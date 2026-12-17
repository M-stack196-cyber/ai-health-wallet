# Sprint 3 — Native mobile app: report (partial, honest)

## Plain summary
No Android SDK, `adb`, emulator, phone or iOS tool exists on this machine. So **nothing in this sprint was run on a phone or emulator**. All native checks below are Jest tests (mocked camera and files), type checks and Android/iOS JavaScript bundle exports. No screenshots were taken because a browser screenshot is not a native screenshot.

The sprint brief is much larger than what is done here. The items below are done and tested. Everything else in the brief is **not done** and listed at the end.

## Environment found
- Found: Java 21 only. Not found: Android SDK, adb, emulator, sdkmanager, any device. iOS simulator is not possible on Ubuntu.
- No system packages, sudo, EAS builds or cloud changes were used.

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

## Test results (commands from `frontend/`)
- `npx tsc --noEmit -p apps/patient`: clean (after fixing 3 test typing errors from my first draft).
- `npm run test:mobile`: 9 suites, 101 tests pass (was 91; +10 new in `native.test.tsx` and `nativeUpload.test.tsx`).
- `npm test` (client unit): 18/18.
- `npm run test:r8-quality`: 5/5. Android bundle 2229 KB, iOS 2224 KB export successfully with the new module.
- Patient web browser tests: PW 4/4, dashboard SD 9/9 (Chromium, against the local stack).
- First-run failures this sprint: the first draft of `native.test.tsx` had 3 Upload tests fail (two copies of React from `resetModules`) and 3 type errors. Both were fixed by moving the Upload tests to their own file.
- Not re-run this sprint: contracts, doctor/admin browser suites, Firefox. Nothing they cover was changed.

## Backend gaps (unchanged, still visible)
CBC summary 503, intermittent first-call AI 503, no history-summary list, no bulk values endpoint, no page numbers, no trends, no doctor-access events, no upload progress hook, no client methods for category suggestion.

## NOT done in Sprint 3
- Any run on Android or iOS (needs Android SDK + emulator/device, or a real phone; iOS needs a Mac or a real iPhone).
- Native-specific redesign of Home, Records bottom-sheet filters, Ask, Timeline, Summaries, Sharing (native share sheet/QR check), Profile, Updates, Auth keyboard/autofill review. These screens are the shared React Native screens from Sprint 2 and work on web; their native look is unverified.
- Bottom-nav reorder (Home, Records, Upload, AI assistant, Profile). The existing phone tab bar is unchanged.
- Category-suggestion integration on upload.
- Font loading check on native, tablet layouts, VoiceOver/TalkBack, font-scale checks.
- Review ZIP with screenshots (no native screenshots could exist).

## How to test on a phone
1. Install Android Studio (SDK + emulator) or use a phone with Expo Go/dev build.
2. `./local-stack/up.sh --light` then from `frontend/apps/patient`: `EXPO_PUBLIC_API_URL=http://<LAN-ip>:5000 npx expo run:android`.
3. Check: Take a photo, deny/allow camera, Back button, theme choice after closing the app.
