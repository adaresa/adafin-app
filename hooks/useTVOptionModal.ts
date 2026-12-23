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
    <T>(asked: ShowOptionsParams<T>) => {
      // A panel of one row that only leads on would be a press in the way.
      const only = asked.options.length === 1 ? asked.options[0].page : null;
      const params = only ? { ...asked, ...only } : asked;
      // Synchronous, before navigation.
      store.set(tvOptionModalAtom, params);
      router.push("/(auth)/tv-option-modal");
    },
    [router],
  );

  return { showOptions };
};
