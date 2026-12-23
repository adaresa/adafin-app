import { useTranslation } from "react-i18next";
import { TVSettingsToggle } from "@/components/tv";
import { useSettings } from "@/utils/atoms/settings";

/** Which rows and pictures Home is made of. */
export function TVHomeScreenSettings() {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  return (
    <>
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
    </>
  );
}
