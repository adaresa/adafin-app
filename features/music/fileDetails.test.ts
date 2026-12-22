import type { TFunction } from "i18next";
import { musicFileDetails } from "./fileDetails";

const t = ((key: string) => key) as unknown as TFunction;

test("puts what is known about the file on one line", () => {
  expect(
    musicFileDetails(
      t,
      {
        Size: 33_554_432,
        MediaStreams: [
          {
            Type: "Audio",
            Codec: "flac",
            BitRate: 912_020,
            SampleRate: 44_100,
          },
        ],
      },
      false,
    ),
  ).toBe("music.file.original · FLAC · 912 kbps · 44.1 kHz · 32.0 MB");
});

test("says nothing when the server said nothing", () => {
  expect(musicFileDetails(t, null, false)).toBeUndefined();
  expect(musicFileDetails(t, { MediaStreams: [] }, true)).toBeUndefined();
});
