import type React from "react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { STILL_WATCHING_PRESET_ORDER } from "@/constants/StillWatching";
import { SettingValue } from "@/features/settings/SettingValue";
import { stillWatchingPresetLabel } from "@/features/settings/stillWatchingPresetLabel";
import useRouter from "@/hooks/useAppRouter";
import { useSettings } from "@/utils/atoms/settings";
import { coerceStillWatchingPreset } from "@/utils/stillWatching";
import { ListGroup } from "../../components/list/ListGroup";
import { ListItem } from "../../components/list/ListItem";

export const PlaybackControlsSettings: React.FC = () => {
  const router = useRouter();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const { t } = useTranslation();

  const stillWatchingOptions = useMemo(
    () => [
      {
        options: STILL_WATCHING_PRESET_ORDER.map((preset) => ({
          type: "radio" as const,
          label: stillWatchingPresetLabel(t, preset),
          value: preset,
          selected:
            preset === coerceStillWatchingPreset(settings?.stillWatchingPreset),
          onPress: () => updateSettings({ stillWatchingPreset: preset }),
        })),
      },
    ],
    [settings?.stillWatchingPreset, t, updateSettings],
  );

  if (!settings) return null;

  return (
    <ListGroup title={t("home.settings.playback_controls.watching")}>
      <ListItem
        title={t("home.settings.other.auto_play_next_episode")}
        disabled={pluginSettings?.autoPlayNextEpisode?.locked}
      >
        <SettingSwitch
          value={settings.autoPlayNextEpisode}
          disabled={pluginSettings?.autoPlayNextEpisode?.locked}
          onValueChange={(autoPlayNextEpisode) =>
            updateSettings({ autoPlayNextEpisode })
          }
        />
      </ListItem>

      <ListItem
        title={t("home.settings.other.still_watching")}
        subtitle={t("home.settings.other.still_watching_hint")}
        disabled={
          !settings.autoPlayNextEpisode ||
          pluginSettings?.stillWatchingPreset?.locked
        }
      >
        <PlatformDropdown
          groups={stillWatchingOptions}
          trigger={
            <SettingValue
              label={stillWatchingPresetLabel(t, settings.stillWatchingPreset)}
            />
          }
          title={t("home.settings.other.still_watching")}
        />
      </ListItem>

      <ListItem
        title={t("home.settings.other.segment_skip_settings")}
        subtitle={t("home.settings.other.segment_skip_settings_description")}
        onPress={() => router.push("/settings/segment-skip/page")}
        showArrow
      />
    </ListGroup>
  );
};
