import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  BaseItemPerson,
  ImageType,
} from "@jellyfin/sdk/lib/generated-client/models";
import {
  BACKDROP_IMAGE_QUALITY,
  IMAGE_QUALITY,
  IMAGE_SIZE_STEP_PX,
  MAX_LOGO_HEIGHT_PX,
} from "@/constants/Images";
import { fillHeightImageParams, toImagePixels } from "./imagePixels";
import { itemImageUrl } from "./itemImageUrl";
import {
  type ImageKind,
  type ImageRef,
  resolveItemImage,
} from "./resolveItemImage";

type ImageSize = {
  /** The drawn box in layout points, requested in physical pixels. */
  width?: number;
  /** Like `width`; with both, the box the image has to cover. */
  height?: number;
  /**
   * The sizes are physical pixels already: an image with no layout box (lock
   * screen, Top Shelf, a download) or one size converted once for a grid.
   */
  pixels?: boolean;
};

export type ItemImageOptions = ImageSize & {
  /** `wide` only: prefer an episode's own still over its series' Thumb. */
  preferEpisodeImage?: boolean;
};

/** Physical pixels rounded up to a step, so near-identical boxes share a cache entry. */
const requestPixels = (size: number, pixels: boolean | undefined) =>
  Math.ceil(
    Math.round(pixels ? size : toImagePixels(size)) / IMAGE_SIZE_STEP_PX,
  ) * IMAGE_SIZE_STEP_PX;

const sizeParams = (
  { width, height, pixels }: ImageSize,
  maxHeight?: number,
): Record<string, number> => {
  const w = width === undefined ? undefined : requestPixels(width, pixels);
  const h =
    height === undefined
      ? undefined
      : Math.min(
          requestPixels(height, pixels),
          maxHeight ?? Number.POSITIVE_INFINITY,
        );
  if (w !== undefined && h !== undefined) {
    return { fillWidth: w, ...fillHeightImageParams(h) };
  }
  if (w !== undefined) return { fillWidth: w };
  if (h !== undefined) return { fillHeight: h };
  return {};
};

const isBackdrop = (type: ImageType) => type === "Backdrop";

const qualityOf = (type: ImageType) =>
  isBackdrop(type) ? BACKDROP_IMAGE_QUALITY : IMAGE_QUALITY;

/** The URL and the image it came from (for the blurhash), or null. */
export const resolveItemImageUrl = (
  api: Api | null | undefined,
  item: BaseItemDto | BaseItemPerson | null | undefined,
  kind: ImageKind,
  options: ItemImageOptions = {},
): { url: string; ref: ImageRef } | null => {
  if (!api) return null;
  const ref = resolveItemImage(item, kind, options);
  if (!ref) return null;

  const isLogo = kind === "logo";
  const url = itemImageUrl(api, ref.itemId, ref.type, {
    ...sizeParams(options, isLogo ? MAX_LOGO_HEIGHT_PX : undefined),
    quality: qualityOf(ref.type),
    tag: ref.tag,
    ...(isBackdrop(ref.type) ? { imageIndex: 0 } : null),
  });
  return { url, ref };
};

/**
 * The one entry point for an item's image URL. Never returns an untagged URL:
 * an item without the image gets null, and a placeholder beats a 404.
 */
export const getItemImageUrl = (
  api: Api | null | undefined,
  item: BaseItemDto | BaseItemPerson | null | undefined,
  kind: ImageKind,
  options: ItemImageOptions = {},
): string | null => resolveItemImageUrl(api, item, kind, options)?.url ?? null;

/**
 * By id alone, untagged, so a changed image is not told from a cached one:
 * only where the caller has no DTO for the item.
 */
export const getItemImageUrlById = (
  api: Api | null | undefined,
  itemId: string | null | undefined,
  type: ImageType,
  options: ImageSize = {},
): string | null => {
  if (!api || !itemId) return null;
  return itemImageUrl(api, itemId, type, {
    ...sizeParams(options),
    quality: qualityOf(type),
    ...(isBackdrop(type) ? { imageIndex: 0 } : null),
  });
};

/** A related item's poster; by id, untagged, when the DTO has no tag for it. */
export const getRelatedPosterUrl = (
  api: Api | null | undefined,
  item: BaseItemDto,
  kind: "seriesPrimary" | "seasonPrimary",
  options: ImageSize = {},
): string | null =>
  getItemImageUrl(api, item, kind, options) ??
  getItemImageUrlById(
    api,
    kind === "seriesPrimary" ? item.SeriesId : (item.SeasonId ?? item.ParentId),
    "Primary",
    options,
  );
