import * as SecureStore from "expo-secure-store";
import {
  parseStoredAuthChallenge,
  type StoredAuthChallenge,
} from "./authChallengeStore.types";

const KEY = "health-wallet-auth-challenge-v1";

export async function readAuthChallenge(): Promise<StoredAuthChallenge | null> {
  return parseStoredAuthChallenge(await SecureStore.getItemAsync(KEY));
}

export async function saveAuthChallenge(challenge: StoredAuthChallenge): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(challenge), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function clearAuthChallenge(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
}
