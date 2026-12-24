// The browser's answer to expo's `requireNativeModule`: a web module that a
// package registered, else a stand-in, so that asking does not throw.
import native from "./native";

export const requireOptionalNativeModule = (name) =>
  globalThis.expo?.modules?.[name] ?? null;

export const requireNativeModule = (name) =>
  requireOptionalNativeModule(name) ?? native;
