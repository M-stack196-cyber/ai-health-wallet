// Web: pending challenge metadata (id, purpose, two timestamps; nothing else) in sessionStorage, which ends with the tab.
// sessionStorage is NOT encrypted and any script in the page can read it. That is why the stored fields are limited,
// validated on every read and write, and removed once used. Rules and limits: authChallengeStore.types.ts.
import { createAuthChallengeStore } from "./authChallengeStore.types";

const store = createAuthChallengeStore(() => window.sessionStorage);

export const readAuthChallenge = store.read;
export const saveAuthChallenge = store.save;
export const clearAuthChallenge = store.clear;
