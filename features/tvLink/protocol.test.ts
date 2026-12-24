import { createHash, generateKeyPairSync } from "node:crypto";
import { readPublicKey } from "./keys";
import {
  KEY_VOLUME_UP,
  openLinkOnTv,
  openRemote,
  type PublicKey,
  pairingSecret,
  startPairing,
  type TvSocket,
} from "./protocol";
import { createFrameReader, decode, frame, type WireFields } from "./wire";

const key = (): PublicKey =>
  readPublicKey(
    new Uint8Array(
      generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({
        type: "pkcs1",
        format: "der",
      }),
    ),
  );
const phoneKey = key();
const tvKey = key();
const sha256 = async (bytes: Uint8Array) =>
  new Uint8Array(createHash("sha256").update(bytes).digest());
const nested = (fields: WireFields, field: number) =>
  decode(fields.get(field) as Uint8Array) as WireFields;
const text = (bytes: unknown) => new TextDecoder().decode(bytes as Uint8Array);

interface TestTv {
  heard: WireFields[];
  say: (message: Parameters<typeof frame>[0]) => void;
  hangUp: () => void;
  socket: TvSocket;
}

/** A TV's end of the connection. */
const tvSocket = (answer: (fields: WireFields, tv: TestTv) => void): TestTv => {
  let listener: Parameters<TvSocket["listen"]>[0] | undefined;
  const heard: WireFields[] = [];
  const read = createFrameReader((fields) => {
    heard.push(fields);
    answer(fields, tv);
  });
  const tv: TestTv = {
    heard,
    say: (message: Parameters<typeof frame>[0]) =>
      listener?.onData(frame(message)),
    hangUp: () => listener?.onClose(),
    socket: {
      tvKey,
      send: read,
      close: jest.fn(() => listener?.onClose()),
      listen: (added) => {
        listener = added;
      },
    },
  };
  return tv;
};

describe("pairing", () => {
  const secretFor = async (rest: string) => {
    const bytes = await sha256(
      Buffer.concat([
        phoneKey.modulus,
        phoneKey.exponent,
        tvKey.modulus,
        tvKey.exponent,
        Buffer.from(rest, "hex"),
      ]),
    );
    return {
      bytes,
      code: Buffer.from(bytes.slice(0, 1)).toString("hex") + rest,
    };
  };
  const pairingTv = (accept: (secret: Uint8Array) => boolean) =>
    tvSocket((fields, tv) => {
      const ok = { 1: 2, 2: 200 };
      if (fields.has(10)) tv.say({ ...ok, 11: { 1: "TV" } });
      if (fields.has(20)) tv.say({ ...ok, 20: { 3: 2 } });
      if (fields.has(30)) tv.say({ ...ok, 31: new Uint8Array() });
      if (fields.has(40))
        tv.say(
          accept(nested(fields, 40).get(1) as Uint8Array)
            ? { ...ok, 41: new Uint8Array() }
            : { 1: 2, 2: 402 },
        );
    });

  test("the TV shows a code, and the right one lets the phone in", async () => {
    const { bytes, code } = await secretFor("38bc");
    const tv = pairingTv((secret) => Buffer.from(bytes).equals(secret));
    const pairing = await startPairing(tv.socket, {
      phoneName: "iPhone",
      phoneKey,
      sha256,
    });
    expect(text(nested(tv.heard[0], 10).get(2))).toBe("iPhone");
    await pairing.finish(code.toUpperCase());
    expect(tv.socket.close).toHaveBeenCalled();
  });

  test("a mistyped code never reaches the TV, so the right one still works", async () => {
    const { code } = await secretFor("38bc");
    const tv = pairingTv(() => true);
    const pairing = await startPairing(tv.socket, {
      phoneName: "iPhone",
      phoneKey,
      sha256,
    });
    const mistyped = (code.slice(0, 2) === "00" ? "01" : "00") + code.slice(2);
    await expect(pairing.finish(mistyped)).rejects.toMatchObject({
      problem: "wrong_code",
    });
    expect(tv.heard.some((fields) => fields.has(40))).toBe(false);
    await pairing.finish(code);
  });

  test("a TV whose code went away meanwhile is unreachable", async () => {
    const { code } = await secretFor("38bc");
    const tv = pairingTv(() => true);
    const pairing = await startPairing(tv.socket, {
      phoneName: "iPhone",
      phoneKey,
      sha256,
    });
    tv.hangUp();
    await expect(pairing.finish(code)).rejects.toMatchObject({
      problem: "unreachable",
    });
  });

  test("only six hexadecimal characters are a code", async () => {
    for (const code of ["", "12345", "12345g", "1234567"])
      expect(await pairingSecret(code, phoneKey, tvKey, sha256)).toBeNull();
  });
});

describe("opening", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  /** Greets as Google's service does, once it is listened to. */
  const remoteTv = (awake: boolean) => {
    const tv = tvSocket((fields, self) => {
      if (fields.has(1)) self.say({ 2: new Uint8Array() });
      if (fields.has(2)) self.say({ 40: { 1: awake ? 1 : 0 } });
    });
    const greet = () => tv.say({ 1: { 1: 1023 } });
    return { ...tv, greet };
  };
  const order = (heard: WireFields[]) =>
    heard.flatMap((fields) => {
      if (fields.has(10)) return [`key ${nested(fields, 10).get(1)}`];
      if (fields.has(90)) return [text(nested(fields, 90).get(1))];
      return [];
    });

  test("sends the link to a TV that is on, and nothing that could turn it off", async () => {
    const tv = remoteTv(true);
    const opened = openLinkOnTv(tv.socket, "adafin://");
    tv.greet();
    await jest.advanceTimersByTimeAsync(5000);
    await opened;
    expect(order(tv.heard)).toEqual(["adafin://"]);
  });

  test("turns on a TV that sleeps first", async () => {
    const tv = remoteTv(false);
    const opened = openLinkOnTv(tv.socket, "adafin://");
    tv.greet();
    await jest.advanceTimersByTimeAsync(0);
    expect(order(tv.heard)).toEqual(["key 26"]);
    await jest.advanceTimersByTimeAsync(5000);
    await opened;
    expect(order(tv.heard)).toEqual(["key 26", "adafin://"]);
  });

  test("presses keys and hears how loud the TV is", async () => {
    const tv = remoteTv(true);
    const opening = openRemote(tv.socket);
    tv.greet();
    const remote = await opening;
    expect(remote.volume()).toBeNull();
    remote.press(KEY_VOLUME_UP);
    expect(order(tv.heard)).toEqual(["key 24"]);
    tv.say({ 50: { 6: 100, 7: 31 } });
    expect(remote.volume()).toEqual({ level: 31, max: 100 });
    tv.hangUp();
    expect(remote.isOpen()).toBe(false);
  });

  test("one that hangs up without a word doesn't know the phone", async () => {
    const tv = remoteTv(true);
    const opened = openLinkOnTv(tv.socket, "adafin://");
    tv.hangUp();
    await expect(opened).rejects.toMatchObject({ problem: "unpaired" });
  });

  test("one that never answers is unreachable", async () => {
    const tv = remoteTv(true);
    const opened = openLinkOnTv(tv.socket, "adafin://");
    const failed = expect(opened).rejects.toMatchObject({
      problem: "unreachable",
    });
    await jest.advanceTimersByTimeAsync(10_000);
    await failed;
  });
});

test("messages arrive whole however the stream is cut", () => {
  const bytes = Uint8Array.from([
    ...frame({ 1: 300, 2: "x".repeat(200) }),
    ...frame({ 3: 7 }),
  ]);
  for (const size of [1, 3, bytes.length]) {
    const read: WireFields[] = [];
    const reader = createFrameReader((fields) => read.push(fields));
    for (let at = 0; at < bytes.length; at += size)
      reader(bytes.subarray(at, at + size));
    expect(read).toHaveLength(2);
    expect(read[0].get(1)).toBe(300);
    expect(text(read[0].get(2))).toHaveLength(200);
    expect(read[1].get(3)).toBe(7);
  }
});
