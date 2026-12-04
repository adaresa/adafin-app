import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import {
  SeasonDownloadedIcon,
  SeasonDownloadIcon,
} from "@/components/common/DownloadIcons";
import {
  DownloadItems,
  type DownloadItemsTrigger,
  DownloadSingleItem,
} from "@/components/DownloadItem";
import {
  DownloadControl,
  type DownloadStatus,
} from "@/design/components/DownloadControl";

const STATUS: Record<DownloadItemsTrigger["status"], DownloadStatus> = {
  none: "none",
  queued: "queued",
  downloading: "downloading",
  done: "done",
};

/** A download trigger's state, drawn as Tide's one download control. */
const renderDownloadControl = (trigger: DownloadItemsTrigger) => (
  <DownloadControl
    status={STATUS[trigger.status]}
    progress={trigger.progress}
    onPress={trigger.onPress}
  />
);

export function VideoDownloadControl({ item }: { item: BaseItemDto }) {
  return (
    <DownloadSingleItem item={item} renderTrigger={renderDownloadControl} />
  );
}

/** Several videos at once (a season, a show), with the batch download sheet. */
export function VideoBatchDownloadControl({
  items,
  title,
}: {
  items: BaseItemDto[];
  title: string;
}) {
  return (
    <DownloadItems
      items={items}
      title={title}
      MissingDownloadIconComponent={SeasonDownloadIcon}
      DownloadedIconComponent={SeasonDownloadedIcon}
      renderTrigger={renderDownloadControl}
    />
  );
}
