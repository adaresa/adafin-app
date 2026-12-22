import { act, renderHook } from "@testing-library/react-native";
import { useTracksStorage } from "./useTrackStorage";

const mockListeners = new Map<string, Set<(event: object) => void>>();
const mockDownloading = new Set<string>();
const mockStored = new Set<string>();
jest.mock("@/providers/AudioStorage", () => ({
  audioStorageEvents: {
    on: (name: string, listener: (event: object) => void) => {
      const set = mockListeners.get(name) ?? new Set();
      mockListeners.set(name, set.add(listener));
    },
    off: (name: string, listener: (event: object) => void) =>
      mockListeners.get(name)?.delete(listener),
  },
  isPermanentDownloading: (id: string) => mockDownloading.has(id),
  isPermanentlyDownloaded: (id: string) => mockStored.has(id),
}));

const isStored = (id: string | undefined) => mockStored.has(id ?? "");
/** As the storage does it: tells first, then takes the download off its list. */
const tell = (name: string, itemId: string, after?: () => void) =>
  act(async () => {
    for (const listener of mockListeners.get(name) ?? []) listener({ itemId });
    after?.();
  });

test("an album downloads until its last song is stored", async () => {
  const tracks = [{ Id: "a" }, { Id: "b" }];
  const { result } = await renderHook(() => useTracksStorage(tracks, isStored));
  expect(result.current).toBe("none");

  mockDownloading.add("a").add("b");
  await tell("change", "a");
  expect(result.current).toBe("downloading");

  mockStored.add("a");
  await tell("complete", "a", () => mockDownloading.delete("a"));
  expect(result.current).toBe("downloading");

  mockStored.add("b");
  await tell("complete", "b", () => mockDownloading.delete("b"));
  expect(result.current).toBe("downloaded");
});

test("a download that failed can be started again", async () => {
  mockStored.clear();
  mockDownloading.add("a");
  const tracks = [{ Id: "a" }];
  const { result } = await renderHook(() => useTracksStorage(tracks, isStored));
  expect(result.current).toBe("downloading");
  await tell("error", "a", () => mockDownloading.delete("a"));
  expect(result.current).toBe("none");
});
