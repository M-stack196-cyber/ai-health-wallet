// Security tests for the one approved browser-storage exception: pending email-code challenge metadata (R8-BUILD-02 allows only this).
// They exercise the shared store logic with an in-memory storage and a fake clock, so no browser or network is involved.
import {
  AUTH_CHALLENGE_FIELDS,
  AUTH_CHALLENGE_MAX_LIFETIME_MS,
  AUTH_CHALLENGE_STORAGE_KEY,
  createAuthChallengeStore,
  parseStoredAuthChallenge,
  type StoredAuthChallenge,
  type TextStorage,
} from "./authChallengeStore.types";

const NOW = 1_800_000_000_000;
const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const good = (over: Partial<StoredAuthChallenge> = {}): StoredAuthChallenge => ({
  purpose: "verify_email",
  challenge_id: ID,
  expires_at: NOW + 300_000,
  resend_at: NOW + 60_000,
  ...over,
});

function memory() {
  const data = new Map<string, string>();
  const area: TextStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
  return { data, area };
}
const make = () => {
  const m = memory();
  let clock = NOW;
  return { ...m, store: createAuthChallengeStore(() => m.area, () => clock), tick: (ms: number) => (clock += ms) };
};

describe("approved auth challenge storage", () => {
  test("ACS-01 stores exactly four fields under the one approved key", async () => {
    const { store, data } = make();
    await store.save(good());
    expect([...data.keys()]).toEqual([AUTH_CHALLENGE_STORAGE_KEY]);
    expect(AUTH_CHALLENGE_STORAGE_KEY).toBe("health-wallet-auth-challenge-v1");
    const stored = JSON.parse(data.get(AUTH_CHALLENGE_STORAGE_KEY)!);
    expect(Object.keys(stored).sort()).toEqual([...AUTH_CHALLENGE_FIELDS]);
    expect(stored).toEqual({ challenge_id: ID, expires_at: NOW + 300_000, purpose: "verify_email", resend_at: NOW + 60_000 });
    expect(await store.read()).toEqual(good());
  });

  test("ACS-02 sensitive fields on the argument are never written", async () => {
    const { store, data } = make();
    const dirty = { ...good(), email: "a@example.invalid", otp: "123456", token: "t", password: "p", access_token: "a", refresh_token: "r", reset_token: "x", patient: { name: "n" } };
    await expect(store.save(dirty as unknown as StoredAuthChallenge)).rejects.toThrow("Saved verification details are invalid.");
    expect(data.size).toBe(0);
    // a valid challenge that also carries an extra property is rejected outright, not trimmed
    const mixed = Object.assign(good(), { email: "a@example.invalid" });
    await expect(store.save(mixed)).rejects.toThrow();
    expect(data.size).toBe(0);
    await store.save(good());
    // the purpose value "verify_email" legitimately contains the word email; everything else must be free of sensitive words
    const text = data.get(AUTH_CHALLENGE_STORAGE_KEY)!.replace("verify_email", "");
    for (const word of ["email", "otp", "token", "password", "refresh", "access", "guardian", "patient", "@"]) expect(text).not.toContain(word);
  });

  test("ACS-03 only known purposes are accepted, and each save replaces the previous challenge", async () => {
    const { store, data } = make();
    await expect(store.save(good({ purpose: "doctor_share_otp" as never }))).rejects.toThrow();
    await expect(store.save(good({ purpose: "guardian_invitation" as never }))).rejects.toThrow();
    await store.save(good({ purpose: "verify_email" }));
    await store.save(good({ purpose: "reset_password", challenge_id: "11111111-2222-4333-8444-555555555555" }));
    expect(data.size).toBe(1);
    expect(await store.read()).toMatchObject({ purpose: "reset_password", challenge_id: "11111111-2222-4333-8444-555555555555" });
  });

  const bad: [string, unknown][] = [
    ["plain text", "not json"],
    ["JSON null", null],
    ["a JSON array", [good()]],
    ["a JSON string", "x"],
    ["an extra email field", { ...good(), email: "a@example.invalid" }],
    ["an extra otp field", { ...good(), otp: "123456" }],
    ["a missing field", { purpose: "verify_email", challenge_id: ID, expires_at: NOW + 1000 }],
    ["an unknown purpose", { ...good(), purpose: "doctor_share_otp" }],
    ["a malformed id", { ...good(), challenge_id: "not-a-uuid" }],
    ["an id with trailing text", { ...good(), challenge_id: ID + "x" }],
    ["a string time", { ...good(), expires_at: String(NOW + 1000) }],
    ["a fractional time", { ...good(), resend_at: NOW + 0.5 }],
    ["a zero time", { ...good(), expires_at: 0 }],
    ["a negative time", { ...good(), resend_at: -5 }],
    ["an expiry far beyond the server lifetime", { ...good(), expires_at: NOW + AUTH_CHALLENGE_MAX_LIFETIME_MS + 1 }],
    ["a resend time far in the future", { ...good(), resend_at: NOW + AUTH_CHALLENGE_MAX_LIFETIME_MS + 1 }],
  ];
  test.each(bad)("ACS-04 rejects %s and removes it", async (_name, value) => {
    const { store, data } = make();
    data.set(AUTH_CHALLENGE_STORAGE_KEY, typeof value === "string" && value === "not json" ? value : JSON.stringify(value));
    await expect(store.read()).rejects.toThrow("Saved verification details are invalid.");
    expect(data.has(AUTH_CHALLENGE_STORAGE_KEY)).toBe(false);
  });

  test("ACS-05 an expired challenge is not restored and is removed", async () => {
    const { store, data, tick } = make();
    await store.save(good());
    expect(await store.read()).not.toBeNull();
    tick(300_000);
    expect(await store.read()).toBeNull();
    expect(data.has(AUTH_CHALLENGE_STORAGE_KEY)).toBe(false);
    expect(parseStoredAuthChallenge(JSON.stringify(good({ expires_at: NOW - 1 })), NOW)).toBeNull();
  });

  test("ACS-06 nothing stored reads as null, and clear removes the value", async () => {
    const { store, data } = make();
    expect(await store.read()).toBeNull();
    await store.save(good());
    await store.clear();
    expect(data.size).toBe(0);
    expect(await store.read()).toBeNull();
    await expect(store.clear()).resolves.toBeUndefined();
  });

  test("ACS-07 the id is normalised to lower case", async () => {
    const { store } = make();
    await store.save(good({ challenge_id: ID.toUpperCase() }));
    expect((await store.read())?.challenge_id).toBe(ID);
  });

  test("ACS-08 no console output while saving, reading, rejecting or clearing", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) => jest.spyOn(console, level).mockImplementation(() => undefined));
    const { store, data } = make();
    await store.save(good());
    await store.read();
    data.set(AUTH_CHALLENGE_STORAGE_KEY, "{bad");
    await store.read().catch(() => undefined);
    await store.clear();
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });
});
