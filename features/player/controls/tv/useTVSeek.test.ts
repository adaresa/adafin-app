import { act, renderHook } from "@testing-library/react-native";
import { CONTROLS_CONSTANTS } from "../constants";
import { useTVSeek } from "./useTVSeek";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

const HOUR_MS = 60 * 60 * 1000;

const setup = async ({
  startMs = 60_000,
  maxMs = HOUR_MS,
  isLiveTV = false,
  showControls = true,
} = {}) => {
  const progress = { value: startMs };
  const max = { value: maxMs };
  const isSeeking = { value: false };
  const seek = jest.fn();
  const calculateTrickplayUrl = jest.fn();
  const interaction = jest.fn();
  const view = await renderHook(
    (props: { showControls: boolean }) =>
      useTVSeek({
        progress: progress as never,
        max: max as never,
        seek,
        isSeeking: isSeeking as never,
        isLiveTV,
        showControls: props.showControls,
        calculateTrickplayUrl,
        interactionRef: { current: interaction },
      }),
    { initialProps: { showControls } },
  );
  return {
    view,
    progress,
    isSeeking,
    seek,
    calculateTrickplayUrl,
    interaction,
  };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("D-pad steps on the focused bar", () => {
  it("moves 10 s each way, shows the bubble, and keeps the controls up", async () => {
    const { view, progress, seek, calculateTrickplayUrl, interaction } =
      await setup();

    await act(() => view.result.current.progressSeekRight());
    expect(progress.value).toBe(70_000);
    expect(seek).toHaveBeenLastCalledWith(70_000);
    expect(calculateTrickplayUrl).toHaveBeenLastCalledWith(70_000 * 10_000);
    expect(view.result.current.showSeekBubble).toBe(true);
    expect(view.result.current.seekTargetMs).toBe(70000);

    await act(() => view.result.current.progressSeekLeft());
    expect(progress.value).toBe(60_000);
    expect(interaction).toHaveBeenCalledTimes(2);
    expect(view.result.current.showMinimalSeekBar).toBe(false);

    await act(() => jest.advanceTimersByTime(2000));
    expect(view.result.current.showSeekBubble).toBe(false);
  });

  it("counts quick presses from the last one, not from a late position", async () => {
    const { view, progress, seek } = await setup();
    await act(() => view.result.current.progressSeekRight());
    progress.value = 60_400;
    await act(() => view.result.current.progressSeekRight());
    expect(seek).toHaveBeenLastCalledWith(80_000);

    await act(() => jest.advanceTimersByTime(3000));
    progress.value = 83_000;
    await act(() => view.result.current.progressSeekRight());
    expect(seek).toHaveBeenLastCalledWith(93_000);
  });

  it("stops at the start and at the end", async () => {
    const { view, progress } = await setup({ startMs: 4000, maxMs: 65_000 });

    await act(() => view.result.current.progressSeekLeft());
    expect(progress.value).toBe(0);

    await act(() => jest.advanceTimersByTime(3000));
    progress.value = 60_000;
    await act(() => view.result.current.progressSeekRight());
    expect(progress.value).toBe(65_000);
  });
});

describe("with the controls hidden", () => {
  it("shows the minimal bar for a while and leaves the controls hidden", async () => {
    const { view, progress, interaction } = await setup({
      showControls: false,
    });

    await act(() => view.result.current.minimalSeekRight());
    expect(progress.value).toBe(70_000);
    expect(view.result.current.showMinimalSeekBar).toBe(true);
    expect(interaction).not.toHaveBeenCalled();

    await act(() => jest.advanceTimersByTime(2500));
    expect(view.result.current.showMinimalSeekBar).toBe(false);
  });

  // A seek redraws no subtitle until its new frame is there.
  it("lifts the subtitles before it seeks, and only for the first press", async () => {
    const { view, seek } = await setup({ showControls: false });
    await act(() => view.result.current.minimalSeekRight());
    expect(seek).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(60));
    expect(seek.mock.calls).toEqual([[70_000]]);

    await act(() => view.result.current.minimalSeekRight());
    expect(seek.mock.calls).toEqual([[70_000], [80_000]]);
  });

  it("sends only the last of two quick presses", async () => {
    const { view, seek } = await setup({ showControls: false });
    await act(() => view.result.current.minimalSeekRight());
    await act(() => view.result.current.minimalSeekRight());
    await act(() => jest.advanceTimersByTime(200));
    expect(seek.mock.calls).toEqual([[80_000]]);
  });

  it("drops the minimal bar as soon as the controls show", async () => {
    const { view } = await setup({ showControls: false });
    await act(() => view.result.current.minimalSeekLeft());
    expect(view.result.current.showMinimalSeekBar).toBe(true);

    await view.rerender({ showControls: true });
    expect(view.result.current.showMinimalSeekBar).toBe(false);
  });
});

describe("live TV", () => {
  it("does not seek forward past the live edge, but does back", async () => {
    const { view, progress, seek, interaction } = await setup({
      isLiveTV: true,
      startMs: HOUR_MS - 3000,
    });

    await act(() => view.result.current.progressSeekRight());
    await act(() => view.result.current.minimalSeekRight());
    await act(() => view.result.current.dpadLongSeekForward());
    expect(seek).not.toHaveBeenCalled();
    // Only the step on the visible bar counts as an interaction.
    expect(interaction).toHaveBeenCalledTimes(1);

    await act(() => view.result.current.progressSeekLeft());
    expect(progress.value).toBe(HOUR_MS - 13_000);
  });
});

describe("a long press", () => {
  it("starts with 30 s, accelerates each interval and stops on release", async () => {
    const { view, progress, interaction } = await setup({
      startMs: 0,
      showControls: false,
    });

    await act(() => view.result.current.dpadLongSeekForward());
    expect(progress.value).toBe(30_000);
    // Held: the minimal bar stays until the press ends.
    expect(view.result.current.showMinimalSeekBar).toBe(true);

    const step = CONTROLS_CONSTANTS.LONG_PRESS_INITIAL_SEEK * 1000;
    const acceleration = CONTROLS_CONSTANTS.LONG_PRESS_ACCELERATION;
    await act(() =>
      jest.advanceTimersByTime(CONTROLS_CONSTANTS.LONG_PRESS_INTERVAL),
    );
    expect(progress.value).toBe(30_000 + step);
    await act(() =>
      jest.advanceTimersByTime(CONTROLS_CONSTANTS.LONG_PRESS_INTERVAL),
    );
    expect(progress.value).toBeCloseTo(30_000 + step + step * acceleration);
    expect(interaction).toHaveBeenCalledTimes(3);

    await act(() => view.result.current.stopContinuousSeeking());
    const stoppedAt = progress.value;
    await act(() =>
      jest.advanceTimersByTime(CONTROLS_CONSTANTS.LONG_PRESS_INTERVAL * 3),
    );
    expect(progress.value).toBe(stoppedAt);

    await act(() => jest.advanceTimersByTime(2500));
    expect(view.result.current.showMinimalSeekBar).toBe(false);
    expect(view.result.current.showSeekBubble).toBe(false);
  });

  it("moves the bar alone, and the video once the key is let go", async () => {
    const { view, progress, isSeeking, seek } = await setup({ startMs: 0 });
    await act(() => view.result.current.dpadLongSeekForward());
    expect(isSeeking.value).toBe(true);
    // What the player still reports does not pull the bar back.
    progress.value = 500;
    await act(() =>
      jest.advanceTimersByTime(CONTROLS_CONSTANTS.LONG_PRESS_INTERVAL),
    );
    expect(progress.value).toBe(60_000);
    expect(seek).not.toHaveBeenCalled();

    await act(() => view.result.current.stopContinuousSeeking());
    await act(() => view.result.current.stopContinuousSeeking());
    expect(seek).toHaveBeenCalledTimes(1);
    expect(seek).toHaveBeenCalledWith(60_000);
    expect(isSeeking.value).toBe(false);
  });

  it("stops short of the end", async () => {
    const { view, progress } = await setup({ startMs: HOUR_MS - 80_000 });
    await act(() => view.result.current.dpadLongSeekForward());
    await act(() => jest.advanceTimersByTime(3000));
    expect(progress.value).toBe(HOUR_MS - 30_000);
    await act(() => view.result.current.stopContinuousSeeking());
  });

  it("seeks back the same way", async () => {
    const { view, progress } = await setup({ startMs: 100_000 });
    await act(() => view.result.current.dpadLongSeekBackward());
    expect(progress.value).toBe(70_000);
    await act(() =>
      jest.advanceTimersByTime(CONTROLS_CONSTANTS.LONG_PRESS_INTERVAL),
    );
    expect(progress.value).toBe(40_000);
    await act(() => view.result.current.stopContinuousSeeking());
  });
});
