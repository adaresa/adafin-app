import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { isShippedLanguage, shippedLanguage } from "./adafin/languages";
import { readStoredAppLanguage } from "./utils/storedSettings";

const _APP_LANGUAGES = [{ label: "English", value: "en" }];

// Only the languages it ships (adafin/languages.ts).
export const APP_LANGUAGES = _APP_LANGUAGES.filter(({ value }) =>
  isShippedLanguage(value),
);

// A static import evaluates a catalogue at launch whether or not it is shown.
// Metro's inline requires do not help: a default JSON import stays eager. Each
// thunk runs only when i18next asks for that language.
const CATALOGUES: Record<string, () => object> = {
  en: () => require("./translations/en.json"),
};

// Answers synchronously, so `t()` works as soon as this module has run and
// `changeLanguage` never leaves a render in the previous language. A language
// with no catalogue gets null, which i18next treats as loaded and empty.
const catalogueBackend = {
  type: "backend" as const,
  // i18next 27 deprecates guessing the calling convention from read's arity.
  callbackApi: true,
  init() {},
  read(
    lng: string,
    _ns: string,
    callback: (error: null, data: object | null) => void,
  ) {
    callback(null, CATALOGUES[lng]?.() ?? null);
  },
};

i18n
  .use(catalogueBackend)
  .use(initReactI18next)
  .init({
    initAsync: false,

    // The stored language rather than the device's, which the layout effect
    // would only correct after the first requests had gone out in it.
    lng: shippedLanguage(
      readStoredAppLanguage() ?? (getLocales()[0].languageCode || "en"),
    ),
    fallbackLng: "en",
    interpolation: {
      escapeValue: false,
    },
  });

export default i18n;
