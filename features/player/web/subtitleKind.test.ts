import { needsNewStream, subtitleKind } from "./subtitleKind";

const text = { Codec: "subrip", IsTextSubtitleStream: true };
const pictures = { Codec: "PGSSUB", IsTextSubtitleStream: false };
const dvd = { Codec: "dvdsub", IsTextSubtitleStream: false };

test("each kind has someone to draw it", () => {
  expect(subtitleKind(undefined)).toBeNull();
  expect(subtitleKind({ Codec: "ass", IsTextSubtitleStream: true })).toBe(
    "styled",
  );
  expect(subtitleKind(text)).toBe("text");
  expect(subtitleKind(pictures)).toBe("pictures");
  expect(subtitleKind(dvd)).toBe("burnedIn");
});

test("only one that is part of the video needs a new video", () => {
  expect(needsNewStream(text, pictures)).toBe(false);
  expect(needsNewStream(pictures, undefined)).toBe(false);
  expect(needsNewStream(undefined, dvd)).toBe(true);
  expect(needsNewStream(dvd, undefined)).toBe(true);
});
