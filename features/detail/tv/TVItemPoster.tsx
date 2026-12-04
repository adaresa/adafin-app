import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { View } from "react-native";
import { ItemImage } from "@/components/common/ItemImage";
import { Image } from "@/components/common/ServerImage";
import { scaleSize } from "@/utils/scaleSize";

interface TVItemPosterProps {
  item: BaseItemDto;
  episodeImageUrl: string | null | undefined;
  width: number;
  height: number;
}

/** The right-hand picture: an episode's still, or the item's poster. */
export function TVItemPoster({
  item,
  episodeImageUrl,
  width,
  height,
}: TVItemPosterProps) {
  return (
    <View
      style={{
        width,
        marginLeft: scaleSize(50),
      }}
    >
      <View
        style={{
          aspectRatio: item.Type === "Episode" ? 16 / 9 : 2 / 3,
          borderRadius: scaleSize(16),
          overflow: "hidden",
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.5,
          shadowRadius: 20,
        }}
      >
        {item.Type === "Episode" ? (
          episodeImageUrl ? (
            <Image
              source={{ uri: episodeImageUrl }}
              style={{ width: "100%", height: "100%" }}
              contentFit='cover'
            />
          ) : (
            <View
              style={{
                width: "100%",
                height: "100%",
                backgroundColor: "rgba(255,255,255,0.1)",
              }}
            />
          )
        ) : (
          <ItemImage
            kind='primary'
            item={item}
            width={width}
            height={height}
            style={{
              width: "100%",
              height: "100%",
            }}
          />
        )}
      </View>
    </View>
  );
}
