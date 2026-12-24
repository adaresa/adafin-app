// The browser's answer to expo's `requireNativeModule`: a web module that a
// package registered, else a stand-in, so that asking does not throw.
import native from "./native";

export const requireOptionalNativeModule = (name) =>
  globalThis.expo?.modules?.[name] ?? null;

/**
 * The app does without these where they are missing. The stand-in would answer
 * that a video is open and a Chromecast connected, and then Play does nothing.
 */
const MISSING = ["NativePlayer", "StreamyfinCast"];

export const requireNativeModule = (name) => {
  if (MISSING.includes(name)) throw new Error(`No ${name} in a browser`);
  return requireOptionalNativeModule(name) ?? native;
};
