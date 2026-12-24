import {
  requireNativeModule,
  requireOptionalNativeModule,
} from "./requireNativeModule";

it("has neither a native player nor a Chromecast, so Play opens the browser's own player", () => {
  expect(() => requireNativeModule("NativePlayer")).toThrow();
  expect(() => requireNativeModule("StreamyfinCast")).toThrow();
});

it("stands in for the modules that are asked for at start", () => {
  expect(() => requireNativeModule("MpvPlayer")).not.toThrow();
  expect(requireOptionalNativeModule("MpvPlayer")).toBeNull();
});
