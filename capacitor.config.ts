import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl =
  process.env.CAPACITOR_SERVER_URL?.trim() ||
  "https://ops.themakeupstorewangkhei.com/dashboard";

const isHttp = serverUrl.startsWith("http://");

const config: CapacitorConfig = {
  appId: "com.themakeupstore.inventory",
  appName: "TMS Inventory",
  webDir: "capacitor-fallback",
  server: {
    url: serverUrl,
    cleartext: isHttp,
    errorPath: "index.html",
  },
  android: {
    allowMixedContent: isHttp,
    captureInput: true,
    webContentsDebuggingEnabled: isHttp,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 1000,
      backgroundColor: "#ffffff",
      showSpinner: false,
    },
    StatusBar: {
      style: "LIGHT",
      backgroundColor: "#ffffff",
    },
  },
};

export default config;
