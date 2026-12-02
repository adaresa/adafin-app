import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { Platform } from "react-native";
import { ItemContent } from "@/components/ItemContent";
import { VideoItemDetail } from "./VideoItemDetail";

/** The item types the detail template draws; the rest keep upstream's page. */
const TEMPLATE_TYPES = new Set(["Movie", "Episode"]);

/**
 * What `items/page` draws (M11): a film or an episode on the phone gets the
 * detail template; TV, and every other item that lands there (a Live TV
 * program, a music video, a book, a folder), keeps upstream's `ItemContent`.
 */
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
