import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useAtomValue } from "jotai";
import { type FC, memo, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, View } from "react-native";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { readLocalPlayback } from "@/features/remote/localPlayback";
import { PlayOnSheet } from "@/features/remote/PlayOnSheet";
import {
  type PlayDevice,
  playDevicesAtom,
} from "@/features/remote/playDevices";
import { useMoveToDevice } from "@/features/remote/useSendToDevice";
import useRouter from "@/hooks/useAppRouter";
import { useControlsSafeAreaInsets } from "@/hooks/useControlsSafeAreaInsets";
import { useHaptic } from "@/hooks/useHaptic";
import { useOrientation } from "@/hooks/useOrientation";
import { OrientationLock } from "@/packages/expo-screen-orientation";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { episodePosition } from "@/utils/media/format";
import { PLAYER_CHROME } from "./constants";
import { PlayerIconButton } from "./PlayerIconButton";

/** The close button's glyph lines up with the screen's margin, not its target. */
const EDGE = layout.screenMargin - (PLAYER_CHROME.TARGET - 24) / 2;

/** Leaves the player; opened from a link or a notification there is nothing to go back to. */
export const useClosePlayer = () => {
  const router = useRouter();
  const lightHapticFeedback = useHaptic("light");
  return useCallback(
    (options?: { quiet?: boolean }) => {
      if (!options?.quiet) lightHapticFeedback();
      if (router.canGoBack?.() === false) {
        router.replace("/(auth)/(tabs)/(home)");
        return;
      }
      router.back();
    },
    [router, lightHapticFeedback],
  );
};

interface PlayerTopBarProps {
  item: BaseItemDto;
  /** Over the title, in place of the year or the episode. */
  groupStatus?: string;
  startPictureInPicture?: () => void;
}

const PlayerTopBarComponent: FC<PlayerTopBarProps> = ({
  item,
  groupStatus,
  startPictureInPicture,
}) => {
  const { t } = useTranslation();
  const insets = useControlsSafeAreaInsets();
  const lightHapticFeedback = useHaptic("light");
  const { orientation, lockOrientation } = useOrientation();
  const [isTogglingOrientation, setIsTogglingOrientation] = useState(false);
  const close = useClosePlayer();

  const toggleOrientation = useCallback(async () => {
    if (isTogglingOrientation) return;

    setIsTogglingOrientation(true);
    lightHapticFeedback();

    try {
      const isPortrait =
        orientation === OrientationLock.PORTRAIT_UP ||
        orientation === OrientationLock.PORTRAIT_DOWN;

      await lockOrientation(
        isPortrait ? OrientationLock.LANDSCAPE : OrientationLock.PORTRAIT_UP,
      );
    } finally {
      setIsTogglingOrientation(false);
    }
  }, [
    orientation,
    lockOrientation,
    isTogglingOrientation,
    lightHapticFeedback,
  ]);

  const eyebrow = groupStatus
    ? groupStatus
    : item.Type === "Episode"
      ? [
          episodePosition(t, item.ParentIndexNumber, item.IndexNumber),
          item.SeriesName,
        ]
          .filter(Boolean)
          .join(" · ")
      : item.Type === "Audio"
        ? item.Album
        : item.ProductionYear?.toString();

  return (
    <View
      pointerEvents='box-none'
      style={[
        styles.bar,
        {
          paddingTop: insets.top + 6,
          paddingLeft: insets.left + EDGE,
          paddingRight: insets.right + EDGE,
        },
      ]}
    >
      <PlayerIconButton
        icon='close'
        accessibilityLabel={t("player.close_player")}
        onPress={() => close()}
      />
      <View pointerEvents='none' style={styles.titles}>
        {eyebrow ? (
          <TideText variant='eyebrow' color='textBody' numberOfLines={1}>
            {eyebrow}
          </TideText>
        ) : null}
        <TideText
          variant='barTitle'
          numberOfLines={1}
          style={eyebrow ? styles.title : undefined}
        >
          {item.Name}
        </TideText>
      </View>
      <PlayOnTVButton />
      {startPictureInPicture ? (
        <PlayerIconButton
          icon='pictureInPicture'
          accessibilityLabel={t("player.picture_in_picture")}
          onPress={startPictureInPicture}
        />
      ) : null}
      {/* Android only: iOS does not reliably rotate the player back to portrait. */}
      {Platform.OS === "android" ? (
        <PlayerIconButton
          icon='rotate'
          accessibilityLabel={t("accessibility.toggle_orientation")}
          accessibilityHint={t("accessibility.toggle_orientation_hint")}
          onPress={toggleOrientation}
          disabled={isTogglingOrientation}
        />
      ) : null}
    </View>
  );
};

/** Moves the video to another device that can play: straight there when it is the only one. */
function PlayOnTVButton() {
  const devices = useAtomValue(playDevicesAtom);
  return devices.length > 0 ? <MoveButton devices={devices} /> : null;
}

function MoveButton({ devices }: { devices: PlayDevice[] }) {
  const { t } = useTranslation();
  const move = useMoveToDevice();
  const { showModal } = useGlobalModal();
  const only = devices.length === 1 ? devices[0] : undefined;
  return (
    <PlayerIconButton
      icon='playOnDevice'
      accessibilityLabel={
        only ? t("play_on.continue", { device: only.name }) : t("play_on.move")
      }
      onPress={() => {
        if (only) void move(only, readLocalPlayback());
        else showModal(<PlayOnSheet />);
      }}
    />
  );
}

export const PlayerTopBar = memo(PlayerTopBarComponent);

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 6,
  },
  titles: { flex: 1, minWidth: 0, marginHorizontal: 6 },
  title: { marginTop: 3 },
});
