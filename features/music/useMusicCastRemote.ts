import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MUSIC_CAST_PROGRESS_TICK_MS } from "@/constants/Cast";
import {
  type JellyfinCastSession,
  parseReceiverCustomData,
  queueOnJellyfinReceiver,
  receiverNameFor,
  receiverPositionInItem,
  sendJellyfinCastCommand,
} from "@/features/casting/jellyfinReceiver";
import {
  CastMediaPlayerState,
  useCastClient,
  useCastDevice,
  useCastMediaStatus,
} from "@/modules/mpv-player/src/cast";
import {
  type MusicRepeatMode,
  toJellyfinRepeatMode,
} from "@/utils/jellyfin/playbackModes";
import { writeErrorLog } from "@/utils/log";

/** What the music player shows while the receiver plays the queue it was sent. */
export interface MusicCastRemoteView {
  queue: BaseItemDto[];
  queueIndex: number;
  currentTrack: BaseItemDto;
  isPlaying: boolean;
  progress: number;
  duration: number;
}

interface SentQueue {
  id: number;
  owner: string | null;
  queue: BaseItemDto[];
  startIndex: number;
  /** The receiver's play session when sent: a status of it is the media being replaced. */
  replacedPlaySession: string | null;
  /** What the receiver had before, put back if this cast does not start. */
  previous: SentQueue | null;
}

interface UseMusicCastRemoteOptions {
  api: Api | null;
  userId: string | undefined;
  /** The account the player belongs to: a queue another one sent is dropped. */
  ownerKey: string | null;
  /** Whether a Cast session is connected, whatever the phone's own network does. */
  connected: boolean;
  /** The session ended with the queue on the receiver: hand it back to the phone. */
  onHandBack: (view: MusicCastRemoteView) => void;
}

const PLAYING_STATES: readonly string[] = [
  CastMediaPlayerState.PLAYING,
  CastMediaPlayerState.BUFFERING,
  CastMediaPlayerState.LOADING,
];

const TICKS_PER_SECOND = 10_000_000;

// The status names the item, not its place: a track queued twice resolves to the copy
// last shown, else the next one after it, else the last one before.
const placeOf = (
  queue: BaseItemDto[],
  itemId: string | null,
  near: number,
): number => {
  if (!itemId) return -1;
  if (queue[near]?.Id === itemId) return near;
  const after = queue.findIndex(
    (item, index) => index > near && item.Id === itemId,
  );
  if (after >= 0) return after;
  for (let index = Math.min(near, queue.length) - 1; index >= 0; index--) {
    if (queue[index].Id === itemId) return index;
  }
  return -1;
};

/** While a Cast session plays the queue the phone sent, the receiver is the player and the phone stays silent. */
export const useMusicCastRemote = ({
  api,
  userId,
  ownerKey,
  connected,
  onHandBack,
}: UseMusicCastRemoteOptions) => {
  const client = useCastClient();
  const status = useCastMediaStatus();
  const receiverName = receiverNameFor(useCastDevice());
  const [sent, setSent] = useState<SentQueue | null>(null);
  const sentCount = useRef(0);

  const current = sent && sent.owner === ownerKey ? sent : null;
  const media = parseReceiverCustomData(status?.mediaInfo?.customData);
  // A status of the media the queue replaced says nothing about the queue yet.
  const fresh =
    current !== null &&
    media.playSessionId !== null &&
    media.playSessionId !== current.replacedPlaySession;
  const shown = useRef<{ id: number; index: number } | null>(null);
  const near =
    current && shown.current?.id === current.id
      ? shown.current.index
      : (current?.startIndex ?? 0);
  const index =
    current && fresh ? placeOf(current.queue, media.itemId, near) : -1;
  if (current && index >= 0) shown.current = { id: current.id, index };
  const reported = fresh && index >= 0;

  // After the receiver first reports the queue, a status without it is no longer loading:
  // another sender's media, or the queue gone with the session still up.
  const reportedId = useRef<number | null>(null);
  if (current && reported) reportedId.current = current.id;
  const wasReported = current !== null && reportedId.current === current.id;
  const foreignMedia =
    wasReported && !!status?.mediaInfo && media.playSessionId === null;
  const gone = wasReported && !fresh && !foreignMedia;
  // Stopped from the TV or at the queue's end, the receiver reports idle until sent the queue again.
  const idle = reported && status?.playerState === CastMediaPlayerState.IDLE;

  // The status gives the position only on changes; it counts on from there while playing.
  const statusSeen = useRef<{ status: typeof status; at: number }>({
    status: null,
    at: 0,
  });
  if (statusSeen.current.status !== status) {
    statusSeen.current = { status, at: Date.now() };
  }
  const statusAt = statusSeen.current.at;
  const [, setTick] = useState(0);
  const playing =
    reported && !!status && status.playerState === CastMediaPlayerState.PLAYING;
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(
      () => setTick((tick) => tick + 1),
      MUSIC_CAST_PROGRESS_TICK_MS,
    );
    return () => clearInterval(timer);
  }, [playing]);

  // Taken back at the session's end: the last reported place, not a cast still loading.
  const lastView = useRef<MusicCastRemoteView | null>(null);

  let view: MusicCastRemoteView | null = null;
  if (connected && current && gone) {
    view = lastView.current ? { ...lastView.current, isPlaying: false } : null;
  } else if (connected && current && (!fresh || index >= 0)) {
    const queueIndex = index >= 0 ? index : current.startIndex;
    const currentTrack = current.queue[queueIndex];
    const duration =
      (currentTrack?.RunTimeTicks ?? media.runtimeTicks ?? 0) /
      TICKS_PER_SECOND;
    const elapsed = playing
      ? ((Date.now() - statusAt) / 1000) * (status?.playbackRate || 1)
      : 0;
    const position =
      reported && status
        ? receiverPositionInItem(status.streamPosition, media) + elapsed
        : 0;
    if (currentTrack) {
      view = {
        queue: current.queue,
        queueIndex,
        currentTrack,
        isPlaying: reported
          ? PLAYING_STATES.includes(status?.playerState ?? "")
          : true,
        progress: duration > 0 ? Math.min(position, duration) : position,
        duration,
      };
    }
  }

  if (connected && reported && view) lastView.current = view;

  // A film cast from its page or another sender replaced the queue, or the account switched.
  const replaced =
    connected && ((fresh && !!media.itemId && index < 0) || foreignMedia);
  const foreign = sent !== null && sent.owner !== ownerKey;
  useEffect(() => {
    if (!replaced && !foreign) return;
    lastView.current = null;
    setSent(null);
  }, [replaced, foreign]);

  const handBack = useRef(onHandBack);
  handBack.current = onHandBack;
  useEffect(() => {
    if (connected) return;
    const last = lastView.current;
    lastView.current = null;
    setSent(null);
    if (last) handBack.current(last);
  }, [connected]);

  const shownPlaySession = media.playSessionId;
  const begin = useCallback(
    (queue: BaseItemDto[], startIndex: number): number => {
      const id = ++sentCount.current;
      setSent((previous) => ({
        id,
        owner: ownerKey,
        queue,
        startIndex,
        replacedPlaySession: shownPlaySession,
        // One step back is enough: the queue the receiver had before this cast.
        previous: previous ? { ...previous, previous: null } : null,
      }));
      return id;
    },
    [ownerKey, shownPlaySession],
  );

  /** A cast that did not start: the receiver still has what it had before. */
  const end = useCallback((id: number) => {
    setSent((value) => (value?.id === id ? value.previous : value));
  }, []);

  const session = useMemo<JellyfinCastSession | null>(
    () => (api && userId ? { api, userId, receiverName } : null),
    [api, userId, receiverName],
  );

  // Until the receiver plays the queue, the controls would act on the media it replaces.
  const reportedRef = useRef(reported);
  reportedRef.current = reported;
  // A failed call leaves the receiver as it was. Resolves to the call's result, undefined if it did not run or failed.
  const transport = useCallback(
    async <T>(
      label: string,
      action: () => Promise<T> | undefined,
    ): Promise<T | undefined> => {
      if (!reportedRef.current) return undefined;
      try {
        return await action();
      } catch (error) {
        writeErrorLog(`Cast music ${label} failed`, error);
        return undefined;
      }
    },
    [],
  );

  // The receiver signs in with the last credentials it gets: no waiting command of a previous account.
  const ownerKeyRef = useRef(ownerKey);
  ownerKeyRef.current = ownerKey;
  const staleOnSwitch = useCallback(() => {
    const owner = ownerKeyRef.current;
    return () => ownerKeyRef.current !== owner;
  }, []);
  const sentRef = useRef(sent);
  sentRef.current = sent;

  const pause = useCallback(
    () => transport("pause", () => client?.pause()),
    [transport, client],
  );
  const resume = useCallback(
    () => transport("play", () => client?.play()),
    [transport, client],
  );
  const next = useCallback(
    () =>
      transport("next", () =>
        session
          ? sendJellyfinCastCommand("NextTrack", session, {}, staleOnSwitch())
          : undefined,
      ),
    [transport, session, staleOnSwitch],
  );
  const previous = useCallback(
    () =>
      transport("previous", () =>
        session
          ? sendJellyfinCastCommand(
              "PreviousTrack",
              session,
              {},
              staleOnSwitch(),
            )
          : undefined,
      ),
    [transport, session, staleOnSwitch],
  );
  // Transcoded music cannot be seeked in; only the receiver's own Seek reloads it from the new position.
  const cannotSeekInStream = media.canClientSeek === false;
  const seek = useCallback(
    (position: number) =>
      transport<unknown>("seek", () =>
        cannotSeekInStream
          ? session
            ? sendJellyfinCastCommand(
                "Seek",
                session,
                { position },
                staleOnSwitch(),
              )
            : undefined
          : client?.seek(position),
      ),
    [transport, client, session, cannotSeekInStream, staleOnSwitch],
  );
  /** Resolves to whether the receiver was told: the player shows the mode only then. */
  const setRepeat = useCallback(
    async (mode: MusicRepeatMode): Promise<boolean> =>
      (await transport("repeat", () =>
        session
          ? sendJellyfinCastCommand(
              "SetRepeatMode",
              session,
              { RepeatMode: toJellyfinRepeatMode(mode) },
              staleOnSwitch(),
            )
          : undefined,
      )) === true,
    [transport, session, staleOnSwitch],
  );
  // The receiver appends to the queue it has when the message lands, not to a cast begun since.
  const enqueue = useCallback(
    (command: "PlayNext" | "PlayLast", items: BaseItemDto[]) =>
      transport("queue", async () => {
        if (!session || items.length === 0) return;
        const queueId = sentRef.current?.id;
        const queued = await queueOnJellyfinReceiver(
          command,
          session,
          items,
          staleOnSwitch(),
        );
        if (!queued) return;
        setSent((value) =>
          value && value.id === queueId
            ? { ...value, queue: [...value.queue, ...items] }
            : value,
        );
      }),
    [transport, session, staleOnSwitch],
  );
  const stop = useCallback(async () => {
    await transport("stop", () => client?.stop());
    lastView.current = null;
    setSent(null);
  }, [transport, client]);

  return {
    view,
    /** The receiver stopped the queue and plays nothing: play casts it again. */
    stopped: view !== null && (gone || idle),
    /** The cast the receiver has played, from its first report on; null before. */
    reportedQueueId: wasReported && current ? current.id : null,
    begin,
    end,
    pause,
    resume,
    next,
    previous,
    seek,
    setRepeat,
    enqueue,
    stop,
  };
};
