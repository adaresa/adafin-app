import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { type ComponentProps, useCallback, useState } from "react";
import { CreatePlaylistModal } from "./CreatePlaylistModal";
import { PlaylistPickerSheet } from "./PlaylistPickerSheet";
import { TrackOptionsSheet } from "./TrackOptionsSheet";

/** The sheets a song's options open: the options, the playlist picker and a new playlist. */
export function useTrackSheets() {
  const [selectedTrack, setSelectedTrack] = useState<BaseItemDto | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const onTrackOptionsPress = useCallback((track: BaseItemDto) => {
    setSelectedTrack(track);
    setOptionsOpen(true);
  }, []);

  const renderSheets = (
    options?: Omit<
      ComponentProps<typeof TrackOptionsSheet>,
      "open" | "setOpen" | "track" | "onAddToPlaylist"
    >,
  ) => (
    <>
      <TrackOptionsSheet
        open={optionsOpen}
        setOpen={setOptionsOpen}
        track={selectedTrack}
        onAddToPlaylist={() => setPickerOpen(true)}
        {...options}
      />
      <PlaylistPickerSheet
        open={pickerOpen}
        setOpen={setPickerOpen}
        trackToAdd={selectedTrack}
        onCreateNew={() => setCreateOpen(true)}
      />
      <CreatePlaylistModal
        open={createOpen}
        setOpen={setCreateOpen}
        initialTrackId={selectedTrack?.Id}
      />
    </>
  );

  return { selectedTrack, onTrackOptionsPress, renderSheets };
}
