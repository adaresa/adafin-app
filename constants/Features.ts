/**
 * Features turned off for now; their code stays. The App Store's upload check
 * reads the binary, so each one's native module is also left out of
 * autolinking (package.json `expo.autolinking.exclude`). Specs run with every
 * flag on (test-utils/unitSetup.ts); `features.test.tsx` covers the off state.
 */
export const ADAFIN_FEATURES = {
  /** Pair with phone (QR, Quick Connect). Needs expo-camera; off until there is a TV app. */
  tvQrSignIn: false,
  /** Local address on the home Wi-Fi. Needs expo-location and the Wi-Fi entitlement. */
  homeWifiSwitching: false,
} as const;
