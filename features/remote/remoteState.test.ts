import type { SessionInfoDto } from "@jellyfin/sdk/lib/generated-client/models";
import { ADAFIN_CLIENT_NAME } from "@/constants/Identity";
import {
  PENDING_MS,
  pickRemoteSession,
  type RemoteSession,
  remoteAbilities,
  remotePlayback,
  stillPending,
} from "./remoteState";

const second = 10_000_000;
const tv = (change: Partial<SessionInfoDto> = {}): RemoteSession => ({
  DeviceId: "shield",
  UserId: "me",
  SupportsRemoteControl: true,
  PlayState: { PositionTicks: 100 * second, IsPaused: false, CanSeek: true },
  ...change,
  Id: change.Id ?? "tv",
  NowPlayingItem: {
    Id: "film",
    Type: "Movie",
    MediaType: "Video",
    RunTimeTicks: 200 * second,
    ...change.NowPlayingItem,
  },
});
const me = { userId: "me", deviceId: "phone" };

describe("pickRemoteSession", () => {
  test("takes the person's own device that plays a video", () => {
    expect(pickRemoteSession([tv()], me)?.Id).toBe("tv");
  });

  test.each([
    ["this phone", { DeviceId: "phone" }],
    ["someone else's device", { UserId: "guest" }],
    ["one that takes no commands", { SupportsRemoteControl: false }],
    ["music", { NowPlayingItem: { Id: "song", MediaType: "Audio" as const } }],
  ])("leaves out %s", (_name, change) => {
    expect(pickRemoteSession([tv(change)], me)).toBeUndefined();
  });

  test("leaves out a device that plays nothing", () => {
    expect(
      pickRemoteSession([{ ...tv(), NowPlayingItem: undefined }], me),
    ).toBeUndefined();
  });

  test("prefers the one this phone sent to, then a playing one", () => {
    const paused = tv({ Id: "paused", PlayState: { IsPaused: true } });
    const guests = tv({ Id: "guests", UserId: "guest" });
    expect(pickRemoteSession([paused, tv()], me)?.Id).toBe("tv");
    expect(
      pickRemoteSession([tv(), paused], { ...me, sentTo: "paused" })?.Id,
    ).toBe("paused");
    expect(
      pickRemoteSession([tv(), guests], { ...me, sentTo: "guests" })?.Id,
    ).toBe("guests");
  });
});

test("the device shown now stays, whatever order the server lists them in", () => {
  const other = tv({ Id: "other" });
  const paused = tv({ PlayState: { IsPaused: true } });
  for (const list of [
    [other, paused],
    [paused, other],
  ])
    expect(pickRemoteSession(list, { ...me, current: "tv" })?.Id).toBe("tv");
  expect(
    pickRemoteSession([tv(), other], {
      ...me,
      current: "tv",
      sentTo: "other",
    })?.Id,
  ).toBe("other");
});

describe("remotePlayback", () => {
  test("runs on from what the device last said, up to the end", () => {
    const snapshot = { session: tv(), at: 0 };
    expect(remotePlayback(snapshot, {}, 3000).positionTicks).toBe(103 * second);
    expect(remotePlayback(snapshot, {}, 999_000).positionTicks).toBe(
      200 * second,
    );
  });

  test("stands still while paused and between two videos", () => {
    const paused = tv({
      PlayState: { PositionTicks: 5 * second, IsPaused: true },
    });
    expect(
      remotePlayback({ session: paused, at: 0 }, {}, 3000).positionTicks,
    ).toBe(5 * second);
    expect(
      remotePlayback({ session: tv(), at: 0, between: true }, {}, 3000),
    ).toMatchObject({ paused: true, positionTicks: 100 * second });
  });

  test("shows a press at once, and gives up on it when nothing confirms it", () => {
    const snapshot = { session: tv(), at: 0 };
    const pending = {
      paused: { value: true, at: 0 },
      subtitleIndex: { value: 3, at: 0 },
    };
    expect(remotePlayback(snapshot, pending, 1000)).toMatchObject({
      paused: true,
      subtitleIndex: 3,
    });
    expect(remotePlayback(snapshot, pending, PENDING_MS)).toMatchObject({
      paused: false,
      subtitleIndex: -1,
    });
  });
});

describe("stillPending", () => {
  test("keeps a press until the device shows it", () => {
    const pending = {
      paused: { value: true, at: 0 },
      positionTicks: { value: 150 * second, at: 0 },
      audioIndex: { value: 2, at: 0 },
      subtitleIndex: { value: -1, at: 0 },
    };
    expect(stillPending(pending, tv(), 1000)).toEqual({
      ...pending,
      // No subtitles is what it plays with already.
      subtitleIndex: undefined,
    });
    const there = tv({
      PlayState: {
        IsPaused: true,
        PositionTicks: 151 * second,
        AudioStreamIndex: 2,
      },
    });
    expect(
      Object.values(stillPending(pending, there, 1000)).filter(Boolean),
    ).toEqual([]);
  });
});

describe("remoteAbilities", () => {
  const tracks = {
    Client: ADAFIN_CLIENT_NAME,
    SupportedCommands: [
      "SetAudioStreamIndex",
      "SetSubtitleStreamIndex",
    ] as SessionInfoDto["SupportedCommands"],
  };

  test("offers episodes only for a show", () => {
    expect(remoteAbilities(tv(tracks))).toEqual({
      skip: true,
      episodes: false,
      audio: true,
      subtitles: true,
      volume: false,
      needsUpdate: false,
    });
    expect(
      remoteAbilities(tv({ ...tracks, NowPlayingItem: { Type: "Episode" } }))
        .episodes,
    ).toBe(true);
  });

  test("an older Adafin only takes play, pause and stop, and says so", () => {
    expect(
      remoteAbilities(
        tv({
          Client: ADAFIN_CLIENT_NAME,
          NowPlayingItem: { Type: "Episode" },
        }),
      ),
    ).toEqual({
      skip: false,
      episodes: false,
      audio: false,
      subtitles: false,
      volume: false,
      needsUpdate: true,
    });
  });
});
