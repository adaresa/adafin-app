import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { MINI_PLAYER_ARTWORK_SIZE } from "@/constants/Music";
import { tide } from "@/design/colors";
import {
  PressableScale,
  usePressFeedback,
} from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL, popFrom } from "@/design/motion";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import { MINI_BAR_PADDING, MiniBar } from "@/features/shell/MiniBar";
import { musicBarShownAtom } from "@/features/shell/miniBars";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { RemotePoster } from "./RemotePoster";
import { RemoteSheet } from "./RemoteSheet";
import { remoteSnapshotAtom } from "./remoteAtoms";
import { type Remote, useRemote } from "./useRemote";

/** What plays on this person's TV, over the tab bar: a tap opens the remote. */
export function RemoteBar() {
  // On its own, so that nothing ticks while nothing plays.
  return useAtomValue(remoteSnapshotAtom) ? <LiveBar /> : null;
}

function LiveBar() {
  const remote = useRemote();
  return remote ? <Bar remote={remote} /> : null;
}

function Bar({ remote }: { remote: Remote }) {
  const { t } = useTranslation();
  const { showModal } = useGlobalModal();
  const overMusic = useAtomValue(musicBarShownAtom);
  const press = usePressFeedback();
  const { session, device, playback, busy, playPause } = remote;
  const item = session.NowPlayingItem;
  const title = item.SeriesName ?? item.Name;
  const where = t(playback.paused ? "remote.paused_on" : "remote.playing_on", {
    device,
  });

  return (
    <MiniBar
      above={overMusic ? 1 : 0}
      fraction={
        playback.durationTicks
          ? playback.positionTicks / playback.durationTicks
          : 0
      }
      pressStyle={press.style}
    >
      <Pressable
        testID='remote-bar'
        // The slider needs its own sideways drag: the sheet moves by its handle.
        onPress={() =>
          showModal(<RemoteSheet />, { enableContentPanningGesture: false })
        }
        onPressIn={press.pressIn}
        onPressOut={press.pressOut}
        style={styles.video}
        accessibilityRole='button'
        accessibilityLabel={[title, where].filter(Boolean).join(", ")}
        accessibilityHint={t("remote.open")}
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
            {title}
          </TideText>
          <TideText
            variant='caption'
            color='text2'
            numberOfLines={1}
            maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
          >
            {where}
          </TideText>
        </View>
      </Pressable>
      <PressableScale
        onPress={playPause}
        disabled={busy}
        scale={PRESS_SCALE_SMALL}
        accessibilityRole='button'
        accessibilityLabel={
          playback.paused ? t("player.play") : t("player.pause")
        }
        accessibilityState={{ disabled: busy, busy }}
        style={styles.control}
      >
        {busy ? (
          <ActivityIndicator size='small' color={tide.text} />
        ) : (
          <StateTransition
            stateKey={playback.paused ? "play" : "pause"}
            popFrom={popFrom.glyph}
          >
            <TideIcon name={playback.paused ? "play" : "pause"} size={24} />
          </StateTransition>
        )}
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
  // As wide as an album's cover: the words line up with the music bar's.
  artwork: { width: MINI_PLAYER_ARTWORK_SIZE, alignItems: "center" },
  text: { flex: 1, minWidth: 0, gap: 1 },
  control: {
    width: 52,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
});
