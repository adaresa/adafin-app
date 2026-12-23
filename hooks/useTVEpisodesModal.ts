import { useCallback } from "react";
import useRouter from "@/hooks/useAppRouter";
import {
  type TVEpisodesModalState,
  tvEpisodesModalAtom,
} from "@/utils/atoms/tvEpisodesModal";
import { store } from "@/utils/store";

export const useTVEpisodesModal = () => {
  const router = useRouter();

  const showEpisodes = useCallback(
    (params: NonNullable<TVEpisodesModalState>) => {
      // Synchronous, before navigation.
      store.set(tvEpisodesModalAtom, params);
      router.push("/(auth)/tv-episodes-modal");
    },
    [router],
  );

  return { showEpisodes };
};
