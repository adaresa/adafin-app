/**
 * Styles of the Manhwa screens. Plain StyleSheet, not NativeWind classes:
 * NativeWind 2 compiles `className` only in files under `tailwind.config.js`'s
 * `content` (app/ and components/), so classes in adafin/ were silently
 * dropped. Keeping our screens off Tailwind leaves upstream's config alone.
 */
import { StyleSheet } from "react-native";

/** Tailwind's neutral greys, which the rest of the app uses through classes. */
export const Neutral = {
  n300: "#d4d4d4",
  n400: "#a3a3a3",
  n500: "#737373",
  n700: "#404040",
  n800: "#262626",
  pressed: "#1f1f1f",
} as const;

export const manhwaStyles = StyleSheet.create({
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  sectionTitle: { fontSize: 18, fontWeight: "700", marginBottom: 12 },
  cardTitle: { marginTop: 8, fontSize: 14, fontWeight: "600" },
  caption: { marginTop: 2, fontSize: 12, color: Neutral.n400 },
});
