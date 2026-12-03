/**
 * A scripted stand-in for the native video view (`MpvPlayerView`), for the
 * flows that play: it takes the source the app hands it and plays only when
 * the test says so. Mock the view with it:
 *
 *   jest.mock("@/modules/mpv-player/src/MpvPlayerView", () =>
 *     jest.requireActual("@/test-utils/flows/player").mpvPlayerViewModule);
 */
import { act } from "@testing-library/react-native";
import { forwardRef, useEffect, useImperativeHandle } from "react";
import { View } from "react-native";
import type {
  MpvPlayerViewProps,
  MpvPlayerViewRef,
} from "@/modules/mpv-player/src/MpvPlayer.types";

interface Mounted {
  props: MpvPlayerViewProps;
  /** Seconds into the video. */
  position: number;
  /** What the app asked of the player, in order: `play`, `pause`, `destroy`, `seekTo 12`. */
  calls: string[];
  destroyed: boolean;
}

let mounted: Mounted | undefined;

/**
 * How far the app's clock is ahead of the real one: playing a minute must not
 * take one, and the app spaces its reports by `Date.now()`. Timers stay real,
 * as the network does.
 */
let clockAhead = 0;
const realNow = Date.now.bind(Date);
const advanceClock = (ms: number) => {
  if (!jest.isMockFunction(Date.now)) {
    jest.spyOn(Date, "now").mockImplementation(() => realNow() + clockAhead);
  }
  clockAhead += ms;
};

const playing = () => {
  if (!mounted) throw new Error("No player on screen");
  return mounted;
};

/** The player on screen, and what to make it do. */
export const fakePlayer = {
  get mounted() {
    return mounted;
  },
  /** What the app asked the player to play. */
  source() {
    const source = playing().props.source;
    if (!source) throw new Error("The player has no source");
    return source;
  },
  calls() {
    return playing().calls;
  },
  /** Starts playing, as the native view says once the stream is open. */
  async start() {
    const player = playing();
    await act(async () => {
      player.props.onLoad?.({ nativeEvent: { url: this.source().url } });
      player.props.onPlaybackStateChange?.({
        nativeEvent: { isPlaying: true, isPaused: false, isLoading: false },
      });
    });
  },
  /**
   * Plays on to `seconds`, a tick at a time as the native view reports them
   * (`step` seconds apart, and as many seconds of the clock).
   */
  async playTo(seconds: number, step = 1) {
    const player = playing();
    const duration = (this.durationSeconds ?? seconds) || 1;
    while (player.position < seconds) {
      player.position = Math.min(seconds, player.position + step);
      advanceClock(step * 1000);
      await act(async () => {
        await player.props.onProgress?.({
          nativeEvent: {
            position: player.position,
            duration,
            progress: player.position / duration,
            cacheSeconds: 5,
          },
        });
      });
    }
  },
  /** The video's length in seconds, for the ticks' `duration`. */
  durationSeconds: undefined as number | undefined,
  /** Forgets the last player; call in `afterEach`. */
  reset() {
    if (jest.isMockFunction(Date.now)) jest.mocked(Date.now).mockRestore();
    clockAhead = 0;
    mounted = undefined;
    this.durationSeconds = undefined;
  },
};

/**
 * The handle with `methods`, and every other method of the view (subtitle
 * styling, picture in picture) recorded and answered with nothing.
 */
const answerEveryMethod = (
  self: Mounted,
  methods: Record<string, (...args: never[]) => Promise<unknown>>,
) =>
  new Proxy(methods, {
    get: (known, name) =>
      known[name as string] ??
      (async (...args: unknown[]) => {
        self.calls.push([String(name), ...args].join(" "));
      }),
  }) as unknown as MpvPlayerViewRef;

const FakeMpvPlayerView = forwardRef<MpvPlayerViewRef, MpvPlayerViewProps>(
  function FakeMpvPlayerView(props, ref) {
    // The view on screen now, with the props it was last rendered with.
    const startPosition = props.source?.startPosition ?? 0;
    if (!mounted || mounted.props.source?.url !== props.source?.url) {
      mounted = {
        props,
        position: startPosition,
        calls: [],
        destroyed: false,
      };
    } else {
      mounted.props = props;
    }
    const self = mounted;
    useEffect(
      () => () => {
        self.destroyed = true;
      },
      [self],
    );
    const record = (name: string) => async () => {
      self.calls.push(name);
    };
    const none = async () => [];
    useImperativeHandle(
      ref,
      () =>
        answerEveryMethod(self, {
          play: record("play"),
          pause: record("pause"),
          destroy: async () => {
            self.calls.push("destroy");
            self.destroyed = true;
          },
          seekTo: async (position: number) => {
            self.calls.push(`seekTo ${position}`);
            self.position = position;
          },
          seekBy: async (offset: number) => {
            self.calls.push(`seekBy ${offset}`);
            self.position += offset;
          },
          getCurrentPosition: async () => self.position,
          getDuration: async () => fakePlayer.durationSeconds ?? 0,
          isPaused: async () => false,
          getSpeed: async () => 1,
          getSubtitleTracks: none,
          getAudioTracks: none,
          getCurrentSubtitleTrack: async () => -1,
          isPictureInPictureSupported: async () => false,
          isPictureInPictureActive: async () => false,
        }),
      [self],
    );
    return <View testID='native-video-view' />;
  },
);

export const mpvPlayerViewModule = {
  __esModule: true,
  default: FakeMpvPlayerView,
};
