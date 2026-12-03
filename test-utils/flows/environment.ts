/**
 * The flow tests' Jest environment: jest-expo's, plus Node's own networking kept
 * aside. Expo replaces `fetch` with its native one, which Jest stubs, and React
 * Native's WebSocket is a stub too, so
 * `test-utils/flows/setup.ts` puts these back once the presets have run.
 */
// jest-expo ships this environment untyped; only its `global` is used here.
const { TestEnvironment: ExpoEnvironment } =
  require("jest-expo/src/preset/nativeEnvironment") as {
    TestEnvironment: new (
      ...args: unknown[]
    ) => { global: Record<string, unknown> };
  };

export default class FlowEnvironment extends ExpoEnvironment {
  constructor(...args: unknown[]) {
    super(...args);
    this.global.__nodeNetwork = {
      fetch: globalThis.fetch.bind(globalThis),
      Headers: globalThis.Headers,
      Request: globalThis.Request,
      Response: globalThis.Response,
      FormData: globalThis.FormData,
      AbortController: globalThis.AbortController,
      AbortSignal: globalThis.AbortSignal,
      // The session socket, which React Native's own is a stub of here.
      WebSocket: globalThis.WebSocket,
    };
  }
}
