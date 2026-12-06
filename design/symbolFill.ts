import { MaterialSymbols_400Regular_Filled } from "@expo-google-fonts/material-symbols/400Regular_Filled";
import { loadAsync } from "expo-font";
import type { SymbolViewProps } from "expo-symbols";
import { Platform } from "react-native";

type PlatformWeight = Extract<
  NonNullable<SymbolViewProps["weight"]>,
  { android: unknown }
>;

/**
 * expo-symbols draws Android's glyphs with Material Symbols at Fill 0, where
 * even `favorite` and `check_circle` are outlines. A glyph that is a `.fill`
 * symbol on iOS takes the same weight's filled font on Android instead.
 */
const FILLED: PlatformWeight["android"] = {
  name: "MaterialSymbols_400Regular_Filled",
  font: MaterialSymbols_400Regular_Filled,
};

/** SymbolView's `weight` for a glyph: the filled font on Android for an iOS `.fill` symbol. */
export function symbolWeight(
  iosName: string | undefined,
  os: typeof Platform.OS = Platform.OS,
): PlatformWeight | undefined {
  if (os !== "android" || !iosName?.endsWith(".fill")) return undefined;
  return { ios: "unspecified", android: FILLED };
}

// SymbolView loads its font once, when it mounts: a toggle that turns filled
// later would draw before its font is there. Loaded up front instead.
if (Platform.OS === "android") {
  loadAsync({ [FILLED.name]: FILLED.font }).catch(() => {});
}
