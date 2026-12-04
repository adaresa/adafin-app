import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { Platform } from "react-native";
import { ItemContent } from "@/components/ItemContent";
import { VideoItemDetail } from "./VideoItemDetail";

/** The item types the detail template draws; the rest get `ItemContent`. */
const TEMPLATE_TYPES = new Set(["Movie", "Episode"]);

/** TV gets `ItemContent` for every item. */
export function DetailItemContent(props: {
  item?: BaseItemDto | null;
  itemWithSources?: BaseItemDto | null;
  isLoading?: boolean;
}) {
  const { item } = props;
  if (!Platform.isTV && item?.Type && TEMPLATE_TYPES.has(item.Type)) {
    return (
      <VideoItemDetail item={item} itemWithSources={props.itemWithSources} />
    );
  }
  return <ItemContent {...props} />;
}
