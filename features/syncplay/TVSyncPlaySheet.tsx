import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
} from "react-native";
import { TVOptionRow } from "@/components/tv/TVOptionRow";
import { TVSidePanel } from "@/components/tv/TVSidePanel";
import { TVText } from "@/components/tv/TVText";
import { SYNCPLAY_TV_SHEET_DISMISS_MS } from "@/constants/SyncPlay";
import { TV_SNAPS } from "@/constants/TVScroll";
import { TVSheetTiming } from "@/constants/TVSheet";
import { tide } from "@/design/colors";
import type { SyncPlaySeed } from "@/features/syncplay/types";
import { useSeenOn } from "@/features/syncplay/useSeenOn";
import type { SyncPlayGroup } from "@/providers/SyncPlayProvider";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { scaleSize } from "@/utils/scaleSize";
import { syncPlayQueueTitle } from "./queueDisplay";
import { syncPlayGroupIsPlaying, useSyncPlayPanel } from "./useSyncPlayPanel";
import { useSyncPlayQueueItems } from "./useSyncPlayQueueItems";

interface Row {
  key: string;
  label: string;
  /** Who is in a group, or what a new one starts with. */
  sublabel?: string;
  /** How it stands, at the end of the row. */
  detail?: string;
  /** False dims the row. It keeps the focus: a disabled one would hand it to the nearest. */
  usable?: boolean;
  onPress: () => void;
}

interface Props {
  seed: SyncPlaySeed | null;
  onClose: () => void;
}

/** SyncPlay on TV: the phone sheet's actions as a side panel for a remote. The player has the queue. */
export function TVSyncPlaySheet({ seed, onClose }: Props) {
  const { t } = useTranslation();
  const panel = useSyncPlayPanel(seed);
  const { sync, available, others, idle, memberLine } = panel;
  const { group, groupState, canCreate, connected, busy, error } = sync;
  const { playlist, currentPlaylistItemId } = sync;
  const { items } = useSyncPlayQueueItems();
  const firstRow = useRef<ViewInstance>(null);
  const current = playlist.find(
    (entry) => entry.PlaylistItemId === currentPlaylistItemId,
  );
  const playing = !idle && !!current;
  const paused = groupState !== "Playing";

  const run = (action: () => Promise<unknown>) => () =>
    void action().catch(() => {});
  // What opens the player goes after this route has gone.
  const closeThen = (action: () => Promise<unknown>) => () => {
    onClose();
    setTimeout(run(action), SYNCPLAY_TV_SHEET_DISMISS_MS);
  };
  const join = (entry: SyncPlayGroup) =>
    syncPlayGroupIsPlaying(entry)
      ? closeThen(() => panel.join(entry))
      : run(() => panel.join(entry));

  const retry: Row[] = error
    ? [{ key: "retry", label: t("syncplay.retry"), onPress: panel.retry }]
    : [];

  const listRows: Row[][] = [
    [
      ...(group
        ? [
            {
              key: "back",
              label: t("syncplay.back_to_group", { name: group.GroupName }),
              onPress: panel.stopSwitching,
            },
          ]
        : canCreate
          ? [
              {
                key: "create",
                label: t("syncplay.new_group"),
                sublabel: panel.seedLine ?? undefined,
                usable: available,
                onPress: panel.create,
              },
            ]
          : []),
      ...others.map((entry) => ({
        key: `join-${entry.GroupId}`,
        label: entry.GroupName,
        sublabel: memberLine(entry, entry.State),
        usable: available,
        onPress: join(entry),
      })),
      ...retry,
    ],
  ];

  const playbackRow: Row[] = playing
    ? [
        // Only while the player is closed, which on TV is always while this sheet is open.
        ...(sync.watching
          ? []
          : [
              {
                key: "watch",
                label: t("syncplay.watch"),
                usable: connected,
                onPress: closeThen(sync.startWatching),
              },
            ]),
        {
          key: "previous",
          label: t("live_tv.previous"),
          usable: connected && sync.hasPrevious,
          onPress: run(sync.requestPrevious),
        },
        {
          key: "play-pause",
          label: t(paused ? "syncplay.play" : "syncplay.pause"),
          usable: connected,
          onPress: run(paused ? sync.requestUnpause : sync.requestPause),
        },
        {
          key: "next",
          label: t("live_tv.next"),
          usable: connected && sync.hasNext,
          onPress: run(sync.requestNext),
        },
      ]
    : playlist.length > 0
      ? [
          {
            key: "play-pause",
            label: t("syncplay.play_for_everyone"),
            usable: connected,
            onPress: closeThen(sync.requestUnpause),
          },
        ]
      : [];

  const onOff = (on: boolean) => t(on ? "syncplay.on" : "syncplay.off");
  const repeats = sync.repeatMode !== "RepeatNone";
  const shuffled = sync.shuffleMode === "Shuffle";
  // Another app may turn these on: here they can only be undone.
  const undoRows: Row[] = [
    ...(useSeenOn(repeats)
      ? [
          {
            key: "repeat",
            label: t("syncplay.repeat"),
            detail: onOff(repeats),
            usable: connected,
            onPress: run(() =>
              sync.setRepeatMode(repeats ? "RepeatNone" : "RepeatAll"),
            ),
          },
        ]
      : []),
    ...(useSeenOn(shuffled)
      ? [
          {
            key: "shuffle",
            label: t("syncplay.shuffle"),
            detail: onOff(shuffled),
            usable: connected,
            onPress: run(() =>
              sync.setShuffleMode(shuffled ? "Sorted" : "Shuffle"),
            ),
          },
        ]
      : []),
  ];
  const groupRows: Row[][] = [
    playbackRow,
    [
      ...undoRows,
      {
        key: "ignore-wait",
        label: t("syncplay.ignore_wait"),
        detail: onOff(sync.ignoreWait),
        usable: connected,
        onPress: run(() => sync.setIgnoreWait(!sync.ignoreWait)),
      },
    ],
    [
      {
        key: "stop",
        label: t("syncplay.stop_for_everyone"),
        usable: connected && !idle,
        onPress: run(sync.requestStop),
      },
      {
        key: "switch",
        label: t("syncplay.switch_group"),
        usable: available,
        onPress: panel.startSwitching,
      },
      {
        key: "leave",
        label: t("syncplay.leave"),
        usable: connected,
        onPress: run(sync.leaveGroup),
      },
      ...retry,
    ],
  ];

  const showingGroup = !!group && panel.showingGroup;
  const rows = (showingGroup ? groupRows : listRows).filter(
    (row) => row.length > 0,
  );
  // Each view's rows replace the last ones, so each view takes focus to its first row.
  const view = showingGroup ? `group-${group.GroupId}` : group ? "switch" : "";
  useEffect(() => {
    const timer = setTimeout(
      () => requestTVFocus(firstRow.current),
      TVSheetTiming.focusDelayMs,
    );
    return () => clearTimeout(timer);
  }, [view]);

  const currentItem = current ? items[current.ItemId] : undefined;
  const status = showingGroup
    ? playing
      ? `${t("syncplay.now_playing")} ${syncPlayQueueTitle(t, currentItem)}`
      : playlist.length === 0
        ? t("syncplay.how_to_play")
        : null
    : others.length === 0
      ? t("syncplay.no_groups")
      : null;

  return (
    <TVSidePanel
      title={
        showingGroup ? group.GroupName : t("adafin.detail.menu.watch_together")
      }
      subtitle={showingGroup ? memberLine(group, groupState) : undefined}
    >
      <View style={styles.words}>
        {!showingGroup ? (
          <TVText color='text2'>{t("syncplay.description")}</TVText>
        ) : null}
        {!available ? (
          <TVText color='waiting'>
            {sync.supported
              ? t("syncplay.disconnected")
              : t("syncplay.unavailable")}
          </TVText>
        ) : null}
        {error ? <TVText color='danger'>{error}</TVText> : null}
        {status ? (
          <TVText color='text2' numberOfLines={2}>
            {status}
          </TVText>
        ) : null}
        {busy ? <ActivityIndicator color={tide.text} /> : null}
      </View>
      <ScrollView
        {...TV_SNAPS}
        key={view}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.rows}
      >
        {rows.map((group, groupIndex) => (
          <View key={group[0].key}>
            {group.map((row, index) => {
              const first = groupIndex === 0 && index === 0;
              return (
                <TVOptionRow
                  key={row.key}
                  ref={first ? firstRow : undefined}
                  label={row.label}
                  sublabel={row.sublabel}
                  detail={row.detail}
                  selected={false}
                  waiting={row.usable === false || busy}
                  hasTVPreferredFocus={first}
                  onPress={row.onPress}
                />
              );
            })}
          </View>
        ))}
      </ScrollView>
    </TVSidePanel>
  );
}

const styles = StyleSheet.create({
  words: {
    alignItems: "flex-start",
    gap: scaleSize(12),
    paddingHorizontal: scaleSize(56),
    paddingBottom: scaleSize(28),
  },
  rows: { gap: scaleSize(28), paddingBottom: scaleSize(64) },
});
