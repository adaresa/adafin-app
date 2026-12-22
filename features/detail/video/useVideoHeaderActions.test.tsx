import { renderHook } from "@testing-library/react-native";
import { useVideoHeaderActions } from "./useVideoHeaderActions";

let mockCast = false;
let mockGroup: object | null = null;
const mockHeader = jest.fn();

jest.mock("@/features/casting/useCastOffered", () => ({
  useCastOffered: () => mockCast,
}));
jest.mock("@/components/Chromecast", () => ({ Chromecast: () => null }));
jest.mock("@/features/syncplay/SyncPlayButton", () => ({
  SyncPlayButton: () => null,
}));
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => ({ available: true, group: mockGroup }),
}));
jest.mock("../useDetailHeader", () => ({
  useDetailHeader: (_title: unknown, header: unknown) => mockHeader(header),
}));

const header = async (options = { cast: true, syncPlay: true }) => {
  mockHeader.mockClear();
  await renderHook(() => useVideoHeaderActions(options));
  return mockHeader.mock.calls.at(-1)?.[0];
};

beforeEach(() => {
  mockCast = false;
  mockGroup = null;
});

// An empty button group is still drawn by iOS, as a bare glass pill.
test("draws no header group with nothing to cast to and no group", async () => {
  expect(await header()).toBeNull();
});

test("draws one for a Chromecast, or inside a group", async () => {
  mockCast = true;
  expect(await header()).toEqual(expect.any(Function));
  expect(await header({ cast: false, syncPlay: true })).toBeNull();

  mockCast = false;
  mockGroup = {};
  expect(await header()).toEqual(expect.any(Function));
  expect(await header({ cast: true, syncPlay: false })).toBeNull();
});
