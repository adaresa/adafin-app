import type { Api } from "@jellyfin/sdk";
import type { ImageType } from "@jellyfin/sdk/lib/generated-client/models";

type ImageUrlParams = Record<
  string,
  string | number | boolean | null | undefined
>;

// The query order is part of the image cache key, so it is fixed.
const CANONICAL_PARAM_ORDER = [
  "fillWidth",
  "fillHeight",
  "maxWidth",
  "maxHeight",
  "width",
  "height",
  "quality",
  "tag",
  "imageIndex",
];
const CANONICAL_PARAM_SET = new Set(CANONICAL_PARAM_ORDER);

// axios's query encoding (helpers/buildURL.js); a value with no escape skips the replaces.
const encode = (value: string) => {
  const encoded = encodeURIComponent(value);
  if (!encoded.includes("%")) return encoded;
  return encoded
    .replace(/%3A/gi, ":")
    .replace(/%24/g, "$")
    .replace(/%2C/gi, ",")
    .replace(/%20/g, "+");
};

/**
 * The URL `getItemImageUrlById` returns, without the SDK's per-call axios
 * config merge; a grid builds thousands. The spec holds the two equal.
 */
export const itemImageUrl = (
  api: Api,
  itemId: string,
  imageType: ImageType | `${ImageType}`,
  params: ImageUrlParams = {},
): string => {
  const pairs: string[] = [];
  const add = (key: string) => {
    const value = params[key];
    if (value === undefined || value === null) return;
    pairs.push(`${encode(key)}=${encode(String(value))}`);
  };
  for (const key of CANONICAL_PARAM_ORDER) {
    if (key in params) add(key);
  }
  for (const key in params) {
    if (!CANONICAL_PARAM_SET.has(key)) add(key);
  }
  const query = pairs.join("&");
  const base = api.basePath.replace(/\/+$/, "");
  const path = `${base}/Items/${itemId}/Images/${imageType}`;
  return query ? `${path}?${query}` : path;
};
