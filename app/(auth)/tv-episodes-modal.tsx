import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import { TVSidePanel } from "@/components/tv/TVSidePanel";
import { TVEpisodePicker } from "@/features/player/controls/tv/TVEpisodePicker";
import useRouter from "@/hooks/useAppRouter";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import { tvEpisodesModalAtom } from "@/utils/atoms/tvEpisodesModal";
import { deferToMicrotask } from "@/utils/deferToMicrotask";
import { store } from "@/utils/store";
import { createSubmission } from "@/utils/submission";

export default function TVEpisodesModal() {
  const router = useRouter();
  const modalState = useAtomValue(tvEpisodesModalAtom);
  // Android TV can deliver one remote select twice in the same JS batch.
  const submission = useRef(createSubmission()).current;

  useEffect(() => {
    submission.show();
    return () => {
      submission.dismiss();
      store.set(tvEpisodesModalAtom, null);
    };
  }, [submission]);

  const close = useCallback(() => {
    store.set(tvEpisodesModalAtom, null);
    router.back();
  }, [router]);

  useTVBackPress(() => {
    if (submission.dismiss()) close();
    return true;
  }, [close, submission]);

  if (!modalState) return null;

  const { item, onPick } = modalState;
  const pick = (episode: BaseItemDto) => {
    if (!submission.dismiss()) return;
    // The player replaces its route, which this one would swallow while it is up.
    close();
    if (episode.Id !== item.Id) deferToMicrotask(() => onPick(episode));
  };

  return (
    <TVSidePanel title={item.SeriesName ?? ""} width={1240}>
      <TVEpisodePicker item={item} onPick={pick} />
    </TVSidePanel>
  );
}
