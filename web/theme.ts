import { loadAsync } from "expo-font";
import { NativeWindStyleSheet } from "nativewind";
import { tide } from "@/design/colors";
import { layout } from "@/design/space";
import "./theme.css";

// Classes become styles here as on a phone: the page has no Tailwind stylesheet.
NativeWindStyleSheet.setOutput({ default: "native" });

/** Tide's colours as CSS variables (`--accent-text`), for the browser's own stylesheets. */
for (const [name, value] of Object.entries(tide)) {
  const variable = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  document.documentElement.style.setProperty(`--${variable}`, value);
}
document.documentElement.style.setProperty(
  "--page",
  `${layout.screenMargin}px`,
);
void loadAsync({
  SourceSerif4: require("@/assets/fonts/serif/SourceSerif4Subhead-Semibold.ttf"),
});
document.title = "Adafin";
