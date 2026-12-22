import type {
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import {
  simpleTrackLabels,
  tagOriginalAudioTrack,
} from "@/utils/jellyfin/trackLabel";
import { MenuListItem } from "./list/MenuListItem";
import type { OptionGroup } from "./PlatformDropdown";

interface Props {
  source?: MediaSourceInfo;
  onChange: (value: number) => void;
  selected?: number | undefined;
}

export const AudioTrackSelector: React.FC<Props> = ({
  source,
  onChange,
  selected,
}) => {
  const isTv = Platform.isTV;
  const { t } = useTranslation();
  const originalLabel = t("common.original_audio");

  const audioStreams = useMemo(
    () => source?.MediaStreams?.filter((x) => x.Type === "Audio"),
    [source],
  );

  const labels = useMemo(
    () => simpleTrackLabels(audioStreams ?? []),
    [audioStreams],
  );

  const selectedAudioSteam = useMemo(
    () => audioStreams?.find((x) => x.Index === selected),
    [audioStreams, selected],
  );

  // One label for the row and the trigger, so the closed selector reads like the pick.
  const labelFor = useCallback(
    (audio: MediaStream, position: number) =>
      tagOriginalAudioTrack(
        labels.get(audio.Index ?? -1) ?? `Audio Stream ${position + 1}`,
        audio,
        originalLabel,
      ),
    [labels, originalLabel],
  );

  const optionGroups: OptionGroup[] = useMemo(
    () => [
      {
        options:
          audioStreams?.map((audio, idx) => ({
            type: "radio" as const,
            label: labelFor(audio, idx),
            value: audio.Index ?? idx,
            selected: audio.Index === selected,
            onPress: () => {
              if (audio.Index !== null && audio.Index !== undefined) {
                onChange(audio.Index);
              }
            },
          })) || [],
      },
    ],
    [audioStreams, selected, onChange, labelFor],
  );

  if (isTv) return null;

  return (
    <MenuListItem
      title={t("item_card.audio")}
      value={
        selectedAudioSteam
          ? labelFor(
              selectedAudioSteam,
              audioStreams?.indexOf(selectedAudioSteam) ?? 0,
            )
          : ""
      }
      groups={optionGroups}
    />
  );
};
