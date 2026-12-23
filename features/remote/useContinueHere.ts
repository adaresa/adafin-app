import { useSetAtom } from "jotai";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { chosenDeviceIdAtom } from "./playDevices";
import type { Remote } from "./useRemote";

/** Brings the other device's video to this phone, from the same moment and with the same tracks. */
export const useContinueHere = ({ session, playback, stop }: Remote) => {
  const playMedia = usePlayMedia();
  const { hideModal, afterModalClosed } = useGlobalModal();
  const setChosen = useSetAtom(chosenDeviceIdAtom);

  return () => {
    const { NowPlayingItem: item, PlayState: state } = session;
    stop();
    setChosen(null);
    hideModal();
    afterModalClosed(() => {
      void playMedia(
        {
          itemId: item.Id as string,
          offline: false,
          playbackPositionTicks: Math.round(playback.positionTicks),
          mediaSourceId: state?.MediaSourceId ?? undefined,
          audioIndex: playback.audioIndex,
          subtitleIndex: playback.subtitleIndex,
        },
        { item, here: true },
      );
    });
  };
};
