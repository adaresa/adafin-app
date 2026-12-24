import {
  forgetRefusedFile,
  generateDeviceProfile,
  refusePlayback,
} from "./native.web";

const browserThatPlays = (...codecs: string[]) => {
  const isTypeSupported = (type: string) =>
    codecs.some((codec) => type.includes(codec));
  Object.assign(globalThis, { MediaSource: { isTypeSupported } });
};

const videoCodecs = () => {
  const { DirectPlayProfiles, TranscodingProfiles } = generateDeviceProfile();
  return {
    files: DirectPlayProfiles?.[0]?.VideoCodec,
    converted: TranscodingProfiles?.[0]?.VideoCodec,
    sound: TranscodingProfiles?.[0]?.AudioCodec,
  };
};

afterEach(() => {
  forgetRefusedFile();
  Reflect.deleteProperty(globalThis, "MediaSource");
  Reflect.deleteProperty(globalThis, "ManagedMediaSource");
});

test("asks for H.264 and AAC from a browser that names nothing else", () => {
  browserThatPlays();
  expect(videoCodecs()).toEqual({
    files: "h264",
    converted: "h264",
    sound: "aac",
  });
});

test("takes 8-bit H.265 alone where the browser has no 10-bit decoder", () => {
  browserThatPlays("hvc1.1.6");
  expect(videoCodecs().converted).toBe("h264,hevc");
  const hevc = generateDeviceProfile().CodecProfiles?.find(
    (profile) => profile.Codec === "hevc",
  );
  expect(hevc?.Conditions).toContainEqual(
    expect.objectContaining({ Property: "VideoBitDepth", Value: "8" }),
  );
});

test("asks an iPhone's Safari through the media source it has", () => {
  Object.assign(globalThis, {
    ManagedMediaSource: { isTypeSupported: () => true },
  });
  expect(videoCodecs().converted).toBe("h264,hevc,av1");
});

test("gives up on a file the server sends again, having been told not to", () => {
  browserThatPlays();
  const failed = { asFile: true, videoCodec: "h264" };
  expect(refusePlayback(failed)).toBe(true);
  expect(refusePlayback(failed)).toBe(false);
});

// A browser can claim H.265 and still have no working decoder for it.
test("leaves out more each time a title does not play, and then gives up", () => {
  browserThatPlays("hvc1", "ec-3");
  const failed = { videoCodec: "hevc" };

  expect(refusePlayback({ ...failed, asFile: true })).toBe(true);
  expect(videoCodecs()).toMatchObject({
    files: undefined,
    converted: "h264,hevc",
  });

  expect(refusePlayback({ ...failed, asFile: false })).toBe(true);
  expect(videoCodecs()).toMatchObject({
    converted: "h264",
    sound: "aac,eac3",
  });

  expect(refusePlayback({ ...failed, asFile: false })).toBe(true);
  expect(videoCodecs().sound).toBe("aac");
  expect(refusePlayback({ ...failed, asFile: false })).toBe(false);

  // The next title gets its files and sound back, not the decoder that failed.
  forgetRefusedFile();
  expect(videoCodecs()).toEqual({
    files: "h264",
    converted: "h264",
    sound: "aac,eac3",
  });
});
