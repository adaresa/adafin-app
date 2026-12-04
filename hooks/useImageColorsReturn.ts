import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import type * as ImageColorsType from "react-native-image-colors";
import { apiAtom } from "@/providers/JellyfinProvider";

const ImageColors = Platform.isTV
  ? null
  : (require("react-native-image-colors") as typeof ImageColorsType);

import {
  adjustToNearBlack,
  calculateTextColor,
  isCloseToBlack,
} from "@/utils/atoms/primaryColor";
import {
  getJellyfinHeadersForUrl,
  optionsWithOptionalHeaders,
} from "@/utils/customHeaders";
import { getItemImage } from "@/utils/getItemImage";
import { storage } from "@/utils/mmkv";

export interface ThemeColors {
  primary: string;
  text: string;
}

const DEFAULT_COLORS: ThemeColors = {
  primary: "#FFFFFF",
  text: "#000000",
};

/** The item image's theme colors, as state rather than the global atom. */
export const useImageColorsReturn = ({
  item,
  url,
  disabled,
}: {
  item?: BaseItemDto | null;
  url?: string | null;
  disabled?: boolean;
}): ThemeColors => {
  const api = useAtomValue(apiAtom);
  const [colors, setColors] = useState<ThemeColors>(DEFAULT_COLORS);

  const isTv = Platform.isTV;

  const source = useMemo(() => {
    if (!api) return;
    if (url) return { uri: url };
    if (item)
      return getItemImage({
        item,
        api,
        kind: "primary",
        width: 300,
        pixels: true,
      });
    return null;
  }, [api, item, url]);

  useEffect(() => {
    if (!item && !url) {
      setColors(DEFAULT_COLORS);
      return;
    }

    if (isTv) return;
    if (disabled) return;
    if (source?.uri) {
      const _primary = storage.getString(`${source.uri}-primary`);
      const _text = storage.getString(`${source.uri}-text`);

      if (_primary && _text) {
        setColors({
          primary: _primary,
          text: _text,
        });
        return;
      }

      if (!ImageColors?.getColors) return;

      // Behind an access gateway the download 403s without the proxy headers.
      const headers =
        ("headers" in source ? source.headers : undefined) ??
        getJellyfinHeadersForUrl(source.uri, api?.basePath);

      ImageColors.getColors(
        source.uri,
        optionsWithOptionalHeaders(
          {
            fallback: "#fff",
            cache: false,
          },
          headers,
        ),
      )
        .then((colors: ImageColorsType.ImageColorsResult) => {
          let primary = "#fff";
          let text = "#000";
          let backup = "#fff";

          if (colors.platform === "android") {
            primary = colors.dominant;
            backup = colors.vibrant;
          } else if (colors.platform === "ios") {
            primary = colors.detail;
            backup = colors.primary;
          }

          if (primary && isCloseToBlack(primary)) {
            if (backup && !isCloseToBlack(backup)) primary = backup;
            primary = adjustToNearBlack(primary);
          }

          if (primary) text = calculateTextColor(primary);

          const newColors = {
            primary,
            text,
          };

          setColors(newColors);

          if (source.uri && primary) {
            storage.set(`${source.uri}-primary`, primary);
            storage.set(`${source.uri}-text`, text);
          }
        })
        .catch((error: any) => {
          console.error("Error getting colors", error);
          setColors(DEFAULT_COLORS);
        });
    }
  }, [isTv, source, disabled, item, url, api?.basePath]);

  return colors;
};
