import {
  type ConfigPlugin,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidStyles,
} from "expo/config-plugins";
import palette from "../design/tailwind-colors.json";

interface ColorResourceItem {
  $: { name: string };
  _: string;
}

interface StyleItem {
  $: { name: string };
  _: string;
}

interface StyleResource {
  $: { name: string; parent?: string };
  item?: StyleItem[];
}

interface StylesXml {
  resources: { style?: StyleResource[] };
}

/**
 * Tide's colours (`design/tailwind-colors.json`, read so the accent follows it):
 * the dialog looks like the app in light mode too.
 */
const DIALOG_COLORS = {
  surface: palette.neutral["800"],
  text: palette.neutral["50"],
  textSecondary: palette.neutral["400"],
  accentText: palette.accent["400"],
} as const;

export const ALERT_DIALOG_STYLE = "AdafinAlertDialog";

const setItem = (style: StyleResource, name: string, value: string) => {
  style.item ??= [];
  const existing = style.item.find((item) => item.$.name === name);
  if (existing) existing._ = value;
  else style.item.push({ $: { name }, _: value });
};

/**
 * Alerts (React Native's `Alert`, confirmations) follow the phone's light or
 * dark mode, while the app is always dark: in light mode their buttons drew
 * white on white. They now always use a dark dialog theme with the accent for
 * buttons, both for AppCompat's dialogs and the framework's.
 */
export const applyAlertDialogTheme = (styles: StylesXml): StylesXml => {
  styles.resources.style ??= [];
  const list = styles.resources.style;

  let dialog = list.find((style) => style.$.name === ALERT_DIALOG_STYLE);
  if (!dialog) {
    dialog = {
      $: {
        name: ALERT_DIALOG_STYLE,
        parent: "Theme.Material3.Dark.Dialog.Alert",
      },
    };
    list.push(dialog);
  }
  setItem(dialog, "colorPrimary", DIALOG_COLORS.accentText);
  setItem(dialog, "android:colorAccent", DIALOG_COLORS.accentText);
  setItem(dialog, "colorSurface", DIALOG_COLORS.surface);
  setItem(dialog, "colorSurfaceContainerHigh", DIALOG_COLORS.surface);
  setItem(dialog, "colorOnSurface", DIALOG_COLORS.text);
  setItem(dialog, "colorOnSurfaceVariant", DIALOG_COLORS.textSecondary);
  setItem(dialog, "android:textColorPrimary", DIALOG_COLORS.text);
  setItem(dialog, "android:textColorSecondary", DIALOG_COLORS.textSecondary);

  const appTheme = list.find((style) => style.$.name === "AppTheme");
  if (appTheme) {
    setItem(appTheme, "alertDialogTheme", `@style/${ALERT_DIALOG_STYLE}`);
    setItem(
      appTheme,
      "android:alertDialogTheme",
      `@style/${ALERT_DIALOG_STYLE}`,
    );
  }
  return styles;
};

const withAndroidAlertColors: ConfigPlugin = (config) => {
  const setColor = (
    colorsList: ColorResourceItem[],
    name: string,
    value: string,
  ) => {
    const existingColor = colorsList.find(
      (item) => item.$ && item.$.name === name,
    );
    if (existingColor) {
      existingColor._ = value;
    } else {
      colorsList.push({
        $: { name },
        _: value,
      });
    }
  };

  config = withAndroidColors(config, (config) => {
    const colors = config.modResults;
    const colorsList = (colors.resources.color ?? []) as ColorResourceItem[];
    setColor(colorsList, "colorPrimary", "#000000");
    colors.resources.color = colorsList;
    return config;
  });

  config = withAndroidColorsNight(config, (config) => {
    const colors = config.modResults;
    const colorsList = (colors.resources.color ?? []) as ColorResourceItem[];
    setColor(colorsList, "colorPrimary", "#FFFFFF");
    colors.resources.color = colorsList;
    return config;
  });

  config = withAndroidStyles(config, (config) => {
    applyAlertDialogTheme(config.modResults as unknown as StylesXml);
    return config;
  });

  return config;
};

export default withAndroidAlertColors;
