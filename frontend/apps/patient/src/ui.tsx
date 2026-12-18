import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import type { Category } from "@health-wallet/api";
import {
  focusRing,
  fonts,
  radius,
  shadow,
  touchTarget,
  useTheme,
  type Theme,
} from "./theme";
import { Icon, type IconName } from "./Icon";
import { categoryLook } from "./format";

// Light-theme colours as plain values. Kept as one literal block on purpose: tests/r8.quality.ts reads it to check
// the 4.5:1 contrast of text on both backgrounds. The full light and dark palettes live in theme.ts (same hex values).
export const palette = {
  ink: "#10241D",
  muted: "#465A53",
  green: "#1C6A55",
  background: "#F2F6F4",
  line: "#DAE4DF",
  paper: "#FFFFFF",
  amber: "#995200",
};

function makeStyles(t: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.bg },
    body: { padding: 22, gap: 16, paddingBottom: 45 },
    brand: {
      fontFamily: fonts.display,
      fontSize: 22,
      fontWeight: "700",
      color: t.brandText,
      letterSpacing: -0.4,
    },
    eyebrow: {
      fontFamily: fonts.body,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 1.1,
      color: t.ink3,
      textTransform: "uppercase",
    },
    title: {
      fontFamily: fonts.display,
      fontSize: 30,
      lineHeight: 34,
      fontWeight: "600",
      color: t.ink,
      letterSpacing: -0.5,
    },
    text: {
      fontFamily: fonts.body,
      fontSize: 15,
      lineHeight: 23,
      color: t.ink,
    },
    muted: {
      fontFamily: fonts.body,
      fontSize: 13,
      lineHeight: 20,
      color: t.ink2,
    },
    card: {
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.line,
      borderRadius: radius.lg,
      padding: 20,
      gap: 12,
      ...shadow(t),
    },
    row: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
      alignItems: "center",
    },
    input: {
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.lineStrong,
      borderRadius: radius.md,
      paddingHorizontal: 14,
      paddingVertical: 12,
      color: t.ink,
      minHeight: 48,
      fontFamily: fonts.body,
      fontSize: 16,
    },
    label: {
      fontFamily: fonts.body,
      fontSize: 14,
      fontWeight: "600",
      color: t.ink,
      marginBottom: 6,
    },
    button: {
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: "transparent",
      paddingHorizontal: 18,
      minHeight: touchTarget,
      justifyContent: "center",
      alignItems: "center",
    },
    buttonText: { fontFamily: fonts.body, fontWeight: "600", fontSize: 15 },
    notice: {
      backgroundColor: t.highSoft,
      borderWidth: 1,
      borderColor: t.lineStrong,
      padding: 14,
      borderRadius: radius.md,
    },
    authContent: {
      flexGrow: 1,
      justifyContent: "center",
      padding: 22,
      paddingBottom: 45,
    },
    authWrap: { width: "100%", maxWidth: 420, alignSelf: "center", gap: 20 },
    authForm: { gap: 14 },
    authHeader: { gap: 6, marginBottom: 4 },
    linkBar: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      columnGap: 18,
      rowGap: 8,
    },
    fieldError: {
      fontFamily: fonts.body,
      fontSize: 13,
      lineHeight: 18,
      color: t.danger,
      marginTop: 6,
      fontWeight: "500",
    },
    link: {
      fontFamily: fonts.body,
      fontSize: 14,
      fontWeight: "600",
      color: t.brandText,
    },
    divider: {
      borderBottomWidth: 1,
      borderColor: t.line,
      paddingBottom: 14,
      marginBottom: 5,
    },
    // Choices
    chip: {
      minHeight: touchTarget,
      paddingHorizontal: 14,
      paddingVertical: 8,
      justifyContent: "center",
      borderRadius: 999,
      borderWidth: 1,
      borderColor: t.lineStrong,
      backgroundColor: t.surface,
    },
    chipSelected: { backgroundColor: t.ink, borderColor: t.ink },
    chipText: {
      fontFamily: fonts.body,
      fontSize: 14,
      fontWeight: "600",
      color: t.ink2,
    },
    chipTextSelected: { color: t.bg },
    segmented: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 4,
      padding: 4,
      borderRadius: radius.md,
      backgroundColor: t.surface2,
      borderWidth: 1,
      borderColor: t.line,
      alignSelf: "flex-start",
    },
    segment: {
      minHeight: touchTarget,
      paddingHorizontal: 14,
      justifyContent: "center",
      alignItems: "center",
      flexDirection: "row",
      gap: 6,
      borderRadius: 9,
    },
    segmentSelected: { backgroundColor: t.surface, ...shadow(t) },
    segmentText: {
      fontFamily: fonts.body,
      fontSize: 15,
      fontWeight: "600",
      color: t.ink2,
    },
    segmentTextSelected: { color: t.ink },
    // Pill
    pill: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      paddingHorizontal: 9,
      paddingVertical: 2,
      borderRadius: 999,
    },
    pillText: { fontFamily: fonts.body, fontSize: 12, fontWeight: "700" },
    // Side sheet
    sheetRoot: {
      flex: 1,
      flexDirection: "row",
      justifyContent: "flex-end",
      backgroundColor: t.scrim,
    },
    sheet: {
      width: "100%",
      maxWidth: 560,
      backgroundColor: t.surface,
      ...shadow(t, "lg"),
    },
    sheetHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      padding: 20,
      borderBottomWidth: 1,
      borderColor: t.line,
    },
    sheetTitle: {
      flex: 1,
      fontFamily: fonts.display,
      fontSize: 20,
      lineHeight: 25,
      fontWeight: "600",
      color: t.ink,
    },
    sheetBody: { padding: 20, gap: 22 },
  });
}

// The two themes are fixed objects, so each stylesheet is built once.
const sheets = new Map<Theme, ReturnType<typeof makeStyles>>();
/** The stylesheet for the active theme (light or dark). Call it inside a component. */
export function useStyles() {
  const t = useTheme();
  return useMemo(() => {
    let sheet = sheets.get(t);
    if (!sheet) sheets.set(t, (sheet = makeStyles(t)));
    return sheet;
  }, [t]);
}

type Variant =
  "primary" | "secondary" | "soft" | "ghost" | "danger" | "dangerGhost";
function variantColours(t: Theme, v: Variant) {
  switch (v) {
    case "secondary":
      return {
        bg: t.surface,
        hover: t.surface2,
        fg: t.ink,
        border: t.lineStrong,
      };
    case "soft":
      return {
        bg: t.brandSoft,
        hover: t.surface3,
        fg: t.brandText,
        border: "transparent",
      };
    case "ghost":
      return {
        bg: "transparent",
        hover: t.surface2,
        fg: t.ink2,
        border: "transparent",
      };
    case "danger":
      return {
        bg: t.danger,
        hover: t.danger,
        fg: "#FFFFFF",
        border: "transparent",
      };
    case "dangerGhost":
      // Outline in a softened red; the hover fill is the reference's danger-soft.
      return {
        bg: "transparent",
        hover: t.dangerSoft,
        fg: t.danger,
        border: t.danger + "59",
      };
    default:
      return {
        bg: t.brand,
        hover: t.brandHover,
        fg: t.brandInk,
        border: "transparent",
      };
  }
}
type PressState = { pressed: boolean; hovered?: boolean; focused?: boolean };

export function TextLink({
  title,
  onPress,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const t = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      style={(state) => [
        // 44px minimum effective touch target while keeping inline text clean.
        { minHeight: touchTarget, justifyContent: "center" as const },
        disabled && { opacity: 0.5 },
        (state as PressState).focused && focusRing(t),
      ]}
    >
      {(state) => (
        <Text
          style={[
            styles.link,
            (state as PressState).hovered && {
              textDecorationLine: "underline" as const,
            },
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}
/** A panel: white (dark: raised) surface with a thin border, rounded corners and a soft shadow. */
export function Card({
  children,
  flush = false,
  edge,
}: {
  children: ReactNode;
  flush?: boolean;
  /** Border colour override, for example a soft red around the account-deletion card. */
  edge?: string;
}) {
  const styles = useStyles();
  return (
    <View
      style={[
        styles.card,
        flush && { padding: 0, gap: 0, overflow: "hidden" },
        !!edge && { borderColor: edge },
      ]}
    >
      {children}
    </View>
  );
}

export function BodyText({
  children,
  muted = false,
}: {
  children: ReactNode;
  muted?: boolean;
}) {
  const styles = useStyles();
  return <Text style={muted ? styles.muted : styles.text}>{children}</Text>;
}
/** Small uppercase label above a block of content. */
export function Eyebrow({
  children,
  strong = false,
}: {
  children: ReactNode;
  /** Use on a tinted panel, where the default grey would be too faint. */
  strong?: boolean;
}) {
  const styles = useStyles();
  const t = useTheme();
  return (
    <Text style={[styles.eyebrow, strong && { color: t.ink2 }]}>
      {children}
    </Text>
  );
}
/** Page title in the display font. */
export function Title({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <Text accessibilityRole="header" style={styles.title}>
      {children}
    </Text>
  );
}
/** Bold 16px sentence-case card title for right-rail and secondary cards. */
export function CardTitle({
  children,
  color,
}: {
  children: ReactNode;
  color?: string;
}) {
  const t = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={{
        fontFamily: fonts.body,
        fontSize: 16,
        fontWeight: "700",
        color: color ?? t.ink,
      }}
    >
      {children}
    </Text>
  );
}
export function Button({
  title,
  onPress,
  disabled = false,
  secondary = false,
  variant,
  icon,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  /** Older shorthand: the quieter button. New code can pass `variant` instead. */
  secondary?: boolean;
  variant?: Variant;
  icon?: IconName;
  /** A longer, distinct name for screen readers when several buttons show the same short title. */
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  const styles = useStyles();
  const colours = variantColours(
    t,
    variant ?? (secondary ? "secondary" : "primary"),
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={(state) => {
        const s = state as PressState;
        return [
          styles.button,
          {
            backgroundColor: colours.bg,
            borderColor: colours.border,
            flexDirection: "row" as const,
            gap: 8,
          },
          // Hover (web) and press feedback.
          !disabled &&
            (s.hovered || s.pressed) && { backgroundColor: colours.hover },
          s.pressed && !disabled && { transform: [{ scale: 0.98 }] },
          s.focused && focusRing(t),
          disabled && { opacity: 0.45 },
        ];
      }}
    >
      {!!icon && <Icon name={icon} size={16} color={colours.fg} />}
      <Text style={[styles.buttonText, { color: colours.fg, flexShrink: 1, textAlign: "center" }]}>{title}</Text>
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChange,
  secret = false,
  keyboard = "default",
  multiline = false,
  placeholder,
  error = "",
  hideLabel = false,
  readOnly = false,
  maxLength,
  onEnter,
  minHeight,
  leadingIcon,
  trailingIcon,
  autoFocus = false,
  accessibilityLabel,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  secret?: boolean;
  keyboard?: KeyboardTypeOptions;
  multiline?: boolean;
  placeholder?: string;
  error?: string;
  /** Keep the label for screen readers but do not draw it (for example a search bar). */
  hideLabel?: boolean;
  /** Shown as a field but not editable, for example the account email. */
  readOnly?: boolean;
  maxLength?: number;
  /** Web only: called when Enter is pressed without Shift (Shift+Enter still adds a new line). */
  onEnter?: () => void;
  /** Height of a multiline field (default 110). */
  minHeight?: number;
  leadingIcon?: IconName;
  trailingIcon?: IconName;
  autoFocus?: boolean;
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  const styles = useStyles();
  const [focused, setFocused] = useState(false);
  const dateInputRef = useRef<any>(null);
  const isoDateValue = /^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? value.trim() : "";
  const openWebDatePicker = () => {
    const el = dateInputRef.current;
    if (!el) return;
    if (typeof el.showPicker === "function") {
      try {
        el.showPicker();
        return;
      } catch {}
    }
    el.focus?.();
    el.click?.();
  };
  return (
    <View>
      {!hideLabel && <Text style={styles.label}>{label}</Text>}
      <View style={{ position: "relative", justifyContent: "center" }}>
        {!!leadingIcon && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 14,
              zIndex: 1,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name={leadingIcon} size={18} color={t.ink2} />
          </View>
        )}
        <TextInput
          autoFocus={autoFocus}
          accessibilityLabel={accessibilityLabel ?? label}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          editable={!readOnly}
          maxLength={maxLength}
          onSubmitEditing={!multiline ? onEnter : undefined}
          onKeyPress={(event) => {
            const key = event.nativeEvent as unknown as {
              key: string;
              shiftKey?: boolean;
            };
            if (
              multiline &&
              onEnter &&
              Platform.OS === "web" &&
              key.key === "Enter" &&
              !key.shiftKey
            ) {
              (
                event as unknown as { preventDefault?: () => void }
              ).preventDefault?.();
              onEnter();
            }
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          secureTextEntry={secret}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={keyboard}
          multiline={multiline}
          placeholderTextColor={t.ink3}
          style={[
            styles.input,
            leadingIcon && { paddingLeft: 42 },
            trailingIcon && { paddingRight: 42 },
            focused && { borderColor: t.brand, ...focusRing(t, 2, true) },
            !!error && { borderColor: t.danger },
            readOnly && { backgroundColor: t.surface2, color: t.ink2 },
            multiline && {
              minHeight: minHeight ?? 110,
              textAlignVertical: "top",
            },
          ]}
        />
        {!!trailingIcon &&
          (trailingIcon === "calendar" && Platform.OS === "web" && !readOnly ? (
            <>
              <input
                ref={dateInputRef}
                type="date"
                aria-hidden="true"
                tabIndex={-1}
                value={isoDateValue}
                onChange={(e) => onChange(e.target.value)}
                style={{
                  position: "absolute",
                  right: 14,
                  width: 24,
                  height: 24,
                  opacity: 0,
                  pointerEvents: "none",
                }}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Choose ${label}`}
                onPress={openWebDatePicker}
                style={({ hovered }: any) => ({
                  position: "absolute",
                  right: 4,
                  zIndex: 2,
                  width: touchTarget,
                  height: touchTarget,
                  borderRadius: 10,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: hovered ? t.surface2 : "transparent",
                })}
              >
                <Icon name="calendar" size={18} color={t.ink2} />
              </Pressable>
            </>
          ) : (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                right: 14,
                zIndex: 1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name={trailingIcon} size={18} color={t.ink2} />
            </View>
          ))}
      </View>
      {!!error && (
        <Text accessibilityLiveRegion="polite" style={styles.fieldError}>
          {error}
        </Text>
      )}
    </View>
  );
}
/** A message banner plus an optional "working" indicator. It is a polite live region, so screen readers announce changes. */
export function Notice({
  message,
  busy = false,
}: {
  message: string;
  busy?: boolean;
}) {
  const t = useTheme();
  const styles = useStyles();
  return (
    // When there is nothing to say the live region stays in the page (so later messages are announced) but takes no space.
    <View
      accessibilityLiveRegion="polite"
      style={!busy && !message ? { position: "absolute", width: 1, height: 1, overflow: "hidden" } : undefined}
    >
      {busy && (
        <View style={styles.row}>
          <ActivityIndicator color={t.brand} />
          <BodyText>Working securely…</BodyText>
        </View>
      )}
      {!!message && (
        <View style={styles.notice}>
          <BodyText>{message}</BodyText>
        </View>
      )}
    </View>
  );
}
/**
 * One-of-several choice. "chips" (default) is a row of rounded chips; "segmented" is the joined control.
 * Both are radio groups for assistive technology, with the same labels and states as before.
 */
export function Choices({
  label,
  value,
  values,
  onChange,
  variant = "chips",
  hideLabel = false,
  icons,
}: {
  label: string;
  value: string;
  values: Record<string, string>;
  onChange: (s: string) => void;
  variant?: "chips" | "segmented";
  /** Keep the group's name for screen readers but do not draw it. */
  hideLabel?: boolean;
  icons?: Record<string, IconName>;
}) {
  const styles = useStyles();
  const t = useTheme();
  const segmented = variant === "segmented";
  return (
    <View style={{ gap: 8, flexShrink: 1, maxWidth: "100%" }}>
      {!hideLabel && <Text style={styles.label}>{label}</Text>}
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={segmented ? styles.segmented : styles.row}
      >
        {Object.entries(values).map(([v, l]) => {
          const on = value === v;
          const iconName = icons?.[v];
          const iconColor = on
            ? segmented
              ? t.ink
              : t.bg
            : t.ink2;
          return (
            <Pressable
              key={v}
              accessibilityRole="radio"
              accessibilityLabel={l}
              aria-checked={on}
              accessibilityState={{ checked: on }}
              onPress={() => onChange(v)}
              style={[
                segmented ? styles.segment : styles.chip,
                !segmented && iconName
                  ? { flexDirection: "row", alignItems: "center", gap: 6 }
                  : undefined,
                on &&
                  (segmented ? styles.segmentSelected : styles.chipSelected),
              ]}
            >
              {!!iconName && (
                <Icon name={iconName} size={15} color={iconColor} />
              )}
              <Text
                style={[
                  segmented ? styles.segmentText : styles.chipText,
                  on &&
                    (segmented
                      ? styles.segmentTextSelected
                      : styles.chipTextSelected),
                ]}
              >
                {l}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
type Tone = "ok" | "high" | "low" | "danger" | "brand" | "muted";
/** A small status label, for example "Active" or "Pending". The colour never carries the meaning alone: the text always does. */
export function Pill({
  children,
  tone = "muted",
  icon,
}: {
  children: ReactNode;
  tone?: Tone;
  icon?: IconName;
}) {
  const t = useTheme();
  const styles = useStyles();
  const pair: Record<Tone, [string, string]> = {
    ok: [t.okSoft, t.ok],
    high: [t.highSoft, t.high],
    low: [t.lowSoft, t.low],
    danger: [t.dangerSoft, t.danger],
    brand: [t.brandSoft, t.brandText],
    muted: [t.surface3, t.ink2],
  };
  const [bg, fg] = pair[tone];
  return (
    <View style={[styles.pill, { backgroundColor: bg, gap: icon ? 5 : 0 }]}>
      {!!icon && <Icon name={icon} size={12} color={fg} />}
      <Text style={[styles.pillText, { color: fg }]}>{children}</Text>
    </View>
  );
}

/** Standardized category badge with leading category icon and themed pill colors. */
export function RecordBadge({ category }: { category: Category }) {
  const t = useTheme();
  const look = categoryLook(t, category);
  return (
    <Pill tone={look.tone} icon={look.icon}>
      {look.short}
    </Pill>
  );
}
/**
 * A panel that slides in from the right (used for the record detail view in a later step).
 * Tapping the dark area, the Close button or the system back/Escape action closes it.
 */
export function SideSheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const styles = useStyles();
  // Escape closes the panel in a browser (the Modal does not do this by itself on the web).
  useEffect(() => {
    if (!visible || Platform.OS !== "web" || typeof document === "undefined")
      return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [visible, onClose]);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.sheetRoot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close panel"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityViewIsModal
          accessibilityLabel={title}
          style={styles.sheet}
        >
          <View style={styles.sheetHead}>
            <Text
              accessibilityRole="header"
              numberOfLines={2}
              style={styles.sheetTitle}
            >
              {title}
            </Text>
            <Button title="Close" variant="ghost" onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** A titled block inside a panel or drawer, for example "Processing" or "Edit details". */
export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <Text
        accessibilityRole="header"
        style={{
          fontFamily: fonts.body,
          fontSize: 16,
          fontWeight: "700",
          color: t.ink,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}
/** One "label: value" line. Use `mono` for identifiers such as a file hash. */
export function Detail({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  const t = useTheme();
  const stack = useWindowDimensions().width < 420;
  return (
    <View
      style={{
        flexDirection: stack ? "column" : "row",
        gap: stack ? 2 : 16,
        alignItems: "flex-start",
      }}
    >
      <Text
        style={{
          width: stack ? undefined : 120,
          flexShrink: 0,
          fontFamily: fonts.body,
          fontSize: stack ? 12.5 : 14,
          fontWeight: stack ? "600" : "400",
          color: t.ink3,
        }}
      >
        {label}
      </Text>
      <Text
        selectable
        style={{
          flex: stack ? undefined : 1,
          width: stack ? "100%" : undefined,
          minWidth: 0,
          fontFamily: mono ? fonts.mono : fonts.body,
          fontSize: mono ? (stack ? 11 : 12) : 14,
          lineHeight: mono ? 16 : 20,
          color: t.ink,
          ...(Platform.OS === "web"
            ? ({ wordBreak: "break-all" } as object)
            : {}),
        }}
      >
        {value}
      </Text>
    </View>
  );
}
/** Shown when a list has nothing to show. Says what happened in plain words. */
export function EmptyState({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  const t = useTheme();
  return (
    <View style={{ alignItems: "center", gap: 6, padding: 36 }}>
      {!!title && (
        <Text
          style={{
            fontFamily: fonts.display,
            fontSize: 18,
            fontWeight: "600",
            color: t.ink,
          }}
        >
          {title}
        </Text>
      )}
      <Text
        style={{
          fontFamily: fonts.body,
          fontSize: 15,
          lineHeight: 23,
          color: t.ink2,
          textAlign: "center",
        }}
      >
        {children}
      </Text>
    </View>
  );
}

/** Grey bars shown while content loads, so the page keeps its shape. Hidden from screen readers (the "Working securely" notice announces loading). */
export function Skeleton({ lines = 3 }: { lines?: number }) {
  const t = useTheme();
  return (
    <View aria-hidden style={{ gap: 10 }}>
      {Array.from({ length: lines }, (_, i) => (
        <View
          key={i}
          style={{
            height: 12,
            width: i === lines - 1 ? "55%" : "100%",
            borderRadius: 6,
            backgroundColor: t.surface3,
          }}
        />
      ))}
    </View>
  );
}

/** Page heading: a title, a one-line description and optional action buttons on the right. */
export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const compactNative = Platform.OS !== "web" && width < 768;
  return (
    <View
      style={{
        flexDirection: compactNative ? "column" : "row",
        flexWrap: "wrap",
        alignItems: compactNative ? "stretch" : "flex-end",
        justifyContent: "space-between",
        gap: compactNative ? 10 : 16,
      }}
    >
      <View style={{ flex: 1, minWidth: compactNative ? 0 : 160, gap: 6 }}>
        <Title>{title}</Title>
        {!!subtitle && <BodyText muted>{subtitle}</BodyText>}
      </View>
      {children ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 10,
            flexShrink: 1,
            maxWidth: "100%",
            width: compactNative ? "100%" : undefined,
          }}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
}
/** A list of "can do" (green tick) and "will not do" (red cross) lines. */
export function CanList({ items }: { items: { ok: boolean; text: string }[] }) {
  const t = useTheme();
  return (
    <View style={{ gap: 10 }}>
      {items.map((item) => (
        <View
          key={item.text}
          style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}
        >
          <View style={{ marginTop: 2 }}>
            <Icon
              name={item.ok ? "check" : "x"}
              size={18}
              color={item.ok ? t.ok : t.danger}
            />
          </View>
          <View style={{ flex: 1 }}>
            <BodyText muted>{item.text}</BodyText>
          </View>
        </View>
      ))}
    </View>
  );
}
