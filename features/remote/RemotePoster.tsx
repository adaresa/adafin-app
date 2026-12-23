import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { aspect, radii } from "@/design/space";
import { apiAtom } from "@/utils/atoms/api";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

/** What plays there as a small poster, a show's for an episode. */
export function RemotePoster({
  item,
  height,
}: {
  item: BaseItemDto;
  height: number;
}) {
  const api = useAtomValue(apiAtom);
  const width = Math.round(height * aspect.poster);
  const uri = getItemImageUrl(api, item, "poster", { width, height });
  return (
    <View
      style={[styles.box, { width, height }]}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit='cover'
        />
      ) : (
        <TideIcon name='movie' size={height * 0.34} color={tide.text3} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: radii.imageSmall,
    overflow: "hidden",
    backgroundColor: tide.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
});
