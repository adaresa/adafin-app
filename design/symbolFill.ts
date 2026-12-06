import type { SymbolViewProps } from "expo-symbols";

/**
 * SymbolView's `weight` for a glyph. Only Android needs one
 * (`symbolFill.android.ts`): iOS draws its `.fill` symbols filled itself, and
 * leaving the filled font out here keeps it out of the iOS bundle.
 */
export function symbolWeight(
  _iosName: string | undefined,
): SymbolViewProps["weight"] | undefined {
  return undefined;
}
