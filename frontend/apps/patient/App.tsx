import React, { useEffect, useState } from "react";
import {
  AppState,
  View,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as ScreenCapture from "expo-screen-capture";
import { PatientSession, patientApi } from "@health-wallet/api";
import { createSession, clearFiles } from "./src/platform";
import { BodyText, Notice, useStyles } from "./src/ui";
import { useAppFonts } from "./src/nativeFonts";
import { dark, useTheme, useWebPageTheme } from "./src/theme";
import { PatientWorkspace } from "./src/Workspace";
import { Auth } from "./src/Auth";
import { Logo } from "./src/Shell";

export default function App({
  session: provided,
}: {
  session?: PatientSession;
}) {
  const [configuration] = useState(() => {
    try {
      return { session: provided ?? createSession(), error: "" };
    } catch {
      return {
        session: undefined,
        error: "Configure a secure API connection before using Health Wallet.",
      };
    }
  });
  const session = configuration.session;
  const styles = useStyles();
  const fontsReady = useAppFonts();
  const theme = useTheme();
  useWebPageTheme(theme);
  const [signedIn, setSignedIn] = useState(false),
    [active, setActive] = useState(AppState.currentState === "active"),
    [ready, setReady] = useState(false),
    [generation, setGeneration] = useState(0);

  useEffect(() => {
    if (!session) {
      setReady(true);
      return;
    }
    let mounted = true;
    const remove = session.onClear(() => {
      if (mounted) {
        setSignedIn(false);
        setGeneration((v) => v + 1);
      }
    });
    void (async () => {
      await clearFiles();
      const restored = await session.restore();
      if (mounted) {
        setSignedIn(restored);
        setReady(true);
      }
    })();
    void ScreenCapture.preventScreenCaptureAsync().catch(() => {});
    const subscription = AppState.addEventListener("change", (state) => {
      setActive(state === "active");
      void clearFiles();
      if (state === "active" && session.authorized) {
        void patientApi(session)
          .profile()
          .then(() => {
            if (mounted) setSignedIn(true);
          })
          .catch(() => session.clear())
          .finally(() => {
            if (mounted) setReady(true);
          });
      }
    });
    return () => {
      mounted = false;
      remove();
      subscription.remove();
      void clearFiles();
      void ScreenCapture.allowScreenCaptureAsync().catch(() => {});
    };
  }, [session]);

  return (
    <SafeAreaProvider>
      <StatusBar
        barStyle={theme === dark ? "light-content" : "dark-content"}
      />
      <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined}
        >
          {!ready || !fontsReady ? (
            <View style={styles.body}>
              <BodyText>Restoring your secure session…</BodyText>
            </View>
          ) : session ? (
            <>
              {signedIn ? (
                <PatientWorkspace key={generation} session={session} />
              ) : (
                <Auth
                  key={generation}
                  session={session}
                  onLogin={() => setSignedIn(true)}
                />
              )}
            </>
          ) : (
            <View style={styles.body}>
              <Notice message={configuration.error} />
            </View>
          )}
          {!active && (
            <View
              accessibilityViewIsModal
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                right: 0,
                backgroundColor: theme.bg,
                padding: 24,
                justifyContent: "center",
                alignItems: "center",
                gap: 12,
              }}
            >
              <Logo />
              <BodyText>Return to the app to continue securely.</BodyText>
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

export { Auth } from "./src/Auth";
