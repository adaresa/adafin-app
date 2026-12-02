/**
 * The navigation theme with Tide's colours: page backgrounds, headers and
 * the stack's cards become the brand near-black instead of React
 * Navigation's #010101, so every upstream screen that leaves its background
 * to the navigator follows the palette.
 */
import { DarkTheme, type Theme } from "expo-router";
import { tide } from "./colors";

export const TIDE_NAVIGATION_THEME: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: tide.accent,
    background: tide.bg,
    card: tide.bg,
    text: tide.text,
    border: tide.line,
    notification: tide.accent,
  },
};
