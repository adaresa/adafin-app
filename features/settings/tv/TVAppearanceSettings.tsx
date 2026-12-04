import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TVOptionItem } from "@/components/tv";
import { TVSectionHeader, TVSettingsToggle } from "@/components/tv";
import { APP_LANGUAGES } from "@/i18n";
import { TVTypographyScale, useSettings } from "@/utils/atoms/settings";
import { choices, TVSettingsSelect } from "./TVSettingsSelect";

/** The Appearance section (display size, language, Home rows) and the client-side Plugins. */
export function TVAppearanceSettings() {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();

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
      <TVSectionHeader title={t("home.settings.appearance.title")} />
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
        label={t("home.settings.appearance.merge_next_up_continue_watching")}
        value={settings.mergeNextUpAndContinueWatching}
        onToggle={(value) =>
          updateSettings({ mergeNextUpAndContinueWatching: value })
        }
      />
      <TVSettingsToggle
        label={t("home.settings.appearance.show_upcoming_on_home")}
        value={settings.showUpcomingOnHome}
        onToggle={(value) => updateSettings({ showUpcomingOnHome: value })}
      />
      <TVSettingsToggle
        label={t("home.settings.appearance.use_episode_images_next_up")}
        value={settings.useEpisodeImagesForNextUp}
        onToggle={(value) =>
          updateSettings({ useEpisodeImagesForNextUp: value })
        }
      />
      <TVSettingsToggle
        label={t("home.settings.appearance.show_home_backdrop")}
        value={settings.showHomeBackdrop}
        onToggle={(value) => updateSettings({ showHomeBackdrop: value })}
      />
      <TVSettingsToggle
        disabledByAdmin={pluginSettings?.showHeroCarousel?.locked}
        label={t("home.settings.appearance.show_hero_carousel")}
        value={settings.showHeroCarousel}
        onToggle={(value) => updateSettings({ showHeroCarousel: value })}
      />
      <TVSettingsToggle
        label={t("home.settings.appearance.show_series_poster_on_episode")}
        value={settings.showSeriesPosterOnEpisode}
        onToggle={(value) =>
          updateSettings({ showSeriesPosterOnEpisode: value })
        }
      />
      <TVSettingsToggle
        label={t("home.settings.appearance.theme_music")}
        value={settings.tvThemeMusicEnabled}
        onToggle={(value) => updateSettings({ tvThemeMusicEnabled: value })}
      />

      {/* Lookups the client makes directly, without going through Jellyfin. */}
      <TVSectionHeader title={t("home.settings.plugins.plugins_title")} />
      <TVSettingsToggle
        label={t("home.settings.plugins.wikidata_awards")}
        value={settings.wikidataAwardsEnabled}
        onToggle={(value) => updateSettings({ wikidataAwardsEnabled: value })}
      />
      <TVSettingsToggle
        label={t("home.settings.plugins.opensubtitles_enabled")}
        value={settings.openSubtitlesEnabled}
        onToggle={(value) => updateSettings({ openSubtitlesEnabled: value })}
      />
    </>
  );
}
