import type React from "react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { PLAYBACK_SPEEDS } from "@/components/PlaybackSpeedSelector";
import { SettingValue } from "@/features/settings/SettingValue";
import * as ScreenOrientation from "@/packages/expo-screen-orientation";
import { ScreenOrientationEnum, useSettings } from "@/utils/atoms/settings";

/** The player's rarely changed switches, under Advanced. */
export const PlayerBehaviorSettings: React.FC = () => {
  const { settings, updateSettings, pluginSettings } = useSettings();
  const { t } = useTranslation();

  const orientations = [
    ScreenOrientation.OrientationLock.DEFAULT,
    ScreenOrientation.OrientationLock.PORTRAIT_UP,
    ScreenOrientation.OrientationLock.LANDSCAPE,
    ScreenOrientation.OrientationLock.LANDSCAPE_LEFT,
    ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT,
  ];

  const orientationTranslations = useMemo(
    () => ({
      [ScreenOrientation.OrientationLock.DEFAULT]:
        "home.settings.other.orientations.DEFAULT",
      [ScreenOrientation.OrientationLock.PORTRAIT_UP]:
        "home.settings.other.orientations.PORTRAIT_UP",
      [ScreenOrientation.OrientationLock.LANDSCAPE]:
        "home.settings.other.orientations.LANDSCAPE",
      [ScreenOrientation.OrientationLock.LANDSCAPE_LEFT]:
        "home.settings.other.orientations.LANDSCAPE_LEFT",
      [ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT]:
        "home.settings.other.orientations.LANDSCAPE_RIGHT",
    }),
    [],
  );

  const orientationOptions = useMemo(
    () => [
      {
        options: orientations.map((orientation) => ({
          type: "radio" as const,
          label: t(ScreenOrientationEnum[orientation]),
          value: String(orientation),
          selected: orientation === settings?.defaultVideoOrientation,
          onPress: () =>
            updateSettings({ defaultVideoOrientation: orientation }),
        })),
      },
    ],
    [orientations, settings?.defaultVideoOrientation, t, updateSettings],
  );

  const playbackSpeedOptions = useMemo(
    () => [
      {
        options: PLAYBACK_SPEEDS.map((speed) => ({
          type: "radio" as const,
          label: speed.label,
          value: speed.value,
          selected: speed.value === settings?.defaultPlaybackSpeed,
          onPress: () => updateSettings({ defaultPlaybackSpeed: speed.value }),
        })),
      },
    ],
    [settings?.defaultPlaybackSpeed, updateSettings],
  );

  if (!settings) return null;

  return (
    <ListGroup title={t("home.settings.other.other_title")}>
      <ListItem
        title={t("home.settings.other.default_playback_speed")}
        disabled={pluginSettings?.defaultPlaybackSpeed?.locked}
      >
        <PlatformDropdown
          groups={playbackSpeedOptions}
          trigger={
            <SettingValue
              label={
                PLAYBACK_SPEEDS.find(
                  (s) => s.value === settings.defaultPlaybackSpeed,
                )?.label ?? "1x"
              }
            />
          }
          title={t("home.settings.other.default_playback_speed")}
        />
      </ListItem>

      <ListItem
        title={t("home.settings.other.video_orientation")}
        disabled={pluginSettings?.defaultVideoOrientation?.locked}
      >
        <PlatformDropdown
          groups={orientationOptions}
          trigger={
            <SettingValue
              label={
                t(
                  orientationTranslations[
                    settings.defaultVideoOrientation as keyof typeof orientationTranslations
                  ],
                ) || "Unknown Orientation"
              }
            />
          }
          title={t("home.settings.other.orientation")}
        />
      </ListItem>

      <ListItem
        title={t("home.settings.other.safe_area_in_controls")}
        disabled={pluginSettings?.safeAreaInControlsEnabled?.locked}
      >
        <SettingSwitch
          value={settings.safeAreaInControlsEnabled}
          disabled={pluginSettings?.safeAreaInControlsEnabled?.locked}
          onValueChange={(value) =>
            updateSettings({ safeAreaInControlsEnabled: value })
          }
        />
      </ListItem>

      <ListItem
        title={t("home.settings.other.resume_dialog")}
        disabled={pluginSettings?.showResumeDialog?.locked}
      >
        <SettingSwitch
          value={settings.showResumeDialog}
          disabled={pluginSettings?.showResumeDialog?.locked}
          onValueChange={(showResumeDialog) =>
            updateSettings({ showResumeDialog })
          }
        />
      </ListItem>

      <ListItem
        title={t("home.settings.other.haptic_feedback")}
        disabled={pluginSettings?.disableHapticFeedback?.locked}
      >
        <SettingSwitch
          value={!settings.disableHapticFeedback}
          disabled={pluginSettings?.disableHapticFeedback?.locked}
          onValueChange={(on) => updateSettings({ disableHapticFeedback: !on })}
        />
      </ListItem>
    </ListGroup>
  );
};
