import { act, render, screen } from "@testing-library/react-native";
import type { SwipeGestureOptions } from "./hooks/useGestureDetection";

let mockListener: (event: { volume: number }) => void = () => {};
jest.mock("@/modules/system-volume", () => ({
  addSystemVolumeListener: (listener: (event: { volume: number }) => void) => {
    mockListener = listener;
    return { remove: jest.fn() };
  },
  getSystemVolumeAsync: async () => 0.4,
  hideSystemVolumeIndicator: () => () => {},
  setSystemVolume: jest.fn(),
}));
let mockGestures: SwipeGestureOptions = {};
jest.mock("./hooks/useGestureDetection", () => ({
  useGestureDetection: (options: SwipeGestureOptions) => {
    mockGestures = options;
    return {};
  },
}));
jest.mock("./hooks/useVolumeAndBrightness", () => ({
  useVolumeAndBrightness: () => ({
    startVolumeDrag: jest.fn(),
    updateVolumeDrag: jest.fn(),
    endVolumeDrag: jest.fn(),
    startBrightnessDrag: jest.fn(),
    updateBrightnessDrag: jest.fn(),
    endBrightnessDrag: jest.fn(),
  }),
}));
jest.mock("./LevelIndicator", () => ({
  LevelIndicator: jest.requireActual("@/test-utils/viewStub").viewStub("level"),
}));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => () => {} }));
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({ settings: { enableRightSideVolumeSwipe: true } }),
}));
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

// Required here: an import runs before the mocks above exist.
const { GestureOverlay } =
  require("./GestureOverlay") as typeof import("./GestureOverlay");

const volumeBar = () =>
  screen
    .getAllByTestId("level", { includeHiddenElements: true })
    .map((bar) => bar.props)
    .find(({ icon }) => icon === "volume" || icon === "muted");
const report = (volume: number) => act(async () => mockListener({ volume }));

beforeEach(async () => {
  await render(
    <GestureOverlay
      showControls={false}
      onToggleControls={jest.fn()}
      onSkipForward={jest.fn()}
      onSkipBackward={jest.fn()}
    />,
  );
});

test("the level Android repeats as playback starts shows nothing", async () => {
  await report(0.4);
  expect(volumeBar()?.level.value).toBe(0);
  await report(0.5);
  expect(volumeBar()?.level.value).toBe(0.5);
});

test("a key back to the level from before a drag shows again", async () => {
  await act(async () => mockGestures.onVerticalDragStart?.("right", 300));
  await report(0);
  await act(async () => mockGestures.onVerticalDragEnd?.("right"));

  await report(0.4);
  expect(volumeBar()?.level.value).toBe(0.4);
  expect(volumeBar()?.icon).toBe("volume");
});
