import type { MediaStream } from "@jellyfin/sdk/lib/generated-client/models";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SUBTITLE_SIZE } from "@/constants/Playback";
import { useSettings } from "@/utils/atoms/settings";
import { compareTracksForMenu } from "@/utils/jellyfin/subtitleUtils";
import {
  simpleTrackLabels,
  tagOriginalAudioTrack,
} from "@/utils/jellyfin/trackLabel";
import { SUBTITLES_OFF } from "../subtitleIndex";
import { Choices, PlayerMenu, Stepper } from "./PlayerMenu";

/** Audio beside subtitles, by language. */
export function TracksMenu({
  streams,
  audioIndex,
  subtitleIndex,
  onAudio,
  onSubtitle,
}: {
  streams: MediaStream[];
  audioIndex: number;
  subtitleIndex: number;
  onAudio: (index: number) => void;
  onSubtitle: (index: number) => void;
}) {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const { audio, subtitles } = useMemo(() => {
    const named = (type: "Audio" | "Subtitle") => {
      const ofType = streams.filter((stream) => stream.Type === type);
      const labels = simpleTrackLabels(ofType);
      return ofType
        .sort(type === "Subtitle" ? compareTracksForMenu : undefined)
        .map((stream) => {
          const index = stream.Index ?? SUBTITLES_OFF;
          const label = labels.get(index) ?? "";
          return {
            index,
            label:
              type === "Audio"
                ? tagOriginalAudioTrack(
                    label,
                    stream,
                    t("common.original_audio"),
                  )
                : label,
          };
        });
    };
    return {
      audio: named("Audio"),
      subtitles: [
        { index: SUBTITLES_OFF, label: t("player.subtitles_off") },
        ...named("Subtitle"),
      ],
    };
  }, [streams, t]);

  const size = settings.subtitleSize;
  const locked = pluginSettings?.subtitleSize?.locked === true;
  const { min, max, step } = SUBTITLE_SIZE;
  const resize = (by: number) => {
    const next = Math.round((size + by) * 10) / 10;
    return locked || next < min || next > max
      ? undefined
      : () => updateSettings({ subtitleSize: next });
  };

  return (
    <PlayerMenu label={t("player.audio_and_subtitles")}>
      {audio.length > 0 ? (
        <Choices
          title={t("player.menu.audio")}
          choices={audio.map(({ index, label }) => ({
            key: String(index),
            label,
            selected: index === audioIndex,
            choose: () => index !== audioIndex && onAudio(index),
          }))}
        />
      ) : null}
      <Choices
        title={t("player.menu.subtitles")}
        choices={subtitles.map(({ index, label }) => ({
          key: String(index),
          label,
          selected: index === subtitleIndex,
          choose: () => index !== subtitleIndex && onSubtitle(index),
        }))}
      >
        {subtitles.length > 1 ? (
          <Stepper
            label={t("player.menu.subtitle_size")}
            value={`${size.toFixed(1)}×`}
            less={{ label: t("player.smaller_subtitles"), run: resize(-step) }}
            more={{ label: t("player.larger_subtitles"), run: resize(step) }}
          />
        ) : null}
      </Choices>
    </PlayerMenu>
  );
}
