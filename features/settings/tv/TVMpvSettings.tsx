import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TVSectionHeader } from "@/components/tv";
import {
  type MpvCacheMode,
  type MpvVoDriver,
  useSettings,
} from "@/utils/atoms/settings";
import { TVSettingsRangeStepper } from "./TVSettingsRangeStepper";
import { choices, TVSettingsSelect } from "./TVSettingsSelect";

/** The Buffer and Video Output sections, which only steer mpv. */
export function TVMpvSettings() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();

  const currentCacheMode = settings.mpvCacheEnabled ?? "auto";
  const currentVoDriver = settings.mpvVoDriver ?? "gpu-next";

  const cacheModeOptions = useMemo(
    () =>
      choices<MpvCacheMode>(currentCacheMode, [
        { label: t("home.settings.buffer.cache_auto"), value: "auto" },
        { label: t("home.settings.buffer.cache_yes"), value: "yes" },
        { label: t("home.settings.buffer.cache_no"), value: "no" },
      ]),
    [t, currentCacheMode],
  );

  const voDriverOptions = useMemo(
    () =>
      choices<MpvVoDriver>(currentVoDriver, [
        { label: t("home.settings.vo_driver.gpu_next"), value: "gpu-next" },
        { label: t("home.settings.vo_driver.gpu"), value: "gpu" },
      ]),
    [t, currentVoDriver],
  );

  return (
    <>
      <TVSectionHeader title={t("home.settings.buffer.title")} />
      <TVSettingsSelect
        label={t("home.settings.buffer.cache_mode")}
        options={cacheModeOptions}
        fallback={t("home.settings.buffer.cache_auto")}
        onSelect={(value) => updateSettings({ mpvCacheEnabled: value })}
      />

      <TVSectionHeader title={t("home.settings.vo_driver.title")} />
      <TVSettingsSelect
        label={t("home.settings.vo_driver.vo_mode")}
        options={voDriverOptions}
        fallback={t("home.settings.vo_driver.gpu_next")}
        onSelect={(value) => updateSettings({ mpvVoDriver: value })}
      />

      <TVSettingsRangeStepper
        label={t("home.settings.buffer.buffer_duration")}
        value={settings.mpvCacheSeconds ?? 10}
        step={5}
        min={5}
        max={120}
        onChange={(value) => updateSettings({ mpvCacheSeconds: value })}
        formatValue={(v) => `${v}s`}
      />
      <TVSettingsRangeStepper
        label={t("home.settings.buffer.max_cache_size")}
        value={settings.mpvDemuxerMaxBytes ?? 150}
        step={25}
        min={50}
        max={500}
        onChange={(value) => updateSettings({ mpvDemuxerMaxBytes: value })}
        formatValue={(v) => `${v} MB`}
      />
      <TVSettingsRangeStepper
        label={t("home.settings.buffer.max_backward_cache")}
        value={settings.mpvDemuxerMaxBackBytes ?? 50}
        step={25}
        min={25}
        max={200}
        onChange={(value) => updateSettings({ mpvDemuxerMaxBackBytes: value })}
        formatValue={(v) => `${v} MB`}
      />
    </>
  );
}
