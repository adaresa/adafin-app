/**
 * `setupFilesAfterEnv` for the flow tests, after the unit setup. The unit
 * doubles of native code, the keychain and storage stay; what a flow test is
 * about comes back real:
 * - the network: Node's fetch, and axios's Node adapter (the React Native
 *   build axios resolves to here has only the browser's);
 * - the server probe, which the unit setup stubs;
 * - Adafin's feature flags, which the unit setup turns all on.
 */
import { configure } from "@testing-library/react-native";
import axios from "axios";
import { FLOW_WAIT_MS, flowServer } from "./server";

jest.unmock("@/utils/serverUrl/probes/jellyfin");
jest.unmock("@/constants/Features");
// Screens render whole here, and Reanimated's UI thread is native. The unit
// double, plus what whole screens reach beyond the unit specs.
jest.mock("react-native-reanimated", () => {
  const { reanimatedModule } = jest.requireActual("@/test-utils/reanimated");
  return { ...reanimatedModule, useReducedMotion: () => false };
});
jest.mock("react-native-worklets", () =>
  jest.requireActual("react-native-worklets/src/mock"),
);
// The app's own native modules that are required at import load as empty
// ones, where jest-expo looks a native module up. The optional ones (Cast,
// the presented player) stay absent, which the app reads as unavailable. A
// flow that uses a module gives it a double of its own.
const nativeModules = (
  globalThis as { expo: { modules: Record<string, object> } }
).expo.modules;
for (const name of ["BackgroundDownloader", "MpvPlayer"]) {
  nativeModules[name] ??= {};
}
// The player controls' native parts: hardware keys, which never fire here,
// and the natively drawn slider.
jest.mock(
  "expo-key-event",
  () => jest.requireActual("@/test-utils/playerControlsNative").keyEventModule,
);
jest.mock(
  "react-native-awesome-slider",
  () => jest.requireActual("@/test-utils/playerControlsNative").sliderModule,
);
// A phone held upright that never turns.
jest.mock("@/packages/expo-screen-orientation", () => {
  const actual = jest.requireActual("expo-screen-orientation");
  return {
    Orientation: actual.Orientation,
    OrientationLock: actual.OrientationLock,
    getOrientationAsync: async () => actual.Orientation.PORTRAIT_UP,
    addOrientationChangeListener: () => ({ remove: () => {} }),
    lockAsync: async () => {},
    unlockAsync: async () => {},
  };
});
// The poster's colours behind a detail page: one plain colour.
nativeModules.ImageColors ??= {
  getColors: async () => ({
    platform: "ios",
    background: "#000000",
    primary: "#000000",
    secondary: "#000000",
    detail: "#000000",
  }),
};

const node = (globalThis as { __nodeNetwork?: Record<string, unknown> })
  .__nodeNetwork;
if (!node) {
  throw new Error("Run the flow tests with jest.flows.config.js");
}
for (const [name, value] of Object.entries(node)) {
  Object.defineProperty(globalThis, name, {
    value,
    writable: true,
    configurable: true,
  });
}
axios.defaults.adapter = jest
  .requireActual("axios/dist/node/axios.cjs")
  .getAdapter("http");

// Answers come over the network: waits are bounded by a server, not a render.
configure({ asyncUtilTimeout: FLOW_WAIT_MS });

// The server answers between React's renders, by design here, and each such
// update is reported as "not wrapped in act". Every other console error stays.
const consoleError = console.error;
jest.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
  if (String(args[0]).includes("not wrapped in act(")) return;
  consoleError(...args);
});

// Fails every flow file at once, with the command to run, when the server is down.
beforeAll(() => flowServer());
