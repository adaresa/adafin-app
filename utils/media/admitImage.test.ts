import { Limiter } from "@/features/manhwa/session/limiter";
import { admitImage, forgetImageAdmissions, leaveImage } from "./admitImage";

const mockPrefetch = jest.fn();
const mockCachePath = jest.fn();
jest.mock("expo-image", () => ({
  Image: {
    prefetch: (...args: unknown[]) => mockPrefetch(...args),
    getCachePathAsync: (...args: unknown[]) => mockCachePath(...args),
  },
}));

const COVER = "https://media.example.com/manhwa/api/v1/series/S1/thumbnail";
const HEADERS = { "X-Manhwa-Session": "session" };

/** A limiter's admit, counting the slots it hands out. */
const budget = (limit = 4) => {
  const limiter = new Limiter(limit);
  const admit = jest.fn((load: () => Promise<unknown>, drop?: AbortSignal) =>
    limiter.run(load, { signal: drop }),
  );
  return { limiter, admit };
};

/** Holds the limiter's only slot until the returned function is called. */
const occupy = (limiter: Limiter) => {
  let release: () => void = () => {};
  const page = limiter.run(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    { priority: "high" },
  );
  return async () => {
    release();
    await page;
  };
};

beforeEach(() => {
  forgetImageAdmissions();
  mockPrefetch.mockReset().mockResolvedValue(true);
  mockCachePath.mockReset().mockResolvedValue(null);
});

test("every card showing one cover shares a single fetch in a single slot", async () => {
  const { admit } = budget();

  await Promise.all(
    Array.from({ length: 12 }, () => admitImage(COVER, HEADERS, admit)),
  );

  expect(admit).toHaveBeenCalledTimes(1);
  expect(mockPrefetch).toHaveBeenCalledTimes(1);
  expect(mockPrefetch).toHaveBeenCalledWith(COVER, {
    cachePolicy: "disk",
    headers: HEADERS,
  });
  // A card shown later is admitted at once.
  await admitImage(COVER, HEADERS, admit);
  expect(admit).toHaveBeenCalledTimes(1);
});

test("a cover already on disk takes no slot and is not fetched", async () => {
  mockCachePath.mockResolvedValue("/cache/cover");
  const { admit } = budget();

  await admitImage(COVER, HEADERS, admit);

  expect(admit).not.toHaveBeenCalled();
  expect(mockPrefetch).not.toHaveBeenCalled();
});

test("a failed fetch still admits the card, and the next card tries again", async () => {
  mockPrefetch.mockResolvedValueOnce(false);
  const { admit } = budget();

  await expect(admitImage(COVER, HEADERS, admit)).resolves.toBeUndefined();
  await admitImage(COVER, HEADERS, admit);

  expect(mockPrefetch).toHaveBeenCalledTimes(2);
});

test("a cache that cannot be asked counts as a miss", async () => {
  mockCachePath.mockRejectedValue(new Error("no native module"));
  const { admit } = budget();

  await admitImage(COVER, HEADERS, admit);

  expect(admit).toHaveBeenCalledTimes(1);
});

test("covers on disk leave every slot to the reader's pages", async () => {
  mockCachePath.mockResolvedValue("/cache/cover");
  const { limiter, admit } = budget(1);
  let release: () => void = () => {};
  // The page on screen holds the only slot.
  const page = limiter.run(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    { priority: "high" },
  );

  await Promise.all(
    ["a", "b", "c"].map((id) => admitImage(`${COVER}/${id}`, HEADERS, admit)),
  );

  expect(limiter.waiting).toBe(0);
  release();
  await page;
});

test("a cover waiting for a slot is dropped once no card shows it", async () => {
  const { limiter, admit } = budget(1);
  const free = occupy(limiter);
  const shown = admitImage(`${COVER}/shown`, HEADERS, admit);
  const gone = admitImage(`${COVER}/gone`, HEADERS, admit);
  // A second card shows the first cover, then goes.
  void admitImage(`${COVER}/shown`, HEADERS, admit);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(limiter.waiting).toBe(2);

  leaveImage(`${COVER}/gone`);
  leaveImage(`${COVER}/shown`);
  await gone;
  expect(limiter.waiting).toBe(1);

  await free();
  await shown;
  expect(mockPrefetch).toHaveBeenCalledTimes(1);
  expect(mockPrefetch).toHaveBeenCalledWith(`${COVER}/shown`, {
    cachePolicy: "disk",
    headers: HEADERS,
  });
});
