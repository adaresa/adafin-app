import type { SessionInfoDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { PrimitiveAtom } from "jotai";
import { userAtom } from "@/utils/atoms/api";
import { store } from "@/utils/store";
import {
  closeMovedPlayback,
  enterLocalPlayback,
  leaveVideo,
  readLocalPlayback,
} from "./localPlayback";
import { leftVideoAtom, playDevicesFrom } from "./playDevices";

jest.mock("@/utils/atoms/api", () =>
  jest
    .requireActual("@/test-utils/jellyfinProvider")
    .makeJellyfinAtomsModule({}, { Id: "me" }),
);

const session = (change: Partial<SessionInfoDto>): SessionInfoDto => ({
  Id: "tv",
  DeviceId: "shield",
  DeviceName: "SHIELD",
  Client: "Adafin",
  UserId: "me",
  SupportsRemoteControl: true,
  PlayableMediaTypes: ["Audio", "Video"],
  ...change,
});

describe("the devices to play on", () => {
  const names = (...sessions: SessionInfoDto[]) =>
    playDevicesFrom(sessions, { userId: "me", deviceId: "phone" }).map(
      ({ name }) => name,
    );

  test("are this person's own that play video, Adafin first", () => {
    expect(
      names(
        session({ DeviceName: "Browser", Client: "Jellyfin Web" }),
        session({ DeviceName: "Phone", DeviceId: "phone" }),
        session({ DeviceName: "Someone's", UserId: "other" }),
        session({ DeviceName: "Closed", SupportsRemoteControl: false }),
        session({ DeviceName: "Speaker", PlayableMediaTypes: ["Audio"] }),
        // The Cast button lists it itself, and can start it.
        session({ DeviceName: "Stick", Client: "Chromecast" }),
        session({ Client: "Another player" }),
        session({}),
      ),
    ).toEqual(["SHIELD", "Browser"]);
  });
});

describe("a video closed on this phone", () => {
  const video = (positionTicks: number) => ({
    item: { Id: "film", RunTimeTicks: 1000 },
    positionTicks,
  });
  const offered = () => store.get(leftVideoAtom)?.positionTicks;
  // One played here before.
  beforeEach(() => enterLocalPlayback({ read: () => null, close: () => {} })());
  afterEach(() => store.set(leftVideoAtom, null));

  test("is offered to other devices unless it was over or hadn't begun", () => {
    leaveVideo(video(400));
    expect(offered()).toBe(400);
    leaveVideo(video(990));
    expect(offered()).toBeUndefined();
    leaveVideo(video(0));
    expect(offered()).toBeUndefined();
    leaveVideo(null);
    expect(offered()).toBeUndefined();
  });

  test("is not offered once it moved, and a later one is", () => {
    const close = jest.fn();
    const leave = enterLocalPlayback({ read: () => video(400), close });
    expect(readLocalPlayback()?.item.Id).toBe("film");
    closeMovedPlayback("film");
    expect(close).toHaveBeenCalledTimes(1);
    leaveVideo(video(400));
    expect(offered()).toBeUndefined();
    leave();
    expect(readLocalPlayback()).toBeNull();

    leaveVideo(video(500));
    expect(offered()).toBe(500);
  });

  test("is not offered to the next person who signs in", () => {
    const user = userAtom as unknown as PrimitiveAtom<{ Id: string } | null>;
    const leave = enterLocalPlayback({
      read: () => video(400),
      close: () => {},
    });
    store.set(user, { Id: "other" });
    leaveVideo(video(400));
    expect(offered()).toBeUndefined();
    store.set(user, { Id: "me" });
    leave();
  });

  test("a new video here takes the offer back", () => {
    leaveVideo(video(400));
    const leave = enterLocalPlayback({ read: () => null, close: () => {} });
    expect(offered()).toBeUndefined();
    leave();
  });
});
