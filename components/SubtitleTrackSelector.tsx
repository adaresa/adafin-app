import type { MediaSourceInfo } from "@jellyfin/sdk/lib/generated-client/models";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import { buildSubtitleMenu } from "@/features/player/trackMenu";
import { simpleTrackLabels } from "@/utils/jellyfin/trackLabel";
import { MenuListItem } from "./list/MenuListItem";
import type { OptionGroup } from "./PlatformDropdown";

interface Props {
  source?: MediaSourceInfo;
  onChange: (value: number) => void;
  selected?: number | undefined;
}

export const SubtitleTrackSelector: React.FC<Props> = ({
  source,
  onChange,
  selected,
}) => {
  const { t } = useTranslation();

  const rows = useMemo(() => {
    const labels = simpleTrackLabels(
      source?.MediaStreams?.filter((s) => s.Type === "Subtitle") ?? [],
    );
    return buildSubtitleMenu(source?.MediaStreams, {
      selectedIndex: selected ?? SUBTITLES_OFF,
      offLabel: t("item_card.none"),
      isTranscoding: Boolean(source?.TranscodingUrl),
      formatLabel: (s) =>
        labels.get(s.Index ?? -1) ?? `Subtitle Stream ${s.Index}`,
    });
  }, [source, selected, t]);

  const selectedRow = useMemo(
    () => rows.find((r) => r.kind === "server" && r.selected),
    [rows],
  );

  const optionGroups: OptionGroup[] = useMemo(
    () => [
      {
        options: rows.map((row) => ({
          type: "radio" as const,
          label: row.label,
          value: row.index,
          selected: row.selected,
          onPress: () => onChange(row.index),
        })),
      },
    ],
    [rows, onChange],
  );

  // "Off" is always present, so emptiness is about the server tracks.
  if (Platform.isTV || !rows.some((r) => r.kind === "server")) return null;

  return (
    <MenuListItem
      title={t("item_card.subtitles.label")}
      value={selectedRow?.label ?? t("item_card.none")}
      groups={optionGroups}
    />
  );
};
