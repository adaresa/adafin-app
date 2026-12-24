import { loadAsync } from "expo-font";
import { tide } from "@/design/colors";
import "./theme.css";

/** Tide's colours as CSS variables (`--accent-text`), for the browser's own stylesheets. */
for (const [name, value] of Object.entries(tide)) {
  const variable = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  document.documentElement.style.setProperty(`--${variable}`, value);
}
void loadAsync({
  SourceSerif4: require("@/assets/fonts/serif/SourceSerif4Subhead-Semibold.ttf"),
});
document.title = "Adafin";
