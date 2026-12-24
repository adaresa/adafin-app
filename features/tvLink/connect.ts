import { CryptoDigestAlgorithm, digest } from "expo-crypto";
import { type NetworkTv, TV_REFUSED, TvLinkNative } from "@/modules/tv-link";
import { fromBase64, readPublicKey, toBase64 } from "./keys";
import {
  openLinkOnTv,
  openRemote,
  PAIRING_PORT,
  type Pairing,
  type PublicKey,
  REMOTE_PORT,
  startPairing,
  TvLinkError,
  type TvRemote,
  type TvSocket,
} from "./protocol";

let lastId = 0;

const connect = async (tvId: string, port: number): Promise<TvSocket> => {
  const native = TvLinkNative;
  if (!native) throw new TvLinkError("unreachable");
  const id = ++lastId;
  let listener: Parameters<TvSocket["listen"]>[0] | null = null;
  // What arrives before anybody listens waits.
  let early: Uint8Array[] = [];
  let closed = false;
  const subscriptions = [
    native.addListener("onData", (event) => {
      if (event.id !== id) return;
      const bytes = fromBase64(event.data);
      if (listener) listener.onData(bytes);
      else early.push(bytes);
    }),
    native.addListener("onClose", (event) => {
      if (event.id !== id) return;
      closed = true;
      stop();
      listener?.onClose();
    }),
  ];
  const stop = () => {
    for (const subscription of subscriptions) subscription.remove();
  };
  let tvKey: PublicKey;
  try {
    tvKey = readPublicKey(fromBase64(await native.connect(id, tvId, port)));
  } catch (error) {
    stop();
    native.close(id);
    // Anyone may ask to pair: only the remote's own port turns strangers away.
    const refused =
      port === REMOTE_PORT && (error as { code?: string })?.code === TV_REFUSED;
    throw new TvLinkError(refused ? "unpaired" : "unreachable");
  }
  return {
    tvKey,
    send: (bytes) => native.send(id, toBase64(bytes)),
    close: () => native.close(id),
    listen: (added) => {
      listener = added;
      const waiting = early;
      early = [];
      for (const bytes of waiting) added.onData(bytes);
      if (closed) added.onClose();
    },
  };
};

const sha256 = async (bytes: Uint8Array) =>
  new Uint8Array(
    await digest(CryptoDigestAlgorithm.SHA256, new Uint8Array(bytes)),
  );

/** Starts Adafin on a TV, waking it first. Fails as "unpaired" on one that doesn't know this phone. */
export const openAdafinOnTv = async (tv: NetworkTv): Promise<void> =>
  openLinkOnTv(await connect(tv.id, REMOTE_PORT), "adafin://");

/** Holds the TV's remote service open, for its keys. */
export const connectRemote = async (
  tvId: string,
  onHangUp: () => void,
): Promise<TvRemote> => openRemote(await connect(tvId, REMOTE_PORT), onHangUp);

/** Has a TV show the code that lets this phone in. */
export const pairWithTv = async (
  tv: NetworkTv,
  phoneName: string,
): Promise<Pairing> => {
  const native = TvLinkNative;
  if (!native) throw new TvLinkError("unreachable");
  const phoneKey = readPublicKey(fromBase64(await native.getPhoneKey()));
  const socket = await connect(tv.id, PAIRING_PORT);
  return startPairing(socket, { phoneName, phoneKey, sha256 });
};
