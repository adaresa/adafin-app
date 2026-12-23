import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TVSettingsToggle } from "@/components/tv";
import { APP_LANGUAGES } from "@/i18n";
import { TVTypographyScale, useSettings } from "@/utils/atoms/settings";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import { choices, TVSettingsSelect } from "./TVSettingsSelect";

export function TVAppearanceSettings() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();

  const currentTypographyScale =
    settings.tvTypographyScale || TVTypographyScale.Default;
  const currentLanguage = settings.preferedLanguage;

  const typographyScaleOptions = useMemo(
    () =>
      choices(currentTypographyScale, [
        {
          label: t("home.settings.appearance.display_size_small"),
          value: TVTypographyScale.Small,
        },
        {
          label: t("home.settings.appearance.display_size_default"),
          value: TVTypographyScale.Default,
        },
        {
          label: t("home.settings.appearance.display_size_large"),
          value: TVTypographyScale.Large,
        },
        {
          label: t("home.settings.appearance.display_size_extra_large"),
          value: TVTypographyScale.ExtraLarge,
        },
      ]),
    [t, currentTypographyScale],
  );

  const languageOptions: TVOptionItem<string | undefined>[] = useMemo(
    () => [
      {
        label: t("home.settings.languages.system"),
        value: undefined,
        selected: !currentLanguage,
      },
      ...APP_LANGUAGES.map((lang) => ({
        label: lang.label,
        value: lang.value,
        selected: currentLanguage === lang.value,
      })),
    ],
    [t, currentLanguage],
  );

  return (
    <>
      <TVSettingsSelect
        label={t("home.settings.appearance.display_size")}
        options={typographyScaleOptions}
        fallback={t("home.settings.appearance.display_size_default")}
        onSelect={(value) => updateSettings({ tvTypographyScale: value })}
      />
      <TVSettingsSelect
        label={t("home.settings.languages.app_language")}
        options={languageOptions}
        fallback={t("home.settings.languages.system")}
        onSelect={(value) => updateSettings({ preferedLanguage: value })}
      />
      <TVSettingsToggle
        label={t("home.settings.appearance.theme_music")}
        value={settings.tvThemeMusicEnabled}
        onToggle={(value) => updateSettings({ tvThemeMusicEnabled: value })}
      />
    </>
  );
}
