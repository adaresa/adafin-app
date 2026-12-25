import type React from "react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { type ViewProps } from "react-native";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { SettingValue } from "@/features/settings/SettingValue";
import {
  getActiveVideoPlayer,
  isNativePlayerSupported,
  useSettings,
  VideoPlayer,
} from "@/utils/atoms/settings";
import { ListGroup } from "../../components/list/ListGroup";
import { ListItem } from "../../components/list/ListItem";

// Not "MPV": both run the MPV engine, only the controls layer differs.
const PLAYER_OPTIONS: { key: string; value: VideoPlayer }[] = [
  { key: "home.settings.video_player.native", value: VideoPlayer.Native },
  { key: "home.settings.video_player.classic", value: VideoPlayer.MPV },
];

/** iPhone and iPad only: everywhere else has one player for touch. */
export const VideoPlayerSelector: React.FC<ViewProps> = ({ ...props }) => {
  const { settings, updateSettings } = useSettings();
  const { t } = useTranslation();

  // The effective choice: unset resolves to Native on iPhone.
  const activePlayer = getActiveVideoPlayer(settings);

  const playerOptionGroups = useMemo(
    () => [
      {
        options: PLAYER_OPTIONS.map((option) => ({
          type: "radio" as const,
          label: t(option.key),
          value: option.value,
          selected: option.value === activePlayer,
          onPress: () => updateSettings({ videoPlayer: option.value }),
        })),
      },
    ],
    [activePlayer, t, updateSettings],
  );

  const currentPlayerLabel = useMemo(() => {
    const option = PLAYER_OPTIONS.find((o) => o.value === activePlayer);
    return option ? t(option.key) : t("home.settings.video_player.classic");
  }, [activePlayer, t]);

  if (!isNativePlayerSupported) return null;

  if (!settings) return null;

  return (
    <ListGroup
      description={t("home.settings.video_player.native_note")}
      {...props}
    >
      <ListItem title={t("home.settings.video_player.title")}>
        <PlatformDropdown
          groups={playerOptionGroups}
          trigger={<SettingValue label={currentPlayerLabel} />}
          title={t("home.settings.video_player.title")}
        />
      </ListItem>
    </ListGroup>
  );
};
