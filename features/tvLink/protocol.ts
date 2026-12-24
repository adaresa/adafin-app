import {
  createFrameReader,
  decode,
  frame,
  type WireFields,
  type WireMessage,
} from "./wire";

/**
 * Android TV Remote, version 2: what Google's own remote app speaks with a TV.
 * Not documented by Google; written after the open source library
 * androidtvremote2 (Apache 2.0) and Google's published pairing protocol.
 */

export const PAIRING_PORT = 6467;
export const REMOTE_PORT = 6466;

/** An RSA public key's two numbers, big-endian without leading zeros. */
export interface PublicKey {
  modulus: Uint8Array;
  exponent: Uint8Array;
}

/** A TLS connection on which both sides showed a certificate. */
export interface TvSocket {
  /** From the certificate the TV showed. */
  tvKey: PublicKey;
  send: (bytes: Uint8Array) => void;
  close: () => void;
  /** Called once, before anything else is awaited; what came before is delivered then. */
  listen: (listener: {
    onData: (bytes: Uint8Array) => void;
    onClose: () => void;
  }) => void;
}

export type TvLinkProblem =
  /** The TV doesn't know this phone, or forgot it. */
  | "unpaired"
  /** The code isn't the one on the TV. */
  | "wrong_code"
  /** It went away, or never answered. */
  | "unreachable";

export class TvLinkError extends Error {
  constructor(readonly problem: TvLinkProblem) {
    super(problem);
  }
}

const ANSWER_MS = 10_000;

const STATUS_OK = 200;
const HEXADECIMAL = 3;
const INPUT = 1;
const CODE_ENCODING = { 1: HEXADECIMAL, 2: 6 };

// The fields of the pairing's outer message.
const PAIRING_REQUEST = 10;
const PAIRING_REQUEST_ACK = 11;
const OPTIONS = 20;
const CONFIGURATION = 30;
const CONFIGURATION_ACK = 31;
const SECRET = 40;
const SECRET_ACK = 41;

/** A promise settled from outside, which fails by itself after a while. */
const answer = <T>(onLate: () => void) => {
  let resolve: (value: T) => void = () => {};
  let reject: (error: Error) => void = () => {};
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const timer = setTimeout(() => {
    reject(new TvLinkError("unreachable"));
    onLate();
  }, ANSWER_MS);
  const settle =
    <A>(run: (value: A) => void) =>
    (value: A) => {
      clearTimeout(timer);
      run(value);
    };
  return { promise, resolve: settle(resolve), reject: settle(reject) };
};

export interface Pairing {
  /** The six characters the TV shows. A wrong code ends the pairing on the TV too. */
  finish: (code: string) => Promise<void>;
  /** Whether the TV still shows its code. */
  isOpen: () => boolean;
  cancel: () => void;
}

const hexBytes = (hex: string) =>
  Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

/** Asks the TV to show a code. */
export const startPairing = async (
  socket: TvSocket,
  {
    phoneName,
    phoneKey,
    sha256,
  }: {
    /** Shown on the TV beside the code. */
    phoneName: string;
    phoneKey: PublicKey;
    sha256: (bytes: Uint8Array) => Promise<Uint8Array>;
  },
): Promise<Pairing> => {
  const say = (message: WireMessage) =>
    socket.send(frame({ 1: 2, 2: STATUS_OK, ...message }));
  let waiting = answer<void>(socket.close);
  // Whoever waits hears of a failure; one that nobody waits for is none.
  waiting.promise.catch(() => {});

  let closed = false;
  const read = (fields: WireFields) => {
    if (fields.get(2) !== STATUS_OK) {
      closed = true;
      waiting.reject(new TvLinkError("wrong_code"));
      socket.close();
    } else if (fields.has(PAIRING_REQUEST_ACK))
      say({ [OPTIONS]: { 1: CODE_ENCODING, 3: INPUT } });
    else if (fields.has(OPTIONS))
      say({ [CONFIGURATION]: { 1: CODE_ENCODING, 2: INPUT } });
    else if (fields.has(CONFIGURATION_ACK) || fields.has(SECRET_ACK))
      waiting.resolve();
  };
  socket.listen({
    onData: createFrameReader(read),
    onClose: () => {
      closed = true;
      waiting.reject(new TvLinkError("unreachable"));
    },
  });
  say({ [PAIRING_REQUEST]: { 1: "atvremote", 2: phoneName } });
  await waiting.promise;

  return {
    finish: async (code) => {
      if (closed) throw new TvLinkError("unreachable");
      const secret = await pairingSecret(code, phoneKey, socket.tvKey, sha256);
      // Known here already: the TV would close the pairing over it.
      if (!secret) throw new TvLinkError("wrong_code");
      waiting = answer<void>(socket.close);
      say({ [SECRET]: { 1: secret } });
      await waiting.promise;
      socket.close();
    },
    isOpen: () => !closed,
    cancel: socket.close,
  };
};

/** Proof that whoever typed the code sees the TV both certificates belong to; null for a mistyped code. */
export const pairingSecret = async (
  code: string,
  phone: PublicKey,
  tv: PublicKey,
  sha256: (bytes: Uint8Array) => Promise<Uint8Array>,
): Promise<Uint8Array | null> => {
  if (!/^[0-9a-f]{6}$/i.test(code)) return null;
  const [check, ...rest] = hexBytes(code);
  const secret = await sha256(
    Uint8Array.from([
      ...phone.modulus,
      ...phone.exponent,
      ...tv.modulus,
      ...tv.exponent,
      ...rest,
    ]),
  );
  return secret[0] === check ? secret : null;
};

// The fields of the remote's message.
const CONFIGURE = 1;
const SET_ACTIVE = 2;
const PING_REQUEST = 8;
const PING_RESPONSE = 9;
const KEY = 10;
const START = 40;
const VOLUME = 50;
const APP_LINK = 90;

/** Pressed only on a TV that says it sleeps: it ignores the key made for waking. */
const KEY_POWER = 26;
export const KEY_VOLUME_UP = 24;
export const KEY_VOLUME_DOWN = 25;
const KEY_PRESS = 3;

/** Ping, keys, power, volume and app links. */
const FEATURES = 1 | 2 | 32 | 64 | 512;
/** A TV that was asleep takes no link in its first moments. */
const WAKE_MS = 2500;
/** The TV drops what it hasn't read when the connection closes. */
const LINGER_MS = 1500;

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** An open connection to a TV that knows this phone. */
export interface TvRemote {
  /** Whether the TV was on when it answered. */
  awake: boolean;
  isOpen: () => boolean;
  /** One short press of an Android key. */
  press: (key: number) => void;
  openLink: (link: string) => void;
  /** How loud the TV says it is, once it says so. It has its own scale. */
  volume: () => { level: number; max: number } | null;
  close: () => void;
}

/** `onHangUp` hears of a TV that ends an open connection, or of one that breaks. */
export const openRemote = async (
  socket: TvSocket,
  onHangUp?: () => void,
): Promise<TvRemote> => {
  const started = answer<boolean>(socket.close);
  let features = FEATURES;
  let heard = false;
  let open = false;
  let closed = false;
  let volume: ReturnType<TvRemote["volume"]> = null;
  const say = (message: WireMessage) => socket.send(frame(message));
  socket.listen({
    onData: createFrameReader((fields) => {
      heard = true;
      const nested = (field: number) => {
        const bytes = fields.get(field);
        return (bytes instanceof Uint8Array && decode(bytes)) || new Map();
      };
      if (fields.has(CONFIGURE)) {
        features &= Number(nested(CONFIGURE).get(1) ?? 0);
        say({
          [CONFIGURE]: {
            1: features,
            2: { 3: 1, 4: "1", 5: "atvremote", 6: "1.0.0" },
          },
        });
      } else if (fields.has(SET_ACTIVE)) say({ [SET_ACTIVE]: { 1: features } });
      else if (fields.has(PING_REQUEST))
        say({
          [PING_RESPONSE]: { 1: Number(nested(PING_REQUEST).get(1) ?? 0) },
        });
      else if (fields.has(VOLUME)) {
        const told = nested(VOLUME);
        volume = { level: Number(told.get(7) ?? 0), max: Number(told.get(6)) };
      } else if (fields.has(START)) started.resolve(nested(START).get(1) === 1);
    }),
    onClose: () => {
      closed = true;
      if (open) onHangUp?.();
      // It hangs up on a phone it doesn't know, without a word.
      started.reject(new TvLinkError(heard ? "unreachable" : "unpaired"));
    },
  });
  const awake = await started.promise;
  if (closed) throw new TvLinkError("unreachable");
  open = true;
  return {
    awake,
    isOpen: () => !closed,
    press: (key) => say({ [KEY]: { 1: key, 2: KEY_PRESS } }),
    openLink: (link) => say({ [APP_LINK]: { 1: link } }),
    volume: () => volume,
    close: socket.close,
  };
};

/** Wakes the TV and opens a link there, which starts the app it belongs to. */
export const openLinkOnTv = async (
  socket: TvSocket,
  link: string,
): Promise<void> => {
  const remote = await openRemote(socket);
  if (!remote.awake) {
    remote.press(KEY_POWER);
    await pause(WAKE_MS);
  }
  if (!remote.isOpen()) throw new TvLinkError("unreachable");
  remote.openLink(link);
  await pause(LINGER_MS);
  remote.close();
};
