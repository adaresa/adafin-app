import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tide } from "./colors";

/** Android's native player and output sheet draw without JS, so they hold a copy. */
test("Android's native accent is the app's accent", () => {
  const theme = readFileSync(
    join(
      __dirname,
      "../modules/mpv-player/android/src/main/java/expo/modules/mpvplayer/nativeplayer/ui/PlayerTheme.kt",
    ),
    "utf8",
  );
  const color = (name: string) =>
    `#${theme.match(new RegExp(`val ${name} = Color\\(0xFF([0-9A-F]{6})\\)`))?.[1]}`;

  expect(color("PlayerAccentColor")).toBe(tide.accent.toUpperCase());
  expect(color("PlayerAccentTextColor")).toBe(tide.accentText.toUpperCase());
  expect(color("PlayerOnAccentColor")).toBe(tide.onAccent.toUpperCase());
});
