// The brand panel beside the sign-in forms (wide windows only). Pure decoration plus plain statements about how the app works.
// The card in the middle only shows how a cited answer looks. It uses no patient data and no sample medical values.
import { Text, View } from "react-native";
import { Icon, type IconName } from "./Icon";
import { Logo } from "./Shell";
import { fonts, radius, useTheme } from "./theme";

const points: { icon: IconName; text: string }[] = [
  { icon: "lock", text: "Your originals are kept privately" },
  { icon: "share", text: "You choose exactly what to share" },
  { icon: "ask", text: "Answers point back to your own records" },
];

/** A made-up outline of "an answer with its source". Shapes only, hidden from screen readers. */
function EvidenceOutline() {
  const t = useTheme();
  const bar = (width: `${number}%`, strong = false) => (
    <View style={{ height: 8, width, borderRadius: 4, backgroundColor: strong ? t.panelInk2 : t.panelLine }} />
  );
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={{
        gap: 14,
        padding: 18,
        borderRadius: radius.lg,
        backgroundColor: t.panelCard,
        borderWidth: 1,
        borderColor: t.panelLine,
        maxWidth: 420,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name="sparkles" size={15} color={t.accent} />
        <Text style={{ fontFamily: fonts.body, fontSize: 12, fontWeight: "700", letterSpacing: 0.8, color: t.accent }}>
          ANSWER WITH ITS SOURCE
        </Text>
      </View>
      <View style={{ gap: 8 }}>
        {bar("92%", true)}
        {bar("78%")}
        {bar("54%")}
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          padding: 10,
          borderRadius: radius.sm + 2,
          backgroundColor: t.panelBg,
          borderWidth: 1,
          borderColor: t.panelLine,
        }}
      >
        <Icon name="file" size={15} color={t.panelInk2} />
        <View style={{ flex: 1, gap: 6 }}>
          {bar("60%", true)}
          {bar("36%")}
        </View>
        <Icon name="checkCircle" size={15} color={t.accent} />
      </View>
    </View>
  );
}

export function AuthArt() {
  const t = useTheme();
  return (
    <View
      style={{
        flex: 1.05,
        backgroundColor: t.panelBg,
        padding: 48,
        justifyContent: "space-between",
        overflow: "hidden",
      }}
    >
      {/* Soft concentric rings in the corner. Decoration only, hidden from screen readers. */}
      <View
        aria-hidden
        pointerEvents="none"
        style={{
          position: "absolute",
          right: -180,
          bottom: -200,
          width: 520,
          height: 520,
          borderRadius: 260,
          borderWidth: 1,
          borderColor: t.panelLine,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View style={{ width: 360, height: 360, borderRadius: 180, borderWidth: 1, borderColor: t.panelLine }} />
      </View>
      <Logo onDark />
      <View style={{ gap: 28, maxWidth: 460 }}>
        <View style={{ gap: 14 }}>
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: fonts.display,
              fontSize: 42,
              lineHeight: 46,
              fontWeight: "600",
              color: t.panelInk,
              letterSpacing: -0.8,
            }}
          >
            A clearer picture. Shared with care.
          </Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 18, lineHeight: 28, color: t.panelInk2 }}>
            Keep your medical records together and share only what you choose.
          </Text>
        </View>
        <EvidenceOutline />
      </View>
      <View style={{ gap: 12 }}>
        {points.map((p) => (
          <View key={p.text} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Icon name={p.icon} size={18} color={t.panelInk} />
            <Text style={{ fontFamily: fonts.body, fontSize: 14, color: t.panelInk2 }}>{p.text}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
