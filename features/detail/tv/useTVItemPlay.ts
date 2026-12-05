import type {
  BaseItemDto,
  UserItemDataDto,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import type { SelectedOptions } from "@/components/ItemContent";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import type { Settings } from "@/utils/atoms/settings";
import { toBitrateRequest } from "@/utils/bitrate";
import { formatDuration } from "@/utils/time";

interface Options {
  item: BaseItemDto | null | undefined;
  selectedOptions: SelectedOptions | undefined;
  isOffline: boolean;
  isVersionPending: boolean;
  userData: UserItemDataDto | null | undefined;
  settings: Settings;
}

/** The Play button: resume or restart, then hand the selection to the player. */
export function useTVItemPlay({
  item,
  selectedOptions,
  isOffline,
  isVersionPending,
  userData,
  settings,
}: Options) {
  const { t } = useTranslation();
  const playMedia = usePlayMedia();

  const navigateToPlayer = useCallback(
    (playbackPosition: string) => {
      if (!item || !selectedOptions) return;

      // The chooser clears the shuffle queue and the auto-play chain, then picks the player.
      const positionTicks = Number(playbackPosition);
      void playMedia(
        {
          itemId: item.Id!,
          audioIndex: selectedOptions.audioIndex,
          subtitleIndex: selectedOptions.subtitleIndex,
          mediaSourceId: selectedOptions.mediaSource?.Id ?? undefined,
          bitrateValue: toBitrateRequest(selectedOptions.bitrate),
          offline: isOffline,
          playbackPositionTicks: Number.isFinite(positionTicks)
            ? positionTicks
            : 0,
        },
        { item },
      );
    },
    [item, selectedOptions, isOffline, playMedia],
  );

  const handlePlay = () => {
    // The selected version's own resume point is still loading. The press is dropped
    // rather than the button disabled, which would hand its focus to a neighbour.
    if (!item || !selectedOptions || isVersionPending) return;

    const hasPlaybackProgress = (userData?.PlaybackPositionTicks ?? 0) > 0;

    if (hasPlaybackProgress && !settings.showResumeDialog) {
      navigateToPlayer(userData?.PlaybackPositionTicks?.toString() ?? "0");
      return;
    }

    if (hasPlaybackProgress) {
      Alert.alert(
        t("item_card.resume_playback"),
        t("item_card.resume_playback_description"),
        [
          {
            text: t("common.cancel"),
            style: "cancel",
          },
          {
            text: t("item_card.play_from_start"),
            onPress: () => navigateToPlayer("0"),
          },
          {
            text: t("item_card.continue_from", {
              time: formatDuration(userData?.PlaybackPositionTicks),
            }),
            onPress: () =>
              navigateToPlayer(
                userData?.PlaybackPositionTicks?.toString() ?? "0",
              ),
            isPreferred: true,
          },
        ],
      );
    } else {
      navigateToPlayer("0");
    }
  };

  return handlePlay;
}
