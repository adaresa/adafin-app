import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import {
  RECEIVER_CHANNEL_OPEN_ATTEMPTS,
  RECEIVER_FALLBACK_ID_LENGTH,
  RECEIVER_FALLBACK_NAME,
  RECEIVER_UNCAPPED_BITRATE,
} from "@/constants/Cast";
import {
  addCastChannel,
  type CastChannel,
  type CastClient,
  CastMediaPlayerState,
  type CastMediaStatus,
  currentCastSession,
  onCastSessionEvent,
} from "@/modules/mpv-player/src/cast";

/**
 * The official Jellyfin receiver (F007D354) takes the server address, a token
 * and item ids over this channel and negotiates PlaybackInfo itself.
 */
export const JELLYFIN_CAST_NAMESPACE = "urn:x-cast:com.connectsdk";

/** No volume commands: the receiver only logs them; the Cast session's own is used. */
export type JellyfinCastCommand =
  | "PlayNow"
  // The same as PlayLast on the receiver: it appends and starts nothing.
  | "PlayNext"
  | "PlayLast"
  | "PlayPause"
  | "NextTrack"
  | "PreviousTrack"
  // Its options.position is in seconds.
  | "Seek"
  | "Stop"
  | "Pause"
  | "Unpause"
  | "SetAudioStreamIndex"
  | "SetSubtitleStreamIndex"
  | "SetRepeatMode"
  | "Shuffle"
  | "InstantMix"
  | "DisplayContent"
  | "Identify";

// The receiver reads only these fields and refetches the rest; whole items
// would pass the 64 KB Cast message limit on a long queue.
const slimItem = (item: BaseItemDto) => ({
  Id: item.Id,
  Name: item.Name,
  Type: item.Type,
  MediaType: item.MediaType,
  IsFolder: item.IsFolder ?? false,
});

export interface JellyfinCastSession {
  api: Api;
  userId: string;
  /** The receiver's Jellyfin device name; build it with `receiverNameFor`. */
  receiverName?: string;
  /** Bit/s; none sends `RECEIVER_UNCAPPED_BITRATE`. Every message sets it. */
  maxBitrate?: number;
}

export interface JellyfinCastPlayRequest {
  /** A container among them is refused: `ReceiverContainerRefusedError`. */
  items: BaseItemDto[];
  startIndex?: number;
  startPositionTicks?: number;
  mediaSourceId?: string;
  audioStreamIndex?: number;
  subtitleStreamIndex?: number;
  /** A live stream already open, passed on to the receiver's PlaybackInfo. */
  liveStreamId?: string;
}

export type ReceiverMessage = Record<string, any> | string;

interface OpenChannel {
  /** The Cast session the receiver callbacks were registered on. */
  sessionId: string | undefined;
  channel: CastChannel;
}

let open: OpenChannel | null = null;
const listeners = new Set<(message: ReceiverMessage) => void>();

// Both native modules hand the receiver's JSON over as the raw string.
const parseReceiverMessage = (message: ReceiverMessage): ReceiverMessage => {
  if (typeof message !== "string") return message;

  try {
    return JSON.parse(message) as Record<string, unknown>;
  } catch {
    return message;
  }
};

/** The only place the receiver reports its failures (a rejected message, a failed PlaybackInfo). */
export const subscribeToJellyfinReceiverMessages = (
  listener: (message: ReceiverMessage) => void,
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const closeChannel = async (): Promise<void> => {
  const previous = open;
  open = null;
  // Fails when its session is gone; its listeners are dropped either way.
  await previous?.channel.remove().catch(() => {});
};

let releasesOnSessionChange = false;

/**
 * A channel works only on the native session object it was registered on, and
 * the same session id can stand for a new object (a rejoin, an Android resume).
 */
const releaseChannelOnSessionChange = () => {
  if (releasesOnSessionChange) return;
  releasesOnSessionChange = true;

  onCastSessionEvent(({ event }) => {
    if (event === "ended" || event === "suspended" || event === "resumed") {
      void closeChannel();
    }
  });
};

const openChannel = async (
  sessionId: string | undefined,
): Promise<CastChannel> => {
  releaseChannelOnSessionChange();
  await closeChannel();
  const channel = await addCastChannel(JELLYFIN_CAST_NAMESPACE, (message) => {
    const parsed = parseReceiverMessage(message);
    for (const listener of listeners) listener(parsed);
  });

  if (!channel.connected) {
    await channel.remove().catch(() => {});
    throw new Error(
      `Jellyfin cast channel ${JELLYFIN_CAST_NAMESPACE} is not connected`,
    );
  }

  open = { sessionId, channel };

  return channel;
};

let opening: Promise<CastChannel> | null = null;

const getChannel = async (): Promise<CastChannel> => {
  for (let attempt = 0; attempt < RECEIVER_CHANNEL_OPEN_ATTEMPTS; attempt++) {
    const session = currentCastSession();

    // Android never updates `connected`, so a channel is keyed on its session.
    if (open && open.sessionId === session?.id) return open.channel;

    // One open at a time: a second would stay registered with nothing to remove it.
    opening ??= openChannel(session?.id).finally(() => {
      opening = null;
    });

    // That open may be for the previous session: the loop reads it again.
    await opening;
  }

  throw new Error(
    `Jellyfin cast channel ${JELLYFIN_CAST_NAMESPACE} could not be opened: the Cast session keeps changing`,
  );
};

/** The cleanup the receiver applies to the name before using it as its device name. */
export const toReceiverDeviceName = (receiverName: string): string =>
  receiverName.replace(/[^\w\s]/gi, "");

/** The parts of a Cast device the receiver's Jellyfin device name comes from. */
interface ReceiverDevice {
  friendlyName?: string | null;
  deviceId?: string | null;
}

/**
 * The receiver btoa()s the cleaned name into its DeviceId: whitespace above
 * U+00FF makes that throw (every message then dropped), and a name that cleans
 * to nothing folds the TV into the phone's device. Other names pass unchanged.
 */
export const receiverNameFor = (
  device: ReceiverDevice | null | undefined,
): string | undefined => {
  if (!device) return undefined;

  const name = (device.friendlyName ?? "").replace(/\s/g, (space) =>
    space.charCodeAt(0) > 0xff ? " " : space,
  );
  if (toReceiverDeviceName(name).trim()) return name;

  // The end of the id is the part that differs between devices.
  const id = (device.deviceId ?? "")
    .replace(/[^a-z0-9]/gi, "")
    .slice(-RECEIVER_FALLBACK_ID_LENGTH);
  return id ? `${RECEIVER_FALLBACK_NAME} ${id}` : RECEIVER_FALLBACK_NAME;
};

/**
 * Read at send time: `useCastDevice()` is a render late, and a cast without a
 * name leaves a "Google Cast" session the stop reporter cannot find.
 */
export const currentReceiverName = async (): Promise<string | undefined> => {
  return receiverNameFor(currentCastSession()?.device);
};

// Whole seconds: a fractional Seek can become a non-integer StartTimeTicks on
// a reload, which the server may reject.
const receiverOptions = (
  command: JellyfinCastCommand,
  options: Record<string, unknown>,
): Record<string, unknown> =>
  command === "Seek" && typeof options.position === "number"
    ? { ...options, position: Math.round(options.position) }
    : options;

export const sendJellyfinCastCommand = async (
  command: JellyfinCastCommand,
  session: JellyfinCastSession,
  options: Record<string, unknown> = {},
  /** True once the caller moved on: nothing is sent. */
  isStale?: () => boolean,
): Promise<boolean> => {
  const target = await getChannel();
  // Opening the channel is a native round trip: the account may have switched.
  if (isStale?.()) return false;

  // Every message needs the server info, and states a cap: the receiver keeps
  // the last one it was given until its app closes.
  await target.sendMessage({
    command,
    serverAddress: session.api.basePath,
    accessToken: session.api.accessToken,
    userId: session.userId,
    ...(session.receiverName ? { receiverName: session.receiverName } : {}),
    maxBitrate: session.maxBitrate || RECEIVER_UNCAPPED_BITRATE,
    options: receiverOptions(command, options),
  });
  return true;
};

// A guide program is not playable: play its channel live, as jellyfin-web does.
const toReceiverRequest = (
  request: JellyfinCastPlayRequest,
): JellyfinCastPlayRequest => {
  const [first] = request.items;
  if (request.items.length !== 1 || first?.Type !== "Program") return request;
  if (!first.ChannelId) return request;

  return {
    items: [
      {
        Id: first.ChannelId,
        Name: first.ChannelName ?? first.Name,
        Type: "TvChannel",
        MediaType: "Video",
        IsFolder: false,
      },
    ],
  };
};

// The receiver plays children it picks itself for these and any folder.
const CONTAINER_TYPES = new Set(["Playlist", "MusicArtist", "MusicGenre"]);

const isContainer = (item: BaseItemDto): boolean =>
  CONTAINER_TYPES.has(item.Type ?? "") || !!item.IsFolder;

/**
 * A container load cannot be told from the media already playing: no item id
 * names the child the receiver picks. Callers send the items instead.
 */
export class ReceiverContainerRefusedError extends Error {
  constructor(item: BaseItemDto) {
    super(
      `Cannot cast ${item.Type ?? "item"} ${item.Id}: the receiver plays a container through children it picks, so cast its items instead`,
    );
    this.name = "ReceiverContainerRefusedError";
  }
}

const refuseContainers = (items: BaseItemDto[]): void => {
  const container = items.find(isContainer);
  if (container) throw new ReceiverContainerRefusedError(container);
};

export const playOnJellyfinReceiver = async (
  session: JellyfinCastSession,
  request: JellyfinCastPlayRequest,
  isStale?: () => boolean,
): Promise<boolean> => {
  refuseContainers(request.items);
  const { items, ...rest } = toReceiverRequest(request);

  return sendJellyfinCastCommand(
    "PlayNow",
    session,
    { ...rest, items: items.map(slimItem) },
    isStale,
  );
};

/** The receiver appends both at the end, PlayNext included. */
export const queueOnJellyfinReceiver = async (
  command: "PlayNext" | "PlayLast",
  session: JellyfinCastSession,
  items: BaseItemDto[],
  isStale?: () => boolean,
): Promise<boolean> => {
  refuseContainers(items);
  return sendJellyfinCastCommand(
    command,
    session,
    { items: items.map(slimItem) },
    isStale,
  );
};

/** The part of a queue that fits one PlayNow message, the selected item kept in it. */
export const queueWindow = <T>(
  queue: T[],
  selectedIndex: number,
  maxItems: number,
): { items: T[]; startIndex: number } => {
  const selected = Math.max(0, Math.min(selectedIndex, queue.length - 1));
  const start = Math.max(0, Math.min(selected, queue.length - maxItems));

  return {
    items: queue.slice(start, start + maxItems),
    startIndex: selected - start,
  };
};

/**
 * `playback_info_failed`: a connectionerror, its PlaybackInfo request failed
 * (it precedes the playbackerror NoCompatibleStream). `playback_failed`: a
 * playbackerror with a PlaybackInfo code. `rejected`: a message missing a field.
 */
export type ReceiverLoadError =
  | "playback_info_failed"
  | "playback_failed"
  | "rejected";

const loadErrorOf = (message: ReceiverMessage): ReceiverLoadError | null => {
  const type = typeof message === "object" ? message?.type : undefined;
  if (type === "connectionerror") return "playback_info_failed";
  if (type === "playbackerror") return "playback_failed";
  if (type === "error") return "rejected";
  return null;
};

let stopWatchingCurrentLoad: (() => void) | null = null;

/**
 * The first load error within `windowMs`. Only the latest command is watched,
 * so an error never shows one alert per earlier attempt. Returns the stop.
 */
export const watchReceiverLoadErrors = (
  onError: (error: ReceiverLoadError, message: ReceiverMessage) => void,
  windowMs: number,
): (() => void) => {
  stopWatchingCurrentLoad?.();

  let unsubscribe = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    clearTimeout(timer);
    unsubscribe();
    if (stopWatchingCurrentLoad === stop) stopWatchingCurrentLoad = null;
  };

  unsubscribe = subscribeToJellyfinReceiverMessages((message) => {
    const error = loadErrorOf(message);
    if (!error) return;
    stop();
    onError(error, message);
  });
  timer = setTimeout(stop, windowMs);
  stopWatchingCurrentLoad = stop;

  return stop;
};

export type ReceiverLoadOutcome =
  | { status: "loaded" }
  | { status: "failed"; error: ReceiverLoadError; message: ReceiverMessage }
  | { status: "timed_out" }
  /** A newer cast replaced this one before it settled. */
  | { status: "superseded" };

/** The part of the receiver's media customData that tells its loads apart. */
interface ReceiverMediaData {
  itemId?: string;
  playSessionId?: string;
}

/** The receiver's media customData; media another sender loaded has none. */
export interface ReceiverCustomData {
  itemId: string | null;
  playSessionId: string | null;
  audioStreamIndex: number | null;
  subtitleStreamIndex: number | null;
  mediaSourceId: string | null;
  playMethod: string | null;
  runtimeTicks: number | null;
  startPositionTicks: number | null;
  canSeek: boolean | null;
  /** False: a Seek reloads the stream, see `receiverPositionInItem`. */
  canClientSeek: boolean | null;
  liveStreamId: string | null;
}

const stringOrNull = (value: unknown): string | null =>
  typeof value === "string" ? value : null;
const numberOrNull = (value: unknown): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

/** Numbers are parsed: a native bridge may forward them as strings. */
export const parseReceiverCustomData = (
  customData: unknown,
): ReceiverCustomData => {
  const data =
    typeof customData === "object" && customData !== null
      ? (customData as Record<string, unknown>)
      : {};

  return {
    itemId: stringOrNull(data.itemId),
    playSessionId: stringOrNull(data.playSessionId),
    audioStreamIndex: numberOrNull(data.audioStreamIndex),
    subtitleStreamIndex: numberOrNull(data.subtitleStreamIndex),
    mediaSourceId: stringOrNull(data.mediaSourceId),
    playMethod: stringOrNull(data.playMethod),
    runtimeTicks: numberOrNull(data.runtimeTicks),
    startPositionTicks: numberOrNull(data.startPositionTicks),
    canSeek: typeof data.canSeek === "boolean" ? data.canSeek : null,
    canClientSeek:
      typeof data.canClientSeek === "boolean" ? data.canClientSeek : null,
    liveStreamId: stringOrNull(data.liveStreamId),
  };
};

const TICKS_PER_SECOND = 10_000_000;

/**
 * Seconds into the item from a status's currentTime (`streamPosition`). A
 * stream the receiver cannot seek in (transcoded music, live TV) counts from
 * where it was loaded, so that start is added back.
 */
export const receiverPositionInItem = (
  currentTime: number,
  customData: ReceiverCustomData,
): number =>
  customData.canClientSeek === false
    ? currentTime + (customData.startPositionTicks ?? 0) / TICKS_PER_SECOND
    : currentTime;

const receiverMediaData = (
  status: CastMediaStatus | null | undefined,
): ReceiverMediaData | undefined => {
  if (!status?.mediaInfo?.customData) return undefined;
  const data = parseReceiverCustomData(status.mediaInfo.customData);
  return {
    itemId: data.itemId ?? undefined,
    playSessionId: data.playSessionId ?? undefined,
  };
};

let supersedeCurrentCast: (() => void) | null = null;
/** Counts casts, so that one a newer cast overtook can tell. */
let castCount = 0;

/** Waits for what a cast needs; a newer cast or `timeoutMs` ends the wait. */
const untilReady = <T>(
  ready: Promise<T>,
  timeoutMs: number,
): Promise<{ ready: T } | { status: "superseded" | "timed_out" }> =>
  new Promise((resolve, reject) => {
    let settled = false;
    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (supersedeCurrentCast === supersede) supersedeCurrentCast = null;
      finish();
    };
    const supersede = () =>
      settle(() => resolve({ status: "superseded" as const }));
    const timer = setTimeout(
      () => settle(() => resolve({ status: "timed_out" as const })),
      timeoutMs,
    );
    supersedeCurrentCast = supersede;
    ready.then(
      (value) => settle(() => resolve({ ready: value })),
      (error) => settle(() => reject(error)),
    );
  });

/**
 * Casts and resolves once the receiver has a media session for the item, sent
 * a load error, or neither within `timeoutMs`: a sent PlayNow only left the
 * phone. `session` may still be resolving (Auto measuring the bitrate); a cast
 * made meanwhile replaces this one. Every cast names a bitrate, capped.
 */
export const castToJellyfinReceiver = async (
  client: CastClient,
  session: JellyfinCastSession | Promise<JellyfinCastSession>,
  request: JellyfinCastPlayRequest,
  timeoutMs: number,
  /** True once the caller moved on, an account switch say: nothing is sent. */
  isStale?: () => boolean,
): Promise<ReceiverLoadOutcome> => {
  // Before the count, so a refused cast does not replace one still loading.
  refuseContainers(request.items);
  const cast = ++castCount;
  supersedeCurrentCast?.();

  const sent = toReceiverRequest(request);
  const itemId = sent.items[sent.startIndex ?? 0]?.Id;
  // A new play session per load tells a recast of the same item from the old media.
  const waited = await untilReady(
    Promise.all([session, client.getMediaStatus().catch(() => null)]),
    timeoutMs,
  );
  if ("status" in waited) return waited;
  const [ready, status] = waited.ready;
  const previous = receiverMediaData(status);
  // Another TV picked since the cast started gets nothing.
  const movedOn = () =>
    currentCastSession()?.id !== client.sessionId || !!isStale?.();
  // A cast started while this one got ready owns the TV now.
  if (cast !== castCount || movedOn()) return { status: "superseded" };
  const loadSession: JellyfinCastSession = {
    ...ready,
    maxBitrate: Math.min(
      ready.maxBitrate ?? RECEIVER_UNCAPPED_BITRATE,
      RECEIVER_UNCAPPED_BITRATE,
    ),
  };

  const isThisLoad = (status: CastMediaStatus | null): boolean => {
    const media = receiverMediaData(status);
    if (!media || !status?.playerState) return false;
    if (
      previous?.playSessionId &&
      media.playSessionId === previous.playSessionId
    ) {
      return false;
    }
    return (
      !!itemId &&
      media.itemId === itemId &&
      status.playerState !== CastMediaPlayerState.IDLE
    );
  };

  return new Promise<ReceiverLoadOutcome>((resolve, reject) => {
    let settled = false;
    // Replaced or timed out, the load drops its send; settled otherwise, it
    // still sends unless a newer cast started.
    let abandoned = false;
    let stopWatchingErrors = () => {};
    let statusUpdates: { remove: () => void } | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      statusUpdates?.remove();
      stopWatchingErrors();
      if (supersedeCurrentCast === supersede) supersedeCurrentCast = null;
      finish();
    };
    const abandon = (status: "superseded" | "timed_out") =>
      settle(() => {
        abandoned = true;
        resolve({ status });
      });
    const supersede = () => abandon("superseded");
    supersedeCurrentCast = supersede;

    stopWatchingErrors = watchReceiverLoadErrors(
      (error, message) =>
        settle(() => resolve({ status: "failed", error, message })),
      timeoutMs,
    );
    statusUpdates = client.onMediaStatusUpdated((status) => {
      if (isThisLoad(status)) settle(() => resolve({ status: "loaded" }));
    });
    timer = setTimeout(() => abandon("timed_out"), timeoutMs);

    // Opening the channel can outlast the load.
    playOnJellyfinReceiver(
      loadSession,
      request,
      () => abandoned || cast !== castCount || movedOn(),
    )
      .then((sent) => {
        if (!sent) settle(() => resolve({ status: "superseded" }));
      })
      .catch((error) => settle(() => reject(error)));
  });
};
