import { PixelRatio } from "react-native";
import { MAX_IMAGE_SIDE_PX } from "@/constants/Images";

/** Every size sent to the server goes through here, or a 3x screen upscales. */
export const toImagePixels = (layoutSize: number) =>
  PixelRatio.getPixelSizeForLayoutSize(layoutSize);

/**
 * Adds the box height so the server returns the smallest image that covers
 * the box, whichever side binds; the maximums cap what that can cost.
 */
export const fillHeightImageParams = (height: number) => ({
  fillHeight: Math.round(height),
  maxWidth: MAX_IMAGE_SIDE_PX,
  maxHeight: MAX_IMAGE_SIDE_PX,
});

/** {@link fillHeightImageParams} as query string values. */
export const fillHeightParams = (height: number) => {
  const { fillHeight, maxWidth, maxHeight } = fillHeightImageParams(height);
  return {
    fillHeight: String(fillHeight),
    maxWidth: String(maxWidth),
    maxHeight: String(maxHeight),
  };
};
