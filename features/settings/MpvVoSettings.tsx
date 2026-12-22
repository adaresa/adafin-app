import type React from "react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { SettingValue } from "@/features/settings/SettingValue";
import {
  getActiveVideoPlayerEngine,
  type MpvVoDriver,
  useSettings,
  VideoPlayer,
} from "@/utils/atoms/settings";
import { ListGroup } from "../../components/list/ListGroup";
import { ListItem } from "../../components/list/ListItem";

const VO_DRIVER_OPTIONS: { key: string; value: MpvVoDriver }[] = [
  { key: "home.settings.vo_driver.gpu_next", value: "gpu-next" },
  { key: "home.settings.vo_driver.gpu", value: "gpu" },
];

export const MpvVoSettings: React.FC = () => {
  const { settings, updateSettings } = useSettings();
  const { t } = useTranslation();

  const voDriverOptions = useMemo(
    () => [
      {
        options: VO_DRIVER_OPTIONS.map((option) => ({
          type: "radio" as const,
          label: t(option.key),
          value: option.value,
          selected: option.value === (settings?.mpvVoDriver ?? "gpu-next"),
          onPress: () => updateSettings({ mpvVoDriver: option.value }),
        })),
      },
    ],
    [settings?.mpvVoDriver, t, updateSettings],
  );

  const currentVoDriverLabel = useMemo(() => {
    const option = VO_DRIVER_OPTIONS.find(
      (o) => o.value === (settings?.mpvVoDriver ?? "gpu-next"),
    );
    return option ? t(option.key) : t("home.settings.vo_driver.gpu_next");
  }, [settings?.mpvVoDriver, t]);

  if (Platform.OS !== "android") return null;

  if (!settings) return null;

  // A libmpv concept: it does not steer ExoPlayer.
  if (getActiveVideoPlayerEngine(settings) === VideoPlayer.ExoPlayer) {
    return null;
  }

  return (
    <ListGroup title={t("home.settings.vo_driver.title")}>
      <ListItem title={t("home.settings.vo_driver.vo_mode")}>
        <PlatformDropdown
          groups={voDriverOptions}
          trigger={<SettingValue label={currentVoDriverLabel} />}
          title={t("home.settings.vo_driver.vo_mode")}
        />
      </ListItem>
    </ListGroup>
  );
};
