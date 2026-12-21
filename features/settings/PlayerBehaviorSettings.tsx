import { Ionicons } from "@expo/vector-icons";
import type React from "react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { Text } from "@/components/common/Text";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { PlatformDropdown } from "@/components/PlatformDropdown";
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

  if (!settings) return null;

  return (
    <ListGroup title={t("home.settings.other.other_title")} className='mb-4'>
      <ListItem
        title={t("home.settings.other.video_orientation")}
        disabled={pluginSettings?.defaultVideoOrientation?.locked}
      >
        <PlatformDropdown
          groups={orientationOptions}
          trigger={
            <View className='flex flex-row items-center justify-between py-1.5 pl-3'>
              <Text className='mr-1 text-[#8E8D91]'>
                {t(
                  orientationTranslations[
                    settings.defaultVideoOrientation as keyof typeof orientationTranslations
                  ],
                ) || "Unknown Orientation"}
              </Text>
              <Ionicons name='chevron-expand-sharp' size={18} color='#5A5960' />
            </View>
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
        title={t("home.settings.other.disable_haptic_feedback")}
        disabled={pluginSettings?.disableHapticFeedback?.locked}
      >
        <SettingSwitch
          value={settings.disableHapticFeedback}
          disabled={pluginSettings?.disableHapticFeedback?.locked}
          onValueChange={(disableHapticFeedback) =>
            updateSettings({ disableHapticFeedback })
          }
        />
      </ListItem>
    </ListGroup>
  );
};
