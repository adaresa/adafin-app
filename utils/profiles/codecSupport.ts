/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

/** Asks VideoToolbox on iOS/tvOS, MediaCodec on Android. */
type MpvPlayerCapabilities = {
  supportsAv1HardwareDecode?: () => boolean;
};

// A fallback is never cached, so an import-time call (`./download`) can't poison it.
let cachedAv1Support: boolean | undefined;

// For an OTA on an older binary: no Apple TV has an AV1 decoder, recent iPhones do.
const assumedAv1Support = (): boolean => !Platform.isTV;

const probeAv1HardwareDecode = (): boolean | undefined => {
  // Android's vo=gpu handles dav1d's 10-bit planar output; the stall is Apple-only.
  if (Platform.OS !== "ios") return true;

  const mpv = requireOptionalNativeModule<MpvPlayerCapabilities>("MpvPlayer");
  if (typeof mpv?.supportsAv1HardwareDecode !== "function") return undefined;

  try {
    return mpv.supportsAv1HardwareDecode();
  } catch {
    return undefined;
  }
};

/**
 * AV1 decode came with A17 Pro / M3, so no Apple TV yet; software decode stalls
 * tvOS `vo_avfoundation`. On Android this is direct play only and always true.
 */
export const supportsAv1HardwareDecode = (): boolean => {
  if (cachedAv1Support === undefined) {
    cachedAv1Support = probeAv1HardwareDecode();
  }
  return cachedAv1Support ?? assumedAv1Support();
};

let cachedAv1Transcode: boolean | undefined;

/**
 * Stricter than direct play on Android: a transcode is the server's pick, so AV1
 * only where MediaCodec decodes it in hardware, never on the CPU through dav1d.
 */
export const supportsAv1Transcode = (): boolean => {
  if (Platform.OS === "ios") return supportsAv1HardwareDecode();

  if (cachedAv1Transcode === undefined) {
    const mpv = requireOptionalNativeModule<MpvPlayerCapabilities>("MpvPlayer");
    if (typeof mpv?.supportsAv1HardwareDecode !== "function") return false;
    try {
      cachedAv1Transcode = mpv.supportsAv1HardwareDecode();
    } catch {
      return false;
    }
  }
  return cachedAv1Transcode;
};

// Android only.
type ExoPlayerCapabilities = {
  supportsDolbyVisionDecode?: () => boolean;
};

let cachedDolbyVisionSupport: boolean | undefined;

/**
 * A `video/dolby-vision` decoder that accepts a Profile 5 (dvh1) MediaFormat; the
 * MIME alone may only cover Profiles 7/8. Without one, Profile 5 renders purple/green.
 */
export const supportsDolbyVisionHardwareDecode = (): boolean => {
  if (Platform.OS !== "android" || !Platform.isTV) return false;

  if (cachedDolbyVisionSupport === undefined) {
    const exoPlayerModule =
      requireOptionalNativeModule<ExoPlayerCapabilities>("ExoPlayer");
    try {
      // An unreachable probe transcodes Profile 5 rather than risk broken colours.
      cachedDolbyVisionSupport =
        exoPlayerModule?.supportsDolbyVisionDecode?.() ?? false;
    } catch {
      cachedDolbyVisionSupport = false;
    }
  }
  return cachedDolbyVisionSupport;
};
