import { useTranslation } from "react-i18next";
import { TVSectionHeader, TVSettingsToggle } from "@/components/tv";
import { useSettings } from "@/utils/atoms/settings";

/** Lookups the client makes directly, without going through Jellyfin. */
export function TVLookupSettings() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  return (
    <>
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
