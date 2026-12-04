import { useTranslation } from "react-i18next";
import type { TVOptionItem } from "@/components/tv";
import { TVSectionHeader, TVSettingsOptionButton } from "@/components/tv";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { type SegmentSkipMode, useSettings } from "@/utils/atoms/settings";

const SEGMENT_SKIP_ROWS: {
  key:
    | "skipIntro"
    | "skipOutro"
    | "skipRecap"
    | "skipCommercial"
    | "skipPreview";
  labelKey: string;
}[] = [
  { key: "skipIntro", labelKey: "skip_intro" },
  { key: "skipOutro", labelKey: "skip_outro" },
  { key: "skipRecap", labelKey: "skip_recap" },
  { key: "skipCommercial", labelKey: "skip_commercial" },
  { key: "skipPreview", labelKey: "skip_preview" },
];

/** One auto/ask/none choice per segment type. */
export function TVSegmentSkipSettings() {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const { showOptions } = useTVOptionModal();

  const segmentSkipModeLabel = (mode: SegmentSkipMode) =>
    t(`home.settings.other.segment_skip_${mode}`);

  const buildSegmentSkipOptions = (
    current: SegmentSkipMode,
  ): TVOptionItem<SegmentSkipMode>[] => [
    {
      label: t("home.settings.other.segment_skip_auto"),
      value: "auto",
      selected: current === "auto",
    },
    {
      label: t("home.settings.other.segment_skip_ask"),
      value: "ask",
      selected: current === "ask",
    },
    {
      label: t("home.settings.other.segment_skip_none"),
      value: "none",
      selected: current === "none",
    },
  ];

  return (
    <>
      <TVSectionHeader title={t("home.settings.other.segment_skip_settings")} />
      {SEGMENT_SKIP_ROWS.map((row) => {
        const current = (settings[row.key] ?? "ask") as SegmentSkipMode;
        const rowLabel = t(`home.settings.other.${row.labelKey}`);
        const lockedByAdmin = pluginSettings?.[row.key]?.locked ?? false;
        return (
          <TVSettingsOptionButton
            key={row.key}
            label={rowLabel}
            value={segmentSkipModeLabel(current)}
            disabledByAdmin={lockedByAdmin}
            onPress={() => {
              if (lockedByAdmin) return;
              showOptions({
                title: rowLabel,
                options: buildSegmentSkipOptions(current),
                onSelect: (value) => updateSettings({ [row.key]: value }),
              });
            }}
          />
        );
      })}
    </>
  );
}
