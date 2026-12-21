export type AuthChallengePurpose = "verify_email" | "reset_password";

export interface StoredAuthChallenge {
  purpose: AuthChallengePurpose;
  challenge_id: string;
  expires_at: number;
  resend_at: number;
}

export function parseStoredAuthChallenge(raw: string | null): StoredAuthChallenge | null {
  if (!raw) return null;
  let value: Partial<StoredAuthChallenge>;
  try {
    value = JSON.parse(raw) as Partial<StoredAuthChallenge>;
  } catch {
    throw new Error("Saved verification details are invalid.");
  }
  if (
    (value.purpose !== "verify_email" && value.purpose !== "reset_password") ||
    typeof value.challenge_id !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value.challenge_id) ||
    typeof value.expires_at !== "number" ||
    !Number.isSafeInteger(value.expires_at) ||
    typeof value.resend_at !== "number" ||
    !Number.isSafeInteger(value.resend_at)
  )
    throw new Error("Saved verification details are invalid.");
  return {
    purpose: value.purpose,
    challenge_id: value.challenge_id.toLowerCase(),
    expires_at: value.expires_at,
    resend_at: value.resend_at,
  };
}
