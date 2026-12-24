import { type NativeModule, requireNativeModule } from "expo";
import { Platform } from "react-native";
import type {
  CastDevice,
  CastMediaStatus,
  CastNativeEvents,
  CastSessionInfo,
  CastStateValue,
  OutputPickerOptions,
  PlayServicesStateValue,
  RemoteTargetState,
} from "./Cast.types";

export declare class CastNativeModule extends NativeModule<CastNativeEvents> {
  /** False on a TV, on Catalyst and on an Android without Play Services. */
  isAvailable(): boolean;
  getCastState(): CastStateValue | null;
  getPlayServicesState(): PlayServicesStateValue | null;
  /** Absent from the tvOS stub, and called without isAvailable() first. */
  showPlayServicesErrorDialog?(state: PlayServicesStateValue): Promise<void>;
  getDevices(): CastDevice[];
  startDiscovery(): Promise<void>;
  stopDiscovery(): Promise<void>;
  getCurrentSession(): CastSessionInfo | null;
  getRemoteTarget(): RemoteTargetState;
  connectToDevice(deviceId: string): Promise<boolean>;
  /** Also ends a connection the SDK has not started yet. */
  disconnect(stopPlayback: boolean): Promise<void>;
  setTargetVolume(level: number): Promise<void>;
  setTargetMuted(muted: boolean): Promise<void>;
  showCastDialog(): Promise<boolean>;
  showExpandedControls(): Promise<boolean>;
  presentOutputPicker(options: OutputPickerOptions): Promise<boolean>;
  dismissOutputPicker(): Promise<void>;
  addChannel(
    namespace: string,
  ): Promise<{ namespace: string; connected: boolean }>;
  removeChannel(namespace: string): Promise<void>;
  sendMessage(namespace: string, message: string): Promise<void>;
  /** Transport calls name their session; another current session ignores them. */
  getMediaStatus(sessionId?: string): Promise<CastMediaStatus | null>;
  play(sessionId?: string): Promise<void>;
  pause(sessionId?: string): Promise<void>;
  stop(sessionId?: string): Promise<void>;
  seek(positionSeconds: number, sessionId?: string): Promise<void>;
}

// Optional: tvOS has a stub, but a bundle can load where the module is absent.
let native: CastNativeModule | null = null;
try {
  // The web build's stand-in for native modules would answer as if it could cast.
  if (Platform.OS !== "web") {
    native = requireNativeModule<CastNativeModule>("StreamyfinCast");
  }
} catch {
  native = null;
}

export const CastNative: CastNativeModule | null = native;
