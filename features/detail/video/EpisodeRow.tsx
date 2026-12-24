import { memo } from "react";
import { UnitRow } from "@/design/components/UnitRow";
import { type EpisodeRowProps, useEpisodeRow } from "./useEpisodeRow";
import { VideoDownloadControl } from "./VideoDownload";

export const EpisodeRow = memo(function EpisodeRow(props: EpisodeRowProps) {
  const { episode, unavailable, offline } = props;
  const { unit, downloaded, showMenu } = useEpisodeRow(props);

  if (!unit) return null;
  return (
    <UnitRow
      unit={unit}
      onLongPress={() => void showMenu()}
      trailing={
        unavailable ? null : offline && !downloaded ? null : (
          <VideoDownloadControl item={episode} />
        )
      }
    />
  );
});
