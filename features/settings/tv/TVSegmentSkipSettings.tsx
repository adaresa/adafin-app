import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TVSectionHeader } from "@/components/tv";
import { type SegmentSkipMode, useSettings } from "@/utils/atoms/settings";
import { choices, TVSettingsSelect } from "./TVSettingsSelect";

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

const MODES: SegmentSkipMode[] = ["auto", "ask", "none"];

const useSegmentSkip = () => {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const labels = useMemo(
    () =>
      MODES.map((value) => ({
        label: t(`home.settings.other.segment_skip_${value}`),
        value,
      })),
    [t],
  );
  const rows = SEGMENT_SKIP_ROWS.map((row) => ({
    ...row,
    mode: (settings[row.key] ?? "ask") as SegmentSkipMode,
    locked: pluginSettings?.[row.key]?.locked ?? false,
  }));
  return { t, labels, rows, updateSettings };
};

/** One answer for every kind of segment. */
export function TVSegmentSkipSetting() {
  const { t, labels, rows, updateSettings } = useSegmentSkip();
  const open = rows.filter(({ locked }) => !locked);
  const modes = new Set(rows.map(({ mode }) => mode));
  return (
    <TVSettingsSelect
      label={t("home.settings.other.segment_skip_settings")}
      options={choices<SegmentSkipMode | undefined>(
        modes.size === 1 ? rows[0].mode : undefined,
        labels,
      )}
      fallback={t("home.settings.other.segment_skip_mixed")}
      disabledByAdmin={open.length === 0}
      onSelect={(mode) =>
        updateSettings(Object.fromEntries(open.map(({ key }) => [key, mode])))
      }
    />
  );
}

/** An answer for each. */
export function TVSegmentSkipSettings() {
  const { t, labels, rows, updateSettings } = useSegmentSkip();
  return (
    <>
      <TVSectionHeader title={t("home.settings.other.segment_skip_settings")} />
      {rows.map(({ key, labelKey, mode, locked }) => (
        <TVSettingsSelect
          key={key}
          label={t(`home.settings.other.${labelKey}`)}
          options={choices(mode, labels)}
          fallback={t("home.settings.other.segment_skip_ask")}
          disabledByAdmin={locked}
          onSelect={(value) => updateSettings({ [key]: value })}
        />
      ))}
    </>
  );
}
