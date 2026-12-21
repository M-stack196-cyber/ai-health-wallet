import {
  parseStoredAuthChallenge,
  type StoredAuthChallenge,
} from "./authChallengeStore.types";

const KEY = "health-wallet-auth-challenge-v1";

export async function readAuthChallenge(): Promise<StoredAuthChallenge | null> {
  return parseStoredAuthChallenge(window.sessionStorage.getItem(KEY));
}

export async function saveAuthChallenge(challenge: StoredAuthChallenge): Promise<void> {
  window.sessionStorage.setItem(KEY, JSON.stringify(challenge));
}

export async function clearAuthChallenge(): Promise<void> {
  window.sessionStorage.removeItem(KEY);
}
