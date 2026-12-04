import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useState,
} from "react";
import type { Track } from "@/features/player/controls/types";
import type {
  SubtitleSearchResult,
  useRemoteSubtitles,
} from "@/hooks/useRemoteSubtitles";
import {
  type TVSubtitleModalState,
  tvSubtitleModalAtom,
} from "@/utils/atoms/tvSubtitleModal";
import { store } from "@/utils/store";
import type { createSubmission } from "@/utils/submission";

export type TVSubtitleTab = "tracks" | "download" | "settings";

interface Options {
  modalState: TVSubtitleModalState;
  downloadAsync: ReturnType<typeof useRemoteSubtitles>["downloadAsync"];
  submission: ReturnType<typeof createSubmission>;
  isMountedRef: RefObject<boolean>;
  handleClose: () => void;
  setActiveTab: Dispatch<SetStateAction<TVSubtitleTab>>;
}

/** Downloads a search result, then shows the refreshed tracks or closes the sheet. */
export function useTVSubtitleDownload({
  modalState,
  downloadAsync,
  submission,
  isMountedRef,
  handleClose,
  setActiveTab,
}: Options) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const handleDownload = useCallback(
    async (result: SubtitleSearchResult) => {
      // One download at a time: a second press in the same batch lands before
      // downloadingId disables the cards.
      if (!submission.start()) return;
      setDownloadingId(result.id);

      // False when the sheet went away while the tracks loaded.
      const showRefreshedTracks = async (
        state: NonNullable<TVSubtitleModalState>,
        refresh: () => Promise<Track[]>,
      ): Promise<boolean> => {
        const newTracks = await refresh();
        if (!isMountedRef.current) return false;
        store.set(tvSubtitleModalAtom, {
          ...state,
          subtitleTracks: newTracks,
        });
        setActiveTab("tracks");
        return true;
      };

      try {
        const downloadResult = await downloadAsync(result);
        if (!isMountedRef.current) return;

        if (downloadResult.type === "server") {
          // Give Jellyfin time to process the downloaded subtitle
          await new Promise((resolve) => setTimeout(resolve, 5000));
          if (!isMountedRef.current) return;

          // Stays open, on the new track
          if (modalState?.refreshSubtitleTracks) {
            const shown = await showRefreshedTracks(
              modalState,
              modalState.refreshSubtitleTracks,
            );
            if (!shown) return;
          }

          // Invalidates the detail page's query when opened from there
          modalState?.onServerSubtitleDownloaded?.();
        } else if (downloadResult.type === "local" && downloadResult.path) {
          modalState?.onLocalSubtitleDownloaded?.(downloadResult.path);
          if (!isMountedRef.current) return;

          if (modalState?.refreshSubtitleTracks) {
            await showRefreshedTracks(
              modalState,
              modalState.refreshSubtitleTracks,
            );
          } else {
            // No refreshSubtitleTracks (e.g. from the player): just close
            handleClose();
          }
        }
      } catch (error) {
        console.error("Failed to download subtitle:", error);
      } finally {
        submission.finish();
        if (isMountedRef.current) {
          setDownloadingId(null);
        }
      }
    },
    [
      downloadAsync,
      modalState,
      handleClose,
      submission,
      isMountedRef,
      setActiveTab,
    ],
  );

  return { downloadingId, handleDownload };
}
