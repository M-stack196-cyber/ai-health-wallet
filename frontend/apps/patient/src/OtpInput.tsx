import { useState } from "react";
import {
  Platform,
  Text,
  TextInput,
  View,
} from "react-native";
import { fonts, radius, touchTarget, useTheme } from "./theme";

export function OtpInput({
  label,
  value,
  onChange,
  disabled = false,
  error,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  hint?: string;
}) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const errorId = "otp-error";
  const hintId = "otp-hint";
  const webProps =
    Platform.OS === "web"
      ? ({
          "aria-invalid": !!error,
          "aria-describedby": error ? errorId : hint ? hintId : undefined,
        } as object)
      : {};

  return (
    <View style={{ gap: 7 }}>
      <Text style={{ fontFamily: fonts.body, fontSize: 13.5, fontWeight: "700", color: t.ink }}>
        {label}
      </Text>
      <View
        style={{
          position: "relative",
          width: "100%",
          flexDirection: "row",
          gap: 6,
          opacity: disabled ? 0.55 : 1,
        }}
      >
        {Array.from({ length: 6 }, (_, index) => {
          const active = focused && !disabled && Math.min(value.length, 5) === index;
          return (
            <View
              key={index}
              testID="otp-digit"
              accessible={false}
              style={{
                flex: 1,
                minWidth: 0,
                height: Math.max(50, touchTarget + 6),
                alignItems: "center",
                justifyContent: "center",
                borderWidth: active || error ? 2 : 1,
                borderColor: error ? t.danger : active ? t.brand : t.lineStrong,
                borderRadius: radius.md,
                backgroundColor: t.surface2,
              }}
            >
              <Text
                accessible={false}
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 21,
                  fontWeight: "600",
                  color: t.ink,
                }}
              >
                {value[index] ?? ""}
              </Text>
            </View>
          );
        })}
        <TextInput
          accessibilityLabel={label + ", six digits"}
          accessibilityHint={error ?? hint ?? "Enter or paste the six-digit code. Leading zeroes are allowed."}
          accessibilityState={{ disabled }}
          value={value}
          onChangeText={(text) => onChange(text.replace(/[^0-9]/g, "").slice(0, 6))}
          editable={!disabled}
          keyboardType="number-pad"
          inputMode="numeric"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={24}
          autoCapitalize="none"
          autoCorrect={false}
          selectionColor="transparent"
          caretHidden
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          {...webProps}
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 2,
            width: "100%",
            height: Math.max(50, touchTarget + 6),
            opacity: 0.015,
            color: "transparent",
            backgroundColor: "transparent",
            padding: 0,
            borderWidth: 0,
          }}
        />
      </View>
      {!!error && (
        <Text
          nativeID={errorId}
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={{ fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: t.danger }}
        >
          {error}
        </Text>
      )}
      {!error && !!hint && (
        <Text nativeID={hintId} style={{ fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: t.ink3 }}>
          {hint}
        </Text>
      )}
    </View>
  );
}
