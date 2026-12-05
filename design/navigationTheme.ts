/** Tide's colours for the navigator, so screens that leave their background to it follow the palette. */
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
