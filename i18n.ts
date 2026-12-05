import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { isShippedLanguage, shippedLanguage } from "./utils/languages";
import { readStoredAppLanguage } from "./utils/storedSettings";

const _APP_LANGUAGES = [{ label: "English", value: "en" }];

export const APP_LANGUAGES = _APP_LANGUAGES.filter(({ value }) =>
  isShippedLanguage(value),
);

// Thunks: a static JSON import would evaluate every catalogue at launch, inline
// requires or not.
const CATALOGUES: Record<string, () => object> = {
  en: () => require("./translations/en.json"),
};

// Synchronous, so `t()` works at once and `changeLanguage` never leaves a render
// in the previous language. No catalogue answers null: loaded and empty.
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

    // The stored language, so the first requests do not go out in the device's.
    lng: shippedLanguage(
      readStoredAppLanguage() ?? (getLocales()[0].languageCode || "en"),
    ),
    fallbackLng: "en",
    interpolation: {
      escapeValue: false,
    },
  });

export default i18n;
