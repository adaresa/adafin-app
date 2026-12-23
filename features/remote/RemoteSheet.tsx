import { useSetAtom } from "jotai";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import {
  MenuDivider,
  MenuRow,
  SubmenuHeader,
} from "@/components/menu/MenuSheet";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL, popFrom } from "@/design/motion";
import { space } from "@/design/space";
import { PLAYER_CHROME } from "@/features/player/controls/constants";
import { SeekButton } from "@/features/player/controls/SeekButton";
import SkipButton from "@/features/player/controls/SkipButton";
import { buildAudioMenu, buildSubtitleMenu } from "@/features/player/trackMenu";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { useSettings } from "@/utils/atoms/settings";
import { simpleTrackLabels } from "@/utils/jellyfin/trackLabel";
import { episodePosition } from "@/utils/media/format";
import { RemotePoster } from "./RemotePoster";
import { RemoteTimeline } from "./RemoteTimeline";
import { remoteOpenAtom } from "./remoteAtoms";
import { thisDeviceName } from "./thisDeviceName";
import { useContinueHere } from "./useContinueHere";
import { useNeighbours } from "./useNeighbours";
import { type Remote, useRemote } from "./useRemote";
import { useRemoteSkip } from "./useRemoteSkip";

const noop = () => {};
const PLAY_SIZE = 70;
const POSTER_HEIGHT = 84;

/** The phone as the remote of the TV, for the global modal. Goes when nothing plays there any more. */
export function RemoteSheet() {
  const { hideModal } = useGlobalModal();
  const setOpen = useSetAtom(remoteOpenAtom);
  const remote = useRemote();
  const playing = remote !== null;

  useEffect(() => {
    setOpen(true);
    return () => setOpen(false);
  }, [setOpen]);
  useEffect(() => {
    if (!playing) hideModal();
  }, [playing, hideModal]);

  return remote ? <Controls remote={remote} /> : null;
}

type Page = "audio" | "subtitles";

function Controls({ remote }: { remote: Remote }) {
  const { t } = useTranslation();
  const [page, setPage] = useState<Page | null>(null);
  const { session, device, playback, can } = remote;
  const item = session.NowPlayingItem;
  const tracks = useTracks(remote);
  const continueHere = useContinueHere(remote);

  if (page) {
    const rows = page === "audio" ? tracks.audio : tracks.subtitles;
    return (
      <SheetScrollView key={page}>
        <SubmenuHeader
          title={t(`player.menu.${page}`)}
          onBack={() => setPage(null)}
        />
        {rows.map((row) => (
          <MenuRow
            key={row.index}
            label={row.label}
            selected={row.selected}
            onPress={() => {
              if (page === "audio") remote.setAudio(row.index);
              else remote.setSubtitle(row.index);
              setPage(null);
            }}
          />
        ))}
      </SheetScrollView>
    );
  }

  const chosen = (rows: typeof tracks.audio) =>
    rows.find((row) => row.selected)?.label;
  const position = episodePosition(t, item.ParentIndexNumber, item.IndexNumber);
  const line = item.SeriesName
    ? [position, item.Name].filter(Boolean).join(" · ")
    : item.ProductionYear?.toString();

  return (
    <SheetScrollView key='controls'>
      <View style={styles.title}>
        <View style={styles.poster}>
          <RemotePoster item={item} height={POSTER_HEIGHT} />
        </View>
        <View style={styles.names} accessible accessibilityRole='header'>
          <TideText variant='secondary' color='text2' numberOfLines={1}>
            {t(playback.paused ? "remote.paused_on" : "remote.playing_on", {
              device,
            })}
          </TideText>
          <TideText variant='sectionTitle' numberOfLines={2}>
            {item.SeriesName ?? item.Name}
          </TideText>
          {line ? (
            <TideText variant='bodySmall' color='text2' numberOfLines={1}>
              {line}
            </TideText>
          ) : null}
        </View>
      </View>
      <RemoteTimeline remote={remote} />
      <Transport remote={remote} />
      {can.volume ? <Volume remote={remote} /> : null}
      {can.needsUpdate ? (
        <TideText variant='secondary' color='text2' style={styles.note}>
          {t("remote.needs_update", { device })}
        </TideText>
      ) : null}
      {can.subtitles && tracks.subtitles.length > 1 ? (
        <TrackRow
          label={t("player.menu.subtitles")}
          value={chosen(tracks.subtitles)}
          onPress={() => setPage("subtitles")}
        />
      ) : null}
      {can.audio && tracks.audio.length > 1 ? (
        <TrackRow
          label={t("player.menu.audio")}
          value={chosen(tracks.audio)}
          onPress={() => setPage("audio")}
        />
      ) : null}
      <MenuDivider />
      <MenuRow
        label={t("play_on.continue_here", { device: thisDeviceName(t) })}
        onPress={continueHere}
      />
      <MenuRow label={t("remote.stop", { device })} onPress={remote.stop} />
    </SheetScrollView>
  );
}

const useTracks = ({ session, playback }: Remote) => {
  const { t } = useTranslation();
  const streams = session.NowPlayingItem.MediaStreams;
  const { audioIndex, subtitleIndex } = playback;
  // Whether a pick restarts the stream is the device's matter.
  const isTranscoding = false;
  return useMemo(() => {
    const labelOf = (type: "Audio" | "Subtitle") => {
      const labels = simpleTrackLabels(
        streams?.filter((stream) => stream.Type === type) ?? [],
      );
      return ({ Index }: { Index?: number }) =>
        labels.get(Index ?? -1) ?? `#${Index}`;
    };
    return {
      audio: buildAudioMenu(streams, {
        selectedIndex: audioIndex,
        isTranscoding,
        formatLabel: labelOf("Audio"),
        originalLabel: t("common.original_audio"),
      }),
      subtitles: buildSubtitleMenu(streams, {
        selectedIndex: subtitleIndex,
        offLabel: t("player.subtitles_off"),
        isTranscoding,
        formatLabel: labelOf("Subtitle"),
      }),
    };
  }, [streams, audioIndex, subtitleIndex, t]);
};

function TrackRow({
  label,
  value,
  onPress,
}: {
  label: string;
  value?: string;
  onPress: () => void;
}) {
  return (
    <MenuRow
      label={label}
      value={value}
      accessibilityLabel={value ? `${label}: ${value}` : label}
      onPress={onPress}
      trailing={<TideIcon name='chevronRight' size={20} color={tide.text3} />}
    />
  );
}

/** Previous, back, play, forward, next: a film has no episodes, and keeps the middle three. */
function Transport({ remote }: { remote: Remote }) {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const { can, playback, busy } = remote;
  const { rewindSkipTime, forwardSkipTime } = settings;
  const neighbours = useNeighbours(remote.session.NowPlayingItem, can.episodes);
  const skip = useRemoteSkip(remote, neighbours.next);

  return (
    <>
      <View style={styles.transport}>
        {can.episodes ? (
          <Episode
            icon='previousItem'
            disabled={busy || !neighbours.previous}
            onPress={remote.previous}
            accessibilityLabel={t("player.previous_episode")}
          />
        ) : null}
        {can.skip ? (
          <SeekButton
            direction='back'
            seconds={rewindSkipTime}
            onPress={() => remote.skip(-rewindSkipTime)}
            accessibilityLabel={t("player.skip_back", {
              seconds: rewindSkipTime,
            })}
          />
        ) : null}
        <PressableScale
          onPress={remote.playPause}
          disabled={busy}
          haptic='start'
          accessibilityRole='button'
          accessibilityLabel={
            playback.paused ? t("player.play") : t("player.pause")
          }
          accessibilityState={{ disabled: busy, busy }}
          style={styles.play}
        >
          {busy ? (
            <ActivityIndicator color={tide.onAccent} />
          ) : (
            <StateTransition
              stateKey={playback.paused ? "play" : "pause"}
              popFrom={popFrom.glyph}
            >
              <TideIcon
                name={playback.paused ? "play" : "pause"}
                size={32}
                color={tide.onAccent}
              />
            </StateTransition>
          )}
        </PressableScale>
        {can.skip ? (
          <SeekButton
            direction='forward'
            seconds={forwardSkipTime}
            onPress={() => remote.skip(forwardSkipTime)}
            accessibilityLabel={t("player.skip_forward", {
              seconds: forwardSkipTime,
            })}
          />
        ) : null}
        {can.episodes ? (
          <Episode
            icon='nextItem'
            disabled={busy || !neighbours.next}
            onPress={remote.next}
            accessibilityLabel={t("player.next_episode")}
          />
        ) : null}
      </View>
      {/* Its place is kept: the rows under it must not move under a finger. */}
      {skip.expected ? (
        <View style={styles.skip}>
          <SkipButton
            showButton={skip.offer !== null}
            buttonText={skip.offer?.label ?? ""}
            onPress={skip.offer?.onPress ?? noop}
          />
        </View>
      ) : null}
    </>
  );
}

/** Held down, a button goes on, as on any remote. */
const VOLUME_REPEAT_MS = 250;

/** Two buttons and no slider: how loud the TV or receiver is, nobody tells. */
function Volume({ remote }: { remote: Remote }) {
  const { t } = useTranslation();
  const { stepVolume } = remote;
  const held = useRef<ReturnType<typeof setInterval>>(undefined);
  const letGo = () => clearInterval(held.current);
  useEffect(() => () => clearInterval(held.current), []);
  const button = (direction: 1 | -1, icon: TideIconName, label: string) => (
    <PressableScale
      onPress={() => stepVolume(direction)}
      onLongPress={() => {
        letGo();
        stepVolume(direction);
        held.current = setInterval(
          () => stepVolume(direction),
          VOLUME_REPEAT_MS,
        );
      }}
      onPressOut={letGo}
      scale={PRESS_SCALE_SMALL}
      haptic='select'
      accessibilityRole='button'
      accessibilityLabel={label}
      style={styles.volumeButton}
    >
      <TideIcon name={icon} size={24} color={tide.text} />
    </PressableScale>
  );
  return (
    <View style={styles.volume}>
      <TideText variant='body' style={styles.volumeLabel}>
        {t("remote.volume")}
      </TideText>
      {button(-1, "volumeDown", t("remote.volume_down"))}
      {button(1, "volumeUp", t("remote.volume_up"))}
    </View>
  );
}

function Episode({
  icon,
  disabled,
  onPress,
  accessibilityLabel,
}: {
  icon: TideIconName;
  disabled: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}): ReactNode {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      scale={PRESS_SCALE_SMALL}
      haptic='select'
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={styles.episode}
    >
      <TideIcon
        name={icon}
        size={28}
        color={disabled ? tide.text3 : tide.text}
      />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  title: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.l,
    paddingHorizontal: space.xs,
    paddingBottom: space.m,
  },
  poster: { alignSelf: "flex-start" },
  names: { flex: 1, minWidth: 0, gap: space.xs },
  transport: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.m,
    marginTop: space.s,
    marginBottom: space.l,
  },
  skip: {
    height: PLAYER_CHROME.TARGET,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.l,
  },
  play: {
    width: PLAY_SIZE,
    height: PLAY_SIZE,
    borderRadius: PLAY_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.accent,
  },
  volume: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s,
    paddingLeft: space.xs,
  },
  volumeLabel: { flex: 1 },
  volumeButton: {
    width: 56,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  episode: {
    width: 52,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  note: { paddingHorizontal: space.xs, paddingBottom: space.s },
});
