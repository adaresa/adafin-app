import { useCallback } from "react";
import useRouter from "@/hooks/useAppRouter";
import {
  type TVOptionPage,
  tvOptionModalAtom,
} from "@/utils/atoms/tvOptionModal";
import { store } from "@/utils/store";

type ShowOptionsParams<T> = TVOptionPage<T> & {
  deferApplyUntilDismissed?: boolean;
};

export const useTVOptionModal = () => {
  const router = useRouter();

  const showOptions = useCallback(
    <T>(params: ShowOptionsParams<T>) => {
      // Synchronous, before navigation.
      store.set(tvOptionModalAtom, params);
      router.push("/(auth)/tv-option-modal");
    },
    [router],
  );

  return { showOptions };
};
