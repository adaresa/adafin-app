import type { EventSubscription } from "expo-modules-core";
import { requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

/** An Android TV on this network. */
export interface NetworkTv {
  /** Stays the same when the TV gets another name. */
  id: string;
  name: string;
}

interface TvLinkEvents {
  onTvs: (event: { tvs: NetworkTv[] }) => void;
  onData: (event: { id: number; data: string }) => void;
  onClose: (event: { id: number }) => void;
}

/** Bytes are base64; keys are RSA public keys in PKCS#1. */
interface TvLinkNativeModule {
  startBrowsing(): void;
  stopBrowsing(): void;
  getPhoneKey(): Promise<string>;
  /** Resolves with the TV's key. Rejects with `TV_REFUSED` when the TV ended the handshake. */
  connect(id: number, tvId: string, port: number): Promise<string>;
  send(id: number, data: string): void;
  close(id: number): void;
  addListener<Name extends keyof TvLinkEvents>(
    event: Name,
    listener: TvLinkEvents[Name],
  ): EventSubscription;
}

export const TV_REFUSED = "ERR_TV_LINK_REFUSED";

/** iPhone only, from the build after 1.0.0 (5). */
export const TvLinkNative: TvLinkNativeModule | null = (() => {
  if (Platform.OS !== "ios" || Platform.isTV) return null;
  try {
    return requireNativeModule<TvLinkNativeModule>("TvLink");
  } catch {
    return null;
  }
})();
