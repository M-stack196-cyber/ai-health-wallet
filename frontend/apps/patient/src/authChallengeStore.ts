import * as SecureStore from "expo-secure-store";
import {
  AUTH_CHALLENGE_STORAGE_KEY as KEY,
  parseStoredAuthChallenge,
  validateAuthChallenge,
  type StoredAuthChallenge,
} from "./authChallengeStore.types";

// Phone: the same four non-secret fields as the web store, in the device keychain/keystore (this device only).
export async function readAuthChallenge(): Promise<StoredAuthChallenge | null> {
  const raw = await SecureStore.getItemAsync(KEY);
  try {
    const challenge = parseStoredAuthChallenge(raw);
    if (!challenge && raw) await SecureStore.deleteItemAsync(KEY); // expired
    return challenge;
  } catch (error) {
    await SecureStore.deleteItemAsync(KEY); // malformed or invalid
    throw error;
  }
}

export async function saveAuthChallenge(challenge: StoredAuthChallenge): Promise<void> {
  const clean = validateAuthChallenge(challenge);
  await SecureStore.setItemAsync(
    KEY,
    JSON.stringify({ challenge_id: clean.challenge_id, expires_at: clean.expires_at, purpose: clean.purpose, resend_at: clean.resend_at }),
    { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY },
  );
}

export async function clearAuthChallenge(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
}
