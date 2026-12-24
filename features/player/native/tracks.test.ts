import type { MediaStream } from "@jellyfin/sdk/lib/generated-client";
import type { DownloadedItem } from "@/providers/Downloads/types";
import { defaultValues } from "@/utils/atoms/settings";
import { INITIAL_AUTO_SUBTITLE_STATE } from "@/utils/autoSubtitleOnMute";
import type { NativePlayerCore, NativeSession } from "./session";
import {
  evaluateAutoSubtitle,
  handleAudioSelection,
  handleSubtitleSelection,
} from "./tracks";

const mockNotice = jest.fn();
jest.mock("@/modules/mpv-player", () => ({
  nativePlayerGetSubtitleTracks: async () => [],
  nativePlayerSetSubtitleTrack: jest.fn(),
  nativePlayerSetAudioTrack: jest.fn(),
  nativePlayerDisableSubtitles: jest.fn(),
  nativePlayerAddExternalSubtitle: jest.fn(),
  nativePlayerShowNotice: (...args: unknown[]) => mockNotice(...args),
  updateNativePlayerTrackMenus: jest.fn(async () => {}),
  updateNativePlayerSubtitleSearch: jest.fn(async () => {}),
}));

const burnedIn: MediaStream = {
  Type: "Subtitle",
  Index: 3,
  Language: "eng",
  IsTextSubtitleStream: false,
  DeliveryMethod: "Encode",
};

/** A converted download keeps the TranscodingUrl it was fetched from. */
const download = (subtitleStreamIndex: number) => {
  const mediaSource = {
    TranscodingUrl: "/Videos/item-1/stream.mp4",
    MediaStreams: [{ Type: "Audio", Index: 1 } as MediaStream, burnedIn],
  };
  const replaceStream = jest.fn(async () => true);
  const session = {
    offline: true,
    item: { Id: "item-1" },
    stream: { mediaSource },
    downloadedItem: {
      mediaSource,
      userData: {
        isTranscoded: true,
        audioStreamIndex: 1,
        subtitleStreamIndex,
      },
    } as unknown as DownloadedItem,
    currentAudioIndex: 1,
    currentSubtitleIndex: subtitleStreamIndex,
    localSubtitle: null,
    autoSubtitle: INITIAL_AUTO_SUBTITLE_STATE,
    autoSubtitleWasMuted: false,
  } as unknown as NativeSession;
  const core = {
    sessionRef: { current: session },
    apiRef: { current: null },
    settingsRef: {
      current: {
        ...defaultValues,
        subtitlesOnMute: true,
        subtitlesOnMuteAllowRestart: true,
      },
    },
    env: { current: { t: (key: string) => key } },
    replaceStream,
  } as unknown as NativePlayerCore;
  return { core, session, replaceStream };
};

// A reload would open the same file again at the current position.
describe("a converted download", () => {
  test("is not reloaded for the subtitle in its picture", async () => {
    const { core, session, replaceStream } = download(3);
    await handleSubtitleSelection(core, session, 3, 42);
    expect(replaceStream).not.toHaveBeenCalled();
    expect(session.currentSubtitleIndex).toBe(3);
  });

  test("is not reloaded for its only audio track", async () => {
    const { core, session, replaceStream } = download(3);
    await handleAudioSelection(core, session, 1, 42);
    expect(replaceStream).not.toHaveBeenCalled();
  });

  test("promises no subtitle on mute that it does not hold", async () => {
    const { core, session, replaceStream } = download(-1);
    evaluateAutoSubtitle(core, session, true, 5);
    await Promise.resolve();
    expect(replaceStream).not.toHaveBeenCalled();
    expect(session.currentSubtitleIndex).toBe(-1);
    expect(mockNotice).not.toHaveBeenCalledWith(
      "player.auto_subtitles_enabled",
    );
  });
});
