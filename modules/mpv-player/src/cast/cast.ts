import type {
  CastChannel,
  CastClient,
  CastDevice,
  CastMediaStatus,
  CastNativeEvents,
  CastSessionEventPayload,
  CastSessionInfo,
  CastStateValue,
  CastSubscription,
  OutputPickerAction,
  OutputPickerOptions,
  PlayServicesStateValue,
  ReceiverMessage,
  RemoteTargetState,
} from "./Cast.types";
import { NO_REMOTE_TARGET } from "./Cast.types";
import { CastNative, type CastNativeModule } from "./CastModule";

const UNAVAILABLE = "Cast is not available on this platform";

/** Null when it cannot cast, so every call through it is a no-op. */
const native = (): CastNativeModule | null =>
  CastNative?.isAvailable() ? CastNative : null;

export const isCastAvailable = (): boolean => native() !== null;

export const castState = (): CastStateValue | null =>
  native()?.getCastState() ?? null;

// The module, not native(): Android is unavailable until Play Services are
// SUCCESS, which is when these two are needed.
export const playServicesState = (): PlayServicesStateValue | null =>
  CastNative?.getPlayServicesState() ?? null;

export const showPlayServicesErrorDialog = (
  state: PlayServicesStateValue,
): Promise<void> =>
  CastNative?.showPlayServicesErrorDialog?.(state) ?? Promise.resolve();

export const castDevices = (): CastDevice[] => native()?.getDevices() ?? [];

export const startCastDiscovery = (): Promise<void> =>
  native()?.startDiscovery() ?? Promise.resolve();

export const currentCastSession = (): CastSessionInfo | null =>
  native()?.getCurrentSession() ?? null;

export const remoteTarget = (): RemoteTargetState =>
  native()?.getRemoteTarget() ?? NO_REMOTE_TARGET;

/** False for an unknown device; otherwise the outcome comes through onRemoteTargetChanged. */
export const connectToCastDevice = (deviceId: string): Promise<boolean> =>
  native()?.connectToDevice(deviceId) ?? Promise.resolve(false);

/**
 * `stopPlayback: false` keeps the TV playing only when this session joined a
 * running receiver app: the launching session stops it at its end regardless.
 */
export const disconnectRemoteTarget = ({
  stopPlayback = true,
}: {
  stopPlayback?: boolean;
} = {}): Promise<void> =>
  native()?.disconnect(stopPlayback) ?? Promise.resolve();

/** 0 to 1. Android sets it in the Cast route's steps, 20 on a Chromecast. */
export const setRemoteTargetVolume = (level: number): Promise<void> =>
  native()?.setTargetVolume(level) ?? Promise.resolve();

/**
 * The device on iOS, the playing stream on Android (a session mute there stops
 * it following the receiver), which needs media loaded.
 */
export const setRemoteTargetMuted = (muted: boolean): Promise<void> =>
  native()?.setTargetMuted(muted) ?? Promise.resolve();

export const showCastDialog = (): Promise<boolean> =>
  native()?.showCastDialog() ?? Promise.resolve(false);

export const showExpandedControls = (): Promise<boolean> =>
  native()?.showExpandedControls() ?? Promise.resolve(false);

/**
 * True once on screen; false on a TV and on a Mac. The module, not native():
 * without Play Services the sheet is where Android offers the fix.
 */
export const presentOutputPicker = (
  options: OutputPickerOptions,
): Promise<boolean> =>
  CastNative?.presentOutputPicker(options) ?? Promise.resolve(false);

type EventName = keyof CastNativeEvents;
type Listener<K extends EventName> = CastNativeEvents[K];

const listeners: { [K in EventName]: Set<Listener<K>> } = {
  onCastStateChanged: new Set(),
  onDevicesChanged: new Set(),
  onSessionEvent: new Set(),
  onMediaStatusChanged: new Set(),
  onReceiverMessage: new Set(),
  onRemoteTargetChanged: new Set(),
  onOutputPickerAction: new Set(),
};
const nativeSubscriptions: Partial<Record<EventName, CastSubscription>> = {};

/**
 * One native subscription per event, released with its last listener: one
 * screen removing its listener must not silence another.
 */
const subscribe = <K extends EventName>(
  event: K,
  listener: Listener<K>,
): CastSubscription => {
  // The module, not native(): a subscription made while Play Services update
  // must hear the events once Cast is available.
  const module = CastNative;
  if (!module) return { remove() {} };

  const set = listeners[event] as Set<Listener<K>>;
  if (!nativeSubscriptions[event]) {
    nativeSubscriptions[event] = module.addListener(event, ((
      payload: Parameters<Listener<K>>[0],
    ) => {
      for (const current of [...set]) {
        (current as (value: typeof payload) => void)(payload);
      }
    }) as Listener<K>);
  }
  set.add(listener);

  return {
    remove() {
      set.delete(listener);
      if (set.size === 0) {
        nativeSubscriptions[event]?.remove();
        delete nativeSubscriptions[event];
      }
    },
  };
};

export const onCastStateChanged = (
  listener: (state: CastStateValue) => void,
): CastSubscription =>
  subscribe("onCastStateChanged", ({ state }) => listener(state));

export const onCastDevicesChanged = (
  listener: (devices: CastDevice[]) => void,
): CastSubscription =>
  subscribe("onDevicesChanged", ({ devices }) => listener(devices));

export const onCastSessionEvent = (
  listener: (payload: CastSessionEventPayload) => void,
): CastSubscription =>
  // Wrapped like the others: the set would merge two subscriptions of one function.
  subscribe("onSessionEvent", (payload) => listener(payload));

export const onCastMediaStatusChanged = (
  listener: (status: CastMediaStatus | null) => void,
): CastSubscription =>
  subscribe("onMediaStatusChanged", ({ status }) => listener(status));

export const onRemoteTargetChanged = (
  listener: (state: RemoteTargetState) => void,
): CastSubscription =>
  subscribe("onRemoteTargetChanged", (state) => listener(state));

export const onOutputPickerAction = (
  listener: (action: OutputPickerAction) => void,
): CastSubscription =>
  subscribe("onOutputPickerAction", ({ action }) => listener(action));

/** Messages arrive raw. A channel on a session that has since changed hears nothing. */
export const addCastChannel = async (
  namespace: string,
  onMessage: (message: ReceiverMessage) => void,
): Promise<CastChannel> => {
  const module = native();
  if (!module) {
    return {
      namespace,
      connected: false,
      sendMessage: () => Promise.reject(new Error(UNAVAILABLE)),
      remove: () => Promise.resolve(),
    };
  }

  // The receiver can answer before addChannel returns: listen first.
  const subscription = subscribe("onReceiverMessage", (payload) => {
    if (payload.namespace === namespace) onMessage(payload.message);
  });
  let info: { namespace: string; connected: boolean };
  try {
    info = await module.addChannel(namespace);
  } catch (error) {
    subscription.remove();
    // A namespace kept from a failed open makes the next open skip registering it.
    await module.removeChannel(namespace).catch(() => {});
    throw error;
  }

  return {
    namespace,
    connected: info.connected,
    sendMessage: (message) =>
      module.sendMessage(
        namespace,
        typeof message === "string" ? message : JSON.stringify(message),
      ),
    remove: async () => {
      subscription.remove();
      await module.removeChannel(namespace);
    },
  };
};

export const castClientFor = (session: CastSessionInfo): CastClient => {
  // Native transport acts on the current session: a client kept across an
  // await must not drive the next TV.
  const own = (): CastNativeModule | null =>
    currentCastSession()?.id === session.id ? native() : null;
  return {
    sessionId: session.id,
    getMediaStatus: () =>
      own()?.getMediaStatus(session.id) ?? Promise.resolve(null),
    onMediaStatusUpdated: (listener) =>
      onCastMediaStatusChanged((status) => {
        if (own()) listener(status);
      }),
    play: () => own()?.play(session.id) ?? Promise.resolve(),
    pause: () => own()?.pause(session.id) ?? Promise.resolve(),
    stop: () => own()?.stop(session.id) ?? Promise.resolve(),
    seek: (positionSeconds) =>
      own()?.seek(positionSeconds, session.id) ?? Promise.resolve(),
  };
};
