import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { SelectedOptions } from "@/components/ItemContent";
import { TVOptionButton } from "@/components/tv";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { useTVSubtitleModal } from "@/hooks/useTVSubtitleModal";
import { scaleSize } from "@/utils/scaleSize";
import type { TVTrackOptions } from "./useTVTrackOptions";

interface TVPlaybackOptionsRowProps {
  item: BaseItemDto;
  selectedOptions: SelectedOptions;
  tracks: TVTrackOptions;
}

/** The quality, version, audio and subtitle buttons. */
export function TVPlaybackOptionsRow({
  item,
  selectedOptions,
  tracks,
}: TVPlaybackOptionsRowProps) {
  const { t } = useTranslation();
  const { showOptions } = useTVOptionModal();
  const { showSubtitleModal } = useTVSubtitleModal();

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        flexWrap: "wrap",
        rowGap: scaleSize(12),
        gap: scaleSize(12),
        marginBottom: scaleSize(20),
      }}
    >
      <TVOptionButton
        label={t("item_card.quality")}
        value={tracks.selectedQualityLabel}
        maxWidth={scaleSize(200)}
        onPress={() =>
          showOptions({
            title: t("item_card.quality"),
            options: tracks.qualityOptions,
            onSelect: tracks.handleQualityChange,
          })
        }
      />

      {tracks.mediaSources.length > 1 && (
        <TVOptionButton
          label={t("item_card.video")}
          value={tracks.selectedMediaSourceLabel}
          maxWidth={scaleSize(280)}
          onPress={() =>
            showOptions({
              title: t("item_card.video"),
              options: tracks.mediaSourceOptions,
              onSelect: tracks.handleMediaSourceChange,
            })
          }
        />
      )}

      {tracks.audioRows.length > 0 && (
        <TVOptionButton
          label={t("item_card.audio")}
          value={tracks.selectedAudioLabel}
          maxWidth={scaleSize(280)}
          onPress={() =>
            showOptions({
              title: t("item_card.audio"),
              options: tracks.audioOptions,
              onSelect: tracks.handleAudioChange,
            })
          }
        />
      )}

      {(tracks.subtitleRows.some((row) => row.kind === "server") ||
        selectedOptions?.subtitleIndex !== undefined) && (
        <TVOptionButton
          label={t("item_card.subtitles.label")}
          value={tracks.selectedSubtitleLabel}
          maxWidth={scaleSize(280)}
          onPress={() =>
            showSubtitleModal({
              item,
              mediaSourceId: selectedOptions?.mediaSource?.Id,
              subtitleTracks: tracks.subtitleTracksForModal,
              currentSubtitleIndex: selectedOptions?.subtitleIndex ?? -1,
              // The modal owns its own "None", so hand the builder's off row
              // back rather than a bare -1.
              onDisableSubtitles: () => {
                const offRow = tracks.subtitleRows.find(
                  (row) => row.kind === "off",
                );
                if (offRow) tracks.handleSubtitleChange(offRow);
              },
              onServerSubtitleDownloaded: tracks.handleServerSubtitleDownloaded,
              onLocalSubtitleDownloaded: tracks.handleLocalSubtitleDownloaded,
              refreshSubtitleTracks: tracks.refreshSubtitleTracks,
            })
          }
        />
      )}
    </View>
  );
}
