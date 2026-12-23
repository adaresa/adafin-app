import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import { MINI_PLAYER_ARTWORK_SIZE } from "@/constants/Music";
import { tide } from "@/design/colors";
import {
  PressableScale,
  usePressFeedback,
} from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import { MINI_BAR_PADDING, MiniBar } from "@/features/shell/MiniBar";
import { musicBarShownAtom } from "@/features/shell/miniBars";
import {
  chosenDeviceAtom,
  type LeftVideo,
  leftVideoAtom,
  leftVideoShownAtom,
  type PlayDevice,
  playDevicesAtom,
} from "./playDevices";
import { RemotePoster } from "./RemotePoster";
import { remoteSnapshotAtom } from "./remoteAtoms";
import { useMoveToDevice } from "./useSendToDevice";

/** How long the offer stands. */
const OFFER_MS = 60_000;
/** Time to walk to a TV and open the app there. */
const REMEMBER_MS = 15 * 60_000;

/**
 * Just after a video was closed here: go on with it on the TV. A TV app opened
 * a little later gets the offer too, which then starts again.
 */
export function LeftVideoBar() {
  const [left, setLeft] = useAtom(leftVideoAtom);
  const devices = useAtomValue(playDevicesAtom);
  const device = useAtomValue(chosenDeviceAtom) ?? devices[0];
  const playsElsewhere = useAtomValue(remoteSnapshotAtom) !== null;
  const setShown = useSetAtom(leftVideoShownAtom);
  const [over, setOver] = useState(false);
  const deviceId = device?.deviceId;

  // What was closed here is old news once another device plays.
  useEffect(() => {
    if (playsElsewhere) setLeft(null);
  }, [playsElsewhere, setLeft]);

  useEffect(() => {
    setOver(false);
    if (!left) return;
    if (deviceId && Date.now() - left.at > REMEMBER_MS) {
      setLeft(null);
      return;
    }
    if (!deviceId) return;
    const timer = setTimeout(() => setOver(true), OFFER_MS);
    return () => clearTimeout(timer);
  }, [left, deviceId, setLeft]);

  const shown = Boolean(left && device && !playsElsewhere && !over);
  useEffect(() => {
    setShown(shown);
    return () => setShown(false);
  }, [shown, setShown]);

  return shown && left && device ? (
    <Offer left={left} device={device} onClose={() => setLeft(null)} />
  ) : null;
}

function Offer({
  left,
  device,
  onClose,
}: {
  left: LeftVideo;
  device: PlayDevice;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const move = useMoveToDevice();
  const overMusic = useAtomValue(musicBarShownAtom);
  const press = usePressFeedback();
  const { item, positionTicks } = left;
  const action = t("play_on.continue", { device: device.name });
  const title = item.SeriesName ?? item.Name;

  return (
    <MiniBar
      above={overMusic ? 1 : 0}
      fraction={item.RunTimeTicks ? positionTicks / item.RunTimeTicks : 0}
      pressStyle={press.style}
    >
      <Pressable
        testID='left-video-bar'
        onPress={() => void move(device, left)}
        onPressIn={press.pressIn}
        onPressOut={press.pressOut}
        style={styles.video}
        accessibilityRole='button'
        accessibilityLabel={[action, title].filter(Boolean).join(", ")}
      >
        <View style={styles.artwork}>
          <RemotePoster item={item} height={MINI_PLAYER_ARTWORK_SIZE} />
        </View>
        <View style={styles.text}>
          <TideText
            variant='cardTitle'
            numberOfLines={1}
            maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
          >
            {action}
          </TideText>
          <TideText
            variant='caption'
            color='text2'
            numberOfLines={1}
            maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
          >
            {title}
          </TideText>
        </View>
        <HeaderIcon name='cast' size={22} tintColor={tide.accentText} />
      </Pressable>
      <PressableScale
        onPress={onClose}
        scale={PRESS_SCALE_SMALL}
        accessibilityRole='button'
        accessibilityLabel={t("common.close")}
        style={styles.close}
      >
        <TideIcon name='close' size={20} />
      </PressableScale>
    </MiniBar>
  );
}

const styles = StyleSheet.create({
  video: {
    flex: 1,
    height: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingLeft: MINI_BAR_PADDING,
  },
  artwork: { width: MINI_PLAYER_ARTWORK_SIZE, alignItems: "center" },
  text: { flex: 1, minWidth: 0, gap: 1 },
  close: {
    width: 52,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
});
