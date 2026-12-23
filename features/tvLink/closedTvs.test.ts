import type { SessionInfoDto } from "@jellyfin/sdk/lib/generated-client/models";
import { closedTvsFrom, withNetworkId, withSeenTvs } from "./closedTvs";

const session = (over: Partial<SessionInfoDto> = {}): SessionInfoDto => ({
  UserId: "me",
  DeviceId: "shield",
  DeviceName: "SHIELD",
  Client: "Adafin",
  SupportsRemoteControl: true,
  SupportedCommands: ["Play", "SetAudioStreamIndex"],
  ...over,
});
const shield = { userId: "me", deviceId: "shield", name: "SHIELD" };
const open = (deviceId: string) => ({
  sessionId: deviceId,
  deviceId,
  name: deviceId,
  adafin: true,
});
const ids = (tvs: { id: string }[]) => tvs.map(({ id }) => id);

describe("the TVs known", () => {
  test("are the person's own that run Adafin: no phone, no other app, nobody else's", () => {
    const seen = withSeenTvs(
      [],
      [
        session(),
        session({ DeviceId: "phone", SupportedCommands: ["SetRepeatMode"] }),
        session({ DeviceId: "web", Client: "Jellyfin Web" }),
        session({ DeviceId: "other", UserId: "you" }),
      ],
      "me",
    );
    expect(seen).toEqual([shield]);
    // Nothing new: the same list, so nothing is written.
    expect(withSeenTvs(seen, [session()], "me")).toBe(seen);
  });

  test("keep what they are on the network when they are renamed", () => {
    const known = [{ ...shield, networkId: "a" }];
    expect(
      withSeenTvs(known, [session({ DeviceName: "Bedroom" })], "me"),
    ).toEqual([{ ...shield, name: "Bedroom", networkId: "a" }]);
  });

  test("are each account's own", () => {
    const both = withSeenTvs([shield], [session({ UserId: "you" })], "you");
    expect(both).toEqual([shield, { ...shield, userId: "you" }]);
  });

  test("a TV on the network is one device only", () => {
    const known = [
      { ...shield, networkId: "a" },
      { ...shield, deviceId: "b", name: "B" },
    ];
    expect(withNetworkId(known, "b", "a")).toEqual([
      { ...shield, networkId: undefined },
      { ...shield, deviceId: "b", name: "B", networkId: "a" },
    ]);
  });
});

describe("the TVs to open Adafin on", () => {
  const network = [
    { id: "a", name: "SHIELD" },
    { id: "b", name: "SHIELD (2)" },
    { id: "c", name: "Kitchen" },
  ];

  test("none before Adafin was ever open on one, nor while it is", () => {
    expect(closedTvsFrom([], network, [])).toEqual([]);
    expect(closedTvsFrom([shield], network, [open("shield")])).toEqual([]);
  });

  test("every one of its name, until it was opened from here", () => {
    expect(ids(closedTvsFrom([shield], network, []))).toEqual(["a", "b"]);
    expect(
      ids(closedTvsFrom([{ ...shield, networkId: "b" }], network, [])),
    ).toEqual(["b"]);
  });

  test("every other one when none has its name, but not what is open or known as another", () => {
    const known = [
      { ...shield, deviceId: "living", name: "Living room" },
      { ...shield, deviceId: "kitchen", name: "Kitchen" },
      { ...shield, networkId: "a" },
    ];
    expect(
      ids(closedTvsFrom(known, network, [open("kitchen"), open("shield")])),
    ).toEqual(["b"]);
  });

  test("one that is off the network isn't offered", () => {
    expect(
      closedTvsFrom([{ ...shield, networkId: "gone" }], network, []),
    ).toEqual([]);
  });
});
