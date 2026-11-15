// Web only. Wraps the unchanged app with a plain, always-visible statement of what a browser cannot do.
import React from "react";
import { View } from "react-native";
import App from "../App";

export const WEB_NOTICE =
  "Web preview (local development only, not a release or device build). " +
  "Screen-capture protection is NOT available in a browser. " +
  "Your sign-in is kept in memory only, so reloading this page signs you out. " +
  "Downloaded originals are saved by your browser, outside this app's control. " +
  "Native sharing may be unavailable here; use Copy link.";

export default function WebApp() {
  return (
    <View style={{ flex: 1 }}>
      <App />
    </View>
  );
}
