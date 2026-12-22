import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { t } from "i18next";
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
  type ControlCell,
  DownloadControl,
} from "@/design/components/DownloadControl";

/** States whose tap opens Downloads, not the action their glyph names. */
const OPENS_DOWNLOADS: ReadonlySet<DownloadItemsTrigger["status"]> = new Set([
  "queued",
  "downloading",
  "paused",
  "waitingForWifi",
]);

/** A download trigger's state, drawn as Tide's one download control. */
const downloadControlIn =
  (cell?: ControlCell) => (trigger: DownloadItemsTrigger) => (
    <DownloadControl
      cell={cell}
      status={trigger.status}
      progress={trigger.progress}
      onPress={trigger.onPress}
      onLongPress={trigger.onLongPress}
      hint={
        OPENS_DOWNLOADS.has(trigger.status)
          ? t("adafin.design.open_downloads")
          : trigger.onLongPress
            ? t("adafin.design.download_hint_choose")
            : undefined
      }
    />
  );

export function VideoDownloadControl({
  item,
  cell,
}: {
  item: BaseItemDto;
  cell?: ControlCell;
}) {
  return (
    <DownloadSingleItem item={item} renderTrigger={downloadControlIn(cell)} />
  );
}

/** Several videos at once (a season, a show), with the batch download sheet. */
export function VideoBatchDownloadControl({
  items,
  title,
  cell,
}: {
  items: BaseItemDto[];
  title: string;
  cell?: ControlCell;
}) {
  return (
    <DownloadItems
      items={items}
      title={title}
      MissingDownloadIconComponent={SeasonDownloadIcon}
      DownloadedIconComponent={SeasonDownloadedIcon}
      renderTrigger={downloadControlIn(cell)}
    />
  );
}
