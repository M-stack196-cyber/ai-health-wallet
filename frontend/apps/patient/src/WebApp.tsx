// Web only. Wraps the unchanged app with a plain statement of what a browser cannot do.
// The full text is open by default on laptops and desktops. On phones and tablets it starts as one line (to keep the screen free) and opens with one tap.
import React, { useState } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import App from "../App";
import { fonts, useTheme } from "./theme";

export const WEB_NOTICE =
  "Web preview (local development only, not a release or device build). " +
  "Screen-capture protection is NOT available in a browser. " +
  "Your sign-in is kept in memory only, so reloading this page signs you out. " +
  "Downloaded originals are saved by your browser, outside this app's control. " +
  "Native sharing may be unavailable here; use Copy link.";

function Notice() {
  const t = useTheme();
  const small = useWindowDimensions().width < 1024;
  // null = follow the default for this screen size; true/false = the person's choice during this visit (memory only).
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? !small;
  return (
    <View style={{ backgroundColor: t.surface2, borderTopWidth: 1, borderColor: t.line, paddingHorizontal: 14, paddingVertical: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? "Hide web preview notice" : "Show web preview notice"}
        accessibilityState={{ expanded: open }}
        onPress={() => setChoice(!open)}
        style={{ minHeight: 24, justifyContent: "center" }}
      >
        <Text style={{ fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: t.ink2 }}>
          {open ? WEB_NOTICE + "  Hide" : "Web preview, local development only. Browser limits: show"}
        </Text>
      </Pressable>
    </View>
  );
}

export default function WebApp() {
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <App />
      </View>
      <Notice />
    </View>
  );
}
