import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { earlierUnwatched } from "@/features/detail/video/earlierEpisodes";
import { episodeShort } from "@/features/detail/video/presentation";
import { useMarkItemsPlayed } from "@/hooks/useMarkAsPlayed";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import { useTVPlayEpisode } from "./useTVPlayEpisode";

type Row = TVOptionItem<() => void>;

/** An episode card's menu, behind a long press on OK. */
export function useTVEpisodeMenu({
  allEpisodes,
  onOpen,
}: {
  /** The whole show, for marking what comes before an episode. */
  allEpisodes?: readonly BaseItemDto[];
  onOpen: (episode: BaseItemDto) => void;
}) {
  const { t } = useTranslation();
  const offline = useOfflineMode();
  const { showOptions } = useTVOptionModal();
  const play = useTVPlayEpisode();
  const mark = useMarkItemsPlayed();
  // Read at the press: the row's cards keep one handler through refetches.
  const latest = useRef({ mark, allEpisodes, onOpen });
  latest.current = { mark, allEpisodes, onOpen };

  return useCallback(
    (episode: BaseItemDto) => {
      const { mark, allEpisodes, onOpen } = latest.current;
      const played = episode.UserData?.Played ?? false;
      const started = (episode.UserData?.PlaybackPositionTicks ?? 0) > 0;
      const hasFile = episode.LocationType !== "Virtual";
      const rows: Row[] = [
        {
          label: t("adafin.detail.menu.episode"),
          icon: "info",
          selected: false,
          value: () => onOpen(episode),
        },
      ];
      if (started && hasFile) {
        rows.push({
          label: t("item_card.play_from_start"),
          icon: "restart",
          selected: false,
          value: () => play(episode, { fromStart: true }),
        });
      }
      if (!offline && hasFile) {
        rows.push({
          label: t(
            played ? "item_card.mark_unplayed" : "item_card.mark_played",
          ),
          icon: played ? "watchedFilled" : "watched",
          selected: false,
          value: () => void mark([episode], !played),
        });
      }
      // Offline the show is only its downloads, so "earlier" would be a guess.
      const earlier = offline ? [] : earlierUnwatched(episode, allEpisodes);
      if (earlier.length > 0) {
        const run = async () => {
          if (await mark(earlier, true)) return;
          Alert.alert(
            t("adafin.detail.mark_earlier_failed_title"),
            t("adafin.detail.mark_earlier_failed_message"),
          );
        };
        rows.push({
          label: t("adafin.detail.mark_earlier"),
          icon: "watched",
          selected: false,
          value: () => {},
          // Asked first: undoing it is one episode at a time.
          page: {
            title: t("adafin.detail.mark_earlier_title"),
            options: [
              {
                label: t("item_card.mark_played"),
                sublabel: t("adafin.detail.mark_earlier_message", {
                  count: earlier.length,
                  episode: episodeShort(t, episode),
                }),
                selected: false,
                value: () => void run(),
              },
            ],
            onSelect: (choose: () => void) => choose(),
          },
        });
      }
      showOptions<() => void>({
        title: episode.Name ?? "",
        options: rows,
        onSelect: (choose) => choose(),
        // The episode's page would open under the panel's own route.
        deferApplyUntilDismissed: true,
      });
    },
    [t, offline, play, showOptions],
  );
}
