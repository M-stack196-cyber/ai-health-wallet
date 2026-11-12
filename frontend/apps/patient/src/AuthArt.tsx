// The decorative left side of the sign-in screens (shown on wide windows only). It is pure decoration plus three
// plain statements about how the app works. It shows no patient data and no sample values.
import { Text, View } from "react-native";
import { Icon, type IconName } from "./Icon";
import { Logo } from "./Shell";
import { fonts, useTheme } from "./theme";

const points: { icon: IconName; text: string }[] = [
  { icon: "records", text: "Your originals are kept privately" },
  { icon: "share", text: "You choose exactly what to share" },
  { icon: "ask", text: "Answers point back to your own records" },
];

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
        <View
          style={{
            width: 360,
            height: 360,
            borderRadius: 180,
            borderWidth: 1,
            borderColor: t.panelLine,
          }}
        />
      </View>
      <Logo onDark />
      <View style={{ gap: 14, maxWidth: 460 }}>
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
        <Text
          style={{
            fontFamily: fonts.body,
            fontSize: 18,
            lineHeight: 28,
            color: t.panelInk2,
          }}
        >
          Keep your medical records together and share only what you choose.
        </Text>
      </View>
      <View style={{ gap: 12 }}>
        {points.map((p) => (
          <View
            key={p.text}
            style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
          >
            <Icon name={p.icon} size={18} color={t.panelInk} />
            <Text
              style={{
                fontFamily: fonts.body,
                fontSize: 14,
                color: t.panelInk2,
              }}
            >
              {p.text}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
