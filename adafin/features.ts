/**
 * Upstream features Adafin turns off for now. Their code stays in place, so
 * turning one back on is this flag plus the native side listed with it in
 * FORK.md ("Features turned off").
 *
 * The native side matters: the App Store's upload check reads the binary, so
 * hiding a screen is not enough to drop a permission. Each feature's native
 * module is also left out of autolinking (package.json `expo.autolinking.exclude`),
 * which removes its code, its config plugin and its purpose strings.
 *
 * Specs run with every flag on (test-utils/unitSetup.ts), so upstream's specs
 * keep covering upstream's behaviour; `features.test.tsx` covers the off state.
 */
export const ADAFIN_FEATURES = {
  /**
   * Settings → Log in on TV → Pair with phone: scan the QR code a TV shows
   * and approve its Quick Connect sign-in. Needs expo-camera and the camera
   * permission. Off until there is an Adafin TV app to sign in.
   */
  tvQrSignIn: false,
  /**
   * Settings → Network → local address on the home Wi-Fi. Reading the Wi-Fi
   * name needs location permission (expo-location) and the Wi-Fi information
   * entitlement. Off for v1.
   */
  homeWifiSwitching: false,
} as const;
