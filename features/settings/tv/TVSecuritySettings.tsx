import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TVSectionHeader } from "@/components/tv";
import { InactivityTimeout, useSettings } from "@/utils/atoms/settings";
import { choices, TVSettingsSelect } from "./TVSettingsSelect";

/** The Security section: signing out after a time without input. */
export function TVSecuritySettings() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();

  const currentInactivityTimeout =
    settings.inactivityTimeout ?? InactivityTimeout.Disabled;

  const inactivityTimeoutOptions = useMemo(
    () =>
      choices(currentInactivityTimeout, [
        {
          label: t("home.settings.security.inactivity_timeout.disabled"),
          value: InactivityTimeout.Disabled,
        },
        {
          label: t("home.settings.security.inactivity_timeout.1_minute"),
          value: InactivityTimeout.OneMinute,
        },
        {
          label: t("home.settings.security.inactivity_timeout.5_minutes"),
          value: InactivityTimeout.FiveMinutes,
        },
        {
          label: t("home.settings.security.inactivity_timeout.15_minutes"),
          value: InactivityTimeout.FifteenMinutes,
        },
        {
          label: t("home.settings.security.inactivity_timeout.30_minutes"),
          value: InactivityTimeout.ThirtyMinutes,
        },
        {
          label: t("home.settings.security.inactivity_timeout.1_hour"),
          value: InactivityTimeout.OneHour,
        },
        {
          label: t("home.settings.security.inactivity_timeout.4_hours"),
          value: InactivityTimeout.FourHours,
        },
        {
          label: t("home.settings.security.inactivity_timeout.24_hours"),
          value: InactivityTimeout.TwentyFourHours,
        },
      ]),
    [t, currentInactivityTimeout],
  );

  return (
    <>
      <TVSectionHeader title={t("home.settings.security.title")} />
      <TVSettingsSelect
        label={t("home.settings.security.inactivity_timeout.title")}
        options={inactivityTimeoutOptions}
        fallback={t("home.settings.security.inactivity_timeout.disabled")}
        onSelect={(value) => updateSettings({ inactivityTimeout: value })}
      />
    </>
  );
}
