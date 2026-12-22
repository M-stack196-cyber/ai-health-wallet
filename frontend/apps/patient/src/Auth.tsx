// Sign in, register, verify email, recover and reset password (Sprint 2).
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type KeyboardTypeOptions,
} from "react-native";
import {
  PatientSession,
  patientApi,
  medicalNotice,
  safeMessage,
  ApiError,
  type Registration,
} from "@health-wallet/api";
import { Button, BodyText, Choices, Eyebrow, TextLink, useStyles } from "./ui";
import { Icon } from "./Icon";
import { Logo } from "./Shell";
import { AuthArt } from "./AuthArt";
import { OtpInput } from "./OtpInput";
import {
  clearAuthChallenge,
  readAuthChallenge,
  saveAuthChallenge,
} from "./authChallengeStore";
import type { AuthChallengePurpose } from "./authChallengeStore.types";
import { checkDate } from "./dates";
import { focusRing, fonts, radius, shadow, touchTarget, typeScale, useTheme } from "./theme";

export type AuthMode =
  | "Sign in"
  | "Register"
  | "Verify email"
  | "Recover password"
  | "Verify recovery code"
  | "Create new password";
const MODES: AuthMode[] = [
  "Sign in",
  "Register",
  "Recover password",
  "Verify email",
];

/** What the server really checks when an account password is created or replaced (backend/src/patients/validation.ts). */
export const PASSWORD_MIN_CHARACTERS = 15;
export const PASSWORD_MAX_CHARACTERS = 128;
const PASSWORD_MAX_BYTES = 512;
export type PasswordCheck = { key: string; text: string; state: "pending" | "ok" | "bad" };
export function passwordChecks(value: string): PasswordCheck[] {
  const chars = [...value].length;
  const bytes = new TextEncoder().encode(value).length;
  const empty = value.length === 0;
  const state = (ok: boolean): PasswordCheck["state"] => (empty ? "pending" : ok ? "ok" : "bad");
  return [
    { key: "min", text: "At least " + PASSWORD_MIN_CHARACTERS + " characters", state: state(chars >= PASSWORD_MIN_CHARACTERS) },
    {
      key: "max",
      text: "No more than " + PASSWORD_MAX_CHARACTERS + " characters",
      state: state(chars <= PASSWORD_MAX_CHARACTERS && bytes <= PASSWORD_MAX_BYTES),
    },
    {
      key: "shape",
      text: "Not blank and not one character repeated",
      // eslint-disable-next-line no-control-regex
      state: state(/\S/u.test(value) && !/^(.)\1+$/u.test(value) && !/[\u0000-\u001f\u007f]/.test(value)),
    },
  ];
}
export const passwordAcceptable = (value: string) => passwordChecks(value).every((c) => c.state === "ok");

const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) && v.trim().length <= 254;
function phoneProblem(v: string): string {
  const p = v.trim();
  if (!p) return "";
  const digits = p.replace(/\D/g, "");
  return p.length > 25 || !/^\+?[0-9 ()-]+$/.test(p) || digits.length < 7 || digits.length > 15
    ? "Enter a phone number with 7 to 15 digits. Only digits, spaces, brackets, + and - are allowed."
    : "";
}

const heading: Record<AuthMode, { title: string; lead: string }> = {
  "Sign in": { title: "Welcome back.", lead: "Sign in to see your records, ask questions about them and choose what to share." },
  Register: { title: "Register", lead: "Create your account. We will email you a code to confirm your address before you can sign in." },
  "Verify email": { title: "Verify email", lead: "Paste the code from the email we sent. You can ask for a new email below." },
  "Recover password": { title: "Recover password", lead: "Enter your email. If the account is eligible, we send a recovery email." },
  "Verify recovery code": { title: "Verify recovery code", lead: "Enter the six-digit code sent to your email. A verified code only authorizes a password reset." },
  "Create new password": { title: "Create a new password", lead: "Choose and confirm a new password. You will need to sign in again afterward." },
};

type Tone = "error" | "success" | "info";
function maskEmail(value: string): string {
  const [local = "", domain = ""] = value.trim().split("@");
  if (!local || !domain) return "your email address";
  const localPart = local.length < 3 ? local[0] + "••" : local[0] + "•••" + local.slice(-1);
  const [host = "", ...suffix] = domain.split(".");
  return localPart + "@" + (host ? host[0] + "•••" : "•••") + (suffix.length ? "." + suffix.join(".") : "");
}
function countdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return String(minutes).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

/** Message banner. Errors are announced at once; other messages politely. Icon and words, never colour alone. */
function Banner({ tone, message }: { tone: Tone; message: string }) {
  const t = useTheme();
  const look =
    tone === "error"
      ? { bg: t.dangerSoft, fg: t.danger, icon: "alertCircle" as const }
      : tone === "success"
        ? { bg: t.okSoft, fg: t.ok, icon: "checkCircle" as const }
        : { bg: t.brandSoft, fg: t.brandText, icon: "info" as const };
  return (
    <View
      accessibilityRole={tone === "error" ? "alert" : undefined}
      accessibilityLiveRegion={tone === "error" ? "assertive" : "polite"}
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        padding: 14,
        borderRadius: radius.md,
        backgroundColor: look.bg,
        borderWidth: 1,
        borderColor: look.fg + "40",
      }}
    >
      <View style={{ marginTop: 2 }}>
        <Icon name={look.icon} size={18} color={look.fg} />
      </View>
      <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: t.ink }}>{message}</Text>
    </View>
  );
}

/** A labelled text field with an inline error that screen readers announce, optional help text and a show/hide control for secrets. */
function AuthField({
  label,
  value,
  onChange,
  secret = false,
  keyboard = "default",
  autoComplete,
  error = "",
  hint,
  onEnter,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  secret?: boolean;
  keyboard?: KeyboardTypeOptions;
  autoComplete?: "email" | "name" | "tel" | "current-password" | "new-password" | "one-time-code" | "off";
  error?: string;
  hint?: string;
  onEnter?: () => void;
  maxLength?: number;
}) {
  const t = useTheme();
  const styles = useStyles();
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const slug = label.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  const errorId = "auth-err-" + slug;
  const hintId = "auth-hint-" + slug;
  const web = Platform.OS === "web";
  const webProps = web
    ? ({
        "aria-invalid": error ? true : undefined,
        "aria-describedby": [error ? errorId : "", hint ? hintId : ""].filter(Boolean).join(" ") || undefined,
      } as object)
    : {};
  const noun = label === "Complete code from email" ? "code" : "password";
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={{ justifyContent: "center" }}>
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChange}
          secureTextEntry={secret && !shown}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={autoComplete}
          keyboardType={keyboard}
          maxLength={maxLength}
          returnKeyType={onEnter ? "go" : "next"}
          onSubmitEditing={onEnter}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholderTextColor={t.ink3}
          {...webProps}
          style={[
            styles.input,
            secret && { paddingRight: 64 },
            focused && { borderColor: t.brand, ...focusRing(t, 2, true) },
            !!error && { borderColor: t.danger },
          ]}
        />
        {secret && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={(shown ? "Hide " : "Show ") + noun}
            onPress={() => setShown((s) => !s)}
            hitSlop={4}
            style={(state) => [
              {
                position: "absolute" as const,
                right: 4,
                minWidth: 52,
                minHeight: touchTarget,
                borderRadius: 10,
                alignItems: "center" as const,
                justifyContent: "center" as const,
                paddingHorizontal: 8,
                backgroundColor: (state as { hovered?: boolean }).hovered ? t.surface2 : "transparent",
              },
              (state as { focused?: boolean }).focused && focusRing(t),
            ]}
          >
            <Text style={{ fontFamily: fonts.body, fontSize: 13, fontWeight: "700", color: t.brandText }}>{shown ? "Hide" : "Show"}</Text>
          </Pressable>
        )}
      </View>
      {!!error && (
        <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
          <Icon name="alertCircle" size={14} color={t.danger} />
          <Text
            nativeID={errorId}
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
            style={{ flex: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: t.danger, fontWeight: "500" }}
          >
            {error}
          </Text>
        </View>
      )}
      {!!hint && !error && (
        <Text nativeID={hintId} style={styles.muted}>
          {hint}
        </Text>
      )}
    </View>
  );
}

/** The password rules the server enforces, ticked off as the person types. Shown as words and icons, not colour alone. */
function PasswordRules({ value }: { value: string }) {
  const t = useTheme();
  const checks = passwordChecks(value);
  return (
    <View
      accessibilityLabel="Password requirements"
      style={{ gap: 6, padding: 12, borderRadius: radius.md, backgroundColor: t.surface2 }}
    >
      {checks.map((c) => (
        <View
          key={c.key}
          accessible
          accessibilityLabel={c.text + ": " + (c.state === "ok" ? "met" : c.state === "bad" ? "not met" : "not yet")}
          style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
        >
          {c.state === "ok" ? (
            <Icon name="checkCircle" size={15} color={t.ok} />
          ) : c.state === "bad" ? (
            <Icon name="alertCircle" size={15} color={t.danger} />
          ) : (
            <View style={{ width: 15, height: 15, borderRadius: 8, borderWidth: 1.5, borderColor: t.ink3 }} />
          )}
          <Text style={{ fontFamily: fonts.body, fontSize: 13, color: c.state === "bad" ? t.danger : t.ink2 }}>{c.text}</Text>
        </View>
      ))}
      <Text style={{ fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: t.ink3, marginTop: 2 }}>
        Spaces are allowed. Your password is never trimmed or changed. There are no rules about letters, numbers or symbols, so a long phrase works well.
      </Text>
    </View>
  );
}

export function Auth({ session, onLogin }: { session: PatientSession; onLogin: () => void }) {
  const api = patientApi(session),
    [mode, setMode] = useState<AuthMode>("Sign in"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [fullName, setFullName] = useState(""),
    [dob, setDob] = useState(""),
    [sex, setSex] = useState(""),
    [phone, setPhone] = useState(""),
    [guardian, setGuardian] = useState(""),
    [token, setToken] = useState(""),
    [challengeId, setChallengeId] = useState(""),
    [challengePurpose, setChallengePurpose] = useState<AuthChallengePurpose | null>(null),
    [resetToken, setResetToken] = useState(""),
    [expiresAt, setExpiresAt] = useState(0),
    [resendAt, setResendAt] = useState(0),
    [emailEditing, setEmailEditing] = useState(false),
    [now, setNow] = useState(Date.now()),
    [restoring, setRestoring] = useState(true),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [message, setMessage] = useState<{ tone: Tone; text: string } | null>(null),
    [busy, setBusy] = useState(false);
  const styles = useStyles();
  const t = useTheme();
  // Wide windows get the brand panel beside the form; narrow ones get a compact brand header above it.
  const wide = useWindowDimensions().width >= 900;
  const locked = useRef(false);
  useEffect(() => {
    let active = true;
    void readAuthChallenge()
      .then((saved) => {
        if (!active || !saved) return;
        setChallengeId(saved.challenge_id);
        setChallengePurpose(saved.purpose);
        setExpiresAt(saved.expires_at);
        setResendAt(saved.resend_at);
        setMode(saved.purpose === "verify_email" ? "Verify email" : "Verify recovery code");
        setMessage({
          tone: "info",
          text: "Verification can resume. Enter the email address where the code was sent.",
        });
      })
      .catch(() => {
        if (active)
          setMessage({
            tone: "error",
            text: "Saved verification details could not be read. You can request a new email code.",
          });
      })
      .finally(() => {
        if (active) setRestoring(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const saveChallenge = async (
    purpose: AuthChallengePurpose,
    response: { challenge_id: string; expires_in: number; resend_after: number },
  ): Promise<boolean> => {
    const started = Date.now();
    const saved = {
      purpose,
      challenge_id: response.challenge_id,
      expires_at: started + response.expires_in * 1000,
      resend_at: started + response.resend_after * 1000,
    };
    setChallengeId(saved.challenge_id);
    setChallengePurpose(purpose);
    setExpiresAt(saved.expires_at);
    setResendAt(saved.resend_at);
    try {
      await saveAuthChallenge(saved);
    } catch {
      setMessage({
        tone: "error",
        text: "The code was requested, but verification could not be saved for restart. Keep this screen open or request another code.",
      });
      return false;
    }
    return true;
  };
  const clearSavedChallenge = async (): Promise<boolean> => {
    try {
      await clearAuthChallenge();
    } catch {
      setMessage({
        tone: "error",
        text: "Verification is complete, but saved challenge details could not be cleared from this device.",
      });
      return false;
    }
    return true;
  };
  const clear = (key: string, v: string) => {
    if (errors[key]) setErrors((e) => ({ ...e, [key]: "" }));
    return v;
  };

  async function run(fn: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setMessage({ tone: "error", text: safeMessage(e) });
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const switchMode = (m: AuthMode) => {
    setMode(m);
    setErrors({});
    setPassword("");
    setConfirmPassword("");
    setToken("");
    setResetToken("");
    setEmailEditing(false);
    if (
      (m === "Verify email" && challengePurpose === "verify_email") ||
      (m === "Verify recovery code" && challengePurpose === "reset_password")
    ) {
      // Keep the associated challenge when returning to its matching verification step.
    } else if (m === "Verify email" || m === "Verify recovery code") {
      setChallengeId("");
    }
    setMessage(null);
  };

  /** Checks what can be checked before sending. The server remains the authority and repeats every check. */
  function validate(): Record<string, string> {
    const found: Record<string, string> = {};
    const needEmail = () => {
      if (!email.trim()) found.email = "Enter your email address.";
      else if (!looksLikeEmail(email)) found.email = "Enter a valid email address, for example name@example.com.";
    };
    const needToken = () => {
      if (!/^[0-9]{6}$/.test(token.trim())) found.token = "Enter the six-digit code from the email.";
    };
    const needNewPassword = () => {
      if (!password) found.password = "Choose a password.";
      else if (!passwordAcceptable(password)) found.password = "This password does not meet the requirements listed below.";
      if (!confirmPassword) found.confirmPassword = "Confirm your new password.";
      else if (password !== confirmPassword) found.confirmPassword = "The passwords do not match.";
    };
    if (mode === "Sign in") {
      needEmail();
      if (!password) found.password = "Enter your password.";
    } else if (mode === "Register") {
      needEmail();
      if (!fullName.trim()) found.fullName = "Enter your full name.";
      else if ([...fullName.trim()].length > 120) found.fullName = "Use 120 characters or fewer.";
      const birth = checkDate(dob, "birth");
      if (birth.error) found.dob = birth.error;
      const phoneError = phoneProblem(phone);
      if (phoneError) found.phone = phoneError;
      if (guardian.trim() && !looksLikeEmail(guardian)) found.guardian = "Enter a valid guardian email address, or leave it empty.";
      needNewPassword();
    } else if (mode === "Verify email" || mode === "Verify recovery code") {
      needEmail();
      needToken();
    }
    else if (mode === "Recover password") needEmail();
    else if (mode === "Create new password") {
      needNewPassword();
    }
    return found;
  }

  async function submit() {
    if (busy || restoring) return;
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) {
      setMessage({ tone: "error", text: "Please check the highlighted fields and try again." });
      return;
    }
    await run(async () => {
      if (mode === "Sign in") {
        await session.login(email, password);
        setPassword("");
        // Signing in ends any half-finished verification, so its saved metadata cannot outlive it or carry to another account.
        await clearAuthChallenge().catch(() => undefined);
        onLogin();
      } else if (mode === "Register") {
        const birth = checkDate(dob, "birth");
        const input: Registration = {
          full_name: fullName,
          email,
          password,
          ...(dob ? { date_of_birth: birth.value } : {}),
          ...(sex ? { sex_gender: sex } : {}),
          ...(phone ? { phone_number: phone } : {}),
          ...(guardian ? { pending_guardian_email: guardian } : {}),
        };
        const challenge = await api.register(input);
        setEmail(email.trim().toLowerCase());
        const saved = await saveChallenge("verify_email", challenge);
        setPassword("");
        setConfirmPassword("");
        setMode("Verify email");
        if (saved) setMessage({ tone: "success", text: "Registration received. Complete email verification before signing in." });
      } else if (mode === "Verify email") {
        try {
          await api.verifyEmailOtp(email, challengeId, token.trim());
        } catch (error) {
          if (
            error instanceof ApiError &&
            ["VERIFICATION_CHALLENGE_EXPIRED", "VERIFICATION_CHALLENGE_EXHAUSTED"].includes(error.code)
          ) {
            setToken("");
          }
          if (error instanceof ApiError)
            setErrors((previous) => ({ ...previous, token: safeMessage(error) }));
          throw error;
        }
        setToken("");
        setChallengeId("");
        setChallengePurpose(null);
        setExpiresAt(0);
        setResendAt(0);
        const cleared = await clearSavedChallenge();
        setMode("Sign in");
        if (cleared) setMessage({ tone: "success", text: "Email verified. You can now sign in." });
      } else if (mode === "Recover password") {
        const challenge = await api.forgot(email);
        const saved = await saveChallenge("reset_password", challenge);
        setToken("");
        setMode("Verify recovery code");
        if (saved) setMessage({ tone: "info", text: "If the email is eligible and verified, a recovery email will be sent." });
      } else if (mode === "Verify recovery code") {
        let authorization: Awaited<ReturnType<typeof api.verifyPasswordResetOtp>>;
        try {
          authorization = await api.verifyPasswordResetOtp(email, challengeId, token.trim());
        } catch (error) {
          if (
            error instanceof ApiError &&
            ["VERIFICATION_CHALLENGE_EXPIRED", "VERIFICATION_CHALLENGE_EXHAUSTED"].includes(error.code)
          ) {
            setToken("");
          }
          if (error instanceof ApiError)
            setErrors((previous) => ({ ...previous, token: safeMessage(error) }));
          throw error;
        }
        setResetToken(authorization.reset_token);
        setExpiresAt(Date.now() + authorization.expires_in * 1000);
        setToken("");
        setChallengeId("");
        setChallengePurpose(null);
        setResendAt(0);
        const cleared = await clearSavedChallenge();
        setMode("Create new password");
        if (cleared) setMessage({ tone: "success", text: "Code verified. Create a new password to finish recovery." });
      } else if (mode === "Create new password") {
        if (!resetToken) {
          setMode("Recover password");
          setMessage({ tone: "error", text: "Reset authorization is unavailable. Start a new recovery request." });
          return;
        }
        try {
          await session.resetWithSession(resetToken, password);
        } catch (error) {
          if (error instanceof ApiError && error.code === "INVALID_AUTHORIZATION") {
            setResetToken("");
            setPassword("");
            setConfirmPassword("");
            setToken("");
            setMode("Recover password");
            setMessage({
              tone: "error",
              text: "This reset authorization expired or was already used. Start a new recovery request.",
            });
            return;
          }
          throw error;
        }
        setResetToken("");
        setToken("");
        setChallengeId("");
        setPassword("");
        setConfirmPassword("");
        setExpiresAt(0);
        setMode("Sign in");
        setMessage({ tone: "success", text: "Password reset. All previous sessions are invalid. Sign in again." });
      }
    });
  }

  const submitTitle = mode === "Recover password" ? "Send recovery email" : mode;
  const h = heading[mode];
  const newPassword = mode === "Register" || mode === "Create new password";
  const verifying = mode === "Verify email" || mode === "Verify recovery code";
  const codeExpired = expiresAt > 0 && now >= expiresAt;
  const resendWait = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const expiryWait = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  const web = Platform.OS === "web";
  const showEmailField =
    mode === "Sign in" ||
    mode === "Register" ||
    mode === "Recover password" ||
    (verifying && (emailEditing || !email));
  useEffect(() => {
    if (verifying && codeExpired && token) {
      setToken("");
      setErrors((previous) => ({
        ...previous,
        token: "This code has expired. Request a new email code.",
      }));
    }
  }, [codeExpired, token, verifying]);

  const form = (
    <View role="main" style={{ width: "100%", maxWidth: 440, alignSelf: "center", gap: 20 }}>
      {!wide && (
        <View style={{ alignItems: "flex-start" }}>
          <Logo />
        </View>
      )}
      <View
        style={[
          { gap: 16, padding: wide ? 0 : 20, borderRadius: radius.xl },
          !wide && { backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, ...shadow(t) },
        ]}
      >
        <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
          <Eyebrow>YOUR RECORDS. YOUR CONTROL.</Eyebrow>
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: fonts.display,
              fontSize: wide ? typeScale.h1.fontSize + 4 : typeScale.h1.fontSize,
              lineHeight: wide ? 40 : typeScale.h1.lineHeight,
              fontWeight: "600",
              letterSpacing: -0.6,
              color: t.ink,
            }}
          >
            {h.title}
          </Text>
          <BodyText muted>{h.lead}</BodyText>
        </View>

        {message && <Banner tone={message.tone} message={message.text} />}

        {mode !== "Sign in" && mode !== "Register" && mode !== "Recover password" && (
          <Eyebrow>
            {mode === "Verify email"
              ? "EMAIL VERIFICATION"
              : mode === "Verify recovery code"
                ? "PASSWORD RECOVERY · STEP 2 OF 3"
                : "PASSWORD RECOVERY · STEP 3 OF 3"}
          </Eyebrow>
        )}
        {showEmailField && (
          <AuthField
            label="Email"
            value={email}
            onChange={(v) => setEmail(clear("email", v))}
            keyboard="email-address"
            autoComplete="email"
            error={errors.email}
            hint={verifying ? "Use the same address where the code was sent." : undefined}
            onEnter={mode === "Register" ? undefined : () => void submit()}
          />
        )}
        {mode === "Register" && (
          <>
            <AuthField label="Full name" value={fullName} onChange={(v) => setFullName(clear("fullName", v))} autoComplete="name" error={errors.fullName} />
            <AuthField
              label="Date of birth (e.g. 2026-11-09 or 9/11/2026)"
              value={dob}
              onChange={(v) => setDob(clear("dob", v))}
              error={errors.dob}
              hint="Optional."
            />
            <Choices
              label="Sex / gender (optional)"
              value={sex}
              values={{ female: "Female", male: "Male", other: "Other", prefer_not_to_say: "Prefer not to say" }}
              onChange={setSex}
            />
            <AuthField
              label="Phone (optional)"
              value={phone}
              onChange={(v) => setPhone(clear("phone", v))}
              keyboard="phone-pad"
              autoComplete="tel"
              error={errors.phone}
            />
            <AuthField
              label="Guardian email (optional)"
              value={guardian}
              onChange={(v) => setGuardian(clear("guardian", v))}
              keyboard="email-address"
              error={errors.guardian}
              hint="After you verify your email, this person is invited to be your guardian. A guardian does not get access to your records."
            />
          </>
        )}
        {verifying && (
          <>
            <OtpInput
              label="Six-digit code"
              value={token}
              onChange={(v) => setToken(clear("token", v))}
              disabled={busy || restoring || codeExpired}
              error={errors.token || (codeExpired ? "This code has expired. Request a new email code." : undefined)}
              hint="Enter or paste all six digits. Leading zeroes are valid."
            />
            <View accessibilityLiveRegion="polite" style={{ gap: 5 }}>
              <BodyText muted>
                {email
                  ? `Code sent to ${maskEmail(email)} if eligible.`
                  : "Enter the email address where the code was sent."}
              </BodyText>
              <BodyText muted>
                {expiresAt > 0
                  ? codeExpired
                    ? "This code has expired."
                    : `Code expires in ${countdown(expiryWait)}.`
                  : "Request an email code to begin verification."}
              </BodyText>
            </View>
            <View style={{ alignSelf: "flex-start", minHeight: touchTarget, justifyContent: "center" }}>
              <TextLink
                title="Change email"
                disabled={busy || restoring}
                onPress={() => {
                  if (mode === "Verify recovery code") {
                    setMode("Recover password");
                    setChallengeId("");
                    setChallengePurpose(null);
                    setExpiresAt(0);
                    setResendAt(0);
                    setEmailEditing(true);
                    void clearSavedChallenge();
                  } else {
                    setEmailEditing(true);
                    setMessage({
                      tone: "info",
                      text: "The verification code remains bound to the email used at registration. Use Register to create an account with a corrected address.",
                    });
                  }
                  setToken("");
                  setErrors({});
                }}
              />
            </View>
            {!email && (
              <BodyText muted>
                Your email is not stored with the challenge. Enter the same address used when the code was requested.
              </BodyText>
            )}
          </>
        )}
        {(mode === "Sign in" || newPassword) && (
          <AuthField
            label={mode === "Create new password" ? "New password" : "Password"}
            value={password}
            onChange={(v) => setPassword(clear("password", v))}
            secret
            autoComplete={mode === "Sign in" ? "current-password" : "new-password"}
            error={errors.password}
            onEnter={mode === "Register" ? undefined : () => void submit()}
          />
        )}
        {newPassword && (
          <AuthField
            label={mode === "Register" ? "Confirm password" : "Confirm new password"}
            value={confirmPassword}
            onChange={(v) => setConfirmPassword(clear("confirmPassword", v))}
            secret
            autoComplete="new-password"
            error={errors.confirmPassword}
            onEnter={() => void submit()}
          />
        )}
        {newPassword && <PasswordRules value={password} />}
        {mode === "Create new password" && (
          <View accessibilityLiveRegion="polite">
            <BodyText muted>
              {now >= expiresAt
                ? "Reset authorization expired. Start a new recovery request."
                : `Password reset authorization expires in ${countdown(Math.max(0, Math.ceil((expiresAt - now) / 1000)))}. Keep this screen open; it is not saved.`}
            </BodyText>
          </View>
        )}

        {(busy || restoring) && (
          <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <ActivityIndicator color={t.brand} />
            <BodyText>{restoring ? "Restoring verification…" : "Working securely…"}</BodyText>
          </View>
        )}
        <Button
          title={submitTitle}
          disabled={
            busy ||
            restoring ||
            (verifying && (!challengeId || codeExpired)) ||
            (mode === "Create new password" && (!resetToken || now >= expiresAt))
          }
          onPress={() => void submit()}
        />

        {verifying && (
          <View style={{ gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.line }}>
            <BodyText muted>Did not get the email? Check your spam folder. Codes are never saved on this device.</BodyText>
            <BodyText muted>
              {resendWait > 0 ? `You can request another code in ${countdown(resendWait)}.` : "You can request another code now."}
            </BodyText>
            <Button
              title={resendWait > 0 ? `Resend code · ${countdown(resendWait)}` : "Resend code"}
              secondary
              disabled={busy || restoring || resendWait > 0}
              onPress={() => {
                if (!looksLikeEmail(email)) {
                setErrors({ email: "Enter the email address associated with this request." });
                  return;
                }
                setErrors({});
                void run(async () => {
                  const previous = challengeId;
                  const purpose = mode === "Verify email" ? "verify_email" : "reset_password";
                  const challenge = await api.resend(email, challengeId || undefined, purpose);
                  if (challenge.challenge_id !== previous) {
                    setToken("");
                    setErrors({});
                  }
                  const saved = await saveChallenge(purpose, challenge);
                  if (saved)
                    setMessage({
                      tone: "info",
                      text: "If eligible, an email will be sent. Follow the countdown before requesting another.",
                    });
                });
              }}
            />
          </View>
        )}
      </View>

      <View style={[styles.linkBar, { justifyContent: wide ? "flex-start" : "center" }]}>
        {MODES.filter((m) => m !== mode).map((m) => (
          <TextLink key={m} title={m} disabled={busy || restoring} onPress={() => switchMode(m)} />
        ))}
      </View>

      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
        <View style={{ marginTop: 2 }}>
          <Icon name="lock" size={15} color={t.ink3} />
        </View>
        <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: t.ink3 }}>
          {web
            ? "Your sign-in is kept in this page's memory only. It ends when you reload or close the page."
            : "Your sign-in is kept in secure storage on this device."}
        </Text>
      </View>
      <Text style={{ fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: t.ink3 }}>{medicalNotice}</Text>
    </View>
  );

  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: t.bg }}>
      {wide && <AuthArt />}
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          padding: wide ? 48 : 16,
          paddingBottom: 45,
          backgroundColor: wide ? t.surface : t.bg,
        }}
      >
        {form}
      </ScrollView>
    </View>
  );
}
