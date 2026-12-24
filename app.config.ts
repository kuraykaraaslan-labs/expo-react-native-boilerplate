import { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: process.env.EXPO_PUBLIC_APP_NAME ?? "App",
  slug: "expo-react-native-boilerplate",
  version: process.env.EXPO_PUBLIC_APP_VERSION ?? "1.0.0",
  // Follow the device: landscape on TVs and tablets, either way on phones.
  orientation: "default",
  icon: "./assets/images/icon.png",
  scheme: "expoboilerplate",
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "com.kuraykaraaslan.boilerplate",
    infoPlist: {
      NSFaceIDUsageDescription: "Use Face ID to access your secure data",
    },
  },
  android: {
    adaptiveIcon: {
      foregroundImage: "./assets/images/adaptive-icon.png",
      backgroundColor: "#ffffff",
    },
    package: "com.kuraykaraaslan.boilerplate",
  },
  web: {
    bundler: "metro",
    output: "static",
    favicon: "./assets/images/favicon.png",
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    ["expo-image-picker", { photosPermission: "Allow $(PRODUCT_NAME) to access your photos to set your profile picture.", cameraPermission: "Allow $(PRODUCT_NAME) to use the camera to take your profile picture." }],
    ["expo-local-authentication", { faceIDPermission: "Allow $(PRODUCT_NAME) to use Face ID to unlock the app." }],
    [
      "expo-splash-screen",
      {
        backgroundColor: "#ffffff",
        image: "./assets/images/splash.png",
        imageWidth: 200,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    eas: {
      projectId: process.env.EAS_PROJECT_ID,
    },
    auth: {
      // Optional "Continue with Fleet ID" sign-in (README: "Fleet ID sign-in (optional)"). Off unless the build sets
      // AUTH_FLEET_ID_ENABLED=true; even then the button shows only when the server's status says device sign-in is available.
      fleetId: {
        enabled: process.env.AUTH_FLEET_ID_ENABLED === "true",
      },
    },
  },
});
