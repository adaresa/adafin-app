import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { ImageSource } from "expo-image";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { resolveItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import type { ImageKind } from "@/utils/jellyfin/image/resolveItemImage";

interface Props {
  item: BaseItemDto;
  api: Api;
  /** Layout points. */
  width?: number;
  /** With it the request covers a `width` by `height` box. */
  height?: number;
  /** Sizes are physical pixels, for an image the app does not draw itself. */
  pixels?: boolean;
  kind?: ImageKind;
}

export const getItemImage = ({
  item,
  api,
  kind = "primary",
  width,
  height,
  pixels,
}: Props) => {
  const resolved = resolveItemImageUrl(api, item, kind, {
    width,
    height,
    pixels,
  });
  if (!resolved) return null;

  const src: ImageSource = {
    uri: resolved.url,
    blurhash: resolved.ref.blurhash,
  };

  // Consumers hand this straight to expo-image or a download, so the proxy
  // headers travel with the source.
  const headers = getJellyfinHeadersForUrl(resolved.url, api.basePath);
  return headers ? { ...src, headers } : src;
};
