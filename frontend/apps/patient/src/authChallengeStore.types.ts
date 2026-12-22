// Pending email-code challenge metadata, kept so verification can resume after a restart or reload.
//
// Security notes (see docs/SPRINT_7_2A_TEST_INFRASTRUCTURE_REPORT.md):
// - The challenge ID is NOT a credential. The server needs the account email AND the six-digit code AND this ID together,
//   locks the challenge after 5 wrong codes, and rate limits every call. The code, the email, passwords and tokens are never saved here.
// - On the web the value lives in browser session storage. That is readable by any script running in the page (for example an XSS flaw),
//   so only these four non-secret fields may ever be stored.
export type AuthChallengePurpose = "verify_email" | "reset_password";

export interface StoredAuthChallenge {
  purpose: AuthChallengePurpose;
  challenge_id: string;
  expires_at: number;
  resend_at: number;
}

/** The only storage key, and the only four fields, that may ever be persisted. */
export const AUTH_CHALLENGE_STORAGE_KEY = "health-wallet-auth-challenge-v1";
export const AUTH_CHALLENGE_FIELDS = ["challenge_id", "expires_at", "purpose", "resend_at"] as const;
export const AUTH_CHALLENGE_PURPOSES: readonly AuthChallengePurpose[] = ["verify_email", "reset_password"];
/** The server issues codes that live 5 minutes. Anything claiming to live much longer is not a value this app wrote. */
export const AUTH_CHALLENGE_MAX_LIFETIME_MS = 15 * 60 * 1000;

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const INVALID = "Saved verification details are invalid.";

/** Strict shape check: a plain object with exactly the four fields, known purpose, UUID id, safe integer times. Throws when wrong. */
export function validateAuthChallenge(value: unknown, now: number = Date.now()): StoredAuthChallenge {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(INVALID);
  const keys = Object.keys(value).sort();
  if (keys.length !== AUTH_CHALLENGE_FIELDS.length || keys.some((key, i) => key !== AUTH_CHALLENGE_FIELDS[i])) throw new Error(INVALID);
  const v = value as Record<string, unknown>;
  const limit = now + AUTH_CHALLENGE_MAX_LIFETIME_MS;
  if (
    !AUTH_CHALLENGE_PURPOSES.includes(v.purpose as AuthChallengePurpose) ||
    typeof v.challenge_id !== "string" ||
    !UUID.test(v.challenge_id) ||
    typeof v.expires_at !== "number" ||
    !Number.isSafeInteger(v.expires_at) ||
    v.expires_at <= 0 ||
    v.expires_at > limit ||
    typeof v.resend_at !== "number" ||
    !Number.isSafeInteger(v.resend_at) ||
    v.resend_at <= 0 ||
    v.resend_at > limit
  )
    throw new Error(INVALID);
  return {
    purpose: v.purpose as AuthChallengePurpose,
    challenge_id: v.challenge_id.toLowerCase(),
    expires_at: v.expires_at,
    resend_at: v.resend_at,
  };
}

/** Parses stored text. Returns null when nothing is stored OR the challenge has already expired. Throws when malformed or invalid. */
export function parseStoredAuthChallenge(raw: string | null, now: number = Date.now()): StoredAuthChallenge | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error(INVALID);
  }
  const challenge = validateAuthChallenge(value, now);
  return challenge.expires_at <= now ? null : challenge;
}

export interface TextStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * The web store, written against a minimal storage interface so it can be tested without a browser.
 * Reading removes a value that is malformed, invalid or expired, so stale metadata never lingers.
 */
export function createAuthChallengeStore(storage: () => TextStorage, clock: () => number = Date.now) {
  return {
    async read(): Promise<StoredAuthChallenge | null> {
      const area = storage();
      const raw = area.getItem(AUTH_CHALLENGE_STORAGE_KEY);
      try {
        const challenge = parseStoredAuthChallenge(raw, clock());
        if (!challenge && raw) area.removeItem(AUTH_CHALLENGE_STORAGE_KEY);
        return challenge;
      } catch (error) {
        area.removeItem(AUTH_CHALLENGE_STORAGE_KEY);
        throw error;
      }
    },
    async save(challenge: StoredAuthChallenge): Promise<void> {
      // Re-validate and copy only the four allowed fields, so extra properties on the argument can never be written.
      const clean = validateAuthChallenge(challenge, clock());
      storage().setItem(AUTH_CHALLENGE_STORAGE_KEY, JSON.stringify({
        challenge_id: clean.challenge_id,
        expires_at: clean.expires_at,
        purpose: clean.purpose,
        resend_at: clean.resend_at,
      }));
    },
    async clear(): Promise<void> {
      storage().removeItem(AUTH_CHALLENGE_STORAGE_KEY);
    },
  };
}
