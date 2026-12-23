import { useCallback } from "react";
import useRouter from "@/hooks/useAppRouter";
import {
  type TVSubtitleModalState,
  tvSubtitleModalAtom,
} from "@/utils/atoms/tvSubtitleModal";
import { store } from "@/utils/store";

type ShowSubtitleModalParams = NonNullable<TVSubtitleModalState>;

export const useTVSubtitleModal = () => {
  const router = useRouter();

  const showSubtitleModal = useCallback(
    (params: ShowSubtitleModalParams) => {
      store.set(tvSubtitleModalAtom, params);
      router.push("/(auth)/tv-subtitle-modal");
    },
    [router],
  );

  return { showSubtitleModal };
};
