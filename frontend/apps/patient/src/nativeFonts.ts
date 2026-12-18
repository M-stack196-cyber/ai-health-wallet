// Phones only. Loads the self-hosted (npm-packaged, SIL Open Font License) font files so the app uses the Emerald Clinical Intelligence type.
// The web build uses nativeFonts.web.ts instead, which loads nothing (the web page loads its own fonts in theme.ts).
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { useFonts } from "expo-font";
import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { BricolageGrotesque_600SemiBold } from "@expo-google-fonts/bricolage-grotesque/600SemiBold";
import { JetBrainsMono_400Regular } from "@expo-google-fonts/jetbrains-mono/400Regular";
let useSystemFonts = false;
export const NATIVE_FONT_NAMES = {
  get body() {
    return useSystemFonts
      ? Platform.OS === "ios"
        ? "System"
        : "sans-serif"
      : "Figtree_500Medium";
  },
  get display() {
    return useSystemFonts
      ? Platform.OS === "ios"
        ? "System"
        : "sans-serif"
      : "BricolageGrotesque_600SemiBold";
  },
  get mono() {
    return useSystemFonts
      ? Platform.OS === "ios"
        ? "Menlo"
        : "monospace"
      : "JetBrainsMono_400Regular";
  },
};
/** True once the fonts are ready, or once loading has failed (the system font is then used, so the app is never blocked). */
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts({ Figtree_500Medium, BricolageGrotesque_600SemiBold, JetBrainsMono_400Regular });
  const [fallbackReady, setFallbackReady] = useState(false);
  useEffect(() => {
    if (error) {
      useSystemFonts = true;
      setFallbackReady(true);
    }
  }, [error]);
  return loaded || fallbackReady;
}
