import type { NativeStackNavigationOptions } from "expo-router";

/** A pushed page's bar: the system's own here, `stackHeader.web.tsx` in a browser. */
export const stackHeaderOptions: Pick<NativeStackNavigationOptions, "header"> =
  {};
