import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { hairline, radii, sizes } from "@/design/space";
import {
  syncPlayQueuePosterUrl,
  syncPlayQueueSubtitle,
} from "@/features/syncplay/queueDisplay";
import { nextSyncPlayRepeatMode } from "@/features/syncplay/repeatMode";
import { apiAtom } from "@/providers/JellyfinProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";

interface Props {
  items: Record<string, BaseItemDto>;
  onClose?: () => void;
}

// The group's current video or the button that starts its queue, and the modes. TVSyncPlaySheet,
// SyncPlayQueueView.swift and SyncPlayQueueSheet.kt show the same controls: keep them in step.
export function SyncPlayPlayback({ items, onClose }: Props) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const sync = useSyncPlay();
  const { group, connected, busy, playlist, groupState, watching } = sync;
  const { currentPlaylistItemId } = sync;
  const disabled = !group || !connected || busy;
  const idle = !groupState || groupState === "Idle";
  const paused = groupState !== "Playing";
  const current = playlist.find(
    (entry) => entry.PlaylistItemId === currentPlaylistItemId,
  );
  const item = current ? items[current.ItemId] : undefined;
  const poster = syncPlayQueuePosterUrl(api, item);

  if (!group) return null;

  // Nothing to resume: the queue, if there is one, starts from the top.
  if (idle || !current)
    return playlist.length > 0 ? (
      <Button
        testID='syncplay-controls-play-pause'
        icon='play'
        label={t("syncplay.play_for_everyone")}
        disabled={disabled}
        onPress={() => void sync.requestUnpause().catch(() => {})}
      />
    ) : (
      <TideText testID='syncplay-how' variant='bodySmall' color='text2'>
        {t("syncplay.how_to_play")}
      </TideText>
    );

  const transport = (
    testID: string,
    icon: TideIconName,
    label: string,
    enabled: boolean,
    onPress: () => Promise<void>,
  ) => (
    <PressableScale
      testID={testID}
      accessibilityRole='button'
      accessibilityLabel={label}
      disabled={!enabled}
      onPress={() => void onPress().catch(() => {})}
      accessibilityState={{ disabled: !enabled }}
      style={[styles.transport, !enabled && styles.off]}
    >
      <TideIcon name={icon} size={24} color={tide.text} />
    </PressableScale>
  );

  return (
    <View style={styles.card}>
      <View style={styles.now}>
        <View style={styles.poster}>
          {poster ? (
            <Image
              source={{ uri: poster }}
              style={StyleSheet.absoluteFill}
              contentFit='cover'
              cachePolicy='memory-disk'
            />
          ) : (
            <TideIcon name='movie' size={18} color={tide.text2} />
          )}
        </View>
        <View style={styles.names}>
          <TideText variant='secondary' color='text2'>
            {t("syncplay.now_playing")}
          </TideText>
          <TideText variant='rowTitle' numberOfLines={2}>
            {item?.Name || t("syncplay.unavailable_video")}
          </TideText>
          {!!item && !!syncPlayQueueSubtitle(item) && (
            <TideText variant='secondary' color='text2' numberOfLines={1}>
              {syncPlayQueueSubtitle(item)}
            </TideText>
          )}
        </View>
      </View>
      <View style={styles.controls}>
        {/* Only while the player is closed: with it open it covers this. */}
        {!watching && (
          <Button
            testID='syncplay-watch'
            label={t("syncplay.watch")}
            style={styles.watch}
            disabled={disabled}
            onPress={() =>
              void sync
                .startWatching()
                .then(onClose)
                .catch(() => {})
            }
          />
        )}
        {watching && <View style={styles.watch} />}
        {transport(
          "syncplay-controls-previous",
          "previousItem",
          t("live_tv.previous"),
          !disabled && sync.hasPrevious,
          sync.requestPrevious,
        )}
        {transport(
          "syncplay-controls-play-pause",
          paused ? "play" : "pause",
          t(paused ? "syncplay.play" : "syncplay.pause"),
          !disabled,
          paused ? sync.requestUnpause : sync.requestPause,
        )}
        {transport(
          "syncplay-controls-next",
          "nextItem",
          t("live_tv.next"),
          !disabled && sync.hasNext,
          sync.requestNext,
        )}
      </View>
    </View>
  );
}

export function SyncPlayOptions() {
  const { t } = useTranslation();
  const sync = useSyncPlay();
  const { group, connected, busy, repeatMode, shuffleMode, ignoreWait } = sync;
  const disabled = !group || !connected || busy;
  const shuffled = shuffleMode === "Shuffle";

  if (!group) return null;

  const toggle = (
    testID: string,
    title: string,
    value: boolean,
    onChange: (next: boolean) => Promise<void>,
  ) => (
    <ListItem title={title} disabled={disabled}>
      <SettingSwitch
        testID={testID}
        accessibilityLabel={title}
        value={value}
        disabled={disabled}
        onValueChange={(next) => void onChange(next).catch(() => {})}
      />
    </ListItem>
  );

  return (
    <ListGroup>
      {/* A press steps the mode: a menu would be a second sheet on Android. */}
      <ListItem
        testID='syncplay-repeat'
        title={t("syncplay.repeat")}
        value={t(`syncplay.repeat_modes.${repeatMode}`)}
        disabled={disabled}
        onPress={() =>
          void sync
            .setRepeatMode(nextSyncPlayRepeatMode(repeatMode))
            .catch(() => {})
        }
      />
      {toggle("syncplay-shuffle", t("syncplay.shuffle"), shuffled, (on) =>
        sync.setShuffleMode(on ? "Shuffle" : "Sorted"),
      )}
      {toggle(
        "syncplay-ignore-wait",
        t("syncplay.ignore_wait"),
        ignoreWait,
        sync.setIgnoreWait,
      )}
    </ListGroup>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 14,
    padding: 14,
    borderRadius: radii.group,
    borderWidth: hairline.width,
    borderColor: hairline.color,
    backgroundColor: tide.surface,
  },
  now: { flexDirection: "row", alignItems: "center", gap: 14 },
  poster: {
    width: 44,
    height: 66,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radii.imageSmall,
    backgroundColor: tide.surface2,
  },
  names: { flex: 1, gap: 2 },
  controls: { flexDirection: "row", alignItems: "center", gap: 8 },
  watch: { flex: 1 },
  transport: {
    width: sizes.minTarget,
    height: sizes.minTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  off: { opacity: 0.35 },
});
