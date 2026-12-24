import { hlsTrouble } from "./useBrowserStream";

const media = (details: string) => ({ type: "mediaError", details }) as never;
const network = (code?: number) =>
  ({
    type: "networkError",
    details: "fragLoadError",
    response: code === undefined ? undefined : { code },
  }) as never;

test("a broken decoder is repaired once before the browser is taken at its word", () => {
  expect(hlsTrouble(media("bufferAppendError"), Number.POSITIVE_INFINITY)).toBe(
    "repair",
  );
  expect(hlsTrouble(media("bufferAppendError"), 500)).toBe("unplayable");
});

test("a codec the browser turns down is not tried again", () => {
  expect(
    hlsTrouble(media("bufferAddCodecError"), Number.POSITIVE_INFINITY),
  ).toBe("unplayable");
});

test("tells a server that is away from one that answers with an error", () => {
  expect(hlsTrouble(network(), 0)).toBe("offline");
  expect(hlsTrouble(network(502), 0)).toBe("offline");
  expect(hlsTrouble(network(500), 0)).toBe("failed");
  expect(hlsTrouble(network(404), 0)).toBe("failed");
});
