import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type React from "react";
import { useMemo } from "react";
import type { TextProps } from "react-native";
import { Text } from "@/components/common/Text";
import { useDownload } from "@/providers/DownloadProvider";

interface DownloadSizeProps extends TextProps {
  items: BaseItemDto[];
}

export const DownloadSize: React.FC<DownloadSizeProps> = ({
  items,
  ...props
}) => {
  const { getDownloadedItemSize, downloadedItems } = useDownload();

  // Keyed by the ids: the header builds a new `items` array every render, and
  // an effect setting state on each one hit "Maximum update depth exceeded".
  const idsKey = items.map((item) => item.Id ?? "").join(",");
  const size = useMemo(() => {
    if (!downloadedItems) return undefined;
    let bytes = 0;
    for (const id of idsKey.split(",")) {
      if (id) bytes += getDownloadedItemSize(id) || 0;
    }
    return bytes.bytesToReadable();
  }, [idsKey, downloadedItems, getDownloadedItemSize]);

  return (
    <Text className='text-xs text-neutral-500' {...props}>
      {size ?? "..."}
    </Text>
  );
};
