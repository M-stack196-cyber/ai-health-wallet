import { useState } from "react";

export function OtpInput({
  value,
  onChange,
  disabled = false,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
}) {
  const [focused, setFocused] = useState(false);

  return (
    <div className={`otp-entry${focused ? " focused" : ""}${error ? " invalid" : ""}${disabled ? " disabled" : ""}`}>
      <div className="otp-cells" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => (
          <span
            key={index}
            className={focused && !disabled && Math.min(value.length, 5) === index ? "active" : ""}
          >
            {value[index] ?? ""}
          </span>
        ))}
      </div>
      <input
        className="otp-control"
        aria-label="Six-digit email verification code"
        aria-describedby={error ? "doctor-otp-error" : "doctor-otp-help"}
        aria-invalid={!!error}
        aria-disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value.replace(/[^0-9]/g, "").slice(0, 6))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={24}
        disabled={disabled}
      />
      {error && <span id="doctor-otp-error" className="otp-error" role="alert">{error}</span>}
    </div>
  );
}
